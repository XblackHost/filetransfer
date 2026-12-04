// Author: HumanlyInfinite
// The Telecom Craft Menu: onboarding (name your enterprise, the guided first setup) and the
// management screens (dashboard, licences, promotions, store, towers, racks, power, ledger).
// The same screens run on the menu item (vanilla forms with icons), the Brick/Flip Phone
// (LCD skin) and the Smartphone, through a tiny renderer interface.
import { system, ItemStack, GameMode } from "@minecraft/server";
import { ActionFormData, ModalFormData } from "@minecraft/server-ui";
import { TYCOON, SERVICES, PROMOTIONS, STORE, TOWERS, RACK, FEEDBACK_LINKS as FEEDBACK, SUGGEST_TEXT, NEXT_UPDATE, COMING_SOON_SERVICES, LOANS, CREDIT } from "../config.js";
import { db, markDirty, getPlayerJSON, setPlayerJSON } from "../lib/store.js";
import { parseKey, fmtTE } from "../lib/util.js";
import { icon, iconFor } from "../lib/icons.js";
import { award } from "../achievements.js";
import { live, rackLoad } from "../net/sim.js";
import { isTowerKind, TOWER_BY_KIND, RACK_PARTS, NICE_NAME, KIND_BLOCK } from "../net/defs.js";
import { showForm, screen } from "../phone/ui.js";
import { Sessions } from "../lib/session.js";
import { balance, fmtCr, pay } from "../craftnet/economy.js";
import { CATALOG } from "../craftnet/market.js";
import {
  enterpriseOf, allEnterprises, totalCustomers, checkName, foundEnterprise, renameEnterprise, setupSteps, completeSetup,
  buyLicence, activateService, deactivateService, startPromotion, activePromo, promoHoursLeft, hardwareOf, serviceHardwareOk,
  entPay, GEN_NAME, SERVICE_BY_ID, needsText, aiCompute, earnedLastMinute,
} from "./enterprise.js";
import { isAdmin, openAdmin } from "../admin/admin.js";
import {
  creditOf, scoreBand, loanTier, loanLimit, loanQuote, loanBlockReason, takeLoan, repayLoan, declareBankruptcy, foundBlockReason,
} from "./finance.js";

const MENU_ITEM = "tc:telecom_menu";

// ---------------------------------------------------------------------------
// Renderers
// ---------------------------------------------------------------------------

/**
 * @typedef {{label:string, icon?:string, sub?:string}} Row
 * @typedef {{list:(player:any, s:{title:string, body?:string, items:(string|Row)[]})=>Promise<number|null>}} Renderer
 *   list returns the row index, -1 for Back, null when closed.
 */

/** @type {Renderer} vanilla form with icons (the Telecom Craft Menu item) */
const MENU = {
  async list(player, s) {
    const form = new ActionFormData().title(`§l§6${s.title}`).body(s.body ? `${s.body}\n§8- - - - - - - - - - - - - - - -` : "");
    const rows = s.items.map((it) => (typeof it === "string" ? { label: it } : it));
    for (const r of rows) {
      const ic = r.icon ? icon(r.icon) : iconFor(r.label);
      const label = r.sub ? `${r.label}\n§8${r.sub}` : r.label;
      if (ic) form.button(label, ic); else form.button(label);
    }
    form.button("§lBack", icon("back"));
    const res = await showForm(player, form);
    if (!res || res.canceled || res.selection === undefined) return null;
    if (res.selection >= rows.length) return -1;
    return res.selection;
  },
};

/** @type {Renderer} Brick / Flip Phone LCD */
const BRICK = {
  async list(player, s) {
    const rows = s.items.map((it) => (typeof it === "string" ? it : it.label).replace(/§./g, ""));
    const r = await screen(player, { title: s.title.slice(0, 18), body: (s.body ?? "").replace(/§./g, ""), green: "Select", red: "Back", items: rows });
    if (r.type === "close") return null;
    if (r.type === "red") return -1;
    if (r.type === "item") return r.index;
    return -1;
  },
};

/** Set by the smartphone module so the same screens can render in its UI. */
let SMART = MENU;
export function setSmartRenderer(r) { SMART = r; }

export const RENDERERS = { menu: MENU, brick: BRICK, smart: () => SMART };

function pick(kind) {
  if (kind === "brick") return BRICK;
  if (kind === "smart") return SMART;
  return MENU;
}

async function ask(player, title, label, placeholder, def = "") {
  const f = new ModalFormData().title(title).textField(label, placeholder, { defaultValue: def });
  const res = await showForm(player, f);
  if (!res || res.canceled || !res.formValues) return undefined;
  return String(res.formValues[0] ?? "");
}

// ---------------------------------------------------------------------------
// Entry
// ---------------------------------------------------------------------------

const open = new Sessions();

/**
 * Opens the Telecom Craft Menu.
 * @param {import("@minecraft/server").Player} player
 * @param {"menu"|"brick"|"smart"} [via]
 */
export async function openTelecomMenu(player, via = "menu") {
  const tok = open.begin(player);
  if (!tok) return;
  const ui = pick(via);
  try {
    let next = () => entry(player, ui);
    for (let i = 0; i < 200 && next && player.isValid; i++) {
      next = await next();
      if (!open.current(player, tok)) return; // a newer session took over
    }
  } catch (e) {
    console.warn(`[Telecom Craft] menu error: ${e}`);
    try { player.sendMessage(`§c[Telecom Craft Menu] Something went wrong: ${String(e).slice(0, 120)}`); } catch {}
  } finally {
    open.end(player, tok);
  }
}

function entry(player, ui) {
  const ent = enterpriseOf(player.id);
  if (!ent) return welcome(player, ui);
  if (ent.stage === "setup") return setup(player, ui);
  return dashboard(player, ui);
}

// ---------------------------------------------------------------------------
// Onboarding
// ---------------------------------------------------------------------------

