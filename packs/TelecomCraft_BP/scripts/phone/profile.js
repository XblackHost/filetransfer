// Author: HumanlyInfinite
import { world } from "@minecraft/server";
import { PHONE, POWER } from "../config.js";
import { db, markDirty, getPlayerJSON, setPlayerJSON } from "../lib/store.js";

const PHONE_ID = "tc:brick_phone";

const DEFAULT_PROFILE = {
  number: "",
  battery: 100,
  ringtone: "classic",
  keyTones: true,
  missed: 0,
};

export const RINGTONES = [
  { id: "classic", name: "Classic", sound: "tc.ring.classic" },
  { id: "retro", name: "Retro", sound: "tc.ring.retro" },
  { id: "beep", name: "Beep", sound: "tc.ring.beep" },
  { id: "silent", name: "Silent", sound: "" },
];

/** @param {import("@minecraft/server").Player} player */
export function getProfile(player) {
  return { ...DEFAULT_PROFILE, ...getPlayerJSON(player, "profile", {}) };
}

/** @param {import("@minecraft/server").Player} player */
export function saveProfile(player, profile) {
  setPlayerJSON(player, "profile", profile);
}

/** Gives a player a phone number the first time and keeps the directory name fresh. */
export function ensureNumber(player) {
  const prof = getProfile(player);
  const owner = prof.number ? db.dir[prof.number] : undefined;
  const keep = prof.number && (!owner || owner.id === player.id);
  if (!keep) {
    let num = "";
    for (let tries = 0; tries < 500 && !num; tries++) {
      const candidate = `${PHONE.numberPrefix}-${String(1000 + Math.floor(Math.random() * 9000))}`;
      if (!db.dir[candidate]) num = candidate;
    }
    prof.number = num;
    saveProfile(player, prof);
  }
  const entry = db.dir[prof.number];
  if (!entry || entry.id !== player.id || entry.name !== player.name) {
    db.dir[prof.number] = { id: player.id, name: player.name };
    markDirty();
  }
  return prof;
}

export function findByNumber(number) {
  const e = db.dir[number];
  return e ? { number, ...e } : undefined;
}

export function onlinePlayer(id) {
  return world.getAllPlayers().find((p) => p.id === id);
}

export function nameForNumber(number) {
  return db.dir[number]?.name ?? number;
}

/** Normalises what was typed on the keypad: "1234" -> "555-1234", "5551234" -> "555-1234". */
export function normaliseNumber(digits) {
  const d = String(digits).replace(/\D/g, "");
  if (d.length === 4) return `${PHONE.numberPrefix}-${d}`;
  if (d.length === 7) return `${d.slice(0, 3)}-${d.slice(3)}`;
  return "";
}

export function directory() {
  return Object.entries(db.dir).map(([number, e]) => ({ number, id: e.id, name: e.name }));
}

/** @param {import("@minecraft/server").Player} player */
export function hasPhone(player) {
  try {
    const inv = player.getComponent("minecraft:inventory")?.container;
    if (!inv) return false;
    for (let i = 0; i < inv.size; i++) {
      if (inv.getItem(i)?.typeId === PHONE_ID) return true;
    }
  } catch {}
  return false;
}

export function batteryIcon(pct) {
  if (pct > 80) return 4;
  if (pct > 55) return 3;
  if (pct > 30) return 2;
  if (pct > 10) return 1;
  return 0;
}

export function drainBattery(player, amount) {
  const prof = getProfile(player);
  const before = prof.battery;
  prof.battery = Math.max(0, prof.battery - amount);
  saveProfile(player, prof);
  if (before > 10 && prof.battery <= 10) {
    player.sendMessage("§e[Brick Phone] Battery low (10%). Charge it at a Battery Bank.");
  }
  if (before > 0 && prof.battery <= 0) {
    player.sendMessage("§c[Brick Phone] Battery empty — the phone switched off.");
  }
  return prof.battery;
}

/** Charges the player's phone from a Battery Bank node. */
export function chargePhoneFromBank(player, node) {
  const prof = getProfile(player);
  const need = Math.floor(100 - prof.battery);
  if (need <= 0) {
    player.onScreenDisplay.setActionBar("§aYour phone is already fully charged.");
    return;
  }
  const affordable = Math.floor(node.stored / POWER.chargeCostPerPercent);
  const pct = Math.min(need, affordable);
  if (pct <= 0) {
    player.onScreenDisplay.setActionBar("§cThis Battery Bank is empty.");
    return;
  }
  node.stored -= pct * POWER.chargeCostPerPercent;
  prof.battery = Math.min(100, prof.battery + pct);
  saveProfile(player, prof);
  markDirty();
  try { player.playSound("tc.connect", { volume: 0.7 }); } catch {}
  player.onScreenDisplay.setActionBar(`§aPhone charged to ${Math.round(prof.battery)}%`);
}
