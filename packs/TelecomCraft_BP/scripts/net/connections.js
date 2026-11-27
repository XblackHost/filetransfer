// Author: HumanlyInfinite
import { SIDES, blockAt } from "../lib/util.js";
import { ID, POWER_BLOCKS, DATA_BLOCKS } from "./defs.js";

/**
 * Recomputes the arm states of a cable block from its six neighbours.
 * @param {import("@minecraft/server").Dimension} dim
 * @param {{x:number,y:number,z:number}} p
 */
export function refreshCable(dim, p) {
  const block = blockAt(dim, p);
  if (!block) return;
  const type = block.typeId;
  if (type !== ID.powerCable && type !== ID.copperLine) return;
  const allowed = type === ID.powerCable ? POWER_BLOCKS : DATA_BLOCKS;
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