async function welcome(player, ui) {
  const body = [
    "§lWelcome to TelecomCraft by HumanlyInfinite!§r",
    "",
    "You have been invited to build and run your own telecom enterprise: towers, server racks, power, phones and the internet.",
    "",
    "§eA fair warning:§r this add-on is complex. It needs real-world problem solving and strong communication. If you enjoy working things out (and talking with your friends), you will pick it up quickly.",
    "",
    "Name your enterprise to start. You get everything for your first customers: a Tier I Mast, a Server Rack with 2 CPUs, 4 RAM sticks and 2 Storage Drives, a Chiller, a Modem, 3 Coal Generators with fuel and plenty of cable. This menu walks you through your first setup.",
  ].join("\n");
  const blocked = foundBlockReason(player.id);
  const r = await ui.list(player, { title: "Telecom Craft", body: blocked ? `§c${blocked}§r\n\n${body}` : body, items: [
    { label: "§lStart my enterprise", icon: "enterprise" }, { label: "How the business works", icon: "guide" },
    { label: `Coming ${NEXT_UPDATE.date}`, icon: "star" }, { label: "Suggest features & help", icon: "mail" },
    { label: "§2Parts Shop (every item)", icon: "store" },
  ] });
  if (r === null || r === -1) return null;
  if (r === 4) return () => partsShop(player, ui, () => welcome(player, ui));
  if (r === 1) return () => howItWorks(player, ui, () => welcome(player, ui));
  if (r === 2) return () => whatsNext(player, ui, () => welcome(player, ui));
  if (r === 3) return () => suggest(player, ui, () => welcome(player, ui));
  if (blocked) { player.sendMessage(`§c${blocked}`); return () => welcome(player, ui); }
  return () => nameIt(player, ui);
}

async function nameIt(player, ui, err = "") {
  const name = await ask(player, "Name your enterprise", `${err ? `§c${err}§r\n` : ""}Your enterprise's name (shown on the Enterprises list):`, "e.g. Blocky Telecom");
  if (name === undefined) return () => welcome(player, ui);
  const bad = checkName(name, player.id) ?? foundBlockReason(player.id);
  if (bad) return () => nameIt(player, ui, bad);
  const restart = !!creditOf(player.id).bankruptcies;
  foundEnterprise(player, name);
  if (restart) award(player, "phoenix");
  giveStarterKit(player);
  player.sendMessage(`§6[Telecom Craft]§r §a${name.trim()}§r is now open for setup! Check the starter kit in your inventory, then follow the steps in the Telecom Craft Menu.`);
  try { player.playSound("random.levelup", { volume: 0.8 }); } catch {}
  return () => setup(player, ui);
}

/**
 * Everything needed to get the first customers: a Tier I Mast, a full server rack (2 CPUs,
 * 4 RAM sticks, 2 Storage Drives, 2 fans), a Chiller, a Modem, enough generators and fuel to
 * run it all, plenty of cable, a Line Tester and a Charging Dock.
 */
export const STARTER_KIT = [
  ["tc:mast_base", 1],
  ["tc:server_rack", 1],
  ["tc:redstone_cpu", 2],
  ["tc:ram_stick", 4],
  ["tc:storage_drive", 2],
  ["tc:cooling_fan", 2],
  ["tc:chiller", 1],
  ["tc:modem", 1],
  ["tc:coal_generator", 3],
  ["minecraft:coal", 64],
  ["minecraft:coal_block", 4],
  ["tc:copper_line", 64],
  ["tc:copper_line", 64],
  ["tc:power_cable", 64],
  ["tc:power_cable", 64],
  ["tc:line_tester", 1],
  ["tc:charging_dock", 1],
  ["minecraft:lightning_rod", 1],
];

function giveStarterKit(player) {
  for (const [id, n] of STARTER_KIT) give(player, /** @type {string} */ (id), /** @type {number} */ (n));
}

export function give(player, id, count) {
  try {
    const inv = /** @type {any} */ (player.getComponent("minecraft:inventory")).container;
    let left = count;
    const max = new ItemStack(id, 1).maxAmount;
    while (left > 0) {
      const n = Math.min(left, max);
      const rest = inv.addItem(new ItemStack(id, n));
      if (rest) player.dimension.spawnItem(rest, player.location);
      left -= n;
    }
  } catch (e) {
    console.warn(`[Telecom Craft] could not give ${id}: ${e}`);
  }
}

async function setup(player, ui) {
  const ent = enterpriseOf(player.id);
  if (!ent) return null;
  const steps = setupSteps(player.id);
  const next = steps.find((s) => !s.done);
  const body = [
    `§l${ent.name}§r — first setup`,
    "",
    ...steps.map((s) => `${s.done ? "§a[x]" : "§7[ ]"} ${s.label}§r`),
    "",
    next ? `§eNext:§r ${next.hint}` : "§aEverything is ready! Claim your reward to open for business.",
    "",
    "§7Recipes: Server Rack, Redstone CPU, RAM Stick and Storage Drive are in your recipe book.",
  ].join("\n");
  const items = [];
  if (!next) items.push({ label: "§lOpen for business! (claim reward)", icon: "star" });
  items.push({ label: "Check my progress", icon: "reload" }, { label: "Help with this step", icon: "guide" });
  const r = await ui.list(player, { title: "First setup", body, items });
  if (r === null || r === -1) return null;
  const pickRow = items[r]?.label ?? "";
  if (pickRow.includes("Open for business")) {
    if (completeSetup(ent, player)) {
      give(player, "tc:brick_phone", 1);
      player.sendMessage(`§6[${ent.name}]§r §aOpen for business!§r You received a §eBrick Phone§r (manage your enterprise from its Enterprise menu)${creditOf(player.id).bankruptcies ? "" : ` and §6${fmtCr(TYCOON.startCash)}§r startup capital`}. Customers will start signing up near your tower.`);
      return () => dashboard(player, ui);
    }
    return () => setup(player, ui);
  }
  if (pickRow.includes("Help")) return () => stepHelp(player, ui, next);
  return () => setup(player, ui);
}

