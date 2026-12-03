// Author: HumanlyInfinite
// Walks a data line (copper or fiber) from a block and reports the machines at its ends.
import { SIDES, posKey, blockAt } from "../lib/util.js";
import { db } from "../lib/store.js";

/**
 * Breadth-first walk over `cableId` blocks starting next to `start`.
 * Registered nodes whose kind is in `targets` are collected (the walk does not pass through them).
 * @param {import("@minecraft/server").Dimension} dim
 * @param {{x:number,y:number,z:number}} start
 * @param {string} cableId
 * @param {Set<string>} targets node kinds to collect
 * @param {number} maxRun
 * @returns {{found: {key:string, kind:string}[], length:number}}
 */
export function walkLine(dim, start, cableId, targets, maxRun) {
  const startKey = posKey(dim.id, start);
  const seen = new Set([startKey]);
  const queue = [{ x: start.x, y: start.y, z: start.z, d: 0 }];
  const found = [];
  let length = 0;
  let guard = 0;
  while (queue.length && guard++ < 4000) {
    const p = /** @type {{x:number,y:number,z:number,d:number}} */ (queue.shift());
    for (const s of SIDES) {
      const np = { x: p.x + s.dx, y: p.y + s.dy, z: p.z + s.dz };
      const nk = posKey(dim.id, np);
      if (seen.has(nk)) continue;
      seen.add(nk);
      const node = db.nodes[nk];
      if (node && targets.has(node.k)) {
        found.push({ key: nk, kind: node.k });
        continue;
      }
      if (p.d >= maxRun) continue;
      const b = blockAt(dim, np);
      if (b && b.typeId === cableId) {
        length = Math.max(length, p.d + 1);
        queue.push({ ...np, d: p.d + 1 });
      }
    }
  }
  return { found, length };
}
