// Author: HumanlyInfinite
// Craftnet browser: the same sites render on a Desktop PC or Laptop (retro CRT browser skin,
// RP ui/tc_pc.json), on a Smartphone (touch skin, RP ui/tc_smart.json) and, in text-only
// WAP form, on a Brick or Flip Phone with 3G or better.
import { Sessions } from "../lib/session.js";
import { system } from "@minecraft/server";
import { icon, iconFor } from "../lib/icons.js";
import { ActionFormData, ModalFormData } from "@minecraft/server-ui";
import { PAGE_MB, PAGE_KB, NETWORK_NAME, LAPTOP } from "../config.js";
import { live, effectiveKbps, fmtKbps } from "../net/sim.js";
import { getNode } from "../net/registry.js";
import { showForm, screen } from "../phone/ui.js";
import { tierNow, genOf, phoneState, wifiAt } from "../phone/signal.js";
import { smartScreen } from "../phone/smart.js";
import { batteryOf, setBattery } from "../phone/profile.js";
import { award } from "../achievements.js";
import { planOf, dataLeft, useData, balance, fmtCr, fmtMb } from "./economy.js";
import { route, FREE_SITES } from "./sites.js";

// PC form layout (must match ui/tc_pc.json):
//   button 0 "tcnav:Back"   button 1 "tcnav:Home"
//   button 2 "tcurl:<address>" (click to type an address)
//   button 3 "tcsts:<status bar>"
//   buttons 4+ page links
const NAV = "tcnav:";
const URL_TAG = "tcurl:";
const STS = "tcsts:";

/**
 * @typedef {{label:string, url?:string, run?:(player:any, ctx:Ctx)=>Promise<string|undefined|void>}} Link
 * @typedef {{title:string, body?:string, links?:Link[]}} Page
 * @typedef {{device:"pc"|"phone"|"smart"|"laptop", pcKey?:string, conn:string, kbps:number, rack?:string, history:string[]}} Ctx
 */

const open = new Sessions();