async function stepHelp(player, ui, step) {
  const text = step
    ? `${step.label}\n\n${step.hint}\n\nUse the Line Tester on any Telecom Craft block to see exactly what is missing. The status lamp is red when something is not connected, yellow when it is not quite right, and green when it works.`
    : "All steps are done.";
  await ui.list(player, { title: "Help", body: text, items: [] });
  return () => setup(player, ui);
}

async function howItWorks(player, ui, back) {
  const body = [
    "§lHow the business works§r",
    "",
    "• Customers sign up near your towers that are ON AIR. Each tower brings a market; towers that overlap share one.",
    "• Every customer uses your network. If the load goes over your towers' capacity, the network is overloaded and customers leave.",
    "• Customers buy bundles (talk, data) every few seconds while you are online: that is your income.",
    "• Licence services (music, games, video, store, cloud) to attract more customers and sell more. They have a daily fee and add load. Switching one off makes half of its customers leave.",
    `• Place ${TYCOON.unlockCount} towers of a generation to unlock the next (2G -> 3G -> 4G -> 5G). Kits are sold in the Store.`,
    "• Promotions cost money now for faster growth.",
    "• Towers cost maintenance every day. A Grid Connection (Store, Market or the Gas Supplier) buys power when yours runs short.",
    "• ChatGPT (5G) is the heaviest service: it needs a whole data center of GPUs, CPUs and RAM, and makes your racks run hot.",
    "• TeleCraft Bank lends money based on your credit score and earnings. Paying bills on time and profitable days raise the score. Miss loan payments and the bank closes your business and seizes everything.",
  ].join("\n");
  await ui.list(player, { title: "How it works", body, items: [] });
  return back;
}

// ---------------------------------------------------------------------------
// Dashboard
// ---------------------------------------------------------------------------

function loadBar(load, cap) {
  const pct = cap > 0 ? load / cap : load > 0 ? 9 : 0;
  const col = pct > 1 ? "§c" : pct > 0.8 ? "§e" : "§a";
  return `${col}${Math.round(pct * 100)}%§r`;
}

async function dashboard(player, ui) {
  const ent = enterpriseOf(player.id);
  if (!ent) return null;
  const s = ent.stats;
  const C = Math.round(totalCustomers(ent));
  const pr = activePromo(ent);
  const body = [
    `§l§e${ent.name}§r   §7${GEN_NAME[ent.gen]} unlocked`,
    "§8- - - - - - - - - - - - - - - -",
    `§fBank: §6${fmtCr(balance(player.id))}§r   §fCustomers: §b${C}§7 / market ${Math.round(s.market)}`,
    `§fEarning now: §a+${fmtCr(earnedLastMinute(player.id))}/min`,
    `§fNetwork load: ${loadBar(s.load, s.cap)} §7(${Math.round(s.load)} / ${s.cap})   §fTowers on air: §a${s.onAir}§7/${s.towers}`,
    `§fToday: §a+${fmtCr(ent.today.income)} §c-${fmtCr(ent.today.expense)}§r   §7${ent.today.sales} sales`,
    pr ? `§dPromotion: ${pr.name} (${Math.round(promoHoursLeft(ent))} h left)` : "§7No promotion running.",
    s.onAir === 0 ? "§cNo tower is on air: customers can't use your network!" : s.q < 0.8 ? "§cOverloaded! Add towers or upgrade them." : "",
    creditOf(player.id).loan ? `§eLoan: ${fmtCr(creditOf(player.id).loan?.owed ?? 0)} owed§r` : "",
  ].filter(Boolean).join("\n");
  const items = [
    { label: "§1Customers & network", icon: "people", sub: `${C} customers, ${Math.round(s.q * 100)}% quality` },
    { label: "§5Service licences", icon: "license", sub: `${Object.values(ent.lic).filter((l) => l.active).length} active` },
    { label: "§dPromotions", icon: "promo", sub: pr ? `${pr.name} running` : "grow faster" },
    { label: "§2Parts Shop (every item)", icon: "store", sub: "racks, GPUs, storage, cooling, phones, SIMs..." },
    { label: "§2Telecom Store (kits)", icon: "store", sub: "tower kits and upgrade kits" },
    { label: "My towers", icon: "tower", sub: `${s.onAir}/${s.towers} on air` },
    { label: "My server racks", icon: "rack" },
    { label: "Power", icon: "power", sub: "generators and the grid" },
    { label: "Ledger", icon: "report" },
    { label: "§6Bank, loans & credit", icon: "bank", sub: `score ${creditOf(player.id).score}` },
    { label: "Enterprises list", icon: "list" },
    { label: `§3Coming ${NEXT_UPDATE.date}: AI update`, icon: "star" },
    { label: "Suggest features & help", icon: "mail" },
    { label: "Settings", icon: "settings" },
    ...(isAdmin(player) ? [{ label: "§cAdmin menu", icon: "settings", sub: "tc_admin only" }] : []),
  ];
  const r = await ui.list(player, { title: ent.name.slice(0, 24), body, items });
  if (r === null || r === -1) return null;
  const back = () => dashboard(player, ui);
  return [
    () => customers(player, ui, back), () => licences(player, ui, back), () => promotions(player, ui, back),
    () => partsShop(player, ui, back), () => store(player, ui, back),
    () => towers(player, ui, back), () => racks(player, ui, back), () => power(player, ui, back), () => ledger(player, ui, back),
    () => bank(player, ui, back), () => leaderboard(player, ui, back), () => whatsNext(player, ui, back), () => suggest(player, ui, back),
    () => settings(player, ui, back),
    async () => { await openAdmin(player); return back; },
  ][r] ?? back;
}

