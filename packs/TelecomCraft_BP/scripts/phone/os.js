// Author: HumanlyInfinite
import { system } from "@minecraft/server";
import { ModalFormData } from "@minecraft/server-ui";
import { NETWORK_NAME, PHONE, VERSION, CODENAME, SUGGEST_TEXT } from "../config.js";
import { clockText, dayNumber, fmtDuration } from "../lib/util.js";
import { live } from "../net/sim.js";
import { GUIDE_PAGES } from "../guide.js";
import { fmtKbps } from "../net/sim.js";
import { Sessions } from "../lib/session.js";
import { screen, keyTone, showForm, setKeypadDevice, keypadDeviceOf } from "./ui.js";
import { phoneState, barsOf, genOf, tierNow } from "./signal.js";
import {
  ensureNumber, getProfile, saveProfile, directory, onlinePlayer, normaliseNumber, nameForNumber, RINGTONES,
  batteryOf, lineActive, deviceName,
} from "./profile.js";
import { inbox, sent, saveInbox, saveSent, unreadCount, sendSms } from "./sms.js";
import { getCall, peerOf, startCall, answer, decline, hangup, say, callLog } from "./calls.js";

// Each screen is an async function that returns the next screen (or null to
// close the phone). The loop below runs them one after another.

const open = new Sessions();

/**
 * Opens a keypad phone (Brick Phone or Flip Phone).
 * @param {import("@minecraft/server").Player} player
 * @param {"brick"|"flip"} [dev]
 */
export async function openPhone(player, dev = "brick") {
  const tok = open.begin(player);
  if (!tok) return;
  setKeypadDevice(player, dev);
  try {
    ensureNumber(player);
    let next = () => entry(player);
    for (let i = 0; i < 300 && next && player.isValid; i++) {
      next = await next();
      if (!open.current(player, tok)) return; // a newer session took over
    }
  } catch (e) {
    console.warn(`[Telecom Craft] phone error: ${e}`);
    try { player.sendMessage(`§c[Brick Phone] Something went wrong: ${String(e).slice(0, 120)}`); } catch {}
  } finally {
    open.end(player, tok);
  }
}

const isFlip = (player) => keypadDeviceOf(player) === "flip";

function entry(player) {
  if (batteryOf(player, keypadDeviceOf(player)) <= 0) return dead(player);
  if (!lineActive(player, keypadDeviceOf(player))) return noSim(player);
  const call = getCall(player);
  if (call) {
    if (call.status === "ringing") return call.bId === player.id ? incoming(player) : ringingOut(player);
    return inCall(player);
  }
  return home(player);
}

function note(player, title, text, next) {
  return async () => {
    const r = await screen(player, { title, body: text, green: "OK", red: "Back", items: [] });
    if (r.type === "close") return null;
    return next;
  };
}

// ---------------------------------------------------------------------------

async function dead(player) {
  await screen(player, {
    title: "Battery empty",
    body: "The phone is off.\n\nUse it on a powered Charging Dock or Battery Bank to charge it, or stand next to a Charging Dock.",
    green: "", red: "Close",
  });
  return null;
}

async function noSim(player) {
  await screen(player, {
    title: "Insert SIM",
    body: "No SIM card.\n\nCraft a SIM Card and use it to activate your line. Your number moves with you.",
    green: "", red: "Close",
  });
  return null;
}

