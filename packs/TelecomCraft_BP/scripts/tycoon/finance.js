// Author: HumanlyInfinite
// TeleCraft Bank: credit scores, loans with interest, and bankruptcy.
//
// Fairness rules:
// - One loan at a time, at most one new loan per in-game day, sized by credit score AND recent
//   trading income (so a brand-new or failing company can't borrow a fortune).
// - Interest is flat and charged in full even when repaid early, so borrow-and-repay can't farm
//   credit score for free; the repayment bonus also needs at least one installment paid on time.
// - Loan money and installments never count as trading income or costs, so they don't move the
//   "profitable day" credit score bonus.
// - With a loan open, Credits can't be sent to other players (no hiding money from the bank).
// - Bankruptcy closes the enterprise for good: the bank seizes every block the player owns
//   (towers, racks, power...), their Credits and the Telecom Craft equipment they carry.
//   They can found a new enterprise after a cool-down, with a poor credit score and no startup capital.
import { world, system } from "@minecraft/server";
import { CREDIT, LOANS } from "../config.js";
import { db, markDirty } from "../lib/store.js";
import { dayNumber, parseKey, posKey, dimension } from "../lib/util.js";
import { unregisterNode } from "../net/registry.js";
import { petrifySeized } from "../net/machines.js";
import { KIND_BLOCK } from "../net/defs.js";
import { pay, balance, fmtCr, transferHooks } from "../craftnet/economy.js";
import { financeHooks, ledgerEntry } from "./enterprise.js";
import { award } from "../achievements.js";

/**
 * @typedef {{principal:number, total:number, owed:number, installment:number, days:number, left:number,
 *   taken:number, missed:number, onTime:number, rate:number, lastDay?:number}} Loan
 * @typedef {{score:number, hist:{day:number, d:number, why:string}[], loan?:Loan, bankruptcies?:number,
 *   refoundDay?:number, rewarded?:boolean, lastLoanDay?:number, seizeInv?:boolean}} Credit
 */

/** @returns {Credit} */
export function creditOf(playerId) {
  db.credit ??= {};
  let c = db.credit[playerId];
  if (!c) c = db.credit[playerId] = {};
  if (typeof c.score !== "number") c.score = CREDIT.start;
  c.hist ??= [];
  return c;
}

export function adjust(playerId, d, why) {
  if (!d) return;
  const c = creditOf(playerId);
  const before = c.score;
  c.score = Math.max(CREDIT.min, Math.min(CREDIT.max, Math.round(c.score + d)));
  if (c.score === before) return;
  c.hist.unshift({ day: dayNumber(), d: c.score - before, why });
  c.hist = c.hist.slice(0, 12);
  markDirty();
}

export function scoreBand(score) {
  if (score >= 740) return "§aExcellent";
  if (score >= 670) return "§2Good";
  if (score >= 580) return "§eFair";
  if (score >= 500) return "§6Poor";
  return "§cVery poor";
}

export function loanTier(score) {
  return LOANS.tiers.find((t) => score >= t.minScore);
}

/** Biggest loan the bank offers right now (0 = none). */
export function loanLimit(ent) {
  const tier = loanTier(creditOf(ent.id).score);
  if (!tier) return 0;
  const income = Math.max(ent.yesterday?.income ?? 0, ent.today?.income ?? 0);
  const cap = 300 + LOANS.earningsCap * income;
  return Math.max(0, Math.floor(Math.min(tier.max, cap) / 50) * 50);
}

/** @returns {{rate:number, total:number, installment:number, days:number}} */
export function loanQuote(ent, amount, termIdx) {
  const tier = loanTier(creditOf(ent.id).score);
  const [days, extra] = LOANS.terms[termIdx] ?? LOANS.terms[0];
  const rate = (tier?.rate ?? 0.3) + extra;
  const total = Math.round(amount * (1 + rate));
  return { rate, total, installment: Math.ceil(total / days), days };
}

