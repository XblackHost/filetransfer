// Author: HumanlyInfinite
import { world, system } from "@minecraft/server";

// World data is kept as one JSON document split across several dynamic
// properties (each string property has a size limit). It is loaded once when
// the world loads and saved a few seconds after something changes.

const PREFIX = "tc:db:";
const COUNT_KEY = "tc:db:count";
const CHUNK = 30000;

/**
 * @type {{v:number, nodes: Record<string, any>, dir: Record<string, {id:string,name:string}>, pending: any[],
 *   bank?: Record<string, any>, mail?: Record<string, any[]>, sites?: Record<string, any>, flags?: Record<string, any>,
 *   deliveries?: any[], chat?: Record<string, any[]>, ent?: Record<string, any>,
 *   credit?: Record<string, any>, entHist?: any[], seize?: Record<string, any>,
 *   placed?: Record<string, {o:string, n:string, t:string}>, rules?: Record<string, any>,
 *   gridAcc?: Record<string, number>, fuelContract?: Record<string, boolean>}}
 */
export const db = { v: 2, nodes: {}, dir: {}, pending: [], bank: {}, mail: {}, sites: {}, flags: {}, deliveries: [], chat: {}, ent: {}, credit: {}, entHist: [], seize: {}, placed: {}, rules: {}, gridAcc: {}, fuelContract: {} };

let loaded = false;
let dirty = false;

export function isLoaded() {
  return loaded;
}

export function loadDb() {
  try {
    const count = Number(world.getDynamicProperty(COUNT_KEY) ?? 0);
    if (count > 0) {
      let text = "";
      for (let i = 0; i < count; i++) text += String(world.getDynamicProperty(PREFIX + i) ?? "");
      const parsed = JSON.parse(text);
      db.nodes = parsed.nodes ?? {};
      db.dir = parsed.dir ?? {};
      db.pending = parsed.pending ?? [];
      db.bank = parsed.bank ?? {};
      db.mail = parsed.mail ?? {};
      db.sites = parsed.sites ?? {};
      db.flags = parsed.flags ?? {};
      db.deliveries = parsed.deliveries ?? [];
      db.chat = parsed.chat ?? {};
      db.ent = parsed.ent ?? {};
      db.credit = parsed.credit ?? {};
      db.entHist = parsed.entHist ?? [];
      db.seize = parsed.seize ?? {};
      db.placed = parsed.placed ?? {};
      db.rules = parsed.rules ?? {};
      db.gridAcc = parsed.gridAcc ?? {};
      db.fuelContract = parsed.fuelContract ?? {};
    }
  } catch (e) {
    console.warn(`[Telecom Craft] Could not read saved data: ${e}`);
  }
  loaded = true;
}

export function markDirty() {
  dirty = true;
}

export function saveDb(force = false) {
  if (!loaded || (!dirty && !force)) return;
  dirty = false;
  const text = JSON.stringify(db);
  const old = Number(world.getDynamicProperty(COUNT_KEY) ?? 0);
  let n = 0;
  for (let i = 0; i < text.length; i += CHUNK) {
    world.setDynamicProperty(PREFIX + n, text.slice(i, i + CHUNK));
    n++;
  }
  for (let i = n; i < old; i++) world.setDynamicProperty(PREFIX + i, undefined);
  world.setDynamicProperty(COUNT_KEY, n);
}

system.runInterval(() => saveDb(), 100);

// ---- per-player JSON helpers ----------------------------------------------

/** @param {import("@minecraft/server").Player} player */
export function getPlayerJSON(player, key, fallback) {
  try {
    const raw = player.getDynamicProperty("tc:" + key);
    if (typeof raw === "string" && raw.length) return JSON.parse(raw);
  } catch {}
  return structuredCloneSafe(fallback);
}

/** @param {import("@minecraft/server").Player} player */
export function setPlayerJSON(player, key, value) {
  try {
    player.setDynamicProperty("tc:" + key, JSON.stringify(value));
  } catch (e) {
    console.warn(`[Telecom Craft] Could not save ${key}: ${e}`);
  }
}

function structuredCloneSafe(v) {
  return v === undefined ? undefined : JSON.parse(JSON.stringify(v));
}
