// Author: HumanlyInfinite
import { SIDES, blockAt } from "../lib/util.js";
import { CABLE_LINKS } from "./defs.js";

/**
 * Recomputes the arm states of a cable block from its six neighbours.
 * Power cables join power blocks, copper lines join DSL blocks, fiber joins fiber blocks.
 * @param {import("@minecraft/server").Dimension} dim
 * @param {{x:number,y:number,z:number}} p
 */
export function refreshCable(dim, p) {
  const block = blockAt(dim, p);
  if (!block) return;
  const allowed = CABLE_LINKS[block.typeId];
  if (!allowed) return;
  let perm = block.permutation;
  let changed = false;
  for (const s of SIDES) {
    const n = blockAt(dim, { x: p.x + s.dx, y: p.y + s.dy, z: p.z + s.dz });
    const want = !!n && allowed.has(n.typeId);
    const state = /** @type {any} */ (`tc:${s.name}`);
    if (perm.getState(state) !== want) {
      perm = perm.withState(state, want);
      changed = true;
    }
  }
  if (changed) block.setPermutation(perm);
}

/** Refreshes the block at p and the six blocks around it. */
export function refreshAround(dim, p) {
  refreshCable(dim, p);
  for (const s of SIDES) refreshCable(dim, { x: p.x + s.dx, y: p.y + s.dy, z: p.z + s.dz });
}