async function customers(player, ui, back) {
  const ent = enterpriseOf(player.id);
  if (!ent) return null;
  const s = ent.stats;
  const rows = Object.entries(ent.cust).filter(([, v]) => v >= 0.5)
    .map(([k, v]) => `  ${k === "base" ? "Coverage (calls, texts, data)" : SERVICE_BY_ID[k]?.name ?? k}: ${Math.round(v)}`);
  const body = [
    `§lCustomers: ${Math.round(totalCustomers(ent))}§r (peak ${ent.peak})`,
    ...rows,
    `  Upset (spend less): ${Math.round(ent.unhappy)}`,
    "",
    `Market: ${Math.round(s.market)} customers could join right now.`,
    `Capacity: ${s.cap} load units from ${s.onAir} tower(s) on air (best: ${GEN_NAME[s.bestGen]}).`,
    `Load: ${Math.round(s.load)} (${loadBar(s.load, s.cap)})  Service quality: ${Math.round(s.q * 100)}%`,
    "",
    "§7More towers = bigger market and more capacity. Towers too close together share a market.",
    "§7Services add load. A service on a slower generation than it needs strains the network.",
  ].join("\n");
  await ui.list(player, { title: "Customers", body, items: [] });
  return back;
}

// ---------------------------------------------------------------------------
// Licences
// ---------------------------------------------------------------------------

async function licences(player, ui, back) {
  const ent = enterpriseOf(player.id);
  if (!ent) return null;
  const hw = hardwareOf(player.id);
  const items = SERVICES.map((svc) => {
    const l = ent.lic[svc.id];
    const state = !l ? `buy ${fmtCr(svc.price)}` : l.active ? "§aON" : "§7off";
    return { label: `${svc.name} [${state}§r]`, icon: svc.ai ? "star" : "license" };
  });
  for (const c of COMING_SOON_SERVICES) items.push({ label: `${c.name} [§dcoming ${NEXT_UPDATE.date}§r]`, icon: "info" });
  const body = `Licences cost once; active services also cost a daily fee.\nYour online racks (${hw.racksOn}): ${hw.cpu} CPU, ${hw.ram} RAM, ${hw.gpu} GPU, ${hw.storage} drives.\nBank: ${fmtCr(balance(player.id))}`;
  const r = await ui.list(player, { title: "Licences", body, items });
  if (r === null) return null;
  if (r === -1) return back;
  if (r >= SERVICES.length) return () => comingSoon(player, ui, COMING_SOON_SERVICES[r - SERVICES.length], () => licences(player, ui, back));
  return () => licence(player, ui, SERVICES[r], () => licences(player, ui, back));
}

async function licence(player, ui, svc, back) {
  const ent = enterpriseOf(player.id);
  if (!ent) return null;
  const l = ent.lic[svc.id];
  const hw = hardwareOf(player.id);
  const needs = needsText(svc, hw, true);
  const aiLines = svc.ai ? [
    `AI compute: ${Math.round(aiCompute(svc, hw))} available (${svc.ai.perGpu} per GPU, ${svc.ai.perCpu} per CPU), each user needs ${svc.ai.perUser}.`,
    `Serves about ${Math.floor(aiCompute(svc, hw) / svc.ai.perUser)} users now. Out of compute = users leave fast.`,
    `While on, all your online racks run ${Math.round((svc.ai.heat - 1) * 100)}% hotter and draw ${Math.round((svc.ai.power - 1) * 100)}% more power: add fans, water cooling, chillers and PSUs.`,
    ent.stats.aiQ?.[svc.id] !== undefined ? `Compute quality now: ${Math.round(ent.stats.aiQ[svc.id] * 100)}%` : "",
  ] : [];
  const body = [
    `§l${svc.name}§r`,
    svc.desc,
    "",
    `Licence: ${fmtCr(svc.price)} once   Daily fee: ${fmtCr(svc.fee)}`,
    `Works best on: ${GEN_NAME[svc.minGen]}+   Extra load: ${svc.load} per customer`,
    needs ? `Needs in ONLINE racks: ${needs} ${serviceHardwareOk(svc, hw) ? "§a(ok)" : "§c(missing)"}§r` : "",
    ...aiLines,
    `Customers it brought: ${Math.round(ent.cust[svc.id] ?? 0)}`,
    "",
    l?.active ? "§eSwitching it off makes half of its customers leave; the rest spend less for a few days." : "",
  ].filter((x) => x !== "").join("\n");
  const items = [];
  if (!l) items.push({ label: `§lBuy licence (${fmtCr(svc.price)})`, icon: "store" });
  else if (l.active) items.push({ label: "§lSwitch OFF", icon: "close" });
  else items.push({ label: `§lSwitch ON (today's fee ${fmtCr(svc.fee)})`, icon: "ok" });
  const r = await ui.list(player, { title: svc.name.slice(0, 24), body, items });
  if (r === null) return null;
  if (r === -1) return back;
  let err;
  if (!l) err = buyLicence(ent, svc.id);
  else if (l.active) {
    const lost = deactivateService(ent, svc.id);
    player.sendMessage(`§e[${ent.name}] ${svc.name} switched off. ${lost} customers left.`);
  } else err = activateService(ent, svc.id);
  if (err) player.sendMessage(`§c[${ent.name}] ${err}`);
  else try { player.playSound("random.orb", { volume: 0.7 }); } catch {}
  return () => licence(player, ui, svc, back);
}

// ---------------------------------------------------------------------------
// Promotions
// ---------------------------------------------------------------------------

async function promotions(player, ui, back) {
  const ent = enterpriseOf(player.id);
  if (!ent) return null;
  const now = activePromo(ent);
  const body = now
    ? `§dRunning: ${now.name}§r (${Math.round(promoHoursLeft(ent))} in-game hours left).\nOnly one promotion can run at a time.`
    : `Promotions cost Credits now and bring customers faster.\nBank: ${fmtCr(balance(player.id))}`;
  const items = PROMOTIONS.map((p) => ({ label: `${p.name} ${fmtCr(p.price)}${(p.minGen ?? 1) > ent.gen ? ` [${GEN_NAME[p.minGen]}]` : ""}\n${p.desc}`, icon: "promo" }));
  const r = await ui.list(player, { title: "Promotions", body, items });
  if (r === null) return null;
  if (r === -1) return back;
  const err = startPromotion(ent, PROMOTIONS[r].id);
  if (err) player.sendMessage(`§c[${ent.name}] ${err}`);
  else player.sendMessage(`§d[${ent.name}] ${PROMOTIONS[r].name} started! ${PROMOTIONS[r].desc}.`);
  return () => promotions(player, ui, back);
}