async function home(player) {
  const prof = getProfile(player);
  const bars = barsOf(player);
  const unread = unreadCount(player);
  const missed = prof.missed ?? 0;
  const lines = [`${clockText()}   Day ${dayNumber()}`];
  lines.push(bars > 0 ? `${NETWORK_NAME} ${genOf(player)}` : "Searching for network...");
  lines.push(`Battery ${Math.floor(batteryOf(player, keypadDeviceOf(player)))}%`);
  if (unread) lines.push(`${unread} new message${unread > 1 ? "s" : ""}`);
  if (missed) lines.push(`${missed} missed call${missed > 1 ? "s" : ""}`);
  const r = await screen(player, {
    title: bars > 0 ? NETWORK_NAME : "No service",
    body: lines.join("\n"),
    green: "Dial", red: "Exit", digits: true,
    items: [`Messages${unread ? ` (${unread})` : ""}`, "Contacts", `Call log${missed ? ` (${missed})` : ""}`, "Craftnet", "Settings", "Guide",
      ...(isFlip(player) ? ["Maps", "Chat"] : []), "My Enterprise", "Ideas & help"],
  });
  switch (r.type) {
    case "green": return () => dialer(player, "", "call");
    case "key":
      keyTone(player, r.key);
      return () => dialer(player, r.key === "*" || r.key === "#" ? "" : r.key, "call");
    case "item":
      return [() => messages(player), () => contacts(player), () => calls(player), () => craftnet(player), () => settings(player), () => guide(player),
        ...(isFlip(player) ? [() => craftnet(player, "craft://maps"), () => craftnet(player, "craft://chat")] : []),
        () => enterprise(player), () => ideas(player)][r.index] ?? (() => home(player));
    default: return null;
  }
}

/** Hook set by main.js: the Telecom Craft Menu screens, rendered on the phone's LCD. */
let enterpriseMenu = async (player) => {};
export function setEnterpriseOpener(fn) { enterpriseMenu = fn; }

async function enterprise(player) {
  await enterpriseMenu(player);
  return () => home(player);
}

/** Hook set by main.js so the phone can open the Craftnet browser without an import cycle. */
let wapBrowser = async (player, start) => {};
export function setWapBrowser(fn) { wapBrowser = fn; }

async function craftnet(player, start = "craft://home") {
  if (tierNow(player) < 2) {
    return note(player, "Craftnet", "No data service.\n\nCraftnet needs 3G or better: get near a Tier II Relay, Tier III Prism or Tier IV Spire.", () => home(player));
  }
  await wapBrowser(player, start);
  return () => home(player);
}

function fmtDigits(d) {
  if (!d) return "";
  if (d.length <= 3) return d;
  return `${d.slice(0, 3)}-${d.slice(3)}`;
}

async function dialer(player, digits, purpose) {
  const r = await screen(player, {
    layout: "K",
    title: purpose === "call" ? "Dial" : "Text to",
    body: digits ? fmtDigits(digits) : "_",
    green: purpose === "call" ? "Call" : "OK",
    red: digits ? "Clear" : "Back",
  });
  if (r.type === "close") return null;
  if (r.type === "red") return digits ? () => dialer(player, "", purpose) : () => (purpose === "call" ? home(player) : messages(player));
  if (r.type === "key") {
    keyTone(player, r.key);
    if (r.key === "*") return () => dialer(player, digits.slice(0, -1), purpose);
    if (r.key === "#") {
      const num = normaliseNumber(digits);
      return num ? () => compose(player, num) : () => dialer(player, digits, purpose);
    }
    return () => dialer(player, digits.length < 7 ? digits + r.key : digits, purpose);
  }
  // green
  const num = normaliseNumber(digits);
  if (!num) return note(player, "Dial", "Enter a 7 digit number\n(or the last 4 digits).", () => dialer(player, digits, purpose));
  return purpose === "call" ? () => placeCall(player, num) : () => compose(player, num);
}

async function placeCall(player, number) {
  const res = startCall(player, number);
  if (!res.ok) {
    try { player.playSound("tc.no_service", { volume: 0.7 }); } catch {}
    return note(player, "Call failed", res.reason ?? "", () => home(player));
  }
  return () => ringingOut(player);
}

async function ringingOut(player) {
  const call = getCall(player);
  if (!call) return () => home(player);
  if (call.status === "connected") return () => inCall(player);
  const peer = peerOf(call, player);
  const r = await screen(player, {
    title: "Calling", body: `${peer.name}\n${peer.number}\n\nRinging...`, green: "Refresh", red: "End",
    items: ["Refresh", "End call"],
  });
  if (r.type === "close") return null;
  if (r.type === "red" || (r.type === "item" && r.index === 1)) {
    hangup(player);
    return () => home(player);
  }
  return () => entry(player);
}

