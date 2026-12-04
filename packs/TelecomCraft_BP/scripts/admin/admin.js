// Author: HumanlyInfinite
// Admin menu for the add-on's owner and testers. Only players with the tag "tc_admin" can open it
// (an operator gives it with: /tag <name> add tc_admin). Open with /tc:admin or /scriptevent tc:admin.
import { world, system, Player, ItemStack, CommandPermissionLevel, CustomCommandStatus } from "@minecraft/server";
import { ActionFormData, ModalFormData } from "@minecraft/server-ui";
import { SERVICES, TYCOON, VERSION } from "../config.js";
import { db, markDirty } from "../lib/store.js";
import { parseKey, dimension, dayNumber } from "../lib/util.js";
import { ID, isTowerKind } from "../net/defs.js";
import { strike } from "../net/sim.js";
import { account, balance, fmtCr, pay } from "../craftnet/economy.js";
import { showForm } from "../phone/ui.js";
import {
  enterpriseOf, allEnterprises, totalCustomers, foundEnterprise, activateService, GEN_NAME, startBoost,
} from "../tycoon/enterprise.js";
import { creditOf, adjust, declareBankruptcy, missInstallment, loanQuote } from "../tycoon/finance.js";
import { summonGasSupplier } from "../world/gas_supplier.js";
import { TABLES, fieldsOf, setRule, resetTable, changedCount, defaultOf, applyRules } from "./rules.js";

export const ADMIN_TAG = "tc_admin";
const T = "§l§cTELECOM CRAFT ADMIN";

export function isAdmin(player) {
  try { return player.hasTag(ADMIN_TAG); } catch { return false; }
}

/** @typedef {{id:string, name:string}} Target */

function onlinePlayer(id) {
  return world.getAllPlayers().find((p) => p.id === id);
}

function num(v, fallback = NaN) {
  const n = Number(String(v ?? "").replace(/[, ]/g, ""));
  return Number.isFinite(n) ? n : fallback;
}

async function modal(player, title, fields) {
  const f = new ModalFormData().title(title);
  for (const fd of fields) {
    if (fd.type === "toggle") f.toggle(fd.label, { defaultValue: !!fd.value });
    else if (fd.type === "dropdown") f.dropdown(fd.label, fd.items, { defaultValueIndex: fd.value ?? 0 });
    else f.textField(fd.label, fd.hint ?? "", { defaultValue: String(fd.value ?? "") });
  }
  f.submitButton("§aApply");
  const res = await showForm(player, f);
  if (!res || res.canceled || !res.formValues) return undefined;
  return res.formValues;
}

function done(player, msg) {
  player.sendMessage(`§c[Admin]§r ${msg}`);
  try { player.playSound("random.orb", { pitch: 1.6 }); } catch {}
}

// ---------------------------------------------------------------------------

