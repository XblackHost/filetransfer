// Author: HumanlyInfinite
// Smartphone OS. Uses its own touch-screen skin (RP ui/tc_smart.json), picked by the "TCS:" title.
// Form layout (must match tc_smart.json):
//   button 0 "tcnav:Back"   button 1 "tcnav:Home"   button 2 "tcsts:<status bar>"
//   buttons 3+ list rows (apps, messages, contacts...)
import { Sessions } from "../lib/session.js";
import { system } from "@minecraft/server";
import { ActionFormData, ModalFormData } from "@minecraft/server-ui";
import { NETWORK_NAME, PHONE, VERSION, CODENAME } from "../config.js";
import { clockText, dayNumber, fmtDuration, cleanText } from "../lib/util.js";
import { live, fmtKbps } from "../net/sim.js";
import { GUIDE_PAGES } from "../guide.js";
import { showForm } from "./ui.js";
import { phoneState } from "./signal.js";
import {
  ensureNumber, getProfile, saveProfile, directory, onlinePlayer, normaliseNumber, nameForNumber, RINGTONES,
  batteryOf, lineActive,
} from "./profile.js";
import { inbox, sent, saveInbox, unreadCount, sendSms } from "./sms.js";
import { getCall, peerOf, startCall, answer, decline, hangup, say, callLog } from "./calls.js";
import { award } from "../achievements.js";
import { createPhoneForm } from "../amp/core/ui_manager.js";
import { iconFor } from "../lib/icons.js";


/** Status bar text: clock, network, Wi-Fi and battery. */
export function smartStatus(player) {
  const st = phoneState.get(player.id);
  const bat = Math.round(batteryOf(player, "smart"));
  const net = st?.wifi ? `Wi-Fi ${fmtKbps(st.wifi.kbps)}` : st?.bars ? `${NETWORK_NAME} ${st.gen} ${"|".repeat(st.bars)}` : "No service";
  return `${clockText()}     ${net}     ${bat}%`;
}

/**
 * One Smartphone screen, drawn in the phone OS skin (RP ui/amp, "AMP_<theme>_" titles):
 * button 0 is the round bezel key (Back), list rows follow.
 * @param {any} player
 * @param {{title:string, body?:string, items?:string[], icons?:(string|undefined)[]}} s
 * @returns {Promise<{type:"close"}|{type:"back"}|{type:"home"}|{type:"item", index:number}>}
 */
export async function smartScreen(player, s) {
  const form = createPhoneForm(player, String(s.title).replace(/§./g, "").slice(0, 28), s.body ?? "");
  (s.items ?? []).forEach((it, i) => {
    const label = String(it).replace(/§./g, "");
    const ic = s.icons?.[i] ?? iconFor(label);
    if (ic) form.button(label, ic); else form.button(label);
  });
  const res = await showForm(player, form);
  if (!res || res.canceled || res.selection === undefined) return { type: "close" };
  if (res.selection === 0) return { type: "back" };
  return { type: "item", index: res.selection - 1 };
}

/** Hooks set by main.js (avoids an import cycle with the browser). */
let browse = async (player, start) => {};
export function setSmartBrowser(fn) { browse = fn; }

const open = new Sessions();

/** @param {import("@minecraft/server").Player} player */
export async function openSmart(player) {
  const tok = open.begin(player);
  if (!tok) return;
  try {
    ensureNumber(player);
    award(player, "smartphone_user");
    let next = () => entry(player);
    for (let i = 0; i < 300 && next && player.isValid; i++) {
      next = await next();
      if (!open.current(player, tok)) return; // a newer session took over
    }
  } catch (e) {
    console.warn(`[Telecom Craft] smartphone error: ${e}`);
    try { player.sendMessage(`§c[Smartphone] Something went wrong: ${String(e).slice(0, 120)}`); } catch {}
  } finally {
    open.end(player, tok);
  }
}

