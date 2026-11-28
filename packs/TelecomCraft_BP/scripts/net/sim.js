// Author: HumanlyInfinite
import { world } from "@minecraft/server";
import { POWER, RACK, MAST } from "../config.js";
import { SIDES, posKey, parseKey, blockAt, dimension } from "../lib/util.js";
import { db, markDirty } from "../lib/store.js";
import { ID, KIND_BLOCK } from "./defs.js";
import { unregisterNode, batteryLevel } from "./registry.js";

/**
 * Live (not saved) results of the last network solve. Other modules read it.
 */
export const live = {
  /** posKey -> summary of the power network the block belongs to */
  netInfo: new Map(),
  /** node key -> powered this second */
  powered: new Map(),
  rackOnline: new Map(),
  rackThrottled: new Map(),
  modemOnline: new Map(),
  /** generator node key -> burning this second */
  burning: new Map(),
  /** solar node key -> 0..1 sunlight factor this second */
  solarNow: new Map(),
  /** node key -> { complete, powered, linked, online, lineLength } */
  mastStatus: new Map(),
  /** online masts: { key, dim, x, y, z } (antenna centre) */
  masts: [],
  /** concurrent calls the whole network can carry */
  capacity: 0,
  raining: false,
  solves: 0,
};

world.afterEvents.weatherChange.subscribe((ev) => {
  if (ev.dimension === "minecraft:overworld") live.raining = String(ev.newWeather) !== "Clear";
});

// ---------------------------------------------------------------------------

export function rackLoad(n) {
  if (!n || (n.cpu <= 0 && n.ram <= 0)) return 0;
  return POWER.load.rackBase + POWER.load.cpu * n.cpu + POWER.load.fan * n.fans;
}

export function rackCapacity(n, throttled) {
  const cap = Math.min(n.ram * RACK.callsPerRam, n.cpu * RACK.callsPerCpu);
  return throttled ? Math.floor(cap / 2) : cap;
}

/** @param {import("@minecraft/server").Dimension} dim */
export function mastComplete(dim, p) {
  for (let i = 1; i <= MAST.segments; i++) {
    const b = blockAt(dim, { x: p.x, y: p.y + i, z: p.z });
    if (!b || b.typeId !== ID.mastSegment) return false;
  }
  const top = blockAt(dim, { x: p.x, y: p.y + MAST.segments + 1, z: p.z });
  return !!top && top.typeId === ID.mastAntenna;
}

function solarFactor(dim, p) {
  const t = world.getTimeOfDay();
  if (t >= 12000) return 0;
  let f = Math.max(0, Math.sin((Math.PI * t) / 12000));
  if (dim.id !== "minecraft:overworld") return 0;
  try {
    const top = dim.getTopmostBlock({ x: p.x, z: p.z });
    if (top && top.y > p.y) return 0; // shaded
  } catch {}
  if (live.raining) f *= POWER.solarRainFactor;
  return f;
}

function setState(block, state, value) {
  try {
    if (block.permutation.getState(state) !== value) block.setPermutation(block.permutation.withState(state, value));
  } catch {}
}

// ---------------------------------------------------------------------------