// ---------------------------------------------------------------------------
// Store
// ---------------------------------------------------------------------------

async function store(player, ui, back) {
  const ent = enterpriseOf(player.id);
  if (!ent) return null;
  const items = STORE.map((it) => {
    const locked = it.gen > ent.gen;
    return { label: `${it.name}\n${locked ? `§cLocked: unlock ${GEN_NAME[it.gen]}` : `§2${fmtCr(it.price)}`}`, icon: locked ? "close" : "store" };
  });
  const body = `Kits are delivered straight to your inventory.\nBank: ${fmtCr(balance(player.id))}   Unlocked: ${GEN_NAME[ent.gen]}\n${ent.gen < 4 ? `Next unlock: place ${TYCOON.unlockCount} ${GEN_NAME[ent.gen]} towers (${ent.placed[ent.gen] ?? 0}/${TYCOON.unlockCount}).` : "Every generation is unlocked."}`;
  const r = await ui.list(player, { title: "Telecom Store", body, items });
  if (r === null) return null;
  if (r === -1) return back;
  const it = STORE[r];
  if (it.gen > ent.gen) player.sendMessage(`§c[${ent.name}] ${it.name} unlocks at ${GEN_NAME[it.gen]}.`);
  else if (!entPay(ent, -it.price, `Store: ${it.name}`)) player.sendMessage(`§c[${ent.name}] You need ${fmtCr(it.price)}.`);
  else {
    give(player, it.id, it.count);
    try { player.playSound("random.pop", { volume: 0.8 }); } catch {}
    player.onScreenDisplay.setActionBar(`§aBought ${it.name}`);
  }
  return () => store(player, ui, back);
}

// ---------------------------------------------------------------------------
// Parts Shop: every Telecom Craft item, delivered straight to the inventory. Works from the
// menu item, the Brick/Flip Phone and the Smartphone, no Craftnet connection needed.
// ---------------------------------------------------------------------------

const SHOP_CATS = [
  { id: "computing", name: "Computing & cooling", sub: "racks, CPUs, RAM, GPUs, storage, PSUs, chillers, PCs", icon: "rack" },
  { id: "power", name: "Power", sub: "generators, solar, batteries, wind, hydro, poles, cable", icon: "power" },
  { id: "network", name: "Networking", sub: "cables, modems, OLT/ONT, routers, Wi-Fi", icon: "tower" },
  { id: "towers", name: "Towers & upgrade kits", sub: "2G-5G towers, upgrade kits, repair", icon: "tower" },
  { id: "devices", name: "Phones, SIMs & devices", sub: "phones, SIM cards, laptop, headphones", icon: "people" },
  { id: "extras", name: "Manuals & tools", sub: "manual, menu, line tester", icon: "guide" },
  { id: "supplies", name: "Supplies", sub: "coal, copper, iron, redstone, glass", icon: "store" },
];

/** Items per shop category: the Craftnet Market catalogue plus the kits and tools it doesn't list. */
function shopItems(cat, ent) {
  /** @type {{id:string, name:string, count:number, price:number, gen?:number}[]} */
  const list = [...(CATALOG[cat] ?? [])];
  if (cat === "network") {
    for (const it of STORE) if (it.id === "tc:fiber_cable" || it.id === "tc:power_cable" || it.id === "tc:copper_line") {
      if (!list.some((x) => x.id === it.id && x.count === it.count)) list.push({ id: it.id, name: it.name, count: it.count, price: it.price });
    }
  }
  if (cat === "towers") {
    for (const it of STORE) if (it.id.startsWith("tc:upgrade_kit")) list.push({ id: it.id, name: it.name, count: 1, price: it.price, gen: it.gen });
  }
  if (cat === "extras") {
    list.push({ id: "tc:telecom_manual", name: "Telecom Manual", count: 1, price: 10 });
    list.push({ id: MENU_ITEM, name: "Telecom Craft Menu", count: 1, price: 5 });
    list.push({ id: "tc:line_tester", name: "Line Tester", count: 1, price: 15 });
    list.push({ id: "tc:repair_kit", name: "Repair Kit", count: 1, price: 35 });
  }
  return list.map((it) => ({ ...it, locked: !!(ent && it.gen && it.gen > ent.gen) }));
}

async function partsShop(player, ui, back) {
  const items = SHOP_CATS.map((c) => ({ label: c.name, icon: c.icon, sub: c.sub }));
  const r = await ui.list(player, {
    title: "Parts Shop",
    body: `§fEvery Telecom Craft item, delivered straight to your inventory.
§fBank: §6${fmtCr(balance(player.id))}
§7Rack full or overloaded? Buy another Server Rack, more CPUs, RAM, GPUs, PSUs and cooling here.`,
    items,
  });
  if (r === null) return null;
  if (r === -1 || r >= SHOP_CATS.length) return back;
  return () => shopCategory(player, ui, SHOP_CATS[r], () => partsShop(player, ui, back));
}