export async function openAdmin(player) {
  if (!isAdmin(player)) {
    player.sendMessage(`§c[Telecom Craft] The admin menu needs the "${ADMIN_TAG}" tag. An operator can run: /tag ${player.name} add ${ADMIN_TAG}`);
    return;
  }
  /** @type {Target} */
  let target = { id: player.id, name: player.name };
  for (let round = 0; round < 60; round++) {
    const ent = enterpriseOf(target.id);
    const body = [
      `§7Telecom Craft ${VERSION}  §8|  §7Rules changed: §e${Object.values(db.rules ?? {}).reduce((a, r) => a + Object.keys(r ?? {}).length, 0)}`,
      "",
      `§fTarget: §e${target.name}${onlinePlayer(target.id) ? " §a(online)" : " §7(offline)"}`,
      `§fCredits: §6${fmtCr(balance(target.id))}`,
      ent ? `§fEnterprise: §b${ent.name} §7(${ent.stage}, ${GEN_NAME[ent.gen]} unlocked)` : "§7No enterprise",
      ent ? `§fCustomers: §b${Math.round(totalCustomers(ent))}  §fCredit score: §e${creditOf(target.id).score}` : "",
    ].join("\n");
    const items = [
      ["§lChange target player", "pick"],
      ["§6Money", "money"],
      ["§bCustomers & enterprise", "ent"],
      ["§dBank & events", "events"],
      ["§2World, NPCs & items", "world"],
      ["§eRules editor", "rules"],
      ["§7Who can use this menu?", "help"],
      ["Close", "close"],
    ];
    const f = new ActionFormData().title(T).body(body);
    for (const [label] of items) f.button(label);
    const res = await showForm(player, f);
    if (!res || res.canceled || res.selection === undefined) return;
    const act = items[res.selection]?.[1];
    try {
      if (act === "pick") target = (await pickTarget(player)) ?? target;
      else if (act === "money") await money(player, target);
      else if (act === "ent") await enterprise(player, target);
      else if (act === "events") await events(player, target);
      else if (act === "world") await worldMenu(player, target);
      else if (act === "rules") await rulesMenu(player);
      else if (act === "help") {
        await showForm(player, new ActionFormData().title(T).body(
          `Only players with the tag §e${ADMIN_TAG}§r can open this menu.\n\n` +
          `§fGive it:§7 /tag <player> add ${ADMIN_TAG}\n§fTake it away:§7 /tag <player> remove ${ADMIN_TAG}\n§fList who has it:§7 /tag @a list\n\n` +
          `Giving tags needs operator permission, so normal players can't make themselves admin.\n\n` +
          `§fOpen the menu:§7 /tc:admin  or  /scriptevent tc:admin`).button("OK"));
      } else return;
    } catch (e) {
      player.sendMessage(`§c[Admin] Error: ${e}`);
    }
  }
}

async function pickTarget(player) {
  /** @type {Target[]} */
  const list = world.getAllPlayers().map((p) => ({ id: p.id, name: p.name }));
  for (const e of allEnterprises()) if (!list.some((t) => t.id === e.id)) list.push({ id: e.id, name: e.ownerName });
  const f = new ActionFormData().title(T).body("Pick the player to manage:");
  for (const t of list) {
    const e = enterpriseOf(t.id);
    f.button(`${t.name}${onlinePlayer(t.id) ? "" : " §7(offline)"}\n§8${e ? e.name : "no enterprise"} · ${fmtCr(balance(t.id))}`);
  }
  const res = await showForm(player, f);
  if (!res || res.canceled || res.selection === undefined) return undefined;
  return list[res.selection];
}

// ---------------------------------------------------------------------------

async function money(player, target) {
  const v = await modal(player, `${T} §r§7Money`, [
    { label: `§fGive Credits to ${target.name} §7(negative takes away)`, value: "10000" },
    { label: "§fOr set the balance to exactly §7(leave empty to skip)", value: "" },
  ]);
  if (!v) return;
  const set = num(v[1]);
  if (Number.isFinite(set)) {
    account(target.id).bal = Math.max(0, Math.round(set));
    markDirty();
    done(player, `${target.name}'s balance set to ${fmtCr(set)}.`);
    return;
  }
  const add = num(v[0]);
  if (!Number.isFinite(add) || add === 0) return;
  if (add > 0) pay(target.id, Math.round(add), "Admin grant");
  else account(target.id).bal = Math.max(0, account(target.id).bal + Math.round(add));
  markDirty();
  done(player, `${add > 0 ? "Gave" : "Took"} ${fmtCr(Math.abs(add))} ${add > 0 ? "to" : "from"} ${target.name}. Balance: ${fmtCr(balance(target.id))}.`);
}

// ---------------------------------------------------------------------------

