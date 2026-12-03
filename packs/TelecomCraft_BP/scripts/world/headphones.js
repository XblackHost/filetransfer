// Author: HumanlyInfinite
// Noise-cancelling headphones. Machine sounds are played to each nearby player
// separately, so only the player wearing headphones hears them quieter.
import { EquipmentSlot } from "@minecraft/server";
import { HEADPHONES } from "../config.js";

const BY_ITEM = new Map(HEADPHONES.map((h) => [h.item, h]));
/** playerId -> {at, factor}: worn headphones are re-checked at most once a second */
const cache = new Map();

/** The headphones a player is wearing, or undefined. */
export function wornHeadphones(player) {
  try {
    const eq = /** @type {any} */ (player.getComponent("minecraft:equippable"));
    const it = eq?.getEquipment(EquipmentSlot.Head);
    return it ? BY_ITEM.get(it.typeId) : undefined;
  } catch { return undefined; }
}

/** 1 = full machine volume, 0 = silent. */
export function machineVolume(player) {
  const now = Date.now();
  const c = cache.get(player.id);
  if (c && now - c.at < 1000) return c.factor;
  const h = wornHeadphones(player);
  const factor = h ? h.volume : 1;
  cache.set(player.id, { at: now, factor });
  return factor;
}

export function forgetHeadphones(playerId) { cache.delete(playerId); }

/**
 * Plays a machine sound to every player within `range` blocks, scaled by their headphones.
 * @param {import("@minecraft/server").Dimension} dim
 * @param {string} id
 * @param {import("@minecraft/server").Vector3} loc
 * @param {{volume?: number, pitch?: number}} [opts]
 * @param {import("@minecraft/server").Player[]} [near] players already found near loc
 */
export function machineSound(dim, id, loc, opts = {}, near = undefined, range = 30) {
  let players = near;
  if (!players) {
    try { players = dim.getPlayers({ location: loc, maxDistance: range }); } catch { return; }
  }
  const base = opts.volume ?? 1;
  for (const pl of players) {
    const f = machineVolume(pl);
    if (f <= 0) continue;
    try { pl.playSound(id, { location: loc, volume: base * f, pitch: opts.pitch ?? 1 }); } catch {}
  }
}
