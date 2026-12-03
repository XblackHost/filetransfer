// Author: HumanlyInfinite
// The once-a-second network solve: power grids, racks and cooling, modems, fiber,
// towers (all tiers), desktop PCs, storms, status lamps and machine ambience.
import { world } from "@minecraft/server";
import { POWER, RACK, MAST, COOLING, STORM } from "../config.js";
import { SIDES, posKey, parseKey, blockAt, dimension } from "../lib/util.js";
import { db, markDirty } from "../lib/store.js";
import { ID, KIND_BLOCK, TOWER_BY_KIND, isTowerKind } from "./defs.js";
import { unregisterNode, batteryLevel } from "./registry.js";
import { walkLine } from "./lines.js";
import { awardNear } from "../achievements.js";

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
  /** rack key -> heat removed by chillers this second */
  chilled: new Map(),
  /** modem/olt key -> rack key it serves (only while online) */
  modemOnline: new Map(),
  oltOnline: new Map(),
  /** ont key -> olt key (only while online) */
  ontOnline: new Map(),
  /** desktop pc key -> { online, type: "fiber"|"dsl"|"", kbps, rack, why } */
  pcLink: new Map(),
  chillerActive: new Map(),
  /** generator node key -> burning this second */
  burning: new Map(),
  /** solar node key -> 0..1 sunlight factor this second */
  solarNow: new Map(),
  /** tower base key -> status (see towerStep) */
  towerStatus: new Map(),
  /** online towers: { key, dim, x, y, z, range, gen, tier } (antenna centre) */
  towers: [],
  /** tower key -> phones using it (filled by the signal tick) */
  towerUsers: new Map(),
  /** concurrent calls the whole network can carry */
  capacity: 0,
  raining: false,
  thunder: false,
  solves: 0,
};

/** Kept for older callers: masts == towers. */
Object.defineProperty(live, "masts", { get: () => live.towers });

function applyWeather(w) {
  const s = String(w);
  live.raining = s !== "Clear";
  live.thunder = s === "Thunder";
}

world.afterEvents.weatherChange.subscribe((ev) => {
  if (ev.dimension === "minecraft:overworld") applyWeather(ev.newWeather);
});

export function readWeather() {
  // getWeather() is not in every stable API version: use it only when present.
  try {
    const dim = /** @type {any} */ (world.getDimension("minecraft:overworld"));
    if (typeof dim.getWeather === "function") applyWeather(dim.getWeather());
  } catch {}
}

// ---------------------------------------------------------------------------

export function rackLoad(n) {
  if (!n || (n.cpu <= 0 && n.ram <= 0)) return 0;
  return POWER.load.rackBase + POWER.load.cpu * n.cpu + POWER.load.fan * n.fans;
}

export function rackCapacity(n, throttled) {
  const cap = Math.min(n.ram * RACK.callsPerRam, n.cpu * RACK.callsPerCpu);
  return throttled ? Math.floor(cap / 2) : cap;
}

/** Tier info for a tower node kind (Tier I for unknown). */
export function tierOf(kind) {
  return TOWER_BY_KIND[kind] ?? TOWER_BY_KIND.mast_base;
}

/**
 * Is the tower above `p` fully built (all sections + antenna of its tier)?
 * @param {import("@minecraft/server").Dimension} dim
 */
export function towerComplete(dim, p, kind = "mast_base") {
  const t = tierOf(kind);
  for (let i = 1; i <= t.segments; i++) {
    const b = blockAt(dim, { x: p.x, y: p.y + i, z: p.z });
    if (!b || b.typeId !== t.segment) return false;
  }
  const top = blockAt(dim, { x: p.x, y: p.y + t.segments + 1, z: p.z });
  return !!top && top.typeId === t.antenna;
}

/** Back-compat name used by the Alpha code. */
export const mastComplete = (dim, p) => towerComplete(dim, p, "mast_base");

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

function neighbours(dimId, p) {
  return SIDES.map((s) => posKey(dimId, { x: p.x + s.dx, y: p.y + s.dy, z: p.z + s.dz }));
}

