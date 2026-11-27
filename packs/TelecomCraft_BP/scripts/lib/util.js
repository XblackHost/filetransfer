// Author: HumanlyInfinite
import { world } from "@minecraft/server";

/** Directions with their offsets and block-state names. */
export const SIDES = [
  { name: "north", dx: 0, dy: 0, dz: -1 },
  { name: "south", dx: 0, dy: 0, dz: 1 },
  { name: "east", dx: 1, dy: 0, dz: 0 },
  { name: "west", dx: -1, dy: 0, dz: 0 },
  { name: "up", dx: 0, dy: 1, dz: 0 },
  { name: "down", dx: 0, dy: -1, dz: 0 },
];

/** @param {string} dimId @param {{x:number,y:number,z:number}} p */
export function posKey(dimId, p) {
  return `${dimId}|${Math.floor(p.x)}|${Math.floor(p.y)}|${Math.floor(p.z)}`;
}

/** @param {string} key */
export function parseKey(key) {
  const [dim, x, y, z] = key.split("|");
  return { dim, x: Number(x), y: Number(y), z: Number(z) };
}

/**
 * Safe block lookup: undefined when the chunk is unloaded or out of bounds.
 * @param {import("@minecraft/server").Dimension} dim
 * @param {{x:number,y:number,z:number}} p
 */
export function blockAt(dim, p) {
  try {
    const b = dim.getBlock(p);
    return b && b.isValid ? b : undefined;
  } catch {
    return undefined;
  }
}

/** @param {string} dimId */
export function dimension(dimId) {
  try {
    return world.getDimension(dimId);
  } catch {
    return undefined;
  }
}

export function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

export function dist(a, b) {
  const dx = a.x - b.x, dy = a.y - b.y, dz = a.z - b.z;
  return Math.sqrt(dx * dx + dy * dy + dz * dz);
}

/** "12:05" from Minecraft time of day */
export function clockText() {
  const t = world.getTimeOfDay();
  const total = ((t + 6000) % 24000) / 1000;
  const h = Math.floor(total);
  const m = Math.floor((total - h) * 60);
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

export function dayNumber() {
  return Math.floor(world.getAbsoluteTime() / 24000) + 1;
}

export function bar(pct, width = 10) {
  const filled = Math.round(clamp(pct, 0, 100) / 100 * width);
  return "|".repeat(filled) + ".".repeat(width - filled);
}

export function fmtTE(n) {
  if (n >= 10000) return `${(n / 1000).toFixed(1)}k`;
  return `${Math.round(n)}`;
}

export function fmtDuration(sec) {
  sec = Math.max(0, Math.floor(sec));
  const m = Math.floor(sec / 60), s = sec % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

/** Strips Minecraft formatting codes from user-typed text. */
export function cleanText(s) {
  return String(s ?? "").replace(/§./g, "").replace(/[\r\n]+/g, " ").trim();
}