function entry(player) {
  if (batteryOf(player, "smart") <= 0) return info(player, "Battery empty", "The phone is off.\n\nPut it on a powered Charging Dock (use it on the dock or stand next to it).", null);
  const call = getCall(player);
  if (call) {
    if (call.status === "ringing") return call.bId === player.id ? incoming(player) : ringingOut(player);
    return inCall(player);
  }
  return home(player);
}

/** A page with text and an OK row. next = null closes the phone. */
function info(player, title, body, next) {
  return async () => {
    const r = await smartScreen(player, { title, body, items: ["OK"] });
    if (r.type === "close") return null;
    if (r.type === "home") return () => home(player);
    return next;
  };
}

// ---------------------------------------------------------------------------

/** The phone OS home screen (set by amp/tc/apps.js). When set, "home" leaves this module for it. */
let osHome = null;
export function setSmartHome(fn) { osHome = fn; }

const APPS = {
  phone: (p) => phoneApp(p), messages: (p) => messages(p), contacts: (p) => contacts(p),
  settings: (p) => settings(p), guide: (p) => guide(p, -1), dial: (p) => dial(p),
};

/**
 * Opens one Telecom Craft app (phone, messages, contacts, settings, guide) inside the phone OS.
 * Incoming / active calls take over first.
 * @param {import("@minecraft/server").Player} player @param {keyof APPS} app
 */
export async function openSmartApp(player, app) {
  const tok = open.begin(player);
  if (!tok) return;
  try {
    ensureNumber(player);
    const call = getCall(player);
    let next = call ? () => entry(player) : () => APPS[app](player);
    for (let i = 0; i < 300 && next && player.isValid; i++) {
      next = await next();
      if (!open.current(player, tok)) return; // a newer session took over
    }
  } catch (e) {
    console.warn(`[Telecom Craft] smartphone error: ${e}`);
    try { player.sendMessage(`§c[Smartphone] Something went wrong: ${String(e).slice(0, 120)}`); } catch {}
  } finally {
    open.end(player, tok);
  }
}

async function home(player) {
  if (osHome) {
    const go = osHome;
    system.run(() => go(player));
    return null;
  }
  const prof = getProfile(player);
  const st = phoneState.get(player.id);
  const unread = unreadCount(player);
  const missed = prof.missed ?? 0;
  const mailUnread = 0;
  const lines = [`${clockText()}  •  Day ${dayNumber()}`];
  if (!lineActive(player, "smart")) lines.push("No SIM: use a SIM Card to activate calls and texts.");
  else lines.push(st?.bars ? `${NETWORK_NAME} ${st.gen} • ${prof.number}` : `No service • ${prof.number}`);
  if (st?.wifi) lines.push(`Wi-Fi connected (${st.wifi.type}, ${fmtKbps(st.wifi.kbps)})`);
  if (unread) lines.push(`${unread} new message${unread > 1 ? "s" : ""}`);
  if (missed) lines.push(`${missed} missed call${missed > 1 ? "s" : ""}`);
  const apps = [
    ["Phone" + (missed ? ` (${missed})` : ""), () => phoneApp(player)],
    ["Messages" + (unread ? ` (${unread})` : ""), () => messages(player)],
    ["Contacts", () => contacts(player)],
    ["Browser", () => web(player, "craft://home")],
    ["Maps", () => web(player, "craft://maps")],
    ["Chat", () => web(player, "craft://chat")],
    ["Mail" + (mailUnread ? ` (${mailUnread})` : ""), () => web(player, "craft://mail")],
    ["Market", () => web(player, "craft://market")],
    ["Settings", () => settings(player)],
    ["Guide", () => guide(player, -1)],
  ];
  const r = await smartScreen(player, { title: "Home", body: lines.join("\n"), items: apps.map((a) => a[0]) });
  if (r.type === "close" || r.type === "back") return null;
  if (r.type === "home" || r.index < 0) return () => home(player);
  return apps[r.index]?.[1] ?? (() => home(player));
}