/** Why the player can't borrow right now (undefined = they can). */
export function loanBlockReason(ent) {
  const c = creditOf(ent.id);
  if (ent.stage !== "running") return "Finish your first setup before asking the bank for a loan.";
  if (c.loan) return "You already have a loan. Repay it first.";
  if (c.lastLoanDay === dayNumber()) return "The bank gives at most one new loan per day. Come back tomorrow.";
  if (!loanTier(c.score)) return `Your credit score (${c.score}) is too low. The bank lends from ${LOANS.tiers[LOANS.tiers.length - 1].minScore}.`;
  if (loanLimit(ent) < LOANS.minAmount) return "Your company doesn't earn enough yet. Sell more first.";
  return undefined;
}

export function takeLoan(ent, player, amount, termIdx) {
  const why = loanBlockReason(ent);
  if (why) return why;
  amount = Math.floor(amount);
  const limit = loanLimit(ent);
  if (!(amount >= LOANS.minAmount)) return `The smallest loan is ${fmtCr(LOANS.minAmount)}.`;
  if (amount > limit) return `The bank offers you at most ${fmtCr(limit)}.`;
  const q = loanQuote(ent, amount, termIdx);
  const c = creditOf(ent.id);
  c.loan = { principal: amount, total: q.total, owed: q.total, installment: q.installment, days: q.days, left: q.days, taken: dayNumber(), missed: 0, onTime: 0, rate: q.rate };
  c.lastLoanDay = dayNumber();
  pay(ent.id, amount, "Loan from TeleCraft Bank");
  ledgerEntry(ent, amount, `Loan: ${fmtCr(amount)}, repay ${fmtCr(q.total)} over ${q.days} days`);
  markDirty();
  if (player) award(player, "in_the_red");
  return undefined;
}

function closeLoan(ent, player, c, how) {
  const l = c.loan;
  if (!l) return;
  if (l.missed === 0 && l.onTime >= 1) adjust(ent.id, CREDIT.loanRepaid, "Loan repaid on time");
  c.loan = undefined;
  markDirty();
  player?.sendMessage(`§a[TeleCraft Bank] ${how} Your loan is fully repaid.`);
  if (player) award(player, "debt_free");
}

/** Pays off everything still owed (flat interest: early repayment owes the same total). */
export function repayLoan(ent, player) {
  const c = creditOf(ent.id);
  const l = c.loan;
  if (!l) return "You have no loan.";
  if (!pay(ent.id, -l.owed, "Loan repaid in full")) return `You need ${fmtCr(l.owed)} to repay it in full.`;
  ledgerEntry(ent, -l.owed, "Loan repaid in full");
  l.owed = 0;
  closeLoan(ent, player, c, "Thank you!");
  return undefined;
}

/** Daily installment (starts the day after the loan was taken). */
function chargeInstallment(ent, player) {
  const c = creditOf(ent.id);
  const l = c.loan;
  const today = dayNumber();
  if (!l || l.taken >= today || l.lastDay === today) return;
  l.lastDay = today;
  const amt = Math.min(l.installment, l.owed);
  if (pay(ent.id, -amt, "Loan installment")) {
    ledgerEntry(ent, -amt, `Loan installment (${fmtCr(l.owed - amt)} left)`);
    l.owed -= amt;
    l.left = Math.max(0, l.left - 1);
    l.onTime++;
    if (l.owed <= 0) closeLoan(ent, player, c, "Last installment paid.");
    markDirty();
    return;
  }
  missInstallment(ent, player, l, amt);
}