async function shopCategory(player, ui, cat, back) {
  const ent = enterpriseOf(player.id);
  const list = shopItems(cat.id, ent);
  const r = await ui.list(player, {
    title: cat.name,
    body: `Bank: §6${fmtCr(balance(player.id))}§r
Pick an item, then how many.`,
    items: list.map((it) => ({
      label: `${it.name}${it.count > 1 ? ` x${it.count}` : ""}`,
      sub: it.locked ? `Locked: unlock ${GEN_NAME[it.gen ?? 1]}` : fmtCr(it.price),
      icon: it.locked ? "close" : undefined,
    })),
  });
  if (r === null) return null;
  if (r === -1 || r >= list.length) return back;
  const it = list[r];
  if (it.locked) {
    player.sendMessage(`§c[Parts Shop] ${it.name} unlocks at ${GEN_NAME[it.gen ?? 1]}.`);
    return () => shopCategory(player, ui, cat, back);
  }
  const qty = [1, 5, 10];
  const q = await ui.list(player, {
    title: it.name.slice(0, 24),
    body: `${it.name}${it.count > 1 ? ` (pack of ${it.count})` : ""}
Price: §6${fmtCr(it.price)}§r each
Bank: §6${fmtCr(balance(player.id))}`,
    items: qty.map((n) => ({ label: `Buy ${n}`, sub: fmtCr(it.price * n), icon: "store" })),
  });
  if (q === null) return null;
  if (q >= 0 && q < qty.length) {
    const n = qty[q];
    const cost = it.price * n;
    const paid = ent ? entPay(ent, -cost, `Parts Shop: ${n} x ${it.name}`) : pay(player.id, -cost, `Parts Shop: ${n} x ${it.name}`);
    if (!paid) player.sendMessage(`§c[Parts Shop] That costs ${fmtCr(cost)} and you have ${fmtCr(balance(player.id))}.`);
    else {
      give(player, it.id, it.count * n);
      try { player.playSound("random.pop", { volume: 0.8 }); } catch {}
      player.onScreenDisplay.setActionBar(`§aBought ${n} x ${it.name}`);
    }
  }
  return () => shopCategory(player, ui, cat, back);
}

/** Opens the Parts Shop on its own (the Technician uses this). */
export async function openPartsShop(player) {
  let next = () => partsShop(player, MENU, null);
  for (let i = 0; i < 100 && next && player.isValid; i++) next = await next();
}

// ---------------------------------------------------------------------------
// Towers, racks, power
// ---------------------------------------------------------------------------

function mine(playerId, pred) {
  return Object.entries(db.nodes).filter(([, n]) => n.owner === playerId && pred(n));
}

function where(player, k) {
  const p = parseKey(k);
  const d = p.dim === player.dimension.id ? `${Math.round(Math.hypot(p.x - player.location.x, p.z - player.location.z))}m away` : p.dim.replace("minecraft:", "");
  return `${p.x}, ${p.y}, ${p.z} (${d})`;
}

async function towers(player, ui, back) {
  const list = mine(player.id, (n) => isTowerKind(n.k));
  const lines = list.map(([k, n]) => {
    const t = TOWER_BY_KIND[n.k];
    const st = live.towerStatus.get(k);
    const status = n.outage ? "§cOUTAGE" : st?.online ? "§aON AIR" : st ? (st.complete ? "§eoff air" : "§enot raised") : "§7unloaded";
    return `${t.gen} ${t.name} ${status}§r @ ${where(player, k)}, ${live.towerUsers.get(k) ?? 0} phone(s)`;
  });
  const body = (lines.length ? lines.join("\n") : "You don't own any towers yet.") +
    `\n\n§7Upgrade: use a 3G/4G/5G Upgrade Kit on a tower base. 4G and 5G need fiber from an OLT.`;
  await ui.list(player, { title: "My towers", body, items: [] });
  return back;
}

async function racks(player, ui, back) {
  const list = mine(player.id, (n) => n.k === "server_rack");
  const lines = list.map(([k, n]) => {
    const on = live.rackOnline.get(k);
    const used = RACK_PARTS.map((rp) => `${rp.label.split(" ")[0]} ${n[rp.field] ?? 0}/${RACK[rp.max]}`).join(", ");
    return `${on ? "§aONLINE" : n.overheated ? "§cHOT" : "§7offline"}§r @ ${where(player, k)}  heat ${Math.round(n.heat ?? 0)}%\n  ${used}`;
  });
  const body = lines.length ? lines.join("\n") : "You don't own any server racks yet.";
  const rr = await ui.list(player, { title: "My racks", body: body + "\n\n§7Use a rack to see every slot and install or remove parts. Rack full or overloaded? Buy more parts:", items: [{ label: "§2Parts Shop", icon: "store", sub: "racks, CPUs, RAM, GPUs, PSUs, cooling" }] });
  if (rr === null) return null;
  if (rr === 0) return () => partsShop(player, ui, () => racks(player, ui, back));
  return back;
}

async function power(player, ui, back) {
  const kinds = new Set(["coal_generator", "solar_panel", "battery_bank", "wind_turbine", "hydro_turbine", "grid_connection"]);
  const list = mine(player.id, (n) => kinds.has(n.k));
  const lines = list.map(([k, n]) => {
    const name = NICE_NAME[KIND_BLOCK[n.k]] ?? n.k;
    let st = "";
    if (n.k === "coal_generator") st = live.burning.get(k) ? `§aburning§r, fuel ${Math.round(n.fuel ?? 0)}` : `§7idle§r, fuel ${Math.round(n.fuel ?? 0)}`;
    else if (n.k === "grid_connection") st = live.gridDraw.has(k) ? `§abuying ${fmtTE(live.gridDraw.get(k) ?? 0)} TE/t` : "§7idle";
    else if (n.k === "battery_bank") st = `${Math.round(n.stored ?? 0)} TE stored`;
    else if (n.k === "solar_panel") st = `${Math.round((live.solarNow.get(k) ?? 0) * 100)}% sun`;
    else st = `${fmtTE(live.greenNow.get(k) ?? 0)} TE/t`;
    return `${name}: ${st} @ ${where(player, k)}`;
  });
  const ent = enterpriseOf(player.id);
  const gridNote = !ent || ent.gen >= TYCOON.gridUnlockGen
    ? `§aElectricity Grid available:§r buy a Grid Connection in the Store, the Market or from the Gas Supplier. Power costs ${Math.round(TYCOON.gridPricePerTE * 24000 * 100) / 100} cr per TE/t per day.`
    : `§7The Electricity Grid unlocks at ${GEN_NAME[TYCOON.gridUnlockGen]}.`;
  const body = (lines.length ? lines.join("\n") : "No power sources registered to you yet (new ones are tracked when you place them).") + `\n\n${gridNote}`;
  await ui.list(player, { title: "Power", body, items: [] });
  return back;
}

