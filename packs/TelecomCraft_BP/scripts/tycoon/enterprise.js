// Author: HumanlyInfinite
// Telecom Tycoon: each player can run one telecom enterprise. Virtual customers ("vbots") sign up
// where the enterprise has towers on air, use its network (load), buy bundles (income) and leave
// when the network is overloaded or a service they came for is switched off.
//
// Design rules that keep it fair and cheap to run:
// - Customers are counted per source (towers + each service), never simulated one by one, so a
//   business tick costs the same with 10 or 5,000 customers.
// - The market is capped by real infrastructure: only towers ON AIR attract customers, towers of the
//   same owner that overlap share a market, and every tower costs daily maintenance.
// - Purchases are worked out as an expected value with a small random spread, and capped per tick.
// - Licence fees are charged when a service is switched on (once per day), so toggling can't dodge
//   them, and switching a service off loses customers. Nothing can be flipped for profit.
// - The business only runs while its owner is online.
import { world, system, DisplaySlotId, ObjectiveSortOrder } from "@minecraft/server";
import { TYCOON, PRODUCTS, SERVICES, PROMOTIONS, TOWERS, ECONOMY } from "../config.js";
import { db, markDirty } from "../lib/store.js";
import { dayNumber, clockText, parseKey } from "../lib/util.js";
import { live, gridHooks, rackHooks } from "../net/sim.js";
import { isTowerKind, TOWER_BY_KIND } from "../net/defs.js";
import { pay, balance, fmtCr } from "../craftnet/economy.js";
import { award, awardById } from "../achievements.js";

export const SERVICE_BY_ID = Object.fromEntries(SERVICES.map((s) => [s.id, s]));
export const PROMO_BY_ID = Object.fromEntries(PROMOTIONS.map((p) => [p.id, p]));
export const GEN_NAME = { 0: "none", 1: "2G", 2: "3G", 3: "4G", 4: "5G" };

/**
 * @typedef {{id:string, name:string, ownerName:string, founded:number, stage:"setup"|"running",
 *   gen:number, placed:Record<string, number>, cust:Record<string, number>, unhappy:number,
 *   lic:Record<string, {active:boolean, paidDay:number, boosted?:boolean}>, promo?:{id:string, until:number},
 *   ledger:{t:string, d:number, what:string}[], today:{day:number, income:number, expense:number, sales:number},
 *   yesterday?:{day:number, income:number, expense:number, sales:number}, pAcc:number, gridAcc:number,
 *   stats:{market:number, cap:number, load:number, q:number, towers:number, onAir:number, bestGen:number, sat:number, aiQ?:Record<string, number>},
 *   peak:number, lastFeed?:string, rewarded?:boolean, downDay?:number, warnTick?:number}} Enterprise
 */

/** @returns {Enterprise|undefined} */
export function enterpriseOf(playerId) {
  return db.ent?.[playerId];
}

export function allEnterprises() {
  return Object.values(db.ent ?? {});
}

export function totalCustomers(ent) {
  let n = 0;
  for (const v of Object.values(ent.cust)) n += v;
  return n;
}