function solvePowerNetwork(dim, startKey, visited) {
  const start = parseKey(startKey);
  const nodes = [startKey];
  const cables = [];
  /** @type {{x:number,y:number,z:number}[]} */
  const queue = [start];
  visited.add(startKey);
  let guard = 0;
  while (queue.length && guard++ < 6000) {
    const p = queue.pop();
    for (const s of SIDES) {
      const np = { x: p.x + s.dx, y: p.y + s.dy, z: p.z + s.dz };
      const nk = posKey(dim.id, np);
      if (visited.has(nk)) continue;
      const node = db.nodes[nk];
      if (node && node.k !== "mast_part") {
        visited.add(nk);
        nodes.push(nk);
        queue.push(np);
        continue;
      }
      const b = blockAt(dim, np);
      if (b && b.typeId === ID.powerCable) {
        visited.add(nk);
        cables.push(nk);
        queue.push(np);
      }
    }
  }

  const gens = [], solars = [], batteries = [], consumers = [];
  let demand = 0;
  for (const k of nodes) {
    const n = db.nodes[k];
    if (!n) continue;
    switch (n.k) {
      case "coal_generator": gens.push(k); break;
      case "solar_panel": solars.push(k); break;
      case "battery_bank": batteries.push(k); break;
      case "server_rack": {
        const l = rackLoad(n);
        if (l > 0) { consumers.push([k, l]); demand += l; }
        break;
      }
      case "modem": consumers.push([k, POWER.load.modem]); demand += POWER.load.modem; break;
      case "mast_base": {
        if (live.mastStatus.get(k)?.complete) { consumers.push([k, POWER.load.mast]); demand += POWER.load.mast; }
        break;
      }
    }
  }

  let solar = 0;
  for (const k of solars) {
    const p = parseKey(k);
    const f = solarFactor(dim, p);
    live.solarNow.set(k, f);
    solar += POWER.solarOutput * f;
  }

  let room = 0, stored = 0;
  for (const k of batteries) {
    room += POWER.batteryCapacity - db.nodes[k].stored;
    stored += db.nodes[k].stored;
  }
  const needFuel = demand > solar || room > 1;
  let coal = 0;
  for (const k of gens) {
    const n = db.nodes[k];
    const burning = needFuel && n.fuel > 0;
    live.burning.set(k, burning);
    if (burning) {
      n.fuel = Math.max(0, n.fuel - 1);
      coal += POWER.coalGeneratorOutput;
    }
    const b = blockAt(dim, parseKey(k));
    if (b) setState(b, "tc:lit", burning);
  }

  const supply = solar + coal;
  let balance = supply - demand; // TE/t
  let powered = true;
  if (balance >= 0 && batteries.length) {
    // charge evenly
    let left = balance * 20;
    const share = left / batteries.length;
    for (const k of batteries) {
      const n = db.nodes[k];
      const add = Math.min(share, POWER.batteryRate * 20, POWER.batteryCapacity - n.stored);
      n.stored += add;
      left -= add;
    }
  } else if (balance < 0) {
    const need = -balance * 20;
    let avail = 0;
    for (const k of batteries) avail += Math.min(POWER.batteryRate * 20, db.nodes[k].stored);
    if (avail >= need && need > 0) {
      for (const k of batteries) {
        const n = db.nodes[k];
        const part = Math.min(POWER.batteryRate * 20, n.stored);
        n.stored = Math.max(0, n.stored - (part / avail) * need);
      }
    } else {
      powered = false;
    }
  }
  stored = 0;
  for (const k of batteries) {
    const n = db.nodes[k];
    stored += n.stored;
    const b = blockAt(dim, parseKey(k));
    if (b) setState(b, "tc:level", batteryLevel(n.stored));
  }

  const info = {
    supply, demand, solar, coal, powered,
    stored, capacity: batteries.length * POWER.batteryCapacity,
    generators: gens.length, solars: solars.length, batteries: batteries.length,
    consumers: consumers.length, cables: cables.length, members: nodes.length,
  };
  for (const k of nodes) live.netInfo.set(k, info);
  for (const k of cables) live.netInfo.set(k, info);
  for (const [k] of consumers) live.powered.set(k, powered);
}

function findLink(dim, base) {
  // Walk copper lines from the mast base to find a modem.
  const startKey = posKey(dim.id, base);
  const seen = new Set([startKey]);
  const queue = [{ ...base, d: 0 }];
  let modems = [];
  let length = 0;
  while (queue.length) {
    const p = queue.shift();
    for (const s of SIDES) {
      const np = { x: p.x + s.dx, y: p.y + s.dy, z: p.z + s.dz };
      const nk = posKey(dim.id, np);
      if (seen.has(nk)) continue;
      seen.add(nk);
      const node = db.nodes[nk];
      if (node && node.k === "modem") {
        modems.push(nk);
        continue;
      }
      const b = blockAt(dim, np);
      if (b && b.typeId === ID.copperLine && p.d < MAST.maxLineRun) {
        length = Math.max(length, p.d + 1);
        queue.push({ ...np, d: p.d + 1 });
      }
    }
  }
  return { modems, length };
}

// ---------------------------------------------------------------------------
// Status lamps: 0 = red, 1 = yellow, 2 = green
//   red    no wired connection to what the machine needs (or it cannot run at all)
//   yellow connected but under-powered, running hot, or not fully set up
//   green  everything it needs is connected and working
// ---------------------------------------------------------------------------