async function enterprise(player, target) {
  let ent = enterpriseOf(target.id);
  const tp = onlinePlayer(target.id);
  if (!ent) {
    if (!tp) return done(player, `${target.name} has no enterprise and is offline.`);
    const v = await modal(player, `${T} §r§7New enterprise`, [{ label: `${target.name} has no enterprise. Found one named:`, value: `${target.name} Telecom` }]);
    if (!v) return;
    const why = foundEnterprise(tp, String(v[0]));
    if (typeof why === "string") return done(player, why);
    ent = enterpriseOf(target.id);
    if (!ent) return;
  }
  const sources = ["base", ...SERVICES.filter((s) => ent?.lic[s.id]).map((s) => s.id)];
  const items = [
    ["§bAdd / remove customers", "cust"],
    ["§bSet total customers", "setcust"],
    ["Set unlocked generation", "gen"],
    ["Finish the guided setup now", "setup"],
    ["Give every licence (free) and switch on", "lic"],
    ["Run a licence launch boost again", "boost"],
    ["Clear unhappy customers", "calm"],
    ["Back", "back"],
  ];
  const f = new ActionFormData().title(T).body(`§b${ent.name}§r\nCustomers: §b${Math.round(totalCustomers(ent))}§r\n${sources.map((s) => `§7${s}: §f${Math.round(ent?.cust[s] ?? 0)}`).join("\n")}`);
  for (const [l] of items) f.button(l);
  const res = await showForm(player, f);
  if (!res || res.canceled || res.selection === undefined) return;
  const act = items[res.selection][1];
  if (act === "cust") {
    const v = await modal(player, `${T} §r§7Customers`, [
      { label: "Customers to add §7(negative removes)", value: "100" },
      { type: "dropdown", label: "Which source", items: sources, value: 0 },
    ]);
    if (!v) return;
    const n = num(v[0], 0);
    const src = sources[Number(v[1]) || 0];
    if (n >= 0) ent.cust[src] = (ent.cust[src] ?? 0) + n;
    else {
      // take from the chosen source first, then from the others
      let left = -n;
      for (const s of [src, ...Object.keys(ent.cust).filter((k) => k !== src)]) {
        const take = Math.min(ent.cust[s] ?? 0, left);
        ent.cust[s] = (ent.cust[s] ?? 0) - take;
        left -= take;
        if (left <= 0) break;
      }
    }
    ent.peak = Math.max(ent.peak ?? 0, totalCustomers(ent));
    markDirty();
    done(player, `${n >= 0 ? "Added" : "Removed"} ${Math.abs(n)} customers (${src}). Total: ${Math.round(totalCustomers(ent))}.`);
  } else if (act === "setcust") {
    const v = await modal(player, `${T} §r§7Customers`, [{ label: "Total customers (spread over current sources)", value: String(Math.round(totalCustomers(ent))) }]);
    if (!v) return;
    const want = Math.max(0, num(v[0], 0));
    const now = totalCustomers(ent);
    if (now <= 0) ent.cust.base = want;
    else for (const s of Object.keys(ent.cust)) ent.cust[s] = (ent.cust[s] ?? 0) * (want / now);
    ent.peak = Math.max(ent.peak ?? 0, want);
    markDirty();
    done(player, `${ent.name} now has ${Math.round(want)} customers.`);
  } else if (act === "gen") {
    const v = await modal(player, `${T} §r§7Generation`, [{ type: "dropdown", label: "Unlocked up to", items: ["2G", "3G", "4G", "5G"], value: Math.max(0, ent.gen - 1) }]);
    if (!v) return;
    ent.gen = (Number(v[0]) || 0) + 1;
    markDirty();
    done(player, `${ent.name} has ${GEN_NAME[ent.gen]} unlocked.`);
  } else if (act === "setup") {
    if (ent.stage === "running") return done(player, "Setup is already finished.");
    ent.stage = "running";
    if (!ent.rewarded) {
      ent.rewarded = true;
      pay(ent.id, TYCOON.startCash, `${ent.name}: Startup capital`);
    }
    markDirty();
    done(player, `${ent.name} is open for business.`);
  } else if (act === "lic") {
    let on = 0;
    for (const s of SERVICES) {
      ent.lic[s.id] ??= { active: false, paidDay: 0 };
      if (!ent.lic[s.id].active) {
        ent.lic[s.id].paidDay = dayNumber(); // today's fee is on the house
        if (!activateService(ent, s.id)) on++;
      }
    }
    markDirty();
    done(player, `Gave every licence. ${on} switched on (some need racks or a newer generation).`);
  } else if (act === "boost") {
    const active = SERVICES.filter((s) => ent?.lic[s.id]?.active);
    if (!active.length) return done(player, "No active licence to boost.");
    const v = await modal(player, `${T} §r§7Boost`, [{ type: "dropdown", label: "Service", items: active.map((s) => s.name), value: 0 }]);
    if (!v) return;
    startBoost(ent, active[Number(v[0]) || 0]);
    done(player, "Launch boost started.");
  } else if (act === "calm") {
    ent.unhappy = 0;
    ent.downDay = undefined;
    markDirty();
    done(player, "Customers are happy again.");
  }
}

