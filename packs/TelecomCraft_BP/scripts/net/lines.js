// Author: HumanlyInfinite
// Walks a data line (copper, coax, Ethernet or fiber) from a block and reports the machines at its ends.
import { SIDES, posKey, blockAt } from "../lib/util.js";
import { db } from "../lib/store.js";

/** Keys of Line Repeaters that are powered this second (filled by the network solve). */
export const repeaterOn = new Set();

/**
 * Breadth-first walk over `cableId` blocks starting next to `start`.
 * Registered nodes whose kind is in `targets` are collected (the walk does not pass through them).
 * A powered Line Repeater on the line resets the run length, so lines can go further.
 * @param {import("@minecraft/server").Dimension} dim
 * @param {{x:number,y:number,z:number}} start
 * @param {string} cableId
 * @param {Set<string>} targets node kinds to collect
 * @param {number} maxRun
 * @returns {{found: {key:string, kind:string}[], length:number, repeaters:number, blocked:number}}
 */
export function walkLine(dim, start, cableId, targets, maxRun) {
  const startKey = posKey(dim.id, start);
  const seen = new Set([startKey]);
  const queue = [{ x: start.x, y: start.y, z: start.z, d: 0, total: 0 }];
  const found = [];
  let length = 0;
  let repeaters = 0;
  let blocked = 0;
  let guard = 0;
  while (queue.length && guard++ < 6000) {
    const p = /** @type {{x:number,y:number,z:number,d:number,total:number}} */ (queue.shift());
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
      if (node && node.k === "repeater" && p.d > 0) {
        // only a repeater that sits on this line (reached through a cable) passes it on
        if (repeaterOn.has(nk)) {
          repeaters++;
          queue.push({ ...np, d: 0, total: p.total + 1 });
        } else {
          blocked++;
        }
        continue;
      }
      if (p.d >= maxRun) continue;
      const b = blockAt(dim, np);
      if (b && b.typeId === cableId) {
        length = Math.max(length, p.total + 1);
        queue.push({ ...np, d: p.d + 1, total: p.total + 1 });
      }
    }
  }
  return { found, length, repeaters, blocked };
}