async function web(player, start) {
  await browse(player, start);
  return () => home(player);
}

// ---- phone -----------------------------------------------------------------

async function phoneApp(player) {
  const prof = getProfile(player);
  if (prof.missed) { prof.missed = 0; saveProfile(player, prof); }
  const log = callLog(player);
  const tag = { in: "In", out: "Out", missed: "Missed" };
  const r = await smartScreen(player, {
    title: "Phone", body: `Your number: ${prof.number}`,
    items: ["Dial a number", ...log.map((c) => `${tag[c.dir] ?? ""}: ${c.name}${c.dur ? ` (${fmtDuration(c.dur)})` : ""}`)],
  });
  if (r.type === "close") return null;
  if (r.type === "back" || r.type === "home") return () => home(player);
  if (r.index < 0) return () => phoneApp(player);
  if (r.index === 0) return () => dial(player);
  const c = log[r.index - 1];
  return c ? () => contact(player, c.number, () => phoneApp(player)) : () => phoneApp(player);
}

async function dial(player) {
  const res = await showForm(player, new ModalFormData().title("Dial").textField("Number (7 digits, or the last 4)", "555-1234"));
  if (!res || res.canceled) return () => phoneApp(player);
  const num = normaliseNumber(String(res.formValues?.[0] ?? ""));
  if (!num) return info(player, "Dial", "Enter a 7 digit number (or the last 4 digits).", () => phoneApp(player));
  return () => placeCall(player, num);
}

async function placeCall(player, number) {
  const res = startCall(player, number);
  if (!res.ok) {
    try { player.playSound("tc.no_service", { volume: 0.7 }); } catch {}
    return info(player, "Call failed", res.reason ?? "", () => home(player));
  }
  return () => ringingOut(player);
}

async function ringingOut(player) {
  const call = getCall(player);
  if (!call) return () => home(player);
  if (call.status === "connected") return () => inCall(player);
  const peer = peerOf(call, player);
  const r = await smartScreen(player, { title: "Calling", body: `${peer.name}\n${peer.number}\n\nRinging...`, items: ["Refresh", "End call"] });
  if (r.type === "close") return null;
  if (r.type === "back" || (r.type === "item" && r.index === 1)) { hangup(player); return () => home(player); }
  return () => entry(player);
}

async function incoming(player) {
  const call = getCall(player);
  if (!call || call.status !== "ringing") return () => entry(player);
  const peer = peerOf(call, player);
  const r = await smartScreen(player, { title: "Incoming call", body: `${peer.name}\n${peer.number}\n\nis calling you...`, items: ["Answer", "Decline"] });
  if (r.type === "close") return null;
  if (r.type === "item" && r.index === 0) {
    if (answer(player)) return () => inCall(player);
    return info(player, "Call", "The caller hung up.", () => home(player));
  }
  if (r.type === "item" && r.index < 0) return () => incoming(player);
  decline(player);
  return () => home(player);
}

async function inCall(player) {
  const call = getCall(player);
  if (!call) return info(player, "Call ended", "The call has ended.", () => home(player));
  const peer = peerOf(call, player);
  const talk = Math.floor((system.currentTick - call.connectTick) / 20);
  const st = phoneState.get(player.id);
  const r = await smartScreen(player, {
    title: "In call",
    body: `${peer.name}\n${peer.number}\n${fmtDuration(talk)}  •  ${st?.gen ?? ""} ${st?.bars ?? 0}/5`,
    items: ["Talk", "Refresh", "End call"],
  });
  if (r.type === "close") return null;
  if (r.type === "item" && r.index === 2) { hangup(player); return () => home(player); }
  if (r.type === "item" && r.index === 0) {
    const res = await showForm(player, new ModalFormData().title(`Talk to ${peer.name}`).textField("What do you say?", "Hello?"));
    const text = res && !res.canceled ? String(res.formValues?.[0] ?? "") : "";
    if (text) say(player, text);
  }
  if (r.type === "home") return () => home(player);
  return () => inCall(player);
}