function nodeLoad(n, key) {
  switch (n.k) {
    case "server_rack": return rackLoad(n);
    case "modem": return POWER.load.modem;
    case "olt": return POWER.load.olt;
    case "ont": return POWER.load.ont;
    case "desktop_pc": return POWER.load.pc;
    case "chiller": return POWER.load.chiller;
    default:
      if (isTowerKind(n.k)) return live.towerStatus.get(key)?.complete && !n.outage ? tierOf(n.k).load : 0;
      return 0;
  }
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
  while (queue.length && guard++ < 8000) {
    const p = /** @type {{x:number,y:number,z:number}} */ (queue.pop());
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
    if (n.k === "coal_generator") gens.push(k);
    else if (n.k === "solar_panel") solars.push(k);
    else if (n.k === "battery_bank") batteries.push(k);
    else {
      const l = nodeLoad(n, k);
      consumers.push([k, l]);
      demand += l;
    }
  }

  let solar = 0;
  for (const k of solars) {
    const f = solarFactor(dim, parseKey(k));
    live.solarNow.set(k, f);
    solar += POWER.solarOutput * f;
  }

  let room = 0;
  for (const k of batteries) room += POWER.batteryCapacity - db.nodes[k].stored;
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
  const balance = supply - demand; // TE/t
  let powered = true;
  if (balance >= 0 && batteries.length) {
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
  let stored = 0;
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
  for (const [k, load] of consumers) live.powered.set(k, powered && (load > 0 || hasSource(info)));
}

// ---------------------------------------------------------------------------
// Status lamps: 0 = red, 1 = yellow, 2 = green
//   red    no wired connection to what the machine needs (or it cannot run at all)
//   yellow connected but under-powered, running hot, or not fully set up
//   green  everything it needs is connected and working
// ---------------------------------------------------------------------------

/** A consumer is "wired" when its power network contains at least one source. */
export function hasSource(info) {
  return !!info && info.members > 1 && info.generators + info.solars + info.batteries > 0;
}

function kindNear(dimId, p, kind) {
  return neighbours(dimId, p).some((k) => db.nodes[k]?.k === kind);
}

export function lampFor(dim, key, n) {
  const info = live.netInfo.get(key);
  const p = parseKey(key);
  const on = live.powered.get(key) === true;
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
      return !on || n.cpu <= 0 || n.ram <= 0 || live.rackThrottled.get(key) ? 1 : 2;
    case "modem":
      if (!hasSource(info) || !kindNear(dim.id, p, "server_rack")) return 0;
      return !on || !live.modemOnline.get(key) ? 1 : 2;
    case "olt":
      if (!hasSource(info) || !kindNear(dim.id, p, "server_rack")) return 0;
      return !on || !live.oltOnline.get(key) ? 1 : 2;
    case "ont": {
      const st = live.pcLink.get("ont:" + key);
      if (!hasSource(info) || !st?.olts) return 0;
      return !on || !live.ontOnline.get(key) ? 1 : 2;
    }
    case "chiller":
      if (!hasSource(info)) return 0;
      return !on || !live.chillerActive.get(key) ? 1 : 2;
    case "desktop_pc":
      if (!hasSource(info) || !on) return 0;
      return live.pcLink.get(key)?.online ? 2 : 1;
  }
  if (isTowerKind(n.k)) {
    const st = live.towerStatus.get(key);
    if (!hasSource(info) || !st || n.outage || !st.endpoints) return 0;
    return !st.complete || !st.powered || !st.linked ? 1 : 2;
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
  } else if (n.k === "chiller" && live.chillerActive.get(key)) {
    if (every(2)) dim.playSound("tc.chiller", loc, { volume: 0.9 });
    if (every(3)) puff(dim, "minecraft:white_smoke_particle", { x: loc.x, y: p.y + 1.1, z: loc.z });
  } else if (isTowerKind(n.k)) {
    const st = live.towerStatus.get(key);
    if (!st || !st.complete) return;
    const t2 = tierOf(n.k);
    const top = { x: loc.x, y: p.y + t2.segments + 1.8, z: loc.z };
    if (n.outage) {
      if (every(2)) puff(dim, "minecraft:lava_particle", top);
      if (every(5)) dim.playSound("tc.mast_fault", top, { volume: 1, pitch: 0.8 });
      puff(dim, "minecraft:basic_smoke_particle", top);
    } else if (st.online) {
      if (every(3)) dim.playSound("tc.mast_ping", top, { volume: 1, pitch: 0.9 + t2.tier * 0.1 });
      puff(dim, "minecraft:endrod", top);
    } else if (st.powered && !st.linked) {
      if (every(6)) dim.playSound("tc.mast_fault", top, { volume: 1 });
    }
  }
}