async function incoming(player) {
  const call = getCall(player);
  if (!call || call.status !== "ringing") return () => entry(player);
  const peer = peerOf(call, player);
  const r = await screen(player, {
    title: "Incoming call", body: `${peer.name}\n${peer.number}\n\nis calling you...`, green: "Answer", red: "Decline",
    items: ["Answer", "Decline"],
  });
  if (r.type === "close") return null;
  if (r.type === "green" || (r.type === "item" && r.index === 0)) {
    if (answer(player)) return () => inCall(player);
    return note(player, "Call", "The caller hung up.", () => home(player));
  }
  decline(player);
  return () => home(player);
}

async function inCall(player) {
  const call = getCall(player);
  if (!call) return note(player, "Call ended", "The call has ended.", () => home(player));
  const peer = peerOf(call, player);
  const talk = Math.floor((system.currentTick - call.connectTick) / 20);
  const r = await screen(player, {
    title: "In call",
    body: `${peer.name}\n${peer.number}\n${fmtDuration(talk)}\nSignal ${barsOf(player)}/5`,
    green: "Talk", red: "End",
    items: ["Talk", "Refresh", "End call"],
  });
  if (r.type === "close") return null;
  if (r.type === "red" || (r.type === "item" && r.index === 2)) {
    hangup(player);
    return () => home(player);
  }
  if (r.type === "green" || (r.type === "item" && r.index === 0)) {
    const modal = new ModalFormData().title(`Talk to ${peer.name}`).textField("What do you say?", "Hello?");
    const res = await showForm(player, modal);
    const text = res && !res.canceled ? String(res.formValues?.[0] ?? "") : "";
    if (text) say(player, text);
  }
  return () => inCall(player);
}

// ---------------------------------------------------------------------------
// Messages

async function messages(player) {
  const box = inbox(player);
  const unread = box.filter((m) => !m.read).length;
  const r = await screen(player, {
    title: "Messages", green: "Select", red: "Back",
    items: ["Write message", `Inbox (${box.length}${unread ? `, ${unread} new` : ""})`, `Sent (${sent(player).length})`],
  });
  if (r.type === "close") return null;
  if (r.type === "red") return () => home(player);
  const idx = r.type === "item" ? r.index : 0;
  return [() => pickRecipient(player), () => inboxList(player), () => sentList(player)][idx];
}

async function inboxList(player) {
  const box = inbox(player);
  if (!box.length) return note(player, "Inbox", "No messages yet.", () => messages(player));
  const r = await screen(player, {
    title: "Inbox", green: "Read", red: "Back",
    items: box.map((m) => `${m.read ? "" : "* "}${m.fromName}: ${m.text.slice(0, 14)}${m.text.length > 14 ? ".." : ""}`),
  });
  if (r.type === "close") return null;
  if (r.type === "red") return () => messages(player);
  return () => readMessage(player, r.type === "item" ? r.index : 0);
}

async function readMessage(player, index) {
  const box = inbox(player);
  const m = box[index];
  if (!m) return () => inboxList(player);
  if (!m.read) { m.read = true; saveInbox(player, box); }
  const r = await screen(player, {
    title: m.fromName, body: `${m.from}  Day ${m.day} ${m.time}\n\n${m.text}`, green: "Reply", red: "Back",
    items: ["Reply", "Call back", "Delete"],
  });
  if (r.type === "close") return null;
  if (r.type === "red") return () => inboxList(player);
  const act = r.type === "item" ? r.index : 0;
  if (act === 0) return () => compose(player, m.from);
  if (act === 1) return () => placeCall(player, m.from);
  box.splice(index, 1);
  saveInbox(player, box);
  return () => inboxList(player);
}

