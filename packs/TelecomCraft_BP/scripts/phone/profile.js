// Author: HumanlyInfinite
import { world, EquipmentSlot } from "@minecraft/server";
import { PHONE, POWER, DEVICES, LAPTOP } from "../config.js";
import { db, markDirty, getPlayerJSON, setPlayerJSON } from "../lib/store.js";

const DEFAULT_PROFILE = {
  number: "",
  battery: 100, // Brick Phone
  flipBattery: 100,
  smartBattery: 100,
  laptopBattery: 100,
  sim: false, // a SIM card activates the line on Flip Phones and Smartphones
  ringtone: "classic",
  keyTones: true,
  missed: 0,
};

/** item id -> device id ("brick" | "flip" | "smart" | "laptop") */
const DEVICE_BY_ITEM = { ...Object.fromEntries(Object.entries(DEVICES).map(([k, d]) => [d.item, k])), [LAPTOP.item]: "laptop" };
const PHONE_ORDER = ["smart", "flip", "brick"];

export function deviceOfItem(id) {
  return id ? DEVICE_BY_ITEM[id] : undefined;
}

export function deviceName(dev) {
  return dev === "laptop" ? "Laptop" : DEVICES[dev]?.name ?? "Phone";
}

function fieldOf(dev) {
  return dev === "laptop" ? LAPTOP.field : DEVICES[dev]?.field ?? "battery";
}

/** Every Telecom Craft device the player carries. */
export function ownedDevices(player) {
  const out = new Set();
  try {
    const inv = player.getComponent("minecraft:inventory")?.container;
    if (inv) {
      for (let i = 0; i < inv.size; i++) {
        const d = deviceOfItem(inv.getItem(i)?.typeId);
        if (d) out.add(d);
      }
    }
    const off = player.getComponent("minecraft:equippable")?.getEquipment(EquipmentSlot.Offhand);
    const d = deviceOfItem(off?.typeId);
    if (d) out.add(d);
  } catch {}
  return out;
}

/**
 * The phone that is "on the network" for this player: the phone in their hand,
 * otherwise the best phone they carry (Smartphone > Flip > Brick).
 * @returns {"brick"|"flip"|"smart"|undefined}
 */
export function activeDevice(player) {
  try {
    const held = deviceOfItem(player.getComponent("minecraft:equippable")?.getEquipment(EquipmentSlot.Mainhand)?.typeId);
    if (held && held !== "laptop") return /** @type {any} */ (held);
  } catch {}
  const own = ownedDevices(player);
  return /** @type {any} */ (PHONE_ORDER.find((d) => own.has(d)));
}

/** Does the device have a working line? (Flip Phones and Smartphones need a SIM.) */
/** @param {any} player @param {string|undefined} [dev] */
export function lineActive(player, dev = activeDevice(player)) {
  if (!dev) return false;
  if (!DEVICES[dev]?.sim) return true;
  return !!getProfile(player).sim;
}

/** @param {any} player @param {string|undefined} [dev] */
export function batteryOf(player, dev = activeDevice(player)) {
  if (!dev) return 0;
  return getProfile(player)[fieldOf(dev)] ?? 100;
}

/** @param {any} player @param {string} dev @param {number} value */
export function setBattery(player, dev, value) {
  const prof = getProfile(player);
  prof[fieldOf(dev)] = Math.max(0, Math.min(100, value));
  saveProfile(player, prof);
}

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

/** Carries a phone (any kind). @param {import("@minecraft/server").Player} player */
export function hasPhone(player) {
  return !!activeDevice(player);
}

export function batteryIcon(pct) {
  if (pct > 80) return 4;
  if (pct > 55) return 3;
  if (pct > 30) return 2;
  if (pct > 10) return 1;
  return 0;
}

/** Drains the device's battery (phones scale it by how hungry the device is). */
/** @param {any} player @param {number} amount @param {string|undefined} [dev] */
export function drainBattery(player, amount, dev = activeDevice(player)) {
  if (!dev) return 0;
  const scaled = amount * (DEVICES[dev]?.drain ?? 1);
  const before = batteryOf(player, dev);
  const after = Math.max(0, before - scaled);
  setBattery(player, dev, after);
  const name = deviceName(dev);
  if (before > 10 && after <= 10) {
    player.sendMessage(`§e[${name}] Battery low (10%). Charge it at a Charging Dock or Battery Bank.`);
  }
  if (before > 0 && after <= 0) {
    player.sendMessage(`§c[${name}] Battery empty — it switched off.`);
  }
  return after;
}

/** Charges a device from a Battery Bank node. */
/** @param {any} player @param {any} node @param {string} [dev] */
export function chargePhoneFromBank(player, node, dev = activeDevice(player) ?? "brick") {
  const need = Math.floor(100 - batteryOf(player, dev));
  const name = deviceName(dev);
  if (need <= 0) {
    player.onScreenDisplay.setActionBar(`§aYour ${name} is already fully charged.`);
    return;
  }
  const affordable = Math.floor(node.stored / POWER.chargeCostPerPercent);
  const pct = Math.min(need, affordable);
  if (pct <= 0) {
    player.onScreenDisplay.setActionBar("§cThis Battery Bank is empty.");
    return;
  }
  node.stored -= pct * POWER.chargeCostPerPercent;
  setBattery(player, dev, batteryOf(player, dev) + pct);
  markDirty();
  try { player.playSound("tc.connect", { volume: 0.7 }); } catch {}
  player.onScreenDisplay.setActionBar(`§a${name} charged to ${Math.round(batteryOf(player, dev))}%`);
}

/** Charging Dock: adds `pct` to every device the player carries. Returns true if anything charged. */
export function chargeCarried(player, pct) {
  const own = ownedDevices(player);
  if (!own.size) return false;
  const prof = getProfile(player);
  let any = false;
  for (const d of own) {
    const f = fieldOf(d);
    const v = prof[f] ?? 100;
    if (v < 100) { prof[f] = Math.min(100, v + pct); any = true; }
  }
  if (any) saveProfile(player, prof);
  return any;
}