export function normaliseUrl(raw) {
  let u = String(raw ?? "").trim().toLowerCase().replace(/\s+/g, "-");
  if (!u) return "craft://home";
  u = u.replace(/^https?:\/\//, "").replace(/^www\./, "");
  if (!u.startsWith("craft://")) u = "craft://" + u;
  return u.replace(/\/+$/, "") || "craft://home";
}

/**
 * What is this device connected through right now, how fast, and which rack serves it?
 * conn "" = offline.
 */
function connection(player, ctx) {
  ctx.kbps = 0;
  ctx.rack = undefined;
  if (ctx.device === "pc") {
    if (!ctx.pcKey || !getNode(ctx.pcKey)) return "";
    const link = live.pcLink.get(ctx.pcKey);
    if (!link?.online) return "";
    ctx.kbps = effectiveKbps(link.kbps, 1, link.rack);
    ctx.rack = link.rack;
    return link.type;
  }
  if (ctx.device === "laptop") {
    if (batteryOf(player, "laptop") <= 0) return "";
    const w = wifiAt(player.dimension.id, player.getHeadLocation());
    if (!w) return "";
    ctx.kbps = effectiveKbps(w.kbps, (live.wifiUsers.get(w.key) ?? 0) + 1, w.rack);
    ctx.rack = w.rack;
    return "wifi";
  }
  const st = phoneState.get(player.id);
  if (ctx.device === "smart") {
    if (st?.wifi) {
      ctx.kbps = st.wifi.kbps;
      ctx.rack = live.wifi.find((w) => w.key === st.wifi.key)?.rack;
      return "wifi";
    }
    if (tierNow(player) >= 2) { ctx.kbps = st?.kbps ?? 0; ctx.rack = st?.rack; return "mobile"; }
    return "";
  }
  if (tierNow(player) >= 2) { ctx.kbps = st?.kbps ?? 0; ctx.rack = st?.rack; return "wap"; }
  return "";
}

const CONN_NAME = { fiber: "Fiber", cable: "Cable", dsl: "DSL", wifi: "Wi-Fi" };

function connLabel(ctx, player) {
  if (!ctx.conn) return "Offline";
  if (ctx.conn === "wap") return `${NETWORK_NAME} ${genOf(player)} WAP ${fmtKbps(ctx.kbps)}`;
  if (ctx.conn === "mobile") return `${NETWORK_NAME} ${genOf(player)} ${fmtKbps(ctx.kbps)}`;
  return `${CONN_NAME[ctx.conn] ?? ctx.conn} ${fmtKbps(ctx.kbps)}`;
}

function statusBar(player, ctx) {
  const plan = planOf(player.id);
  const left = dataLeft(player.id);
  const bat = ctx.device === "laptop" ? `  |  Battery ${Math.round(batteryOf(player, "laptop"))}%` : "";
  return `${connLabel(ctx, player)}  |  ${plan.name}: ${fmtMb(left)} left  |  ${fmtCr(balance(player.id))}${bat}`;
}

/** Slow links take a moment to load a page (up to PAGE_KB.maxDelay seconds). */
async function pageDelay(player, ctx, url) {
  if (!ctx.kbps) return;
  const secs = Math.min(PAGE_KB.maxDelay, (PAGE_KB.size * 8) / ctx.kbps);
  if (secs < 0.3) return;
  try { player.onScreenDisplay.setActionBar(`§7Loading ${url.replace("craft://", "")}... §8(${fmtKbps(ctx.kbps)})`); } catch {}
  await new Promise((r) => system.runTimeout(() => r(undefined), Math.round(secs * 20)));
}

function offlinePage(player, ctx) {
  if (ctx.device === "laptop") {
    const dead = batteryOf(player, "laptop") <= 0;
    return {
      title: dead ? "Battery empty" : "No Wi-Fi",
      body: dead
        ? "The laptop's battery is empty. Charge it on a powered Charging Dock (use it on the dock, or stand next to one)."
        : "The laptop only connects over Wi-Fi.\n\nStand within 24 blocks of a powered Wi-Fi Router that has an Ethernet cable to an online Router.",
      links: [{ label: "Try again", url: "" }],
    };
  }
  if (ctx.device === "smart") {
    return {
      title: "No connection",
      body: "No Wi-Fi and no mobile data.\n\nGet in range of a Wi-Fi Router, or near a 3G, 4G or 5G tower. Check that your SIM is active.",
      links: [{ label: "Try again", url: "" }],
    };
  }
  if (ctx.device === "pc") {
    const why = ctx.pcKey ? live.pcLink.get(ctx.pcKey)?.why : "";
    return {
      title: "No connection",
      body: `This computer is not connected to Craftnet.\n\n${why || "Check the power and the line."}\n\nFiber: PC next to an ONT, ONT on fiber to an OLT, OLT next to an online Server Rack.\nDSL: PC next to (or on Copper Line to) a Modem that touches an online Server Rack.`,
      links: [{ label: "Try again", url: "" }],
    };
  }
  return {
    title: "No data",
    body: "Craftnet on the Brick Phone needs 3G or better.\n\nGet near a Tier II Relay, Tier III Prism or Tier IV Spire tower.",
    links: [],
  };
}

function cappedPage(player) {
  const plan = planOf(player.id);
  return {
    title: "Data limit reached",
    body: `You have used all ${fmtMb(plan.mbPerDay)} of today's ${plan.name} plan.\n\nThe data resets at the start of the next in-game day, or you can upgrade now. The ISP, Bank and Wiki pages are always free.`,
    links: [{ label: "Upgrade my plan (ISP)", url: "craft://isp" }],
  };
}

/** Loads a page: checks the connection and the data plan, then asks the router. */
async function load(player, ctx, url, charge) {
  ctx.conn = connection(player, ctx);
  if (!ctx.conn) return offlinePage(player, ctx);
  const site = url.slice("craft://".length).split(/[/?]/)[0];
  if (charge && !FREE_SITES.has(site)) {
    if (!useData(player.id, PAGE_MB[ctx.conn] ?? 1)) return cappedPage(player);
  }
  if (charge) {
    await pageDelay(player, ctx, url);
    if (ctx.device === "laptop") setBattery(player, "laptop", batteryOf(player, "laptop") - LAPTOP.drainPerPage);
  }
  award(player, "first_page");
  try {
    return await route(player, ctx, url);
  } catch (e) {
    console.warn(`[Telecom Craft] Craftnet page ${url} failed: ${e}`);
    return { title: "Error 500", body: `The server had a problem loading ${url}.\n\n${String(e).slice(0, 120)}`, links: [] };
  }
}

// ---------------------------------------------------------------------------
// Renderers
// ---------------------------------------------------------------------------

async function renderPc(player, ctx, url, page) {
  const form = new ActionFormData().title(`TCP:${page.title}`).body(page.body ?? "");
  form.button(NAV + "Back", icon("back"));
  form.button(NAV + "Home", icon("home"));
  form.button(URL_TAG + url);
  form.button(STS + statusBar(player, ctx));
  const links = page.links ?? [];
  for (const l of links) {
    const label = l.label.replace(/§./g, "");
    const ic = l.icon ? icon(l.icon) : iconFor(label) ?? (l.url ? iconFor(l.url.replace("craft://", "")) : undefined) ?? icon("web");
    form.button(label, ic);
  }
  const res = await showForm(player, form);
  if (!res || res.canceled || res.selection === undefined) return { type: "close" };
  if (res.selection === 0) return { type: "back" };
  if (res.selection === 1) return { type: "home" };
  if (res.selection === 2) return { type: "address" };
  if (res.selection === 3) return { type: "reload" };
  return { type: "link", link: links[res.selection - 4] };
}

async function renderPhone(player, ctx, url, page) {
  const links = page.links ?? [];
  const r = await screen(player, {
    title: page.title.slice(0, 18),
    body: `${url.replace("craft://", "")}\n${page.body ?? ""}`,
    green: "Home", red: "Back",
    items: links.map((l) => l.label),
  });
  if (r.type === "close") return { type: "close" };
  if (r.type === "red") return { type: "back" };
  if (r.type === "green") return { type: "home" };
  if (r.type === "item") return { type: "link", link: links[r.index] };
  return { type: "reload" };
}

async function renderSmart(player, ctx, url, page) {
  const links = page.links ?? [];
  const r = await smartScreen(player, {
    title: page.title.slice(0, 32),
    body: page.body ?? "",
    items: [`Address: ${url}`, ...links.map((l) => l.label)],
  });
  if (r.type === "close") return { type: "close" };
  if (r.type === "back") return { type: "back" };
  if (r.type === "home") return { type: "home" };
  if (r.index < 0) return { type: "reload" };
  if (r.index === 0) return { type: "address" };
  return { type: "link", link: links[r.index - 1] };
}

async function askAddress(player, current) {
  const form = new ModalFormData().title("Go to address").textField("Craftnet address", "craft://market", { defaultValue: current });
  const res = await showForm(player, form);
  if (!res || res.canceled || !res.formValues) return undefined;
  return normaliseUrl(String(res.formValues[0] ?? ""));
}

// ---------------------------------------------------------------------------
// Browser loop
// ---------------------------------------------------------------------------

/**
 * @param {import("@minecraft/server").Player} player
 * @param {{device:"pc"|"phone"|"smart"|"laptop", pcKey?:string, start?:string}} opts
 */
export async function openBrowser(player, opts) {
  const tok = open.begin(player);
  if (!tok) return;
  /** @type {Ctx} */
  const ctx = { device: opts.device, pcKey: opts.pcKey, conn: "", kbps: 0, history: [] };
  let url = normaliseUrl(opts.start ?? "craft://home");
  try {
    if (ctx.device === "pc") {
      try { player.playSound(live.pcLink.get(ctx.pcKey ?? "")?.type === "dsl" ? "tc.dialup" : "tc.pc_boot", { volume: 0.8 }); } catch {}
    } else if (ctx.device === "laptop") {
      try { player.playSound("tc.pc_boot", { volume: 0.6, pitch: 1.2 }); } catch {}
    }
    let charge = true;
    for (let i = 0; i < 400 && player.isValid; i++) {
      const page = await load(player, ctx, url, charge);
      charge = false; // re-showing the same page (after an action) is free
      const render = ctx.device === "pc" || ctx.device === "laptop" ? renderPc : ctx.device === "smart" ? renderSmart : renderPhone;
      const act = await render(player, ctx, url, page);
      if (!open.current(player, tok)) return; // a newer session took over
      if (act.type === "close") break;
      if (act.type === "back") {
        if (!ctx.history.length) {
          if (ctx.device === "phone" || ctx.device === "smart") break;
          continue;
        }
        url = /** @type {string} */ (ctx.history.pop());
        charge = true;
        continue;
      }
      if (act.type === "home") { if (url !== "craft://home") { ctx.history.push(url); charge = true; } url = "craft://home"; continue; }
      if (act.type === "address") {
        const to = await askAddress(player, url);
        if (to && to !== url) { ctx.history.push(url); url = to; charge = true; }
        continue;
      }
      if (act.type === "reload" || !act.link) continue;
      const link = act.link;
      let to = link.url;
      if (link.run) {
        const r = await link.run(player, ctx);
        to = typeof r === "string" ? r : undefined;
      }
      if (to === "" || to === undefined) continue; // stay (reload)
      to = normaliseUrl(to);
      if (to !== url) { ctx.history.push(url); if (ctx.history.length > 30) ctx.history.shift(); url = to; charge = true; }
    }
  } catch (e) {
    console.warn(`[Telecom Craft] browser error: ${e}`);
    try { player.sendMessage(`§c[Craftnet] Something went wrong: ${String(e).slice(0, 120)}`); } catch {}
  } finally {
    open.end(player, tok);
  }
}

/** Opens Craftnet on a Desktop PC (called when the PC block is used). */
export function openPcBrowser(player, pcKey) {
  system.run(() => openBrowser(player, { device: "pc", pcKey }));
}