async function sentList(player) {
  const list = sent(player);
  if (!list.length) return note(player, "Sent", "Nothing sent yet.", () => messages(player));
  const r = await screen(player, {
    title: "Sent", green: "Open", red: "Back",
    items: list.map((m) => `${m.status === "delivered" ? "" : "(..) "}${m.toName}: ${m.text.slice(0, 12)}`),
  });
  if (r.type === "close") return null;
  if (r.type === "red") return () => messages(player);
  const i = r.type === "item" ? r.index : 0;
  const m = list[i];
  if (!m) return () => sentList(player);
  const r2 = await screen(player, {
    title: `To ${m.toName}`, body: `${m.to}  Day ${m.day} ${m.time}\n${m.status === "delivered" ? "Delivered" : "Waiting for signal"}\n\n${m.text}`,
    green: "OK", red: "Back", items: ["Delete"],
  });
  if (r2.type === "close") return null;
  if (r2.type === "item") { list.splice(i, 1); saveSent(player, list); }
  return () => sentList(player);
}

async function pickRecipient(player) {
  const me = getProfile(player).number;
  const people = directory().filter((p) => p.number !== me).sort((a, b) => a.name.localeCompare(b.name));
  const r = await screen(player, {
    title: "Send to", green: "Select", red: "Back",
    items: ["Enter number", ...people.map((p) => `${p.name} ${p.number.slice(4)}`)],
  });
  if (r.type === "close") return null;
  if (r.type === "red") return () => messages(player);
  const i = r.type === "item" ? r.index : 0;
  if (i === 0) return () => dialer(player, "", "text");
  const p = people[i - 1];
  return p ? () => compose(player, p.number) : () => pickRecipient(player);
}

async function compose(player, number) {
  const name = nameForNumber(number);
  const modal = new ModalFormData()
    .title(`Text ${name}`)
    .textField(`To: ${name} (${number})\nUp to ${PHONE.smsMaxLength} characters.`, "Type your message");
  const res = await showForm(player, modal);
  if (!res || res.canceled) return () => messages(player);
  const text = String(res.formValues?.[0] ?? "");
  const out = sendSms(player, number, text);
  if (!out.ok) {
    try { player.playSound("tc.no_service", { volume: 0.7 }); } catch {}
    return note(player, "Not sent", out.reason ?? "", () => messages(player));
  }
  try { player.playSound("tc.connect", { volume: 0.6, pitch: 1.3 }); } catch {}
  return note(player, "Message sent", out.status === "delivered" ? `Delivered to ${name}.` : `${name} has no signal.\nThe network will deliver it when they do.`, () => messages(player));
}

// ---------------------------------------------------------------------------
// Contacts & call log

async function contacts(player) {
  const me = getProfile(player).number;
  const people = directory().filter((p) => p.number !== me)
    .map((p) => ({ ...p, online: !!onlinePlayer(p.id) }))
    .sort((a, b) => Number(b.online) - Number(a.online) || a.name.localeCompare(b.name));
  if (!people.length) return note(player, "Contacts", "Nobody else has a phone yet.\nGive a friend a Brick Phone!", () => home(player));
  const r = await screen(player, {
    title: "Contacts", green: "Call", red: "Back",
    items: people.map((p) => `${p.online ? "+ " : "  "}${p.name}`),
  });
  if (r.type === "close") return null;
  if (r.type === "red") return () => home(player);
  const p = people[r.type === "item" ? r.index : 0];
  if (!p) return () => contacts(player);
  if (r.type === "green") return () => placeCall(player, p.number);
  return () => contact(player, p.number, () => contacts(player));
}

async function contact(player, number, back) {
  const name = nameForNumber(number);
  const entry = directory().find((p) => p.number === number);
  const online = entry ? !!onlinePlayer(entry.id) : false;
  const r = await screen(player, {
    title: name, body: `${number}\n${online ? "Online" : "Offline"}`, green: "Call", red: "Back",
    items: ["Call", "Send text"],
  });
  if (r.type === "close") return null;
  if (r.type === "red") return back;
  if (r.type === "green" || (r.type === "item" && r.index === 0)) return () => placeCall(player, number);
  return () => compose(player, number);
}