// ---- messages ----------------------------------------------------------------

async function messages(player) {
  const box = inbox(player);
  const r = await smartScreen(player, {
    title: "Messages", body: `${box.length} message(s), ${sent(player).length} sent`,
    items: ["New message", ...box.map((m) => `${m.read ? "" : "• "}${m.fromName}: ${m.text.slice(0, 28)}${m.text.length > 28 ? "…" : ""}`)],
  });
  if (r.type === "close") return null;
  if (r.type === "back" || r.type === "home") return () => home(player);
  if (r.index < 0) return () => messages(player);
  if (r.index === 0) return () => pickRecipient(player);
  return () => readMessage(player, r.index - 1);
}

async function readMessage(player, index) {
  const box = inbox(player);
  const m = box[index];
  if (!m) return () => messages(player);
  if (!m.read) { m.read = true; saveInbox(player, box); }
  const r = await smartScreen(player, { title: m.fromName, body: `${m.from} • Day ${m.day} ${m.time}\n\n${m.text}`, items: ["Reply", "Call back", "Delete"] });
  if (r.type === "close") return null;
  if (r.type === "back") return () => messages(player);
  if (r.type === "home") return () => home(player);
  if (r.index === 0) return () => compose(player, m.from);
  if (r.index === 1) return () => placeCall(player, m.from);
  if (r.index === 2) { box.splice(index, 1); saveInbox(player, box); }
  return () => messages(player);
}

async function pickRecipient(player) {
  const me = getProfile(player).number;
  const people = directory().filter((p) => p.number !== me).sort((a, b) => a.name.localeCompare(b.name));
  const r = await smartScreen(player, { title: "New message", body: "Send to:", items: ["Type a number", ...people.map((p) => `${p.name} (${p.number})`)] });
  if (r.type === "close") return null;
  if (r.type === "back" || r.type === "home") return () => messages(player);
  if (r.index <= 0) {
    const res = await showForm(player, new ModalFormData().title("Send to").textField("Number", "555-1234"));
    const num = res && !res.canceled ? normaliseNumber(String(res.formValues?.[0] ?? "")) : "";
    return num ? () => compose(player, num) : () => messages(player);
  }
  const p = people[r.index - 1];
  return p ? () => compose(player, p.number) : () => messages(player);
}

async function compose(player, number) {
  const name = nameForNumber(number);
  const res = await showForm(player, new ModalFormData().title(`Text ${name}`).textField(`To: ${name} (${number})\nUp to ${PHONE.smsMaxLength} characters.`, "Type your message"));
  if (!res || res.canceled) return () => messages(player);
  const out = sendSms(player, number, cleanText(String(res.formValues?.[0] ?? "")));
  if (!out.ok) return info(player, "Not sent", out.reason ?? "", () => messages(player));
  try { player.playSound("tc.connect", { volume: 0.6, pitch: 1.3 }); } catch {}
  return info(player, "Sent", out.status === "delivered" ? `Delivered to ${name}.` : `${name} has no signal. The network will deliver it when they do.`, () => messages(player));
}

// ---- contacts -------------------------------------------------------------------

async function contacts(player) {
  const me = getProfile(player).number;
  const people = directory().filter((p) => p.number !== me)
    .map((p) => ({ ...p, online: !!onlinePlayer(p.id) }))
    .sort((a, b) => Number(b.online) - Number(a.online) || a.name.localeCompare(b.name));
  const r = await smartScreen(player, {
    title: "Contacts", body: people.length ? `${people.length} contact(s)` : "Nobody else has a phone yet.",
    items: people.map((p) => `${p.online ? "● " : "○ "}${p.name}  ${p.number}`),
  });
  if (r.type === "close") return null;
  if (r.type === "back" || r.type === "home") return () => home(player);
  const p = people[r.index];
  return p ? () => contact(player, p.number, () => contacts(player)) : () => contacts(player);
}