async function ledger(player, ui, back) {
  const ent = enterpriseOf(player.id);
  if (!ent) return null;
  const y = ent.yesterday;
  const body = [
    y ? `Yesterday (day ${y.day}): +${fmtCr(y.income)} / -${fmtCr(y.expense)}, ${y.sales} sales` : "",
    `Today: +${fmtCr(ent.today.income)} / -${fmtCr(ent.today.expense)}, ${ent.today.sales} sales`,
    "",
    ...ent.ledger.slice(0, 18).map((e) => `${e.d > 0 ? "§a+" : e.d < 0 ? "§c" : "§7"}${e.d !== 0 ? fmtCr(e.d) : "•"}§r ${e.what} §8${e.t}`),
  ].filter((x) => x !== "").join("\n");
  await ui.list(player, { title: "Ledger", body, items: [] });
  return back;
}

async function leaderboard(player, ui, back) {
  const list = allEnterprises().sort((a, b) => totalCustomers(b) - totalCustomers(a));
  const closed = (db.entHist ?? []).slice(0, 8);
  const body = (list.length
    ? list.map((e, i) => `${i + 1}. §l${e.name}§r (${e.ownerName}) — ${Math.round(totalCustomers(e))} customers, ${GEN_NAME[e.gen]}${e.stage !== "running" ? " §7(setting up)" : ""}`).join("\n")
    : "No enterprises yet.") +
    (closed.length ? `\n\n§7Closed by the bank:\n${closed.map((e) => `§8${e.name} (${e.ownerName}), day ${e.founded}-${e.closed}: ${e.reason}`).join("\n")}` : "");
  await ui.list(player, { title: "Enterprises", body, items: [] });
  return back;
}

async function settings(player, ui, back) {
  const ent = enterpriseOf(player.id);
  if (!ent) return null;
  const r = await ui.list(player, { title: "Settings", body: `${ent.name}, founded on day ${ent.founded}.`, items: [
    { label: "Rename enterprise", icon: "settings" }, { label: "How the business works", icon: "guide" },
    { label: "Suggest features & help", icon: "mail" },
  ] });
  if (r === null) return null;
  if (r === -1) return back;
  if (r === 1) return () => howItWorks(player, ui, () => settings(player, ui, back));
  if (r === 2) return () => suggest(player, ui, () => settings(player, ui, back));
  if (ui === BRICK) {
    player.sendMessage("§7Rename your enterprise from the Telecom Craft Menu item.");
    return () => settings(player, ui, back);
  }
  const name = await ask(player, "Rename enterprise", "New name:", ent.name, ent.name);
  if (name !== undefined) {
    const bad = checkName(name, player.id);
    if (bad) player.sendMessage(`§c${bad}`);
    else renameEnterprise(ent, name);
  }
  return () => settings(player, ui, back);
}

// ---------------------------------------------------------------------------
// Bank, loans and credit score
// ---------------------------------------------------------------------------

async function bank(player, ui, back) {
  const ent = enterpriseOf(player.id);
  if (!ent) return null;
  const c = creditOf(player.id);
  const l = c.loan;
  const tier = loanTier(c.score);
  const body = [
    `§lCredit score: ${c.score}§r ${scoreBand(c.score)}§r`,
    `Bank: ${fmtCr(balance(player.id))}`,
    l
      ? `§eLoan: ${fmtCr(l.owed)} owed§r, ${fmtCr(Math.min(l.installment, l.owed))} a day (${l.left} day(s) left). Missed: ${l.missed}/${LOANS.missesToBankrupt}.`
      : tier ? `Loans offered: up to ${fmtCr(loanLimit(ent))} (${tier.name}, ${Math.round(tier.rate * 100)}% interest).` : `§cNo loans: the bank lends from a score of ${LOANS.tiers[LOANS.tiers.length - 1].minScore}.`,
    "",
    "§7Raise your score: pay all bills on time (+2/day), have profitable days (+1 to +3, more for bigger profits) and repay loans on time (+20). Unpaid bills and missed installments lower it.",
    `§7Miss ${LOANS.missesToBankrupt} installments and the bank closes your business for good and seizes your equipment, Credits and gear.`,
    "",
    ...c.hist.slice(0, 6).map((h) => `${h.d > 0 ? "§a+" : h.d < 0 ? "§c" : "§7"}${h.d || "•"}§r ${h.why} §8day ${h.day}`),
  ].join("\n");
  const items = [];
  if (!l) items.push({ label: "Take a loan", icon: "bank" });
  else items.push({ label: `Repay in full (${fmtCr(l.owed)})`, icon: "ok" });
  items.push({ label: "§cDeclare bankruptcy", icon: "close" });
  const r = await ui.list(player, { title: "TeleCraft Bank", body, items });
  if (r === null) return null;
  if (r === -1) return back;
  const self = () => bank(player, ui, back);
  const label = items[r]?.label ?? "";
  if (label.startsWith("Take")) return () => loanOffer(player, ui, self);
  if (label.startsWith("Repay")) {
    const err = repayLoan(ent, player);
    if (err) player.sendMessage(`§c[TeleCraft Bank] ${err}`);
    return self;
  }
  return () => bankruptcyConfirm(player, ui, self);
}