async function calls(player) {
  const prof = getProfile(player);
  if (prof.missed) { prof.missed = 0; saveProfile(player, prof); }
  const log = callLog(player);
  if (!log.length) return note(player, "Call log", "No calls yet.", () => home(player));
  const tag = { in: "In ", out: "Out", missed: "Mis" };
  const r = await screen(player, {
    title: "Call log", green: "Call", red: "Back",
    items: log.map((c) => `${tag[c.dir] ?? "   "} ${c.name} ${c.dur ? fmtDuration(c.dur) : ""}`),
  });
  if (r.type === "close") return null;
  if (r.type === "red") return () => home(player);
  const c = log[r.type === "item" ? r.index : 0];
  if (!c) return () => calls(player);
  if (r.type === "green") return () => placeCall(player, c.number);
  return () => contact(player, c.number, () => calls(player));
}

// ---------------------------------------------------------------------------
// Settings & guide

async function settings(player) {
  const prof = getProfile(player);
  const tone = RINGTONES.find((t) => t.id === prof.ringtone) ?? RINGTONES[0];
  const r = await screen(player, {
    title: "Settings", green: "Select", red: "Back",
    items: [`Ringtone: ${tone.name}`, `Key tones: ${prof.keyTones ? "On" : "Off"}`, "My number", "Network info", "About"],
  });
  if (r.type === "close") return null;
  if (r.type === "red") return () => home(player);
  const i = r.type === "item" ? r.index : 0;
  if (i === 0) {
    const next = RINGTONES[(RINGTONES.indexOf(tone) + 1) % RINGTONES.length];
    prof.ringtone = next.id;
    saveProfile(player, prof);
    if (next.sound) { try { player.playSound(next.sound, { volume: 0.8 }); } catch {} }
    return () => settings(player);
  }
  if (i === 1) {
    prof.keyTones = !prof.keyTones;
    saveProfile(player, prof);
    return () => settings(player);
  }
  if (i === 2) return note(player, "My number", `${prof.number}\n\nBattery ${Math.round(batteryOf(player, keypadDeviceOf(player)))}%`, () => settings(player));
  if (i === 3) {
    const st = phoneState.get(player.id);
    const d = st && Number.isFinite(st.distance) ? `${Math.round(st.distance)} blocks` : "none in range";
    const body = `Network: ${st?.bars ? `${NETWORK_NAME} ${st.gen}` : "none"}\nSignal: ${st?.bars ?? 0}/5\nTower: ${d}\nTowers on air: ${live.towers.length}\nCall capacity: ${live.capacity}\nData: ${(st?.tier ?? 0) >= 2 ? `Craftnet WAP, ${fmtKbps(st?.kbps ?? 0)}` : "needs 3G+"}\nPhones on this tower: ${st?.mastKey ? live.towerUsers.get(st.mastKey) ?? 1 : 0}`;
    return note(player, "Network info", body, () => settings(player));
  }
  return note(player, "About", `${deviceName(keypadDeviceOf(player))}\nTelecom Craft ${VERSION}\n"${CODENAME}"`, () => settings(player));
}

async function ideas(player) {
  const r = await screen(player, { title: "Ideas & help", body: SUGGEST_TEXT.replace(/§./g, ""), green: "OK", red: "Back", items: [] });
  if (r.type === "close") return null;
  return () => home(player);
}

async function guide(player) {
  const r = await screen(player, { title: "Guide", green: "Open", red: "Back", items: GUIDE_PAGES.map((p) => p.title) });
  if (r.type === "close") return null;
  if (r.type === "red") return () => home(player);
  return () => guidePage(player, r.type === "item" ? r.index : 0);
}

async function guidePage(player, i) {
  const p = GUIDE_PAGES[i];
  if (!p) return () => guide(player);
  const hasNext = i < GUIDE_PAGES.length - 1;
  const r = await screen(player, { title: p.title, body: p.text, green: hasNext ? "Next" : "OK", red: "Back", items: [] });
  if (r.type === "close") return null;
  if (r.type === "green" && hasNext) return () => guidePage(player, i + 1);
  return () => guide(player);
}