async function contact(player, number, back) {
  const name = nameForNumber(number);
  const e = directory().find((p) => p.number === number);
  const r = await smartScreen(player, { title: name, body: `${number}\n${e && onlinePlayer(e.id) ? "Online" : "Offline"}`, items: ["Call", "Send text"] });
  if (r.type === "close") return null;
  if (r.type === "back") return back;
  if (r.type === "home") return () => home(player);
  if (r.index === 0) return () => placeCall(player, number);
  if (r.index === 1) return () => compose(player, number);
  return () => contact(player, number, back);
}

// ---- settings & guide -----------------------------------------------------------

async function settings(player) {
  const prof = getProfile(player);
  const tone = RINGTONES.find((t) => t.id === prof.ringtone) ?? RINGTONES[0];
  const st = phoneState.get(player.id);
  const r = await smartScreen(player, {
    title: "Settings",
    body: `Number: ${prof.number}\nSIM: ${prof.sim ? "active" : "none"}\nBattery: ${Math.round(batteryOf(player, "smart"))}%`,
    items: [`Ringtone: ${tone.name}`, "Network & Wi-Fi", "About"],
  });
  if (r.type === "close") return null;
  if (r.type === "back" || r.type === "home") return () => home(player);
  if (r.index === 0) {
    const next = RINGTONES[(RINGTONES.indexOf(tone) + 1) % RINGTONES.length];
    prof.ringtone = next.id;
    saveProfile(player, prof);
    if (next.sound) { try { player.playSound(next.sound, { volume: 0.8 }); } catch {} }
    return () => settings(player);
  }
  if (r.index === 1) {
    const d = st && Number.isFinite(st.distance) ? `${Math.round(st.distance)} blocks` : "none in range";
    const body = [
      `Mobile: ${st?.bars ? `${NETWORK_NAME} ${st.gen}, ${st.bars}/5 bars` : "no service"}`,
      `Tower: ${d}, ${st?.mastKey ? live.towerUsers.get(st.mastKey) ?? 1 : 0} phone(s) sharing it`,
      `Mobile data: ${st?.tier >= 2 ? fmtKbps(st.kbps) : "needs 3G+"}`,
      `Wi-Fi: ${st?.wifi ? `connected, ${st.wifi.type} line, ${fmtKbps(st.wifi.kbps)}` : "no Wi-Fi Router in range"}`,
      `Towers on air: ${live.towers.length}   Wi-Fi routers: ${live.wifi.length}`,
      "",
      "Rain weakens 4G and 5G by one bar. Thick jungle costs a bar too.",
    ].join("\n");
    return info(player, "Network & Wi-Fi", body, () => settings(player));
  }
  return info(player, "About", `Smartphone\nTelecom Craft ${VERSION}\n"${CODENAME}"`, () => settings(player));
}

async function guide(player, i) {
  if (i < 0) {
    const r = await smartScreen(player, { title: "Guide", body: "Telecom Craft handbook", items: GUIDE_PAGES.map((p) => p.title) });
    if (r.type === "close") return null;
    if (r.type === "back" || r.type === "home") return () => home(player);
    return () => guide(player, Math.max(0, r.index));
  }
  const p = GUIDE_PAGES[i];
  if (!p) return () => guide(player, -1);
  const hasNext = i < GUIDE_PAGES.length - 1;
  const r = await smartScreen(player, { title: p.title, body: p.text, items: hasNext ? [`Next: ${GUIDE_PAGES[i + 1].title}`] : [] });
  if (r.type === "close") return null;
  if (r.type === "home") return () => home(player);
  if (r.type === "item" && r.index === 0 && hasNext) return () => guide(player, i + 1);
  return () => guide(player, -1);
}