/** A consumer is "wired" when its power network contains at least one source. */
function hasSource(info) {
  return !!info && info.members > 1 && info.generators + info.solars + info.batteries > 0;
}

function isRackNear(dimId, p) {
  for (const s of SIDES) {
    if (db.nodes[posKey(dimId, { x: p.x + s.dx, y: p.y + s.dy, z: p.z + s.dz })]?.k === "server_rack") return true;
  }
  return false;
}

export function lampFor(dim, key, n) {
  const info = live.netInfo.get(key);
  const p = parseKey(key);
  switch (n.k) {
    case "coal_generator":
      if (!info || info.members < 2 || n.fuel <= 0) return 0;
      return n.fuel < 30 || !info.powered ? 1 : 2;
    case "solar_panel":
      if (!info || info.members < 2) return 0;
      return (live.solarNow.get(key) ?? 0) < 0.2 ? 1 : 2;
    case "battery_bank":
      if (!info || info.members < 2) return 0;
      return n.stored / POWER.batteryCapacity < 0.1 || !info.powered ? 1 : 2;
    case "server_rack":
      if (!hasSource(info) || n.overheated) return 0;
      return live.powered.get(key) !== true || n.cpu <= 0 || n.ram <= 0 || live.rackThrottled.get(key) ? 1 : 2;
    case "modem":
      if (!hasSource(info) || !isRackNear(dim.id, p)) return 0;
      return live.powered.get(key) !== true || !live.modemOnline.get(key) ? 1 : 2;
    case "mast_base": {
      const st = live.mastStatus.get(key);
      if (!hasSource(info) || !st || !st.modems) return 0;
      return !st.complete || !st.powered || !st.linked ? 1 : 2;
    }
  }
  return undefined;
}

function keyHash(key) {
  let h = 0;
  for (let i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) | 0;
  return Math.abs(h);
}

function puff(dim, id, loc) {
  try { dim.spawnParticle(id, loc); } catch {}
}

/** Sounds and particles so a running machine can be heard and seen. */
function ambience(dim, key, n, p) {
  const loc = { x: p.x + 0.5, y: p.y + 0.5, z: p.z + 0.5 };
  let near;
  try { near = dim.getPlayers({ location: loc, maxDistance: 30 }); } catch { return; }
  if (!near.length) return;
  const t = live.solves;
  const phase = keyHash(key) % 4;
  const every = (secs) => (t + phase) % secs === 0;

  if (n.k === "coal_generator" && live.burning.get(key)) {
    if (every(2)) dim.playSound("tc.generator", loc, { volume: 1 }); // 2s engine loop
    puff(dim, "minecraft:basic_smoke_particle", { x: loc.x, y: p.y + 1.15, z: loc.z });
    if (every(2)) puff(dim, "minecraft:lava_particle", { x: loc.x + 0.1, y: p.y + 0.9, z: loc.z - 0.1 });
  } else if (n.k === "server_rack") {
    if (n.overheated) {
      if (every(4)) dim.playSound("tc.alarm", loc, { volume: 1 });
    } else if (live.rackOnline.get(key)) {
      const hot = live.rackThrottled.get(key);
      if (every(2)) dim.playSound("tc.rack_hum", loc, { volume: hot ? 1 : 0.8, pitch: hot ? 1.18 : 1 });
      if (hot) puff(dim, "minecraft:basic_smoke_particle", { x: loc.x, y: p.y + 1.05, z: loc.z });
    }
  } else if (n.k === "mast_base") {
    const st = live.mastStatus.get(key);
    if (!st || !st.complete) return;
    const top = { x: loc.x, y: p.y + MAST.segments + 1.8, z: loc.z };
    if (st.online) {
      if (every(3)) dim.playSound("tc.mast_ping", top, { volume: 1 });
      puff(dim, "minecraft:endrod", top);
    } else if (st.powered && !st.linked) {
      if (every(6)) dim.playSound("tc.mast_fault", top, { volume: 1 });
    }
  }
}

