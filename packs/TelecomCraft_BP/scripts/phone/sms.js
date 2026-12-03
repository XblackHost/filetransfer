// Author: HumanlyInfinite
import { award } from "../achievements.js";
import { world } from "@minecraft/server";
import { PHONE } from "../config.js";
import { db, markDirty, getPlayerJSON, setPlayerJSON } from "../lib/store.js";
import { clockText, dayNumber, cleanText } from "../lib/util.js";
import { barsOf } from "./signal.js";
import { getProfile, findByNumber, onlinePlayer, drainBattery, hasPhone, batteryOf, lineActive, RINGTONES } from "./profile.js";

/** @param {import("@minecraft/server").Player} player */
export function inbox(player) {
  return getPlayerJSON(player, "inbox", []);
}
export function sent(player) {
  return getPlayerJSON(player, "sent", []);
}
export function saveInbox(player, list) {
  setPlayerJSON(player, "inbox", list.slice(0, PHONE.inboxSize));
}
export function saveSent(player, list) {
  setPlayerJSON(player, "sent", list.slice(0, PHONE.sentSize));
}
export function unreadCount(player) {
  return inbox(player).filter((m) => !m.read).length;
}

function canReceive(player) {
  return hasPhone(player) && batteryOf(player) > 0 && barsOf(player) > 0;
}

/**
 * Sends a text. Delivered at once when the recipient has signal, otherwise
 * held by the network until they do.
 * @returns {{ok:boolean, status?:"delivered"|"queued", reason?:string}}
 */
export function sendSms(player, toNumber, rawText) {
  const text = cleanText(rawText).slice(0, PHONE.smsMaxLength);
  if (!text) return { ok: false, reason: "The message is empty." };
  const me = getProfile(player);
  if (batteryOf(player) <= 0) return { ok: false, reason: "Battery empty." };
  if (!lineActive(player)) return { ok: false, reason: "No SIM. Use a SIM Card to activate your line." };
  if (barsOf(player) <= 0) return { ok: false, reason: "No service. Move closer to a tower." };
  const target = findByNumber(toNumber);
  if (!target) return { ok: false, reason: `${toNumber} is not in service.` };
  if (target.id === player.id) return { ok: false, reason: "You can't text yourself." };

  const msg = {
    id: `${Date.now().toString(36)}${Math.floor(Math.random() * 1e4).toString(36)}`,
    from: me.number,
    fromName: player.name,
    to: toNumber,
    toName: target.name,
    text,
    day: dayNumber(),
    time: clockText(),
    read: false,
    status: "sent",
  };
  drainBattery(player, PHONE.drainPerSms);
  award(player, "first_text");

  const recipient = onlinePlayer(target.id);
  /** @type {"queued"|"delivered"} */
  let status = "queued";
  if (recipient && canReceive(recipient)) {
    deliver(recipient, msg);
    status = "delivered";
  } else {
    db.pending.push({ toId: target.id, fromId: player.id, msg });
    if (db.pending.length > 200) db.pending.splice(0, db.pending.length - 200);
    markDirty();
  }
  const s = sent(player);
  s.unshift({ ...msg, status });
  saveSent(player, s);
  return { ok: true, status };
}

/** @param {import("@minecraft/server").Player} recipient */
export function deliver(recipient, msg) {
  const list = inbox(recipient);
  if (list.some((m) => m.id === msg.id)) return;
  list.unshift({ ...msg, read: false });
  saveInbox(recipient, list);
  const prof = getProfile(recipient);
  if (prof.ringtone !== "silent") {
    try { recipient.playSound("tc.sms", { volume: 0.9 }); } catch {}
  }
  recipient.onScreenDisplay.setActionBar(`§2[SMS] §fNew message from ${msg.fromName}`);
  recipient.sendMessage(`§2[Brick Phone] §fNew text from §a${msg.fromName}§f. Open your phone to read it.`);
}

/** Every few seconds: hand held messages to players who now have signal. */
export function tickPending() {
  if (!db.pending.length) return;
  const players = new Map(world.getAllPlayers().map((p) => [p.id, p]));
  const keep = [];
  for (const entry of db.pending) {
    const target = players.get(entry.toId);
    if (target && canReceive(target)) {
      deliver(target, entry.msg);
      const sender = players.get(entry.fromId);
      if (sender) {
        sender.onScreenDisplay.setActionBar(`§2[SMS] §fDelivered to ${entry.msg.toName}`);
        const s = sent(sender);
        const m = s.find((x) => x.id === entry.msg.id);
        if (m) { m.status = "delivered"; saveSent(sender, s); }
      }
    } else {
      keep.push(entry);
    }
  }
  if (keep.length !== db.pending.length) {
    db.pending = keep;
    markDirty();
  }
}

export { RINGTONES };