// ---------------------------------------------------------------------------

async function events(player, target) {
  const ent = enterpriseOf(target.id);
  const tp = onlinePlayer(target.id);
  const c = creditOf(target.id);
  const items = [
    ["§dSkip to the next day §7(bills, fees, report)", "day"],
    ["Set credit score", "score"],
    ["Give a loan §7(no checks)", "loan"],
    ["Clear the loan", "clear"],
    ["Miss a loan installment", "miss"],
    ["§cTrigger bankruptcy", "bankrupt"],
    ["Clear bankruptcy cool-down", "refound"],
    ["Back", "back"],
  ];
  const f = new ActionFormData().title(T).body(`§fScore: §e${c.score}§r\n§fLoan: ${c.loan ? `§c${fmtCr(c.loan.owed)} owed, ${c.loan.missed} missed` : "§anone"}§r\n§fBankruptcies: ${c.bankruptcies ?? 0}`);
  for (const [l] of items) f.button(l);
  const res = await showForm(player, f);
  if (!res || res.canceled || res.selection === undefined) return;
  const act = items[res.selection][1];
  if (act === "day") {
    world.setAbsoluteTime(world.getAbsoluteTime() + 24000);
    done(player, "Skipped one in-game day. Bills and reports run on the next business tick.");
  } else if (act === "score") {
    const v = await modal(player, `${T} §r§7Credit score`, [{ label: "Credit score (300-850)", value: String(c.score) }]);
    if (!v) return;
    adjust(target.id, num(v[0], c.score) - c.score, "Set by admin");
    done(player, `Credit score is now ${creditOf(target.id).score}.`);
  } else if (act === "loan") {
    if (!ent) return done(player, "They need an enterprise first.");
    const v = await modal(player, `${T} §r§7Loan`, [{ label: "Amount", value: "5000" }, { type: "dropdown", label: "Term", items: ["short", "medium", "long"], value: 0 }]);
    if (!v) return;
    const amount = Math.max(1, Math.round(num(v[0], 5000)));
    let q;
    try { q = loanQuote(ent, amount, Number(v[1]) || 0); } catch { q = undefined; }
    if (!q) return done(player, "That loan term doesn't exist.");
    const day = dayNumber();
    c.loan = { principal: amount, total: q.total, owed: q.total, installment: q.installment, days: q.days, left: q.days, taken: day, missed: 0, onTime: 0, rate: q.rate };
    pay(target.id, amount, "Loan from TeleCraft Bank (admin)");
    markDirty();
    done(player, `Loan of ${fmtCr(amount)} given: repay ${fmtCr(q.total)} over ${q.days} days.`);
  } else if (act === "clear") {
    c.loan = undefined;
    markDirty();
    done(player, "Loan cleared.");
  } else if (act === "miss") {
    if (!ent || !c.loan) return done(player, "They have no loan.");
    missInstallment(ent, tp);
    markDirty();
    done(player, `Installment missed (${creditOf(target.id).loan?.missed ?? "bankrupt"}).`);
  } else if (act === "bankrupt") {
    if (!ent) return done(player, "They have no enterprise.");
    const ok = await showForm(player, new ActionFormData().title(T).body(`§cDeclare ${ent.name} bankrupt?§r\nTheir towers, racks and power turn to stone when someone comes near, their Credits and Telecom Craft items are seized.`).button("§cYes, bankrupt them").button("Cancel"));
    if (!ok || ok.selection !== 0) return;
    declareBankruptcy(ent, tp, "admin test");
    done(player, `${ent.name} is bankrupt.`);
  } else if (act === "refound") {
    c.refoundDay = 0;
    markDirty();
    done(player, "They can found a new enterprise now.");
  }
}