export function solve() {
  live.netInfo.clear();
  live.powered.clear();
  const nextMasts = [];
  let capacity = 0;

  // group nodes by dimension, drop nodes whose block has gone
  const byDim = new Map();
  for (const [key, n] of Object.entries(db.nodes)) {
    const p = parseKey(key);
    if (!byDim.has(p.dim)) byDim.set(p.dim, []);
    byDim.get(p.dim).push(key);
  }

  for (const [dimId, keys] of byDim) {
    const dim = dimension(dimId);
    if (!dim) continue;
    const loaded = [];
    for (const key of keys) {
      const n = db.nodes[key];
      const b = blockAt(dim, parseKey(key));
      if (!b) continue; // chunk not loaded: keep its saved state, skip it this second
      const expect = KIND_BLOCK[n.k];
      if (expect && b.typeId !== expect) {
        unregisterNode(key);
        continue;
      }
      loaded.push(key);
    }

    // mast structure first (it decides the mast's power draw)
    for (const key of loaded) {
      const n = db.nodes[key];
      if (n.k !== "mast_base") continue;
      const complete = mastComplete(dim, parseKey(key));
      const prev = live.mastStatus.get(key) ?? {};
      live.mastStatus.set(key, { ...prev, complete });
    }

    const visited = new Set();
    for (const key of loaded) {
      if (!visited.has(key) && db.nodes[key]) solvePowerNetwork(dim, key, visited);
    }

    // server racks
    for (const key of loaded) {
      const n = db.nodes[key];
      if (!n || n.k !== "server_rack") continue;
      const powered = live.powered.get(key) === true;
      const working = powered && n.cpu > 0;
      if (working) {
        n.heat += RACK.heatPerCpu * n.cpu - (RACK.coolPerFan * n.fans + RACK.passiveCool);
      } else {
        n.heat -= RACK.unpoweredCool;
      }
      n.heat = Math.max(0, Math.min(RACK.shutdownAt, n.heat));
      const b = blockAt(dim, parseKey(key));
      if (n.heat >= RACK.shutdownAt && !n.overheated) {
        n.overheated = true;
        if (b) {
          try { dim.playSound("tc.alarm", b.center()); } catch {}
        }
      }
      if (n.overheated && n.heat <= RACK.restartBelow) n.overheated = false;
      const online = powered && n.cpu > 0 && n.ram > 0 && !n.overheated;
      const throttled = online && n.heat >= RACK.throttleAt;
      live.rackOnline.set(key, online);
      live.rackThrottled.set(key, throttled);
      if (online) capacity += rackCapacity(n, throttled);
    }

    // modems
    for (const key of loaded) {
      const n = db.nodes[key];
      if (!n || n.k !== "modem") continue;
      const p = parseKey(key);
      let rackOk = false;
      for (const s of SIDES) {
        const nk = posKey(dimId, { x: p.x + s.dx, y: p.y + s.dy, z: p.z + s.dz });
        if (live.rackOnline.get(nk)) rackOk = true;
      }
      const online = live.powered.get(key) === true && rackOk;
      live.modemOnline.set(key, online);
    }

    // masts
    for (const key of loaded) {
      const n = db.nodes[key];
      if (!n || n.k !== "mast_base") continue;
      const p = parseKey(key);
      const st = live.mastStatus.get(key) ?? { complete: false };
      const powered = live.powered.get(key) === true;
      const link = findLink(dim, p);
      const linked = link.modems.some((m) => live.modemOnline.get(m));
      const online = st.complete && powered && linked;
      live.mastStatus.set(key, { complete: st.complete, powered, linked, online, lineLength: link.length, modems: link.modems.length });
      if (st.complete) {
        const top = blockAt(dim, { x: p.x, y: p.y + MAST.segments + 1, z: p.z });
        if (top) setState(top, "tc:online", online);
      }
      if (online) nextMasts.push({ key, dim: dimId, x: p.x + 0.5, y: p.y + MAST.segments + 1.5, z: p.z + 0.5 });
    }

    // status lamps + ambience (sound and particles) for every machine
    for (const key of loaded) {
      const n = db.nodes[key];
      if (!n) continue;
      const p = parseKey(key);
      const b = blockAt(dim, p);
      if (!b) continue;
      const lamp = lampFor(dim, key, n);
      if (lamp !== undefined) setState(b, "tc:lamp", lamp);
      try { ambience(dim, key, n, p); } catch {}
    }
  }

  live.masts = nextMasts;
  live.capacity = capacity;
  live.solves++;
  if (byDim.size) markDirty(); // fuel, stored energy and heat changed
}
