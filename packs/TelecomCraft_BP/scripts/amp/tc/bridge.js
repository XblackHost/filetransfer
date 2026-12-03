// Author: HumanlyInfinite
// Bridge between the imported phone OS (scripts/amp) and Telecom Craft:
// network state, battery, plan data, texts, and the "online app" gate
// (no connection = no launch; slow connection = slow load, failed launches and random crashes).
import { system } from "@minecraft/server";
import { uiManager } from "@minecraft/server-ui";
import { NETWORK_NAME, SMART_APPS, SMART_NET } from "../../config.js";
import { live, fmtKbps } from "../../net/sim.js";
import { phoneState } from "../../phone/signal.js";
import { batteryOf, directory, lineActive } from "../../phone/profile.js";
import { sendSms } from "../../phone/sms.js";
import { useData, dataLeft, fmtMb } from "../../craftnet/economy.js";

/**
 * Current smartphone connection.
 * @returns {{type:"wifi"|"mobile"|"", kbps:number, label:string}}
 */
export function connection(player) {
  const st = phoneState.get(player.id);
  if (st?.wifi) return { type: "wifi", kbps: st.wifi.kbps, label: `Wi-Fi ${fmtKbps(st.wifi.kbps)}` };
  if (st && st.tier >= 2 && lineActive(player, "smart")) return { type: "mobile", kbps: st.kbps ?? 0, label: `${NETWORK_NAME} ${st.gen} ${fmtKbps(st.kbps ?? 0)}` };
  return { type: "", kbps: 0, label: st?.bars ? `${NETWORK_NAME} ${st.gen} (no data)` : "No service" };
}

/** Short status bar text (signal, data, battery). */
export function statusText(player) {
  const st = phoneState.get(player.id);
  const bat = Math.round(batteryOf(player, "smart"));
  const col = bat > 50 ? "§a" : bat > 20 ? "§e" : "§c";
  const net = st?.wifi ? `§bWi-Fi` : st?.bars ? `§f${st.gen} ${"|".repeat(st.bars)}` : "§cNo service";
  return `${net} §8| ${col}${bat}%`;
}

export function smartBattery(player) {
  return batteryOf(player, "smart");
}

/** Sends a TC text message to a player by name (used by Maps location sharing). */
export function textPlayerByName(player, name, text) {
  const e = directory().find((p) => p.name.toLowerCase() === String(name).toLowerCase());
  if (!e) return { ok: false, reason: `${name} has no phone number.` };
  return sendSms(player, e.number, text);
}

// ---- online app gate ----------------------------------------------------------

const session = new Map(); // player.id -> launch counter
const wait = (ticks) => new Promise((r) => system.runTimeout(() => r(undefined), Math.max(1, ticks)));

/**
 * The odds an app works on this connection.
 * @param {{kbps:number}} app @param {number} kbps
 */
export function appOdds(app, kbps) {
  if (!app.kbps) return { fail: 0, crash: 0 };
  const short = Math.max(0, 1 - kbps / app.kbps);
  return { fail: Math.min(SMART_NET.maxFail, short * SMART_NET.failScale), crash: Math.min(SMART_NET.maxCrash, short * SMART_NET.crashScale) };
}

/**
 * Launches an online app through the network.
 * @param {import("@minecraft/server").Player} player
 * @param {string} appId key of SMART_APPS
 * @param {(p:any)=>void} back where to go when the app exits or cannot start
 * @param {(p:any, back:(p:any)=>void)=>any} open the app's opener
 * @param {(p:any, title:string, body:string, back:(p:any)=>void)=>void} errorScreen
 */
export async function launchOnline(player, appId, back, open, errorScreen) {
  const app = SMART_APPS[appId] ?? { name: appId, kbps: 64, kb: 20, mb: 0.2 };
  const id = (session.get(player.id) ?? 0) + 1;
  session.set(player.id, id);
  const exit = (p) => { if (session.get(p.id) === id) session.set(p.id, id + 1); back(p); };

  const conn = connection(player);
  if (!conn.type) {
    try { player.playSound("tc.no_service", { volume: 0.6 }); } catch {}
    return errorScreen(player, "No internet", `${app.name} needs the internet.\n\nConnect to a Wi-Fi Router (within 24 blocks of a powered router with a line to an online rack), or get near a 3G, 4G or 5G tower with an active SIM.\n\nNow: ${conn.label}`, back);
  }
  if (app.mb && !useData(player.id, app.mb)) {
    return errorScreen(player, "Data used up", `You used today's data allowance.\n${fmtMb(Math.max(0, dataLeft(player.id)))} left.\n\nChange plan on craft://isp, or wait for tomorrow.`, back);
  }
  if (!app.kbps) return open(player, back);

  const odds = appOdds(app, conn.kbps);
  const secs = Math.min(SMART_NET.maxDelay, conn.kbps > 0 ? (app.kb * 8) / conn.kbps : SMART_NET.maxDelay);
  if (secs >= 0.3) {
    try { player.onScreenDisplay.setActionBar(`§7Loading ${app.name}... §8(${conn.label})`); } catch {}
    await wait(Math.round(secs * 20));
    if (!player.isValid || session.get(player.id) !== id) return;
  }
  // the connection can drop while loading
  if (!connection(player).type) {
    return errorScreen(player, "Connection lost", `${app.name} lost the connection while loading.`, back);
  }
  if (Math.random() < odds.fail) {
    try { player.playSound("note.bass", { volume: 0.6, pitch: 0.8 }); } catch {}
    const why = odds.fail > 0.35 ? `${app.name} isn't responding.` : `${app.name} couldn't load. Check your connection.`;
    return errorScreen(player, "Couldn't load", `${why}\n\nSpeed: ${fmtKbps(conn.kbps)} (${app.name} runs best above ${fmtKbps(app.kbps)}).\nTowers on air: ${live.towers.length}.`, back);
  }
  if (Math.random() < odds.crash) {
    const t = SMART_NET.crashMinSec + Math.random() * (SMART_NET.crashMaxSec - SMART_NET.crashMinSec);
    system.runTimeout(() => {
      if (!player.isValid || session.get(player.id) !== id) return;
      session.set(player.id, id + 1);
      try { uiManager.closeAllForms(player); } catch {}
      if (appId === "music") { try { player.runCommand("stopsound @s"); } catch {} }
      try { player.playSound("note.bass", { volume: 0.7, pitch: 0.6 }); } catch {}
      try { player.onScreenDisplay.setActionBar(`§c${app.name} has stopped (slow connection)`); } catch {}
    }, Math.round(t * 20));
  }
  return open(player, exit);
}
