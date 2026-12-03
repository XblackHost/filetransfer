// Author: HumanlyInfinite
// Craftnet browser: the same sites render on a Desktop PC (retro CRT browser skin,
// RP ui/tc_pc.json) and, in text-only WAP form, on a Brick Phone with 3G or better.
import { system } from "@minecraft/server";
import { ActionFormData, ModalFormData } from "@minecraft/server-ui";
import { PAGE_MB, NETWORK_NAME } from "../config.js";
import { live } from "../net/sim.js";
import { getNode } from "../net/registry.js";
import { showForm, screen } from "../phone/ui.js";
import { tierNow, genOf } from "../phone/signal.js";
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
 * @typedef {{device:"pc"|"phone", pcKey?:string, conn:string, history:string[]}} Ctx
 */

const open = new Set();

export function normaliseUrl(raw) {
  let u = String(raw ?? "").trim().toLowerCase().replace(/\s+/g, "-");
  if (!u) return "craft://home";
  u = u.replace(/^https?:\/\//, "").replace(/^www\./, "");
  if (!u.startsWith("craft://")) u = "craft://" + u;
  return u.replace(/\/+$/, "") || "craft://home";
}

/** What is this device connected through right now? "" = offline. */
function connection(player, ctx) {
  if (ctx.device === "pc") {
    if (!ctx.pcKey || !getNode(ctx.pcKey)) return "";
    const link = live.pcLink.get(ctx.pcKey);
    return link?.online ? link.type : "";
  }
  return tierNow(player) >= 2 ? "wap" : "";
}

function connLabel(conn, player) {
  if (conn === "fiber") return "Fiber 1 Gbps";
  if (conn === "dsl") return "DSL 2 Mbps";
  if (conn === "wap") return `${NETWORK_NAME} ${genOf(player)} WAP`;
  return "Offline";
}

function statusBar(player, ctx) {
  const plan = planOf(player.id);
  const left = dataLeft(player.id);
  return `${connLabel(ctx.conn, player)}  |  ${plan.name}: ${fmtMb(left)} left  |  ${fmtCr(balance(player.id))}`;
}

function offlinePage(player, ctx) {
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
  form.button(NAV + "Back");
  form.button(NAV + "Home");
  form.button(URL_TAG + url);
  form.button(STS + statusBar(player, ctx));
  const links = page.links ?? [];
  for (const l of links) form.button(l.label.replace(/§./g, ""));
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
 * @param {{device:"pc"|"phone", pcKey?:string, start?:string}} opts
 */
export async function openBrowser(player, opts) {
  if (open.has(player.id)) return;
  open.add(player.id);
  /** @type {Ctx} */
  const ctx = { device: opts.device, pcKey: opts.pcKey, conn: "", history: [] };
  let url = normaliseUrl(opts.start ?? "craft://home");
  try {
    if (ctx.device === "pc") {
      try { player.playSound(live.pcLink.get(ctx.pcKey ?? "")?.type === "dsl" ? "tc.dialup" : "tc.pc_boot", { volume: 0.8 }); } catch {}
    }
    let charge = true;
    for (let i = 0; i < 400 && player.isValid; i++) {
      const page = await load(player, ctx, url, charge);
      charge = false; // re-showing the same page (after an action) is free
      const render = ctx.device === "pc" ? renderPc : renderPhone;
      const act = await render(player, ctx, url, page);
      if (act.type === "close") break;
      if (act.type === "back") {
        if (!ctx.history.length) {
          if (ctx.device === "phone") break;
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
    open.delete(player.id);
  }
}

/** Opens Craftnet on a Desktop PC (called when the PC block is used). */
export function openPcBrowser(player, pcKey) {
  system.run(() => openBrowser(player, { device: "pc", pcKey }));
}