async function loanOffer(player, ui, back) {
  const ent = enterpriseOf(player.id);
  if (!ent) return null;
  const why = loanBlockReason(ent);
  if (why) {
    await ui.list(player, { title: "Loan", body: why, items: [] });
    return back;
  }
  const limit = loanLimit(ent);
  const amounts = [...new Set([LOANS.minAmount, Math.round(limit / 4 / 50) * 50, Math.round(limit / 2 / 50) * 50, limit])]
    .filter((a) => a >= LOANS.minAmount && a <= limit).sort((a, b) => a - b);
  const offers = [];
  for (const a of amounts) for (let t = 0; t < LOANS.terms.length; t++) offers.push({ a, t, q: loanQuote(ent, a, t) });
  const r = await ui.list(player, {
    title: "Take a loan",
    body: `You can borrow up to ${fmtCr(limit)} (based on your credit score and yesterday's income).\nThe first installment is due tomorrow. Interest is charged in full, even if you repay early.`,
    items: offers.map((o) => ({ label: `${fmtCr(o.a)} over ${o.q.days} days\nRepay ${fmtCr(o.q.total)} (${fmtCr(o.q.installment)}/day)`, icon: "bank" })),
  });
  if (r === null) return null;
  if (r === -1) return back;
  const o = offers[r];
  const err = takeLoan(ent, player, o.a, o.t);
  if (err) player.sendMessage(`§c[TeleCraft Bank] ${err}`);
  else {
    player.sendMessage(`§a[TeleCraft Bank] Loan approved: ${fmtCr(o.a)}. You repay ${fmtCr(o.q.installment)} a day for ${o.q.days} days. Keep enough Credits in the bank each morning!`);
    try { player.playSound("random.orb", { volume: 0.8 }); } catch {}
  }
  return back;
}

async function bankruptcyConfirm(player, ui, back) {
  const ent = enterpriseOf(player.id);
  if (!ent) return null;
  const body = [
    `§c§lDeclare ${ent.name} bankrupt?§r`,
    "",
    "This closes your enterprise for good. The bank seizes:",
    "• every block you own (towers, racks, generators, cables' machines...)",
    "• all your Credits",
    "• the Telecom Craft equipment in your inventory (you keep phones, SIM, laptop, headphones, the menu and the manual)",
    "",
    `Your credit score drops to ${CREDIT.afterBankruptcy}. You can found a new enterprise from tomorrow and start from scratch (no startup capital).`,
  ].join("\n");
  const r = await ui.list(player, { title: "Bankruptcy", body, items: [{ label: "No, keep my business", icon: "back" }, { label: "§cYes, I'm sure (type the name next)", icon: "close" }] });
  if (r === null) return null;
  if (r !== 1) return back;
  if (ui === BRICK) {
    player.sendMessage("§7To declare bankruptcy, use the Telecom Craft Menu item (you need to type your enterprise's name).");
    return back;
  }
  const typed = await ask(player, "Confirm bankruptcy", `Type "${ent.name}" to close it for good:`, ent.name);
  if (typed === undefined || typed.trim().toLowerCase() !== ent.name.toLowerCase()) {
    player.sendMessage("§7Bankruptcy cancelled.");
    return back;
  }
  declareBankruptcy(ent, player, "declared by the owner");
  return null;
}

// ---------------------------------------------------------------------------
// What's next, coming soon, suggestions
// ---------------------------------------------------------------------------

async function whatsNext(player, ui, back) {
  const body = [
    `§lTelecom Craft ${NEXT_UPDATE.version}: ${NEXT_UPDATE.name}§r`,
    `§dComing ${NEXT_UPDATE.date}. Stay tuned!§r`,
    "",
    ...NEXT_UPDATE.items.map((i) => `• ${i}`),
    "",
    "ChatGPT is already here on 5G, and it is heavy: it needs a whole data center of today's GPUs, CPUs and RAM. Claude and Grok will need the new Advanced Processors, DDR5 RAM and AI GPUs.",
    "",
    "§7Have an idea for the update? Pick \"Suggest features & help\".",
  ].join("\n");
  await ui.list(player, { title: `Coming ${NEXT_UPDATE.date}`, body, items: [] });
  return back;
}

async function comingSoon(player, ui, svc, back) {
  await ui.list(player, { title: svc.name, body: `§l${svc.name}§r §d(coming ${NEXT_UPDATE.date})§r\n\n${svc.desc}\n\nThis licence arrives with Telecom Craft ${NEXT_UPDATE.version} "${NEXT_UPDATE.name}". Stay tuned!`, items: [] });
  return back;
}

async function suggest(player, ui, back) {
  await ui.list(player, { title: "Suggest features", body: SUGGEST_TEXT, items: [] });
  try { player.sendMessage(`§6[Telecom Craft]§r Suggest features or get help: §bDiscord ${FEEDBACK.discord}§r (also on our CurseForge page) or §e${FEEDBACK.email}`); } catch {}
  return back;
}

// ---------------------------------------------------------------------------
// The menu and manual for new players (hotbar slots 1 and 2)
// ---------------------------------------------------------------------------

const MANUAL_ITEM = "tc:telecom_manual";

/** Puts `id` in hotbar `slot`: moves one the player already carries there, or gives a new one. */
function placeInSlot(inv, player, slot, id) {
  let from = -1;
  for (let i = 0; i < inv.size; i++) if (inv.getItem(i)?.typeId === id) { from = i; break; }
  if (from === slot) return;
  const item = from >= 0 ? inv.getItem(from) : new ItemStack(id, 1);
  if (from >= 0) inv.setItem(from, undefined);
  const old = inv.getItem(slot);
  inv.setItem(slot, item);
  if (old) {
    const rest = inv.addItem(old);
    if (rest) player.dimension.spawnItem(rest, player.location);
  }
}

/**
 * Once per player: the Telecom Craft Menu in the first hotbar slot and the Telecom Manual in the
 * second (players from older versions get theirs moved, and a manual if they have none).
 */
export function giveMenuOnce(player) {
  if (getPlayerJSON(player, "hotbarV2", false)) return;
  setPlayerJSON(player, "hotbarV2", true);
  setPlayerJSON(player, "menuGiven", true);
  try {
    const inv = /** @type {any} */ (player.getComponent("minecraft:inventory")).container;
    placeInSlot(inv, player, 0, MENU_ITEM);
    placeInSlot(inv, player, 1, MANUAL_ITEM);
    player.sendMessage("§6[Telecom Craft]§r The §eTelecom Craft Menu§r is in your first hotbar slot and the §aTelecom Manual§r in the second. Use the menu to start your telecom enterprise.");
  } catch (e) {
    console.warn(`[Telecom Craft] could not give the menu: ${e}`);
  }
}

export { MENU_ITEM, GameMode, system, markDirty };