// ---------------------------------------------------------------------------
// Storms
// ---------------------------------------------------------------------------

function findRod(dim, top) {
  const r = STORM.rodRadius;
  for (let dy = -r; dy <= 2; dy++) {
    for (let dx = -r; dx <= r; dx++) {
      for (let dz = -r; dz <= r; dz++) {
        const b = blockAt(dim, { x: top.x + dx, y: top.y + dy, z: top.z + dz });
        if (b && b.typeId === "minecraft:lightning_rod") return b.location;
      }
    }
  }
  return undefined;
}

function strike(dim, key, n) {
  const p = parseKey(key);
  const t = tierOf(n.k);
  const top = { x: p.x, y: p.y + t.segments + 1, z: p.z };
  const rod = findRod(dim, top);
  const at = rod ?? top;
  try { dim.spawnEntity("minecraft:lightning_bolt", { x: at.x + 0.5, y: at.y + 1, z: at.z + 0.5 }); } catch {}
  if (rod) {
    awardNear(dim, top, "storm_proof", 48);
    return;
  }
  n.outage = true;
  markDirty();
  try { dim.playSound("tc.alarm", { x: p.x + 0.5, y: p.y + 1, z: p.z + 0.5 }, { volume: 1 }); } catch {}
  const msg = `§c[TeleCraft NOC] Lightning hit the ${t.name} at ${p.x}, ${p.z}. It is OFF AIR. §7Fix it with a Repair Kit, and put a Lightning Rod near the antenna.`;
  for (const pl of world.getAllPlayers()) {
    try { pl.sendMessage(msg); } catch {}
  }
}

// ---------------------------------------------------------------------------
// The solve
// ---------------------------------------------------------------------------

const prev = { racks: new Set(), towers: new Set(), onts: new Set(), burning: new Set() };