/** A missed installment: late fee, credit score hit, bankruptcy after too many. */
export function missInstallment(ent, player, l = creditOf(ent.id).loan, amt = l?.installment ?? 0) {
  if (!l) return;
  amt = Math.min(amt, l.owed);
  l.missed++;
  const fee = Math.ceil(amt * LOANS.lateFee);
  l.owed += fee;
  adjust(ent.id, CREDIT.missedInstallment, "Missed a loan installment");
  ledgerEntry(ent, 0, `Missed loan installment of ${fmtCr(amt)} (+${fmtCr(fee)} late fee)`);
  markDirty();
  if (l.missed >= LOANS.missesToBankrupt) {
    declareBankruptcy(ent, player, "missed loan payments");
    return;
  }
  const left = LOANS.missesToBankrupt - l.missed;
  player?.sendMessage(`§c[TeleCraft Bank] You missed a loan installment of ${fmtCr(amt)}. Late fee: ${fmtCr(fee)}. ${left} more missed payment${left > 1 ? "s" : ""} and the bank closes your business and seizes everything.`);
  try { player?.playSound("note.bass", { volume: 0.8, pitch: 0.6 }); } catch {}
}

// Daily credit score + installment, run by the enterprise's new-day billing
financeHooks.onNewDay = (ent, player, day) => {
  if (day.bills > 0 && day.missed === 0) adjust(ent.id, CREDIT.onTimeDay, "All bills paid on time");
  if (day.missed > 0) adjust(ent.id, Math.max(CREDIT.missedBillCap, day.missed * CREDIT.missedBill), `${day.missed} unpaid bill(s)`);
  const y = ent.yesterday;
  if (y) {
    const profit = y.income - y.expense;
    let pts = 0;
    for (const [min, p] of CREDIT.profitDay) if (profit > min) pts = p;
    if (pts) adjust(ent.id, pts, `Profitable day (${fmtCr(profit)})`);
  }
  chargeInstallment(ent, player);
};

transferHooks.block = (fromId) => (db.credit?.[fromId]?.loan ? "You can't send Credits while you have a loan with TeleCraft Bank. Repay it first." : "");

// ---------------------------------------------------------------------------
// Bankruptcy
// ---------------------------------------------------------------------------

/** Items a bankrupt player keeps: their phones, laptop, SIM, menu, manual, tester and headphones. */
const KEEP = new Set([
  "tc:brick_phone", "tc:flip_phone", "tc:smartphone", "tc:laptop", "tc:sim_card", "tc:telecom_menu",
  "tc:telecom_manual", "tc:line_tester", "tc:headphones_basic", "tc:headphones_studio", "tc:headphones_pro",
]);

function seizeInventory(player) {
  let n = 0;
  try {
    const inv = /** @type {any} */ (player.getComponent("minecraft:inventory")).container;
    for (let i = 0; i < inv.size; i++) {
      const it = inv.getItem(i);
      if (it && it.typeId.startsWith("tc:") && !KEEP.has(it.typeId)) {
        n += it.amount;
        inv.setItem(i, undefined);
      }
    }
  } catch {}
  return n;
}

/** Why a player can't found a new enterprise yet (undefined = they can). */
export function foundBlockReason(playerId) {
  const c = db.credit?.[playerId];
  if (c?.refoundDay && dayNumber() < c.refoundDay) {
    return `TeleCraft Bank closed your last enterprise. You can found a new one on day ${c.refoundDay} (today is day ${dayNumber()}).`;
  }
  return undefined;
}