/** Validates an enterprise name. Returns an error message or undefined. */
export function checkName(name, selfId) {
  const clean = String(name ?? "").replace(/§./g, "").trim();
  if (clean.length < TYCOON.nameMin) return `The name needs at least ${TYCOON.nameMin} characters.`;
  if (clean.length > TYCOON.nameMax) return `Keep the name under ${TYCOON.nameMax + 1} characters.`;
  if (!/^[A-Za-z0-9 &'.\-]+$/.test(clean)) return "Use letters, numbers, spaces and & ' . - only.";
  const taken = allEnterprises().find((e) => e.id !== selfId && e.name.toLowerCase() === clean.toLowerCase());
  if (taken) return `"${clean}" is already taken by ${taken.ownerName}.`;
  return undefined;
}

/** Founds an enterprise for a player (stage "setup": the guided first build comes next). */
export function foundEnterprise(player, name) {
  db.ent ??= {};
  const clean = String(name).replace(/§./g, "").trim();
  /** @type {Enterprise} */
  const ent = {
    id: player.id, name: clean, ownerName: player.name, founded: dayNumber(), stage: "setup",
    gen: 1, placed: { 1: 0, 2: 0, 3: 0, 4: 0 }, cust: { base: 0 }, unhappy: 0, lic: {},
    ledger: [], today: { day: dayNumber(), income: 0, expense: 0, sales: 0 }, pAcc: 0, gridAcc: 0,
    stats: { market: 0, cap: 0, load: 0, q: 1, towers: 0, onAir: 0, bestGen: 0, sat: 1 }, peak: 0,
  };
  // towers the player already owns count towards unlocks
  for (const n of Object.values(db.nodes)) {
    if (n.owner === player.id && isTowerKind(n.k)) ent.placed[TOWER_BY_KIND[n.k].tier] = (ent.placed[TOWER_BY_KIND[n.k].tier] ?? 0) + 1;
  }
  if (db.credit?.[player.id]?.rewarded) ent.rewarded = true; // startup capital is paid once per player
  db.ent[player.id] = ent;
  updateUnlocks(ent);
  log(ent, 0, `Founded ${clean}`);
  markDirty();
  award(player, "entrepreneur");
  return ent;
}

export function renameEnterprise(ent, name) {
  ent.name = String(name).replace(/§./g, "").trim();
  markDirty();
}

/** Set by finance.js: credit score and loan installments at the start of each day. */
export const financeHooks = {
  onNewDay: (/** @type {any} */ ent, /** @type {any} */ player, /** @type {{bills:number, missed:number}} */ day) => {},
};

/** Books a line in the ledger without counting it as trading income or costs (loans). */
export function ledgerEntry(ent, d, what) {
  log(ent, d, what);
  markDirty();
}

function log(ent, d, what) {
  ent.ledger.unshift({ t: `Day ${dayNumber()} ${clockText()}`, d: Math.round(d), what });
  ent.ledger = ent.ledger.slice(0, TYCOON.ledgerSize);
}

/** Moves money through the bank account and books it in the enterprise ledger. */
export function entPay(ent, amount, what) {
  ensureDay(ent);
  if (!db.ent?.[ent.id]) return false; // closed by the bank today
  if (!pay(ent.id, amount, `${ent.name}: ${what}`)) return false;
  if (amount >= 0) {
    ent.today.income += amount;
    noteIncome(ent.id, amount);
  } else ent.today.expense -= amount;
  log(ent, amount, what);
  markDirty();
  return true;
}

// ---------------------------------------------------------------------------
// Unlocks: the next generation opens after 3 towers of the current one were placed
// ---------------------------------------------------------------------------

/** Called when an enterprise owner places (or upgrades to) a tower of a tier. */
export function notePlaced(ent, tier, player) {
  ent.placed[tier] = (ent.placed[tier] ?? 0) + 1;
  const before = ent.gen;
  updateUnlocks(ent);
  markDirty();
  if (ent.gen > before && player) {
    player.sendMessage(`§6[${ent.name}]§r §a${GEN_NAME[ent.gen]} unlocked!§r Buy ${TOWERS[ent.gen - 1].name} kits and upgrade kits in the Telecom Craft Menu (Store).`);
    try { player.playSound("random.levelup", { volume: 0.8, pitch: 1.1 }); } catch {}
  }
}

function updateUnlocks(ent) {
  while (ent.gen < 4 && (ent.placed[ent.gen] ?? 0) >= TYCOON.unlockCount) ent.gen++;
}

/** Why a player may not place/upgrade to a tower tier (undefined = allowed). */
export function towerLockReason(playerId, tier) {
  const ent = enterpriseOf(playerId);
  if (!ent) return undefined; // sandbox players (no enterprise) are not gated
  if (tier <= ent.gen) return undefined;
  const need = ent.gen;
  return `${GEN_NAME[tier]} is locked for ${ent.name}. Place ${TYCOON.unlockCount} ${GEN_NAME[need]} towers first (${ent.placed[need] ?? 0}/${TYCOON.unlockCount}).`;
}

// ---------------------------------------------------------------------------
// Network snapshot for one owner (built once per business tick for everyone)
// ---------------------------------------------------------------------------

/** posKey -> last known on-air state, so towers in unloaded chunks keep counting. */
const lastAir = new Map();

/** @returns {Map<string, {towers:{key:string, tier:number, air:boolean, p:any}[], storage:number, gpu:number, cpu:number, ram:number, acpu:number, ddr5:number, agpu:number, racksOn:number, grids:string[]}>} */
function buildIndex() {
  const idx = new Map();
  const get = (o) => {
    let v = idx.get(o);
    if (!v) { v = emptyHw(); idx.set(o, v); }
    return v;
  };
  for (const [k, n] of Object.entries(db.nodes)) {
    if (!n?.owner) continue;
    if (isTowerKind(n.k)) {
      const st = live.towerStatus.get(k);
      let air;
      if (st) { air = !!st.online && !n.outage; lastAir.set(k, air); }
      else air = lastAir.get(k) ?? false;
      get(n.owner).towers.push({ key: k, tier: TOWER_BY_KIND[n.k].tier, air, p: parseKey(k) });
    } else if (n.k === "server_rack" && live.rackOnline.get(k)) {
      const v = get(n.owner);
      v.storage += n.storage ?? 0;
      v.gpu += n.gpu ?? 0;
      v.cpu += n.cpu ?? 0;
      v.ram += n.ram ?? 0;
      v.acpu += n.acpu ?? 0;
      v.ddr5 += n.ddr5 ?? 0;
      v.agpu += n.agpu ?? 0;
      v.racksOn++;
    } else if (n.k === "grid_connection") {
      get(n.owner).grids.push(k);
    }
  }
  return idx;
}

/** Market and capacity of the towers on air (overlapping towers share a market). */
function coverage(towers) {
  const on = towers.filter((t) => t.air).sort((a, b) => b.tier - a.tier);
  let market = 0, cap = 0, bestGen = 0;
  const counted = [];
  for (const t of on) {
    const range = TOWERS[t.tier - 1].range;
    const overlaps = counted.some((c) => c.p.dim === t.p.dim &&
      Math.hypot(c.p.x - t.p.x, c.p.z - t.p.z) < TYCOON.overlapRange * Math.max(range, TOWERS[c.tier - 1].range));
    market += TYCOON.marketPerTower[t.tier] * (overlaps ? TYCOON.overlapShare : 1);
    cap += TYCOON.capacityPerTower[t.tier];
    bestGen = Math.max(bestGen, t.tier);
    counted.push(t);
  }
  return { market, cap, bestGen, onAir: on.length };
}

const HW_PARTS = /** @type {[string, string][]} */ ([["gpu", "GPU"], ["cpu", "CPU"], ["ram", "RAM stick"], ["agpu", "AI GPU"], ["acpu", "Advanced Processor"], ["ddr5", "DDR5 RAM stick"], ["storage", "Storage Drive"]]);

function emptyHw() {
  return { towers: [], storage: 0, gpu: 0, cpu: 0, ram: 0, acpu: 0, ddr5: 0, agpu: 0, racksOn: 0, grids: [] };
}

/** Does the owner's online rack hardware meet a service's needs? */
export function serviceHardwareOk(svc, hw) {
  const need = /** @type {Record<string, number>} */ (svc.needs ?? {});
  return HW_PARTS.every(([f]) => (hw?.[f] ?? 0) >= (need[f] ?? 0));
}

/** "16 GPUs (you have 4), 32 RAM sticks (you have 8)" for what is missing, or everything with all=true. */
export function needsText(svc, hw, all = false) {
  const need = /** @type {Record<string, number>} */ (svc.needs ?? {});
  return HW_PARTS.filter(([f]) => need[f] && (all || (hw?.[f] ?? 0) < need[f]))
    .map(([f, name]) => `${need[f]} ${name}${need[f] > 1 ? "s" : ""} (you have ${hw?.[f] ?? 0})`).join(", ");
}

let lastIndex = new Map();
export function hardwareOf(playerId) {
  return lastIndex.get(playerId) ?? emptyHw();
}

/** AI compute an owner's online racks give a service: GPUs and CPUs. */
export function aiCompute(svc, hw) {
  if (!svc.ai) return 0;
  return (hw?.gpu ?? 0) * svc.ai.perGpu + (hw?.cpu ?? 0) * svc.ai.perCpu +
    (hw?.agpu ?? 0) * (svc.ai.perAgpu ?? 0) + (hw?.acpu ?? 0) * (svc.ai.perAcpu ?? 0);
}

/** owner -> {heat, power}: AI services make every online rack of the owner work flat out. */
const aiStrain = new Map();
rackHooks.strain = (owner) => (owner ? aiStrain.get(owner) : undefined);
/** owner -> 0..1 how busy their customers keep the racks */
const entUtil = new Map();
rackHooks.util = (owner) => (owner ? entUtil.get(owner) ?? 0 : 0);

// ---------------------------------------------------------------------------
// Licences and promotions
// ---------------------------------------------------------------------------

export function buyLicence(ent, svcId) {
  const svc = SERVICE_BY_ID[svcId];
  if (!svc) return "Unknown service.";
  if (ent.lic[svcId]) return "You already own this licence.";
  if (balance(ent.id) < svc.price) return `You need ${fmtCr(svc.price)}.`;
  entPay(ent, -svc.price, `Licence: ${svc.name}`);
  ent.lic[svcId] = { active: false, paidDay: 0 };
  markDirty();
  // switch it on straight away when possible (that also starts the launch boost)
  activateService(ent, svcId);
  return undefined;
}

/** Switches a service on: charges today's fee unless it was already paid today. */
export function activateService(ent, svcId) {
  const svc = SERVICE_BY_ID[svcId];
  const l = ent.lic[svcId];
  if (!svc || !l) return "Buy the licence first.";
  if (l.active) return "It is already on.";
  const hw = hardwareOf(ent.id);
  if (!serviceHardwareOk(svc, hw)) return `Your ONLINE racks need ${needsText(svc, hw)}.`;
  if (svc.ai && svc.minGen > ent.gen) return `${svc.name} needs ${GEN_NAME[svc.minGen]} unlocked.`;
  const today = dayNumber();
  if (l.paidDay !== today) {
    if (!entPay(ent, -svc.fee, `${svc.name} daily fee`)) return `You need ${fmtCr(svc.fee)} for today's fee.`;
    l.paidDay = today;
  }
  l.active = true;
  ent.cust[svcId] ??= 0;
  if (!l.boosted) {
    l.boosted = true;
    startBoost(ent, svc);
  }
  markDirty();
  awardById(ent.id, "licensed");
  if (svc.ai) awardById(ent.id, "ai_pioneer");
  if (svc.id === "claude" || svc.id === "grok") awardById(ent.id, "frontier_ai");
  return undefined;
}

/** Switches a service off: half of its customers leave, the rest stay but spend less. */
export function deactivateService(ent, svcId, why = "") {
  const l = ent.lic[svcId];
  if (!l || !l.active) return 0;
  l.active = false;
  const came = ent.cust[svcId] ?? 0;
  const lost = came * TYCOON.deactivateLoss;
  const stay = came - lost;
  ent.cust[svcId] = 0;
  ent.cust.base = (ent.cust.base ?? 0) + stay;
  ent.unhappy += stay;
  log(ent, 0, `${SERVICE_BY_ID[svcId]?.name ?? svcId} switched off${why}: ${Math.round(lost)} customers left`);
  markDirty();
  return Math.round(lost);
}

export function startPromotion(ent, promoId) {
  const pr = PROMO_BY_ID[promoId];
  if (!pr) return "Unknown promotion.";
  if (activePromo(ent)) return "A promotion is already running.";
  if ((pr.minGen ?? 1) > ent.gen) return `Unlocks at ${GEN_NAME[pr.minGen]}.`;
  if (!entPay(ent, -pr.price, `Promotion: ${pr.name}`)) return `You need ${fmtCr(pr.price)}.`;
  ent.promo = { id: pr.id, until: world.getAbsoluteTime() + pr.days * 24000 };
  markDirty();
  awardById(ent.id, "mad_men");
  return undefined;
}

export function activePromo(ent) {
  if (!ent.promo) return undefined;
  if (world.getAbsoluteTime() >= ent.promo.until) { ent.promo = undefined; markDirty(); return undefined; }
  return PROMO_BY_ID[ent.promo.id];
}

export function promoHoursLeft(ent) {
  if (!ent.promo) return 0;
  return Math.max(0, (ent.promo.until - world.getAbsoluteTime()) / 1000); // in-game hours
}

// ---------------------------------------------------------------------------
// Electricity Grid: open to every player with money in the bank (pay as you go). Enterprises
// can be held back to a generation by the rules (TYCOON.gridUnlockGen, 1 = from the start).
// ---------------------------------------------------------------------------

gridHooks.allowed = (owner) => {
  if (!owner) return false;
  const ent = enterpriseOf(owner);
  if (ent && ent.gen < TYCOON.gridUnlockGen) return false;
  return balance(owner) > 0;
};

/** Grid power drawn by players without an enterprise: billed to their bank. */
function billGridLoose(online) {
  if (!live.gridUsed.size) return;
  db.gridAcc ??= {};
  /** @type {Map<string, number>} */
  const per = new Map();
  for (const [k, used] of live.gridUsed) {
    const o = db.nodes[k]?.owner;
    live.gridUsed.delete(k);
    if (o) per.set(o, (per.get(o) ?? 0) + used);
  }
  for (const [o, te] of per) {
    db.gridAcc[o] = (db.gridAcc[o] ?? 0) + te * TYCOON.gridPricePerTE;
    if (db.gridAcc[o] < 1) continue;
    const whole = Math.floor(db.gridAcc[o]);
    db.gridAcc[o] -= whole;
    if (!pay(o, -whole, "Electricity Grid power")) {
      pay(o, -Math.min(whole, balance(o)), "Electricity Grid power");
      online.get(o)?.onScreenDisplay.setActionBar("§c[Grid] Out of Credits: the Electricity Grid cut your supply.");
    }
  }
  markDirty();
}

// ---------------------------------------------------------------------------
// Daily billing
// ---------------------------------------------------------------------------

function rollDay(ent) {
  const today = dayNumber();
  if (ent.today.day === today) return false;
  ent.yesterday = ent.today;
  ent.today = { day: today, income: 0, expense: 0, sales: 0 };
  return true;
}

/** Makes sure the new day's bills ran before anything else is booked today. */
function ensureDay(ent) {
  if (!rollDay(ent)) return;
  const player = world.getAllPlayers().find((p) => p.id === ent.id);
  newDay(ent, player, hardwareOf(ent.id));
}

/** New in-game day: maintenance, licence fees, upset customers calm down, daily report. */
function newDay(ent, player, hw) {
  const y = ent.yesterday;
  let bills = 0, missed = 0;
  // maintenance for every complete tower the enterprise owns
  let maint = 0;
  for (const t of hw.towers) maint += TYCOON.maintenancePerTower[t.tier] ?? 0;
  if (maint > 0) bills++;
  if (maint > 0 && !entPay(ent, -maint, `Tower maintenance (${hw.towers.length})`)) {
    missed++;
    // can't pay: towers keep running, but customers notice (half of the growth for a day)
    ent.unhappy += totalCustomers(ent) * 0.1;
    player?.sendMessage(`§c[${ent.name}] Not enough Credits for tower maintenance (${fmtCr(maint)}). Customers are getting upset.`);
  }
  const today = dayNumber();
  for (const [id, l] of Object.entries(ent.lic)) {
    if (!l.active || l.paidDay === today) continue;
    const svc = SERVICE_BY_ID[id];
    bills++;
    if (svc && entPay(ent, -svc.fee, `${svc.name} daily fee`)) l.paidDay = today;
    else {
      missed++;
      const lost = deactivateService(ent, id, " (fee unpaid)");
      player?.sendMessage(`§c[${ent.name}] Couldn't pay the ${svc?.name ?? id} fee, so it was switched off. ${lost} customers left.`);
    }
  }
  try { financeHooks.onNewDay(ent, player, { bills, missed }); } catch (e) { console.warn(`[Telecom Craft] finance: ${e}`); }
  if (!db.ent?.[ent.id]) return; // closed by the bank (bankruptcy)
  ent.unhappy *= 1 - 1 / TYCOON.unhappyDecayDays;
  if (ent.unhappy < 0.5) ent.unhappy = 0;
  if (player && y) {
    const net = y.income - y.expense;
    player.sendMessage(`§6[${ent.name}] Day ${y.day} report:§r ${y.sales} sales, income §a${fmtCr(y.income)}§r, costs §c${fmtCr(y.expense)}§r, profit ${net >= 0 ? "§a" : "§c"}${fmtCr(net)}§r. Customers: §b${Math.round(totalCustomers(ent))}`);
  }
}

// ---------------------------------------------------------------------------
// The business tick
// ---------------------------------------------------------------------------

function weightedPick(list) {
  let sum = 0;
  for (const p of list) sum += p.w;
  let r = Math.random() * sum;
  for (const p of list) { r -= p.w; if (r <= 0) return p; }
  return list[list.length - 1];
}

/** Runs one tick for every enterprise whose owner is online. */
export function tickEnterprises() {
  if (!db.ent) db.ent = {};
  lastIndex = buildIndex();
  const online = new Map(world.getAllPlayers().map((p) => [p.id, p]));
  for (const ent of Object.values(db.ent)) {
    const player = online.get(ent.id);
    if (!player) { aiStrain.delete(ent.id); entUtil.delete(ent.id); }
    try {
      billGrid(ent, player);
      if (!player || ent.stage !== "running") continue;
      tick(ent, player, lastIndex.get(ent.id) ?? emptyHw());
    } catch (e) {
      console.warn(`[Telecom Craft] enterprise ${ent.name}: ${e}`);
    }
  }
  try { billGridLoose(online); } catch (e) { console.warn(`[Telecom Craft] grid billing: ${e}`); }
}

function billGrid(ent, player) {
  let te = 0;
  for (const [k, used] of live.gridUsed) {
    if (db.nodes[k]?.owner === ent.id) { te += used; live.gridUsed.delete(k); }
  }
  if (te <= 0) return;
  ent.gridAcc += te * TYCOON.gridPricePerTE;
  if (ent.gridAcc >= 1) {
    const whole = Math.floor(ent.gridAcc);
    ent.gridAcc -= whole;
    if (!entPay(ent, -whole, "Electricity Grid power")) {
      pay(ent.id, -Math.min(whole, balance(ent.id)), `${ent.name}: Electricity Grid power`);
      player?.onScreenDisplay.setActionBar("§c[Grid] Out of Credits: the Electricity Grid cut your supply.");
    }
  }
}

function tick(ent, player, hw) {
  ensureDay(ent);
  if (!db.ent?.[ent.id]) return; // closed by the bank today
  const cov = coverage(hw.towers);
  const promo = activePromo(ent);
  const pGrowth = promo?.growth ?? 1, pMarket = promo?.market ?? 1;

  // markets per source
  /** @type {Record<string, number>} */
  const market = { base: cov.market };
  let loadPer = TYCOON.baseLoad;
  const working = new Set();
  for (const [id, l] of Object.entries(ent.lic)) {
    if (!l.active) continue;
    const svc = SERVICE_BY_ID[id];
    if (!svc || cov.onAir === 0) { market[id] = 0; continue; }
    const genOk = cov.bestGen >= svc.minGen;
    const hwOk = serviceHardwareOk(svc, hw);
    // a service on a too-slow network still runs, but struggles: much more load, half the pull
    const strain = genOk ? 1 : 1 + 2 * (svc.minGen - cov.bestGen);
    market[id] = svc.market * Math.sqrt(cov.onAir) * (genOk ? 1 : 0.5) * (hwOk ? 1 : 0.3);
    loadPer += svc.load * strain;
    if (genOk && hwOk) working.add(id);
  }
  for (const k of Object.keys(market)) market[k] *= pMarket;

  // AI services: each user needs compute from the racks' GPUs and CPUs. Short on compute = slow
  // answers = users leave fast. While one runs, the owner's racks heat up and draw more power.
  /** @type {Record<string, number>} */
  const aiQ = {};
  /** @type {{heat:number, power:number}|undefined} */
  let strain;
  // several AI services share one data center: each gets compute in proportion to what its users need
  let aiNeedAll = 0;
  for (const [id, l] of Object.entries(ent.lic)) {
    const svc = SERVICE_BY_ID[id];
    if (l.active && svc?.ai) aiNeedAll += (ent.cust[id] ?? 0) * svc.ai.perUser;
  }
  for (const [id, l] of Object.entries(ent.lic)) {
    const svc = SERVICE_BY_ID[id];
    if (!l.active || !svc?.ai) continue;
    const needC = (ent.cust[id] ?? 0) * svc.ai.perUser;
    const capC = aiCompute(svc, hw) * (aiNeedAll > 0 && needC > 0 ? needC / aiNeedAll : 1);
    aiQ[id] = needC <= 0 ? 1 : Math.min(1, capC / needC);
    const u = capC > 0 ? Math.max(0.5, Math.min(1, needC / capC)) : 1;
    strain = { heat: Math.max(strain?.heat ?? 1, 1 + (svc.ai.heat - 1) * u), power: Math.max(strain?.power ?? 1, 1 + (svc.ai.power - 1) * u) };
    if (aiQ[id] < 1) working.delete(id);
  }
  if (strain) aiStrain.set(ent.id, strain); else aiStrain.delete(ent.id);
  {
    // rack utilisation: the busier of network load vs capacity and AI compute in use
    const cap = coverage(hw.towers).cap;
    let u = cap > 0 ? (totalCustomers(ent) * TYCOON.baseLoad) / cap : 0;
    for (const [id, l] of Object.entries(ent.lic)) {
      const svc = SERVICE_BY_ID[id];
      if (!l.active || !svc) continue;
      if (svc.ai) {
        const capC = aiCompute(svc, hw);
        if (capC > 0) u = Math.max(u, ((ent.cust[id] ?? 0) * svc.ai.perUser) / capC);
      } else if (cap > 0) u += ((ent.cust[id] ?? 0) * svc.load) / cap;
    }
    entUtil.set(ent.id, Math.min(1, u));
  }

  const C = totalCustomers(ent);
  const load = C * loadPer;
  const q = cov.cap > 0 ? Math.min(1, cov.cap / Math.max(load, 0.001)) : 0;

  // Outages and overloads: customers are patient. The day a problem starts they keep paying and
  // nobody leaves because of it (the owner gets a warning). From the next day the problem costs
  // customers: with no tower on air they drift away; when overloaded, only the customers above
  // what the network can carry leave, so it stops as soon as the load fits the capacity.
  const today = dayNumber();
  const down = cov.onAir === 0 && C > 0.5;
  const over = !down && load > cov.cap * 1.0001 && C > 0.5;
  if (down || over) {
    if (ent.downDay === undefined) ent.downDay = today;
    const now = system.currentTick;
    if (now - (ent.warnTick ?? -1e9) > TYCOON.warnEvery * 20) {
      ent.warnTick = now;
      const grace = ent.downDay === today;
      const what = down ? "Your network is DOWN: no tower is on air" : `Your network is OVERLOADED (${Math.round((load / Math.max(1, cov.cap)) * 100)}% of capacity)`;
      player.sendMessage(grace
        ? `§c[${ent.name}] ${what}. §eCustomers are waiting patiently: fix it before day ${today + 1} or they start leaving.`
        : `§c[${ent.name}] ${what}. §cCustomers are leaving! ${down ? "Get a tower back on air." : "Add or upgrade towers until the load fits."}`);
      try { player.playSound("note.bass", { volume: 0.6, pitch: 0.7 }); } catch {}
    }
  } else if (ent.downDay !== undefined) {
    ent.downDay = undefined;
    player.sendMessage(`§a[${ent.name}] Network back to normal. Customers are happy again.`);
  }
  const grace = (down || over) && ent.downDay === today;
  const sat = grace ? 1 : down ? 0.4 : Math.pow(q, 1.5);
  const totalMarket = Math.min(TYCOON.maxCustomers, Object.values(market).reduce((a, b) => a + b, 0));

  // arrivals: fill each source's free market
  const gaps = {};
  let gapSum = 0;
  for (const [k, m] of Object.entries(market)) {
    const g = Math.max(0, m - (ent.cust[k] ?? 0));
    gaps[k] = g;
    gapSum += g;
  }
  const free = Math.max(0, totalMarket - C);
  const arrivals = Math.min(free, gapSum) * TYCOON.growthRate * sat * pGrowth;
  if (gapSum > 0 && arrivals > 0) for (const k of Object.keys(gaps)) ent.cust[k] = (ent.cust[k] ?? 0) + arrivals * (gaps[k] / gapSum);

  // churn: everyone a little; after the grace day, an outage or the customers above capacity
  let churnRate = TYCOON.baseChurn;
  if (down && !grace) churnRate += TYCOON.outageChurn;
  let overflowShare = 0;
  if (over && !grace && loadPer > 0) {
    const fit = cov.cap / loadPer;
    overflowShare = Math.max(0, (C - fit) / Math.max(C, 1)) * TYCOON.overflowLeave;
  }
  churnRate += overflowShare;
  for (const k of Object.keys(ent.cust)) {
    const ai = SERVICE_BY_ID[k]?.ai;
    const extra = ai && aiQ[k] !== undefined ? ai.churn * (1 - aiQ[k]) : 0;
    let c = ent.cust[k] * (1 - churnRate - extra);
    const m = market[k] ?? 0;
    if (c > m && !grace) c -= (c - m) * 0.15;
    ent.cust[k] = Math.max(0, c);
  }
  const C2 = totalCustomers(ent);
  ent.unhappy = Math.min(ent.unhappy * (1 - churnRate), C2);

  // purchases (expected value + spread), only from products the network can deliver
  const offer = PRODUCTS.filter((p) => (!p.service || working.has(p.service) || ent.lic[p.service]?.active) && (p.minGen ?? 1) <= Math.max(1, cov.bestGen))
    .map((p) => ({ ...p, w: p.weight * (p.service && !working.has(p.service) ? 0.4 : 1) }));
  const upset = C2 > 0 ? ent.unhappy / C2 : 0;
  const spend = 1 - upset * (1 - TYCOON.unhappySpend);
  ent.pAcc += C2 * TYCOON.purchaseRate * sat * spend * (0.8 + Math.random() * 0.4);
  const n = Math.min(TYCOON.maxPurchasesPerTick, Math.floor(ent.pAcc));
  ent.pAcc = Math.min(ent.pAcc - n, 5);
  if (n > 0 && offer.length) {
    const wsum = offer.reduce((a, p) => a + p.w, 0);
    const avg = offer.reduce((a, p) => a + p.price * p.w, 0) / wsum;
    const revenue = Math.round(n * avg);
    const sample = weightedPick(offer);
    entPay(ent, revenue, n === 1 ? `Sold: ${sample.name}` : `${n} sales (e.g. ${sample.name})`);
    ent.today.sales += n;
    ent.lastFeed = sample.name;
    try { player.playSound("random.orb", { volume: 0.35, pitch: Math.min(2, 1 + n * 0.05) }); } catch {}
    try {
      player.onScreenDisplay.setActionBar(n === 1
        ? `§a+${fmtCr(revenue)} §7a customer bought a ${sample.name}`
        : `§a+${fmtCr(revenue)} §7${n} customers bought bundles (${sample.name}...)`);
    } catch {}
  }

  ent.stats = { market: totalMarket, cap: cov.cap, load: C2 * loadPer, q, towers: hw.towers.length, onAir: cov.onAir, bestGen: cov.bestGen, sat, aiQ };
  for (const [id, aq] of Object.entries(aiQ)) {
    if (aq < 0.6 && (ent.cust[id] ?? 0) > 3) {
      try { player.onScreenDisplay.setActionBar(`§c[${ent.name}] ${SERVICE_BY_ID[id].name} is out of compute (${Math.round(aq * 100)}%): users are leaving. Add GPUs and CPUs.`); } catch {}
    }
  }
  const shown = Math.round(C2);
  if (shown > ent.peak) {
    for (const [m, ach] of /** @type {[number, string][]} */ ([[25, "first_customers"], [100, "hundred_club"], [1000, "big_league"]])) {
      if (ent.peak < m && shown >= m) {
        award(player, ach);
        player.sendMessage(`§6[${ent.name}]§r §b${m} customers!§r Word is spreading.`);
      }
    }
    ent.peak = shown;
  }
  if (q < 0.75 && C2 > 3) {
    try { player.onScreenDisplay.setActionBar(`§c[${ent.name}] Network overloaded (${Math.round((C2 * loadPer / Math.max(1, cov.cap)) * 100)}%) — customers are leaving. Add or upgrade towers.`); } catch {}
  }
  markDirty();
}

// ---------------------------------------------------------------------------
// Launch boost: the first time a licence is switched on, a wave of eager customers signs up and
// buys that service at random moments for a minute (once per licence, so it can't be farmed).
// ---------------------------------------------------------------------------

/** owner -> [{svc, until, custLeft}] */
const boosts = new Map();

export function startBoost(ent, svc) {
  const B = TYCOON.licenceBoost;
  const list = boosts.get(ent.id) ?? [];
  list.push({ svc: svc.id, until: system.currentTick + B.seconds * 20, custLeft: Math.max(3, Math.round(svc.market * B.customers)) });
  boosts.set(ent.id, list);
  const pl = world.getAllPlayers().find((p) => p.id === ent.id);
  pl?.sendMessage(`§d[${ent.name}] ${svc.name} launched! §fNew customers are rushing in for the next minute.`);
}

system.runInterval(() => {
  if (!boosts.size) return;
  const B = TYCOON.licenceBoost;
  const now = system.currentTick;
  for (const [owner, list] of boosts) {
    const ent = enterpriseOf(owner);
    const pl = world.getAllPlayers().find((p) => p.id === owner);
    if (!ent || !pl) { boosts.delete(owner); continue; }
    for (const b of [...list]) {
      const svc = SERVICE_BY_ID[b.svc];
      const ticksLeft = Math.max(1, (b.until - now) / 20);
      if (!svc || !ent.lic[b.svc]?.active || now >= b.until || b.custLeft <= 0) { list.splice(list.indexOf(b), 1); continue; }
      if (Math.random() > B.chance) continue;
      const add = Math.min(b.custLeft, Math.max(1, Math.round((b.custLeft / ticksLeft) * (1 + Math.random()))));
      b.custLeft -= add;
      ent.cust[b.svc] = (ent.cust[b.svc] ?? 0) + add;
      const prod = PRODUCTS.find((p) => p.service === b.svc);
      const sales = add + (Math.random() < 0.5 ? 1 : 0);
      const rev = prod ? sales * prod.price : 0;
      if (rev > 0) { entPay(ent, rev, `${svc.name} launch: ${sales} x ${prod?.name}`); ent.today.sales += sales; }
      try {
        pl.onScreenDisplay.setActionBar(`§d[${svc.name} launch] §b+${add} customer${add > 1 ? "s" : ""}§r  §a+${fmtCr(rev)}`);
        pl.playSound("random.orb", { volume: 0.5, pitch: 1.4 + Math.random() * 0.4 });
      } catch {}
    }
    if (!list.length) boosts.delete(owner);
    markDirty();
  }
}, 20);

// ---------------------------------------------------------------------------
// Live sidebar: customers and earnings, updated every 2 seconds
// ---------------------------------------------------------------------------

/** owner -> [{t: tick, cr}] income in the last minute */
const recent = new Map();
function noteIncome(owner, cr) {
  const list = recent.get(owner) ?? [];
  list.push({ t: system.currentTick, cr });
  while (list.length && list[0].t < system.currentTick - 1200) list.shift();
  recent.set(owner, list);
}
export function earnedLastMinute(owner) {
  const list = recent.get(owner) ?? [];
  const from = system.currentTick - 1200;
  let s = 0;
  for (const e of list) if (e.t >= from) s += e.cr;
  return s;
}

const custHistory = new Map(); // owner -> [{t, c}]
let sidebarRows = [];
const OBJ = "tc_hud";

function updateSidebar() {
  const sb = world.scoreboard;
  let obj = sb.getObjective(OBJ);
  const enabled = TYCOON.sidebar !== false;
  const online = new Set(world.getAllPlayers().map((p) => p.id));
  const ents = allEnterprises().filter((e) => online.has(e.id) && e.stage === "running");
  if (!enabled || !ents.length) {
    if (obj) { try { sb.removeObjective(OBJ); } catch {} }
    sidebarRows = [];
    return;
  }
  if (!obj) obj = sb.addObjective(OBJ, "§6§lTELECOM CRAFT");
  try {
    if (sb.getObjectiveAtDisplaySlot(DisplaySlotId.Sidebar)?.objective?.id !== OBJ) {
      sb.setObjectiveAtDisplaySlot(DisplaySlotId.Sidebar, { objective: obj, sortOrder: ObjectiveSortOrder.Descending });
    }
  } catch {}
  /** @type {string[]} */
  const rows = [];
  for (const e of ents) {
    const C = Math.round(totalCustomers(e));
    const hist = custHistory.get(e.id) ?? [];
    hist.push({ t: system.currentTick, c: C });
    while (hist.length && hist[0].t < system.currentTick - 1200) hist.shift();
    custHistory.set(e.id, hist);
    const delta = C - (hist[0]?.c ?? C);
    const perMin = Math.round(earnedLastMinute(e.id));
    const s = e.stats;
    const loadPct = s.cap ? Math.round((s.load / s.cap) * 100) : 0;
    if (ents.length === 1) {
      rows.push(`§e§l${e.name.slice(0, 20)}`);
      rows.push(`§fCustomers §b${C} ${delta > 0 ? `§a+${delta}` : delta < 0 ? `§c${delta}` : "§7="}`);
      rows.push(`§fEarning §a+${perMin} cr/min`);
      rows.push(`§fToday §a+${Math.round(e.today.income)} §c-${Math.round(e.today.expense)}`);
      rows.push(`§fBank §6${Math.round(balance(e.id))} cr`);
      rows.push(`§fLoad ${loadPct > 100 ? "§c" : loadPct > 80 ? "§e" : "§a"}${loadPct}%  §fTowers §a${s.onAir}§7/${s.towers}`);
      if (e.downDay !== undefined) rows.push(s.onAir === 0 ? "§c§lNETWORK DOWN" : "§c§lOVERLOADED");
      if (e.lastFeed) rows.push(`§7Last: ${String(e.lastFeed).slice(0, 22)}`);
    } else {
      rows.push(`§e${e.name.slice(0, 14)} §b${C} §a+${perMin}/m`);
    }
  }
  const shown = rows.slice(0, 14);
  for (const old of sidebarRows) if (!shown.includes(old)) { try { obj.removeParticipant(old); } catch {} }
  shown.forEach((r, i) => { try { obj.setScore(r, shown.length - i); } catch {} });
  sidebarRows = shown;
}

system.runInterval(() => {
  try { updateSidebar(); } catch (e) { /* the scoreboard is optional */ }
}, 40);

// ---------------------------------------------------------------------------
// Guided first setup: rack with CPU, RAM and a storage drive, powered, linked to an on-air tower
// ---------------------------------------------------------------------------

/** @returns {{label:string, done:boolean, hint:string}[]} */
export function setupSteps(playerId) {
  const mine = Object.entries(db.nodes).filter(([, n]) => n.owner === playerId);
  const racks = mine.filter(([, n]) => n.k === "server_rack");
  const rack = racks.find(([k]) => live.rackOnline.get(k)) ?? racks[0];
  const rn = rack?.[1];
  const towers = mine.filter(([, n]) => isTowerKind(n.k));
  const anyTowerBuilt = towers.some(([k]) => live.towerStatus.get(k)?.complete);
  const onAir = towers.some(([k, n]) => live.towerStatus.get(k)?.online && !n.outage);
  return [
    { label: "Place a Server Rack", done: !!rack, hint: "Place the Server Rack from your starter kit near your base." },
    { label: "Install a CPU", done: (rn?.cpu ?? 0) > 0, hint: "Use a Redstone Core CPU on the rack (you got 2)." },
    { label: "Install a RAM stick", done: (rn?.ram ?? 0) > 0, hint: "Use a RAM Stick on the rack (you got 4)." },
    { label: "Install a Storage Drive", done: (rn?.storage ?? 0) > 0, hint: "Use a Storage Drive on the rack (you got 2)." },
    { label: "Power the rack", done: !!rack && live.powered.get(rack[0]) === true, hint: "Place your Coal Generators next to each other, add coal, and run Power Cable to the rack, the Chiller and the mast. Put the Chiller within 3 blocks of the rack." },
    { label: "Raise your Tier I Mast", done: anyTowerBuilt, hint: "Place the Tier I Mast on open ground: it raises itself." },
    { label: "Get the tower on air", done: onAir, hint: "Put a Modem against the rack and run Copper Line from it to the mast base. Power the mast too." },
  ];
}

/** Called by the menu: finishes setup when every step is done. */
export function completeSetup(ent, player) {
  if (ent.stage === "running") return true;
  if (!setupSteps(ent.id).every((s) => s.done)) return false;
  ent.stage = "running";
  if (!ent.rewarded) {
    ent.rewarded = true;
    db.credit ??= {};
    db.credit[ent.id] = { ...(db.credit[ent.id] ?? {}), rewarded: true };
    entPay(ent, TYCOON.startCash, "Startup capital");
  }
  markDirty();
  award(player, "open_for_business");
  return true;
}

/** Lines for Telecom Management on Craftnet. */
export function enterpriseSummary(playerId) {
  const ent = enterpriseOf(playerId);
  if (!ent) return [];
  const s = ent.stats;
  const C = Math.round(totalCustomers(ent));
  const pr = activePromo(ent);
  const active = Object.entries(ent.lic).filter(([, l]) => l.active).map(([id]) => SERVICE_BY_ID[id]?.name ?? id);
  return [
    `${ent.name} — ${ent.stage === "running" ? "trading" : "setting up"}, ${GEN_NAME[ent.gen]} unlocked`,
    `Customers: ${C} (market ${Math.round(s.market)})   Upset: ${Math.round(ent.unhappy)}`,
    `Network load: ${Math.round(s.load)} / ${s.cap} (${s.cap ? Math.round((s.load / s.cap) * 100) : 0}%)   Towers on air: ${s.onAir}/${s.towers}`,
    `Today: +${fmtCr(ent.today.income)} / -${fmtCr(ent.today.expense)}, ${ent.today.sales} sales`,
    `Services on: ${active.length ? active.join(", ") : "none"}${pr ? `   Promotion: ${pr.name}` : ""}`,
  ];
}

export { ECONOMY };
