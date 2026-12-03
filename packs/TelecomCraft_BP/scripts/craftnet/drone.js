// Author: HumanlyInfinite
// Delivery drones: Market orders fly in from the sky, drop the parcel above the
// buyer and fly away. If anything goes wrong the parcel is handed over directly.
import { world, system, ItemStack } from "@minecraft/server";
import { ECONOMY } from "../config.js";
import { db, markDirty } from "../lib/store.js";
import { ID } from "../net/defs.js";
import { award } from "../achievements.js";

/** @type {Map<string, {entity:any, playerId:string, items:[string, number][], tick:number, phase:"in"|"out", out:number}>} */
const flights = new Map();
let nextId = 1;

function give(player, items) {
  const inv = player.getComponent("minecraft:inventory")?.container;
  for (const [id, count] of items) {
    let left = count;
    while (left > 0) {
      const n = Math.min(64, left);
      left -= n;
      let stack;
      try { stack = new ItemStack(id, n); } catch { continue; }
      const rest = inv?.addItem(stack);
      if (rest) player.dimension.spawnItem(rest, player.location);
    }
  }
}

/**
 * Sends a drone to the player with these items.
 * @param {import("@minecraft/server").Player} player
 * @param {[string, number][]} items
 */
export function sendDrone(player, items) {
  const loc = player.location;
  const yaw = Math.random() * Math.PI * 2;
  const start = { x: loc.x + Math.cos(yaw) * 14, y: Math.min(loc.y + 20, 310), z: loc.z + Math.sin(yaw) * 14 };
  let entity;
  try {
    entity = player.dimension.spawnEntity(ID.drone, start);
  } catch {
    give(player, items);
    player.sendMessage("§e[Craftnet Market] The drone couldn't take off here, so your parcel was delivered by hand.");
    award(player, "first_purchase");
    return;
  }
  flights.set(String(nextId++), { entity, playerId: player.id, items, tick: 0, phase: "in", out: 0 });
  try { player.playSound("tc.drone", { volume: 0.9 }); } catch {}
}

function finish(f, player) {
  give(player, f.items);
  try { f.entity.setProperty("tc:carrying", false); } catch {}
  try { player.playSound("random.pop", { volume: 0.9, pitch: 0.8 }); } catch {}
  player.onScreenDisplay.setActionBar("§a[Craftnet Market] Parcel delivered!");
  award(player, "first_purchase");
  f.phase = "out";
}

system.runInterval(() => {
  if (!flights.size) return;
  const players = world.getAllPlayers();
  for (const [id, f] of flights) {
    f.tick++;
    const player = players.find((p) => p.id === f.playerId);
    const e = f.entity;
    if (!e?.isValid) {
      if (player && f.phase === "in") give(player, f.items);
      else if (!player && f.phase === "in") queueForLater(f);
      flights.delete(id);
      continue;
    }
    if (!player) {
      if (f.phase === "in") queueForLater(f);
      try { e.remove(); } catch {}
      flights.delete(id);
      continue;
    }
    const here = e.location;
    if (f.phase === "in") {
      const target = { x: player.location.x, y: player.location.y + 2.6, z: player.location.z };
      const dx = target.x - here.x, dy = target.y - here.y, dz = target.z - here.z;
      const d = Math.hypot(dx, dy, dz);
      if (d < 0.8) {
        finish(f, player);
      } else if (f.tick > ECONOMY.deliverySeconds * 20 || e.dimension.id !== player.dimension.id) {
        finish(f, player);
        try { e.remove(); } catch {}
        flights.delete(id);
        continue;
      } else {
        const step = Math.min(d, d > 6 ? 0.55 : 0.3);
        const next = { x: here.x + (dx / d) * step, y: here.y + (dy / d) * step, z: here.z + (dz / d) * step };
        try { e.teleport(next, { facingLocation: { x: target.x, y: next.y, z: target.z } }); } catch {}
      }
    } else {
      f.out++;
      try { e.teleport({ x: here.x + 0.15, y: here.y + 0.4, z: here.z + 0.1 }); } catch {}
      if (f.out > 60) {
        try { e.remove(); } catch {}
        flights.delete(id);
        continue;
      }
    }
    if (f.tick % 30 === 0) {
      try { e.dimension.playSound("tc.drone", e.location, { volume: 0.8 }); } catch {}
    }
  }
}, 1);

function queueForLater(f) {
  db.deliveries ??= [];
  db.deliveries.push({ playerId: f.playerId, items: f.items });
  markDirty();
}

/** Gives parcels that could not be delivered while the player was away. */
export function deliverQueued(player) {
  if (!db.deliveries?.length) return;
  const mine = db.deliveries.filter((d) => d.playerId === player.id);
  if (!mine.length) return;
  db.deliveries = db.deliveries.filter((d) => d.playerId !== player.id);
  markDirty();
  for (const d of mine) give(player, d.items);
  player.sendMessage("§a[Craftnet Market] Parcels that arrived while you were away are in your inventory.");
}

/** Removes drones left over from a previous session (script state is lost on reload). */
export function clearStrayDrones() {
  for (const dimId of ["minecraft:overworld", "minecraft:nether", "minecraft:the_end"]) {
    try {
      for (const e of world.getDimension(dimId).getEntities({ type: ID.drone })) e.remove();
    } catch {}
  }
}