// ---------------------------------------------------------------------------

function ownedTowers(id) {
  return Object.entries(db.nodes).filter(([, n]) => isTowerKind(n.k) && (!id || n.owner === id));
}

async function worldMenu(player, target) {
  const items = [
    ["§2Spawn the Gas Supplier here", "gas"],
    ["Spawn a Technician here", "tech"],
    ["Lightning strike on one of their towers", "strike"],
    ["Repair every tower (all players)", "repair"],
    ["Give me the test kit", "kit"],
    ["Give me 64 coal + 4 generators", "coal"],
    [`Sidebar: ${TYCOON.sidebar !== false ? "§aON" : "§cOFF"}`, "sidebar"],
    ["Back", "back"],
  ];
  const f = new ActionFormData().title(T).body("World tools");
  for (const [l] of items) f.button(l);
  const res = await showForm(player, f);
  if (!res || res.canceled || res.selection === undefined) return;
  const act = items[res.selection][1];
  if (act === "gas") done(player, summonGasSupplier(player) ? "Gas Supplier is here." : "No room to spawn him: stand on open ground.");
  else if (act === "tech") {
    try { player.dimension.spawnEntity(ID.technician, player.location); done(player, "Technician spawned."); } catch (e) { done(player, `Couldn't spawn: ${e}`); }
  } else if (act === "strike") {
    const list = ownedTowers(target.id).filter(([, n]) => !n.outage);
    if (!list.length) return done(player, `${target.name} has no working towers.`);
    const [key, n] = list[Math.floor(Math.random() * list.length)];
    const dim = dimension(parseKey(key).dim);
    if (!dim) return done(player, "That tower's dimension isn't loaded.");
    // keep lightning rods from saving it: this is a test of the outage path
    n.outage = true;
    markDirty();
    try { strike(dim, key, { ...n, outage: false }); } catch {}
    done(player, `Struck the tower at ${parseKey(key).x}, ${parseKey(key).z}.`);
  } else if (act === "repair") {
    let k = 0;
    for (const [, n] of ownedTowers()) if (n.outage) { n.outage = false; k++; }
    markDirty();
    done(player, `Repaired ${k} tower(s).`);
  } else if (act === "kit") {
    try { player.runCommand("scriptevent tc:kit"); } catch { system.sendScriptEvent("tc:kit", ""); }
  } else if (act === "coal") {
    const inv = player.getComponent("minecraft:inventory")?.container;
    /** @type {[string, number][]} */
    const give = [["minecraft:coal", 64], [ID.coalGenerator, 4]];
    for (const [id, n] of give) {
      const rest = inv?.addItem(new ItemStack(id, n));
      if (rest) player.dimension.spawnItem(rest, player.location);
    }
    done(player, "Fuel delivered.");
  } else if (act === "sidebar") {
    setRule("TYCOON", "sidebar", TYCOON.sidebar === false);
    done(player, `Sidebar ${TYCOON.sidebar ? "on" : "off"}.`);
  }
}

// ---------------------------------------------------------------------------

const PAGE = 18;