export function solve() {
  live.netInfo.clear();
  live.powered.clear();
  live.chilled.clear();
  live.pcLink.clear();
  const nextTowers = [];
  let capacity = 0;
  const now = { racks: new Set(), towers: new Set(), onts: new Set(), burning: new Set() };

  // group nodes by dimension
  const byDim = new Map();
  for (const key of Object.keys(db.nodes)) {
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

    // tower structure first (it decides the tower's power draw)
    for (const key of loaded) {
      const n = db.nodes[key];
      if (!isTowerKind(n.k)) continue;
      const complete = towerComplete(dim, parseKey(key), n.k);
      live.towerStatus.set(key, { ...(live.towerStatus.get(key) ?? {}), complete });
    }

    const visited = new Set();
    for (const key of loaded) {
      if (!visited.has(key) && db.nodes[key]) solvePowerNetwork(dim, key, visited);
    }

    // chillers: cool every rack within range
    for (const key of loaded) {
      const n = db.nodes[key];
      if (!n || n.k !== "chiller") continue;
      const p = parseKey(key);
      let active = false;
      if (live.powered.get(key) === true) {
        let water = false;
        for (const s of SIDES) {
          const b = blockAt(dim, { x: p.x + s.dx, y: p.y + s.dy, z: p.z + s.dz });
          if (b && (b.typeId === "minecraft:water" || b.typeId === "minecraft:flowing_water")) water = true;
        }
        const cool = COOLING.chillerCool * (water ? COOLING.waterBonus : 1);
        const r = COOLING.chillerRadius;
        for (const rk of loaded) {
          const rn = db.nodes[rk];
          if (!rn || rn.k !== "server_rack") continue;
          const rp = parseKey(rk);
          if (Math.abs(rp.x - p.x) <= r && Math.abs(rp.y - p.y) <= r && Math.abs(rp.z - p.z) <= r) {
            live.chilled.set(rk, (live.chilled.get(rk) ?? 0) + cool);
            active = true;
          }
        }
      }
      live.chillerActive.set(key, active);
    }

    // server racks
    let racksOnlineHere = [];
    for (const key of loaded) {
      const n = db.nodes[key];
      if (!n || n.k !== "server_rack") continue;
      const powered = live.powered.get(key) === true;
      const working = powered && n.cpu > 0;
      const chill = live.chilled.get(key) ?? 0;
      if (working) {
        n.heat += RACK.heatPerCpu * n.cpu - (RACK.coolPerFan * n.fans + RACK.passiveCool + chill);
      } else {
        n.heat -= RACK.unpoweredCool + chill;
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
      if (online) {
        capacity += rackCapacity(n, throttled);
        now.racks.add(key);
        racksOnlineHere.push(key);
      }
    }

    // modems and OLTs: online when powered and touching an online rack
    for (const key of loaded) {
      const n = db.nodes[key];
      if (!n || (n.k !== "modem" && n.k !== "olt")) continue;
      const p = parseKey(key);
      const rack = neighbours(dimId, p).find((k) => live.rackOnline.get(k));
      const online = live.powered.get(key) === true && !!rack;
      (n.k === "modem" ? live.modemOnline : live.oltOnline).set(key, online ? rack : undefined);
    }

    // ONTs: online when powered and fiber reaches an online OLT
    const OLT = new Set(["olt"]);
    for (const key of loaded) {
      const n = db.nodes[key];
      if (!n || n.k !== "ont") continue;
      const p = parseKey(key);
      const walk = walkLine(dim, p, ID.fiberCable, OLT, MAST.maxFiberRun);
      const olt = walk.found.find((f) => live.oltOnline.get(f.key));
      const online = live.powered.get(key) === true && !!olt;
      live.ontOnline.set(key, online ? olt?.key : undefined);
      live.pcLink.set("ont:" + key, { olts: walk.found.length, length: walk.length });
      if (online) now.onts.add(key);
    }

    // desktop PCs
    const MODEM = new Set(["modem"]);
    for (const key of loaded) {
      const n = db.nodes[key];
      if (!n || n.k !== "desktop_pc") continue;
      const p = parseKey(key);
      const powered = live.powered.get(key) === true;
      /** @type {{online:boolean, type:string, kbps:number, rack?:string, why:string}} */
      let link = { online: false, type: "", kbps: 0, why: powered ? "No internet: connect an ONT (fiber) or a Modem (DSL)." : "No power." };
      if (powered) {
        const near = neighbours(dimId, p);
        const ont = near.find((k) => live.ontOnline.get(k));
        const modem = near.find((k) => live.modemOnline.get(k));
        if (ont) {
          const olt = live.ontOnline.get(ont);
          link = { online: true, type: "fiber", kbps: 1000000, rack: live.oltOnline.get(olt), why: "" };
        } else if (modem) {
          link = { online: true, type: "dsl", kbps: 2000, rack: live.modemOnline.get(modem), why: "" };
        } else {
          const walk = walkLine(dim, p, ID.copperLine, MODEM, MAST.maxLineRun);
          const m = walk.found.find((f) => live.modemOnline.get(f.key));
          if (m) link = { online: true, type: "dsl", kbps: 2000, rack: live.modemOnline.get(m.key), why: "" };
          else if (walk.found.length) link.why = "The modem at the end of the line is offline (check its rack).";
          else if (near.some((k) => db.nodes[k]?.k === "ont")) link.why = "The ONT next to it has no fiber link to an online OLT.";
        }
      }
      live.pcLink.set(key, link);
    }

    // towers (every tier)
    const MODEMS = new Set(["modem"]);
    for (const key of loaded) {
      const n = db.nodes[key];
      if (!n || !isTowerKind(n.k)) continue;
      const t = tierOf(n.k);
      const p = parseKey(key);
      const st = live.towerStatus.get(key) ?? { complete: false };
      const powered = live.powered.get(key) === true;
      const copper = walkLine(dim, p, ID.copperLine, MODEMS, MAST.maxLineRun);
      const fiber = walkLine(dim, p, ID.fiberCable, OLT, MAST.maxFiberRun);
      const copperOk = t.backhaul.includes("copper") && copper.found.some((f) => live.modemOnline.get(f.key));
      const fiberOk = t.backhaul.includes("fiber") && fiber.found.some((f) => live.oltOnline.get(f.key));
      const linked = copperOk || fiberOk;
      const online = st.complete && powered && linked && !n.outage;
      const endpoints = (t.backhaul.includes("copper") ? copper.found.length : 0) + (t.backhaul.includes("fiber") ? fiber.found.length : 0);
      live.towerStatus.set(key, {
        complete: st.complete, powered, linked, online, outage: !!n.outage,
        backhaul: fiberOk ? "fiber" : copperOk ? "copper" : "",
        endpoints, copperOnly: !t.backhaul.includes("copper") && copper.found.length > 0 && fiber.found.length === 0,
        lineLength: fiberOk ? fiber.length : copper.length, modems: copper.found.length, olts: fiber.found.length,
      });
      if (st.complete) {
        const top = blockAt(dim, { x: p.x, y: p.y + t.segments + 1, z: p.z });
        if (top) setState(top, "tc:online", online);
        if (live.thunder && dimId === "minecraft:overworld" && !n.outage && Math.random() < STORM.strikeChancePerSecond) {
          strike(dim, key, n);
        }
      }
      if (online) {
        nextTowers.push({ key, dim: dimId, x: p.x + 0.5, y: p.y + t.segments + 1.5, z: p.z + 0.5, range: t.range, gen: t.gen, tier: t.tier });
        now.towers.add(key);
      }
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
      if (live.burning.get(key)) now.burning.add(key);
      try { ambience(dim, key, n, p); } catch {}
    }

    // achievements for things that just came online (players nearby earn them)
    try {
      for (const k of now.burning) if (!prev.burning.has(k)) awardNear(dim, parseKey(k), "first_power");
      for (const k of now.racks) if (!prev.racks.has(k)) awardNear(dim, parseKey(k), "rack_online");
      for (const k of now.onts) if (!prev.onts.has(k)) awardNear(dim, parseKey(k), "fiber_lit");
      for (const k of now.towers) {
        if (prev.towers.has(k)) continue;
        const t = tierOf(db.nodes[k].k);
        awardNear(dim, parseKey(k), "on_air");
        if (t.tier >= 2) awardNear(dim, parseKey(k), "gen_3g");
        if (t.tier >= 3) awardNear(dim, parseKey(k), "gen_4g");
        if (t.tier >= 4) awardNear(dim, parseKey(k), "gen_5g");
      }
      for (const [ck, active] of live.chillerActive) {
        if (!active || parseKey(ck).dim !== dimId) continue;
        const cp = parseKey(ck);
        const racks = racksOnlineHere.filter((rk) => {
          const rp = parseKey(rk);
          return Math.abs(rp.x - cp.x) <= COOLING.chillerRadius && Math.abs(rp.y - cp.y) <= COOLING.chillerRadius && Math.abs(rp.z - cp.z) <= COOLING.chillerRadius;
        });
        if (racks.length >= 3 && live.solves % 10 === 0) awardNear(dim, cp, "data_center");
      }
    } catch {}
  }

  prev.racks = now.racks; prev.towers = now.towers; prev.onts = now.onts; prev.burning = now.burning;
  live.towers = nextTowers;
  live.capacity = capacity;
  live.solves++;
  if (byDim.size) markDirty(); // fuel, stored energy and heat changed
}