/** Closes an enterprise for good and seizes its assets. */
export function declareBankruptcy(ent, player, reason) {
  const id = ent.id;
  const today = dayNumber();
  if (!db.ent?.[id]) return;
  db.entHist ??= [];
  db.entHist.unshift({ name: ent.name, ownerName: ent.ownerName, founded: ent.founded, closed: today, reason, peak: ent.peak });
  db.entHist = db.entHist.slice(0, 20);
  delete db.ent[id];

  const c = creditOf(id);
  const debt = c.loan?.owed ?? 0;
  c.loan = undefined;
  c.bankruptcies = (c.bankruptcies ?? 0) + 1;
  c.refoundDay = today + LOANS.refoundDays;
  c.rewarded = true;
  c.score = CREDIT.afterBankruptcy;
  c.hist.unshift({ day: today, d: 0, why: `Bankrupt (${reason})` });

  const cash = balance(id);
  if (cash > 0) pay(id, -cash, "Seized by TeleCraft Bank (bankruptcy)");

  // everything the player placed (or owns): it turns to stone when a player comes near it
  db.seize ??= {};
  let blocks = 0;
  for (const [k, rec] of Object.entries(db.placed ?? {})) {
    if (rec.o !== id) continue;
    db.seize[k] = rec.t;
    delete db.placed?.[k];
    blocks++;
  }
  for (const [k, n] of Object.entries(db.nodes)) {
    if (n?.owner !== id) continue;
    if (!db.seize[k] && KIND_BLOCK[n.k]) { db.seize[k] = KIND_BLOCK[n.k]; blocks++; }
    unregisterNode(k);
  }
  let items = 0;
  if (player) items = seizeInventory(player);
  else c.seizeInv = true;
  markDirty();
  processSeizures();

  if (player) {
    player.sendMessage([
      `§4§l[TeleCraft Bank] ${ent.name} is bankrupt.§r`,
      `§cReason: ${reason}.${debt ? ` Unpaid debt written off: ${fmtCr(debt)}.` : ""}`,
      `§cSeized: ${blocks} machine(s), ${fmtCr(cash)} and ${items} item(s) you carried. Your machines turn to stone as soon as anyone comes near them.`,
      `§7Your credit score is now ${CREDIT.afterBankruptcy}. You can found a new enterprise from day ${c.refoundDay}, starting from scratch.`,
    ].join("\n"));
    try { player.onScreenDisplay.setTitle("§4BANKRUPT", { subtitle: `§c${ent.name} has closed`, fadeInDuration: 10, stayDuration: 60, fadeOutDuration: 20 }); } catch {}
    try { player.playSound("mob.wither.death", { volume: 0.5, pitch: 1.4 }); } catch {}
    award(player, "rock_bottom");
  }
  for (const p of world.getAllPlayers()) {
    if (p.id !== id) try { p.sendMessage(`§6[TeleCraft Bank]§r ${ent.name} (${ent.ownerName}) has gone bankrupt.`); } catch {}
  }
}

const SEIZE_RADIUS = 64;

/** Turns seized blocks near players to stone, and seizes items from returning bankrupt players. */
export function processSeizures() {
  const entries = Object.entries(db.seize ?? {});
  if (entries.length) {
    const players = world.getAllPlayers();
    let done = 0;
    for (const [k, typeId] of entries) {
      const p = parseKey(k);
      const near = players.some((pl) => pl.dimension.id === p.dim && Math.abs(pl.location.x - p.x) < SEIZE_RADIUS && Math.abs(pl.location.z - p.z) < SEIZE_RADIUS);
      if (!near) continue;
      const dim = dimension(p.dim);
      if (!dim) continue;
      if (petrifySeized(dim, p, typeof typeId === "string" && typeId.includes(":") ? typeId : KIND_BLOCK[typeId] ?? "")) {
        delete db.seize[k];
        done++;
        if (done >= 60) break;
      }
    }
    if (done) markDirty();
  }
  for (const pl of world.getAllPlayers()) {
    const c = db.credit?.[pl.id];
    if (c?.seizeInv) {
      c.seizeInv = false;
      const n = seizeInventory(pl);
      markDirty();
      pl.sendMessage(`§c[TeleCraft Bank] Your enterprise went bankrupt while you were away. ${n} item(s) of equipment were seized.`);
    }
  }
}

// Breaking a seized block before the bank gets to it gives nothing back
world.beforeEvents.playerBreakBlock.subscribe((ev) => {
  if (!db.seize) return;
  const key = posKey(ev.block.dimension.id, ev.block.location);
  const typeId = db.seize[key];
  if (typeId === undefined) return;
  ev.cancel = true;
  const dim = ev.block.dimension;
  const loc = { ...ev.block.location };
  system.run(() => {
    if (petrifySeized(dim, loc, typeId)) { delete db.seize[key]; markDirty(); }
  });
});

system.runInterval(() => {
  try { processSeizures(); } catch (e) { console.warn(`[Telecom Craft] seizures: ${e}`); }
}, 100);