async function rulesMenu(player) {
  for (let round = 0; round < 40; round++) {
    const names = Object.keys(TABLES);
    const f = new ActionFormData().title(`${T} §r§7Rules`).body("Pick a table. Changes apply at once, are saved with the world, and come back after a restart.\n§7Changed values are marked with *.");
    for (const n of names) {
      const ch = changedCount(n);
      f.button(`§l${n}${ch ? ` §e(${ch} changed)` : ""}\n§r§8${TABLES[n].about}`);
    }
    f.button("Back");
    const res = await showForm(player, f);
    if (!res || res.canceled || res.selection === undefined || res.selection >= names.length) return;
    await editTable(player, names[res.selection]);
  }
}

async function editTable(player, table) {
  for (let round = 0; round < 40; round++) {
    const fields = fieldsOf(TABLES[table].obj);
    const pages = Math.max(1, Math.ceil(fields.length / PAGE));
    const f = new ActionFormData().title(`${T} §r§7${table}`).body(`${fields.length} values, ${changedCount(table)} changed.`);
    for (let p = 0; p < pages; p++) {
      const a = fields[p * PAGE], b = fields[Math.min(fields.length, (p + 1) * PAGE) - 1];
      f.button(`Page ${p + 1}/${pages}\n§8${a?.label ?? ""} … ${b?.label ?? ""}`);
    }
    f.button("§cReset this table to defaults");
    f.button("Back");
    const res = await showForm(player, f);
    if (!res || res.canceled || res.selection === undefined) return;
    if (res.selection === pages) {
      resetTable(table);
      done(player, `${table} reset to defaults.`);
      continue;
    }
    if (res.selection > pages) return;
    await editPage(player, table, fields.slice(res.selection * PAGE, (res.selection + 1) * PAGE));
  }
}

async function editPage(player, table, fields) {
  const saved = db.rules?.[table] ?? {};
  const v = await modal(player, `${T} §r§7${table}`, fields.map((fd) => {
    const mark = fd.path in saved ? " §e*" : "";
    const def = defaultOf(table, fd.path);
    return typeof fd.value === "boolean"
      ? { type: "toggle", label: `${fd.label}${mark}`, value: fd.value }
      : { label: `§f${fd.label}${mark} §8(default ${def})`, value: fd.value };
  }));
  if (!v) return;
  let n = 0;
  fields.forEach((fd, i) => {
    const raw = v[i];
    const val = typeof fd.value === "boolean" ? !!raw : num(raw, fd.value);
    if (val !== fd.value && setRule(table, fd.path, val)) n++;
  });
  done(player, n ? `${n} rule(s) changed in ${table}.` : "Nothing changed.");
}

// ---------------------------------------------------------------------------
// Entry points
// ---------------------------------------------------------------------------

system.beforeEvents.startup.subscribe((ev) => {
  try {
    ev.customCommandRegistry.registerCommand(
      { name: "tc:admin", description: "Telecom Craft admin menu (needs the tc_admin tag)", permissionLevel: CommandPermissionLevel.Any, cheatsRequired: false },
      (origin) => {
        const p = origin.sourceEntity;
        if (!(p instanceof Player)) return { status: CustomCommandStatus.Failure, message: "Run it as a player." };
        if (!isAdmin(p)) return { status: CustomCommandStatus.Failure, message: `You need the ${ADMIN_TAG} tag. An operator can run: /tag ${p.name} add ${ADMIN_TAG}` };
        system.run(() => openAdmin(p));
        return { status: CustomCommandStatus.Success };
      },
    );
  } catch (e) {
    console.warn(`[Telecom Craft] /tc:admin not registered (use /scriptevent tc:admin): ${e}`);
  }
});

system.afterEvents.scriptEventReceive.subscribe((ev) => {
  if (ev.id !== "tc:admin") return;
  const p = ev.sourceEntity;
  if (p instanceof Player) system.run(() => openAdmin(p));
});

world.afterEvents.worldLoad.subscribe(() => {
  system.run(() => {
    const n = applyRules();
    if (n) console.warn(`[Telecom Craft] ${n} admin rule override(s) applied.`);
  });
});
