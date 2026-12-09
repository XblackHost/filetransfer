// Author: HumanlyInfinite
// The once-a-second network solve: power grids (cables, wind, hydro, the pole grid and
// breakers), racks with their parts, heat and climate, modems, fiber, home networks
// (routers, switches, coax, Ethernet, Wi-Fi), towers (all tiers), desktop PCs, docks,
// storms, status lamps and machine ambience.
import { world } from "@minecraft/server";
import { POWER, RACK, MAST, COOLING, STORM, GREEN, WIRED } from "../config.js";
import { SIDES, posKey, parseKey, blockAt, dimension } from "../lib/util.js";
import { db, markDirty } from "../lib/store.js";
import { ID, KIND_BLOCK, TOWER_BY_KIND, STRUCT_BY_KIND, isTowerKind, isStructKind } from "./defs.js";
import { unregisterNode, batteryLevel } from "./registry.js";
import { walkLine, repeaterOn } from "./lines.js";
import { awardNear } from "../achievements.js";
import { machineSound } from "../world/headphones.js";

/**
 * Live (not saved) results of the last network solve. Other modules read it.
 */
/** Set by the tycoon module: may this owner draw from the Electricity Grid right now? */
export const gridHooks = { allowed: (/** @type {string|undefined} */ owner) => false };
/** Set by the tycoon: AI services make an owner's racks run hotter and draw more power. */
export const rackHooks = {
  strain: (/** @type {string|undefined} */ owner) => /** @type {{heat:number, power:number}|undefined} */ (undefined),
  /** 0..1: how busy the owner's business keeps their racks (set by the tycoon module) */
  util: (/** @type {string|undefined} */ owner) => 0,
};
/** rack key -> users it served last second (rackUsers is rebuilt every solve) */
const prevRackUsers = new Map();

/** CPUs and GPUs only work as hard as the traffic asks: an idle rack draws its floor. */
/** Processors in a rack (Redstone Core CPUs + Advanced Processors). */
export function cpusOf(n) { return (n?.cpu ?? 0) + (n?.acpu ?? 0); }
/** RAM sticks in a rack (RAM + DDR5). */
export function ramsOf(n) { return (n?.ram ?? 0) + (n?.ddr5 ?? 0); }
/** Calls the rack's processors can handle. */
function cpuCalls(n) { return RACK.callsPerCpu * (n?.cpu ?? 0) + RACK.callsPerAcpu * (n?.acpu ?? 0); }
/** Calls the rack's memory can handle. */
function ramCalls(n) { return RACK.callsPerRam * (n?.ram ?? 0) + RACK.callsPerDdr5 * (n?.ddr5 ?? 0); }
/** Heat per second the rack's processors and GPUs make at full duty. */
export function rackChipHeat(n) {
  return RACK.heatPerCpu * (n?.cpu ?? 0) + RACK.heatPerAcpu * (n?.acpu ?? 0) + RACK.heatPerGpu * (n?.gpu ?? 0) + RACK.heatPerAgpu * (n?.agpu ?? 0);
}

function rackDuty(n) {
  const u = Math.max(0, Math.min(1, n?.util ?? 1));
  return RACK.idleFloor + (1 - RACK.idleFloor) * u;
}

/** Updates the rack's smoothed utilisation from last second's users and its owner's business. */
function updateRackUtil(key, n) {
  const calls = Math.max(1, cpuCalls(n) + ramCalls(n));
  const users = prevRackUsers.get(key) ?? 0;
  const target = Math.min(1, Math.max(users / calls, rackHooks.util(n.owner) ?? 0));
  const cur = typeof n.util === "number" ? n.util : target;
  n.util = Math.round((cur + (target - cur) * 0.3) * 1000) / 1000;
}

export const live = {
  /** grid connection key -> TE/t drawn this second (billed by the tycoon module) */
  gridDraw: new Map(),
  /** grid connection key -> TE drawn since the tycoon last billed it */
  gridUsed: new Map(),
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
  /** generator key -> TE/t made this second (wind and hydro turbines) */
  greenNow: new Map(),
  /** rack key -> why it cannot boot (PSU overload), only while overloaded */
  rackOverload: new Map(),
  /** rack key -> throughput in kbps (base + network cards) */
  rackKbps: new Map(),
  /** rack key -> users on wired links this second (PCs, Wi-Fi routers); phones are added by the signal tick */
  rackUsers: new Map(),
  /** router / switch key -> { online, type, kbps, rack, ports, used, why } */
  routerLink: new Map(),
  /** online Wi-Fi routers: { key, dim, x, y, z, radius, type, kbps, rack } */
  wifi: [],
  /** wifi key -> devices using it (filled by the signal tick and laptops) */
  wifiUsers: new Map(),
  dockActive: new Map(),
  airconActive: new Map(),
  /** utility pole wires to draw: { dim, a:{x,y,z}, b:{x,y,z} } */
  wires: [],
  /** transformer key -> number of poles its grid crosses (only when linked to another transformer) */
  gridLinked: new Map(),
  /** rack key -> "hot" | "mild" | "cold" */
  climate: new Map(),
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

const part = (n, f) => n?.[f] ?? 0;

/** Rack draw before PSU savings. */
export function rackRawLoad(n) {
  if (!n || (cpusOf(n) <= 0 && ramsOf(n) <= 0)) return 0;
  const chips = POWER.load.cpu * n.cpu + POWER.load.gpu * part(n, "gpu") + POWER.load.acpu * part(n, "acpu") + POWER.load.agpu * part(n, "agpu");
  const base = POWER.load.rackBase + chips * rackDuty(n) + POWER.load.fan * n.fans + POWER.load.ddr5 * part(n, "ddr5") +
    POWER.load.nic * part(n, "nic") + POWER.load.storage * part(n, "storage") + POWER.load.water * part(n, "water");
  return base * (rackHooks.strain(n.owner)?.power ?? 1);
}

/** What the rack actually draws (each PSU saves 10%). */
export function rackLoad(n) {
  return Math.round(rackRawLoad(n) * (1 - RACK.psuSaving * part(n, "psu")) * 10) / 10;
}

/** How much the rack's power supplies can deliver. */
export function rackBudget(n) {
  return RACK.psuBudget + RACK.psuPerUnit * part(n, "psu");
}

/** Throughput in kbps (base + network cards), halved while throttled. */
export function rackThroughput(n, throttled) {
  const mbps = RACK.baseMbps + RACK.nicMbps * part(n, "nic");
  return (throttled ? mbps / 2 : mbps) * 1000;
}

/** Biome climate of a block: hot (desert, badlands, savanna, the Nether), cold (snowy, icy, the End) or mild. */
export function climateAt(dim, p) {
  if (dim.id === "minecraft:nether") return "hot";
  if (dim.id === "minecraft:the_end") return "cold";
  try {
    const id = String(dim.getBiome(p)?.id ?? "").toLowerCase();
    if (/desert|mesa|badlands|savanna/.test(id)) return "hot";
    if (/frozen|ice|snow|cold|grove|peaks|jagged/.test(id)) return "cold";
  } catch {}
  return "mild";
}

const climateCache = new Map();
export function climateOf(dim, key) {
  let c = climateCache.get(key);
  if (!c) {
    c = climateAt(dim, parseKey(key));
    climateCache.set(key, c);
  }
  return c;
}

function isWater(b) {
  return !!b && (b.typeId === "minecraft:water" || b.typeId === "minecraft:flowing_water");
}

function isFlowing(b) {
  if (!isWater(b)) return false;
  if (b.typeId === "minecraft:flowing_water") return true;
  try { return Number(b.permutation.getState(/** @type {any} */ ("liquid_depth")) ?? 0) > 0; } catch { return false; }
}

const waterNearCache = new Map();
/** Is there water within `r` blocks? (cached for 10 seconds) */
function waterNear(dim, key, r) {
  const c = waterNearCache.get(key);
  if (c && live.solves - c.t < 10) return c.v;
  const p = parseKey(key);
  let v = false;
  for (let dx = -r; dx <= r && !v; dx++) for (let dy = -r; dy <= r && !v; dy++) for (let dz = -r; dz <= r && !v; dz++) {
    if (isWater(blockAt(dim, { x: p.x + dx, y: p.y + dy, z: p.z + dz }))) v = true;
  }
  waterNearCache.set(key, { t: live.solves, v });
  return v;
}

/** Wind turbine output (TE/t): higher is windier, rain and storms add more. */
export function windOutput(dim, p, complete) {
  if (!complete || dim.id === "minecraft:nether") return 0;
  const hub = p.y + GREEN.windSegments + 1;
  let out = GREEN.windBase + (hub - 64) * GREEN.windPerBlock;
  out = Math.max(2, Math.min(GREEN.windMax, out));
  if (dim.id === "minecraft:overworld") {
    if (live.thunder) out *= GREEN.windThunder;
    else if (live.raining) out *= GREEN.windRain;
  }
  // a rotor boxed in by blocks catches no wind
  let blocked = 0;
  for (const s of SIDES) {
    if (s.dy !== 0) continue;
    const b = blockAt(dim, { x: p.x + s.dx, y: hub, z: p.z + s.dz });
    if (b && !b.isAir) blocked++;
  }
  if (blocked >= 3) out *= 0.25;
  return Math.round(Math.min(GREEN.windMax, out) * 10) / 10;
}

/** Hydro turbine output (TE/t): flowing water on its sides, more for water falling on top. */
export function hydroOutput(dim, p) {
  let out = 0;
  for (const s of SIDES) {
    const b = blockAt(dim, { x: p.x + s.dx, y: p.y + s.dy, z: p.z + s.dz });
    if (s.dy === 1) { if (isFlowing(b)) out += GREEN.hydroFalling; }
    else if (s.dy === 0 && isFlowing(b)) out += GREEN.hydroPerFlow;
  }
  return Math.min(GREEN.hydroMax, out);
}

export function rackCapacity(n, throttled) {
  const cap = Math.min(ramCalls(n), cpuCalls(n));
  return throttled ? Math.floor(cap / 2) : cap;
}

/** Tier info for a tower node kind (Tier I for unknown). */
export function tierOf(kind) {
  return TOWER_BY_KIND[kind] ?? TOWER_BY_KIND.mast_base;
}

/**
 * Is the structure above `p` (tower, wind turbine or utility pole) fully built?
 * @param {import("@minecraft/server").Dimension} dim
 */
export function towerComplete(dim, p, kind = "mast_base") {
  const t = STRUCT_BY_KIND[kind] ?? tierOf(kind);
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
  if (climateOf(dim, posKey(dim.id, p)) === "hot") f *= POWER.solarHotBonus;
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
    case "router": return POWER.load.router;
    case "network_switch": return POWER.load.switch;
    case "repeater": return POWER.load.repeater;
    case "wifi_router": return POWER.load.wifi;
    case "charging_dock": return POWER.load.dock;
    case "air_conditioner": return POWER.load.aircon;
    default:
      if (isTowerKind(n.k)) return live.towerStatus.get(key)?.complete && !n.outage ? tierOf(n.k).load : 0;
      return 0;
  }
}

// ---------------------------------------------------------------------------

/** Nodes that never join a power network by touching it. */
const NO_TOUCH = new Set(["mast_part", "utility_pole"]);

/**
 * The pole grid of one dimension: complete utility poles link to poles within reach,
 * and each Transformer links to the nearest pole within 3 blocks.
 * @returns {{group: Map<string, number>, size: Map<number, number>, members: Map<number, string[]>}}
 *   group: transformer key -> pole group id
 */
function buildPoleGrid(dim, loaded) {
  const poles = loaded.filter((k) => db.nodes[k]?.k === "utility_pole" && live.towerStatus.get(k)?.complete);
  const tops = poles.map((k) => { const p = parseKey(k); return { k, x: p.x, y: p.y + GREEN.poleSegments + 1, z: p.z }; });
  const parent = tops.map((_, i) => i);
  const find = (i) => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  for (let i = 0; i < tops.length; i++) {
    for (let j = i + 1; j < tops.length; j++) {
      const a = tops[i], b = tops[j];
      if (Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) <= GREEN.poleReach) {
        parent[find(i)] = find(j);
        live.wires.push({ dim: dim.id, a: { x: a.x + 0.5, y: a.y + 0.8, z: a.z + 0.5 }, b: { x: b.x + 0.5, y: b.y + 0.8, z: b.z + 0.5 } });
      }
    }
  }
  const group = new Map();
  const members = new Map();
  const size = new Map();
  for (let i = 0; i < tops.length; i++) size.set(find(i), (size.get(find(i)) ?? 0) + 1);
  for (const k of loaded) {
    if (db.nodes[k]?.k !== "transformer") continue;
    const p = parseKey(k);
    let best = -1, bestD = 4;
    tops.forEach((t, i) => {
      const d = Math.max(Math.abs(t.x - p.x), Math.abs(t.z - p.z));
      if (d <= 3 && p.y >= t.y - GREEN.poleSegments - 2 && p.y <= t.y && d < bestD) { best = i; bestD = d; }
    });
    if (best < 0) continue;
    const g = find(best);
    group.set(k, g);
    if (!members.has(g)) members.set(g, []);
    /** @type {string[]} */ (members.get(g)).push(k);
  }
  return { group, size, members };
}

function solvePowerNetwork(dim, startKey, visited, grid) {
  const start = parseKey(startKey);
  const nodes = [startKey];
  const cables = [];
  /** @type {{x:number,y:number,z:number}[]} */
  const queue = [start];
  visited.add(startKey);
  const sn = db.nodes[startKey];
  if (sn && ((sn.k === "breaker" && !sn.closed) || NO_TOUCH.has(sn.k))) {
    // an open breaker (or a pole) conducts nothing: it is a network of its own
    live.netInfo.set(startKey, { supply: 0, demand: 0, solar: 0, coal: 0, green: 0, powered: false, stored: 0, capacity: 0,
      generators: 0, solars: 0, batteries: 0, greens: 0, consumers: 0, cables: 0, members: 1, poles: 0 });
    return;
  }
  let poleCount = 0;
  const crossedGroups = new Set();
  let guard = 0;
  const joinTransformers = (tk) => {
    const g = grid.group.get(tk);
    if (g === undefined) return;
    const others = grid.members.get(g) ?? [];
    if (others.length < 2 || crossedGroups.has(g)) return;
    crossedGroups.add(g);
    poleCount += grid.size.get(g) ?? 0;
    for (const ok of others) {
      if (visited.has(ok)) continue;
      visited.add(ok);
      nodes.push(ok);
      queue.push(parseKey(ok));
    }
  };
  if (sn?.k === "transformer") joinTransformers(startKey);
  while (queue.length && guard++ < 8000) {
    const p = /** @type {{x:number,y:number,z:number}} */ (queue.pop());
    for (const s of SIDES) {
      const np = { x: p.x + s.dx, y: p.y + s.dy, z: p.z + s.dz };
      const nk = posKey(dim.id, np);
      if (visited.has(nk)) continue;
      const node = db.nodes[nk];
      if (node && node.k === "breaker" && !node.closed) continue; // open: does not conduct
      if (node && !NO_TOUCH.has(node.k)) {
        visited.add(nk);
        nodes.push(nk);
        queue.push(np);
        if (node.k === "transformer") joinTransformers(nk);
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

  const gens = [], solars = [], batteries = [], consumers = [], breakers = [], grids = [];
  let demand = 0;
  let green = 0, greens = 0;
  for (const k of nodes) {
    const n = db.nodes[k];
    if (!n) continue;
    if (n.k === "coal_generator") gens.push(k);
    else if (n.k === "solar_panel") solars.push(k);
    else if (n.k === "battery_bank") batteries.push(k);
    else if (n.k === "grid_connection") grids.push(k);
    else if (n.k === "wind_turbine" || n.k === "hydro_turbine") {
      const p = parseKey(k);
      const out = n.k === "wind_turbine" ? windOutput(dim, p, !!live.towerStatus.get(k)?.complete) : hydroOutput(dim, p);
      live.greenNow.set(k, out);
      green += out;
      greens++;
    } else {
      if (n.k === "breaker") breakers.push(k);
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
  const loss = crossedGroups.size ? 1 - GREEN.lineLoss : 1;
  solar *= loss;
  green *= loss;
  // Electricity Grid: bought power fills the gap before any coal is burned
  let bought = 0;
  const gridOk = grids.filter((k) => gridHooks.allowed(db.nodes[k]?.owner));
  if (gridOk.length) {
    const want = Math.max(0, demand - solar - green);
    bought = Math.min(want, GREEN.gridMax * gridOk.length);
    for (const k of gridOk) {
      live.gridDraw.set(k, bought / gridOk.length);
      live.gridUsed.set(k, (live.gridUsed.get(k) ?? 0) + (bought / gridOk.length) * 20); // TE per second
    }
  }
  for (const k of grids) if (!gridOk.includes(k)) live.gridDraw.delete(k);
  const needFuel = demand > solar + green + bought || room > 1;
  let coal = 0;
  for (const k of gens) {
    const n = db.nodes[k];
    const burning = needFuel && n.fuel > 0;
    live.burning.set(k, burning);
    if (burning) {
      n.fuel = Math.max(0, n.fuel - 1);
      coal += POWER.coalGeneratorOutput * loss;
    }
    const b = blockAt(dim, parseKey(k));
    if (b) setState(b, "tc:lit", burning);
  }

  const supply = solar + coal + green + bought;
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
    supply, demand, solar, coal, green, bought, grids: gridOk.length, powered,
    stored, capacity: batteries.length * POWER.batteryCapacity,
    generators: gens.length, solars: solars.length, batteries: batteries.length, greens,
    consumers: consumers.length, cables: cables.length, members: nodes.length, poles: poleCount,
  };
  for (const k of nodes) live.netInfo.set(k, info);
  for (const k of cables) live.netInfo.set(k, info);
  for (const [k, load] of consumers) live.powered.set(k, powered && (load > 0 || hasSource(info)));
  if (crossedGroups.size) for (const k of nodes) if (db.nodes[k]?.k === "transformer") live.gridLinked.set(k, poleCount);

  // breakers trip when the network is overloaded, cutting it in two so one side keeps power
  if (!powered && demand > 0 && hasSource(info)) {
    for (const k of breakers) {
      const n = db.nodes[k];
      if (!n.closed) continue;
      n.closed = false;
      n.tripped = true;
      markDirty();
      const b = blockAt(dim, parseKey(k));
      if (b) {
        setState(b, "tc:closed", false);
        machineSound(dim, "random.click", b.center(), { volume: 1, pitch: 0.6 }, undefined, 16);
        try { dim.spawnParticle("minecraft:lava_particle", b.center()); } catch {}
      }
    }
  }
}

// ---------------------------------------------------------------------------
// Status lamps: 0 = red, 1 = yellow, 2 = green
//   red    no wired connection to what the machine needs (or it cannot run at all)
//   yellow connected but under-powered, running hot, or not fully set up
//   green  everything it needs is connected and working
// ---------------------------------------------------------------------------

/** A consumer is "wired" when its power network contains at least one source. */
export function hasSource(info) {
  return !!info && info.members > 1 && info.generators + info.solars + info.batteries + (info.greens ?? 0) + (info.grids ?? 0) > 0;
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
      return !on || cpusOf(n) <= 0 || ramsOf(n) <= 0 || live.rackThrottled.get(key) ? 1 : 2;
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
    case "wind_turbine":
    case "hydro_turbine": {
      if (!info || info.members < 2) return 0;
      const out = live.greenNow.get(key) ?? 0;
      if (out <= 0) return 0;
      return out < 8 ? 1 : 2;
    }
    case "utility_pole":
      return live.towerStatus.get(key)?.complete ? 2 : 1;
    case "transformer":
      if (!info || info.members < 2) return 0;
      return live.gridLinked.get(key) ? 2 : 1;
    case "breaker":
      if (!n.closed) return n.tripped ? 0 : 1;
      return 2;
    case "router":
    case "network_switch": {
      if (!hasSource(info)) return 0;
      const l = live.routerLink.get(key);
      if (!on || !l) return 1;
      return l.online ? (l.overflow ? 1 : 2) : 0;
    }
    case "repeater":
      if (!hasSource(info)) return 0;
      return on ? 2 : 1;
    case "wifi_router": {
      if (!hasSource(info)) return 0;
      const l = live.routerLink.get(key);
      return !on ? 1 : l?.online ? 2 : 0;
    }
    case "charging_dock":
      if (!hasSource(info)) return 0;
      return on ? 2 : 1;
    case "air_conditioner":
      if (!hasSource(info)) return 0;
      return !on || !live.airconActive.get(key) ? 1 : 2;
    case "grid_connection":
      if (!gridHooks.allowed(n.owner)) return 0;
      return info && info.members > 1 ? 2 : 1;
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
    if (every(2)) machineSound(dim, "tc.generator", loc, { volume: 1 }, near); // 2s engine loop
    puff(dim, "minecraft:basic_smoke_particle", { x: loc.x, y: p.y + 1.15, z: loc.z });
    if (every(2)) puff(dim, "minecraft:lava_particle", { x: loc.x + 0.1, y: p.y + 0.9, z: loc.z - 0.1 });
  } else if (n.k === "server_rack") {
    if (n.overheated) {
      if (every(4)) machineSound(dim, "tc.alarm", loc, { volume: 1 }, near);
    } else if (live.rackOnline.get(key)) {
      const hot = live.rackThrottled.get(key);
      if (every(2)) machineSound(dim, "tc.rack_hum", loc, { volume: hot ? 1 : 0.8, pitch: hot ? 1.18 : 1 }, near);
      if (hot) puff(dim, "minecraft:basic_smoke_particle", { x: loc.x, y: p.y + 1.05, z: loc.z });
    }
  } else if (n.k === "air_conditioner" && live.airconActive.get(key)) {
    if (every(2)) machineSound(dim, "tc.chiller", loc, { volume: 0.6, pitch: 1.2 }, near);
  } else if (n.k === "hydro_turbine" && (live.greenNow.get(key) ?? 0) > 0) {
    if (every(3)) machineSound(dim, "tc.chiller", loc, { volume: 0.5, pitch: 0.6 }, near);
    puff(dim, "minecraft:water_splash_particle_manual", { x: loc.x, y: p.y + 1.05, z: loc.z });
  } else if (n.k === "wind_turbine" && (live.greenNow.get(key) ?? 0) > 0) {
    if (every(4)) machineSound(dim, "tc.chiller", { x: loc.x, y: p.y + GREEN.windSegments + 1.5, z: loc.z }, { volume: 0.5, pitch: 0.5 }, near);
  } else if (n.k === "chiller" && live.chillerActive.get(key)) {
    if (every(2)) machineSound(dim, "tc.chiller", loc, { volume: 0.9 }, near);
    if (every(3)) puff(dim, "minecraft:white_smoke_particle", { x: loc.x, y: p.y + 1.1, z: loc.z });
  } else if (isTowerKind(n.k)) {
    const st = live.towerStatus.get(key);
    if (!st || !st.complete) return;
    const t2 = tierOf(n.k);
    const top = { x: loc.x, y: p.y + t2.segments + 1.8, z: loc.z };
    if (n.outage) {
      if (every(2)) puff(dim, "minecraft:lava_particle", top);
      if (every(5)) machineSound(dim, "tc.mast_fault", top, { volume: 1, pitch: 0.8 }, near);
      puff(dim, "minecraft:basic_smoke_particle", top);
    } else if (st.online) {
      if (every(3)) machineSound(dim, "tc.mast_ping", top, { volume: 1, pitch: 0.9 + t2.tier * 0.1 }, near);
      puff(dim, "minecraft:endrod", top);
    } else if (st.powered && !st.linked) {
      if (every(6)) machineSound(dim, "tc.mast_fault", top, { volume: 1 }, near);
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

export function strike(dim, key, n) {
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
  machineSound(dim, "tc.alarm", { x: p.x + 0.5, y: p.y + 1, z: p.z + 0.5 }, { volume: 1 });
  const msg = `§c[TeleCraft NOC] Lightning hit the ${t.name} at ${p.x}, ${p.z}. It is OFF AIR. §7Fix it with a Repair Kit, and put a Lightning Rod near the antenna.`;
  for (const pl of world.getAllPlayers()) {
    try { pl.sendMessage(msg); } catch {}
  }
}

// ---------------------------------------------------------------------------
// The solve
// ---------------------------------------------------------------------------

const prev = { racks: new Set(), towers: new Set(), onts: new Set(), burning: new Set(), green: new Set(), grid: new Set(), routers: new Set(), wifi: new Set() };

function within(a, b, r) {
  return Math.abs(a.x - b.x) <= r && Math.abs(a.y - b.y) <= r && Math.abs(a.z - b.z) <= r;
}

/** Old racks (from before rack parts existed) get the new part counters. */
function normaliseRack(n) {
  for (const f of ["gpu", "storage", "psu", "nic", "water", "acpu", "ddr5", "agpu"]) if (typeof n[f] !== "number") n[f] = 0;
}

export function solve() {
  live.netInfo.clear();
  live.powered.clear();
  live.chilled.clear();
  live.pcLink.clear();
  live.greenNow.clear();
  live.rackOverload.clear();
  live.rackKbps.clear();
  prevRackUsers.clear();
  for (const [k, v] of live.rackUsers) prevRackUsers.set(k, v);
  live.rackUsers.clear();
  live.routerLink.clear();
  live.dockActive.clear();
  live.airconActive.clear();
  live.gridLinked.clear();
  live.wires = [];
  repeaterOn.clear();
  const nextTowers = [];
  const nextWifi = [];
  let capacity = 0;
  const now = { racks: new Set(), towers: new Set(), onts: new Set(), burning: new Set(), green: new Set(), grid: new Set(), routers: new Set(), wifi: new Set() };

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
    loaded.sort(); // stable order: ports are handed out first come, first served
    const kindOf = (k) => db.nodes[k]?.k;

    // structures first (a tower's draw and a turbine's output depend on it)
    for (const key of loaded) {
      const n = db.nodes[key];
      if (!isStructKind(n.k)) continue;
      const complete = towerComplete(dim, parseKey(key), n.k);
      live.towerStatus.set(key, { ...(live.towerStatus.get(key) ?? {}), complete });
    }

    const grid = buildPoleGrid(dim, loaded);
    const visited = new Set();
    for (const key of loaded) {
      if (!visited.has(key) && db.nodes[key]) solvePowerNetwork(dim, key, visited, grid);
    }
    for (const key of loaded) if (kindOf(key) === "repeater" && live.powered.get(key) === true) repeaterOn.add(key);

    // chillers and air conditioners: cool every rack within range
    const racks = loaded.filter((k) => kindOf(k) === "server_rack");
    for (const key of loaded) {
      const n = db.nodes[key];
      if (!n || (n.k !== "chiller" && n.k !== "air_conditioner")) continue;
      const p = parseKey(key);
      let active = false;
      if (live.powered.get(key) === true) {
        let cool, r;
        if (n.k === "chiller") {
          let water = false;
          for (const s of SIDES) if (isWater(blockAt(dim, { x: p.x + s.dx, y: p.y + s.dy, z: p.z + s.dz }))) water = true;
          cool = COOLING.chillerCool * (water ? COOLING.waterBonus : 1);
          r = COOLING.chillerRadius;
        } else {
          cool = COOLING.airconCool * COOLING.climate[climateOf(dim, key)].aircon;
          r = COOLING.airconRadius;
        }
        for (const rk of racks) {
          if (within(parseKey(rk), p, r)) {
            live.chilled.set(rk, (live.chilled.get(rk) ?? 0) + cool);
            active = true;
          }
        }
      }
      (n.k === "chiller" ? live.chillerActive : live.airconActive).set(key, active);
    }

    // server racks: parts, power budget, heat (with climate) and heat spreading between touching racks
    let racksOnlineHere = [];
    for (const key of racks) {
      const n = db.nodes[key];
      normaliseRack(n);
      updateRackUtil(key, n);
      const climate = climateOf(dim, key);
      live.climate.set(key, climate);
      const cl = COOLING.climate[climate];
      const powered = live.powered.get(key) === true;
      const overload = rackLoad(n) > rackBudget(n);
      if (overload) live.rackOverload.set(key, `Needs ${rackLoad(n)} TE/t but its power supply gives ${rackBudget(n)}. Install a PSU.`);
      const working = powered && cpusOf(n) > 0 && !overload;
      const chill = live.chilled.get(key) ?? 0;
      const water = n.water > 0 && waterNear(dim, key, 2) ? RACK.waterCool * n.water : 0;
      if (working) {
        n.heat += rackChipHeat(n) * rackDuty(n) * (rackHooks.strain(n.owner)?.heat ?? 1) + cl.heat - (RACK.coolPerFan * n.fans + RACK.passiveCool * cl.passive + chill + water);
      } else {
        n.heat -= RACK.unpoweredCool * cl.passive + chill + water;
      }
      n.heat = Math.max(0, Math.min(RACK.shutdownAt, n.heat));
    }
    // heat flows from hot racks into touching cooler racks
    for (const key of racks) {
      const n = db.nodes[key];
      for (const nk of neighbours(dimId, parseKey(key))) {
        const o = db.nodes[nk];
        if (!o || o.k !== "server_rack" || nk < key) continue;
        const flow = (n.heat - o.heat) * RACK.spread;
        n.heat -= flow;
        o.heat += flow;
      }
    }
    for (const key of racks) {
      const n = db.nodes[key];
      const powered = live.powered.get(key) === true;
      const b = blockAt(dim, parseKey(key));
      if (n.heat >= RACK.shutdownAt && !n.overheated) {
        n.overheated = true;
        if (b) {
          machineSound(dim, "tc.alarm", b.center());
        }
      }
      if (n.overheated && n.heat <= RACK.restartBelow) n.overheated = false;
      const online = powered && cpusOf(n) > 0 && ramsOf(n) > 0 && !n.overheated && !live.rackOverload.has(key);
      const throttled = online && n.heat >= RACK.throttleAt;
      live.rackOnline.set(key, online);
      live.rackThrottled.set(key, throttled);
      if (online) {
        capacity += rackCapacity(n, throttled);
        live.rackKbps.set(key, rackThroughput(n, throttled));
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

    // ---- home networks ------------------------------------------------------
    const MODEM = new Set(["modem"]);
    /**
     * Internet straight from the line: an ONT next to it (fiber), coax to a modem (cable),
     * or a modem next to it / copper line to a modem (DSL).
     * @returns {{online:boolean, type:string, kbps:number, rack?:string, why:string}}
     */
    const lineLink = (p, coax) => {
      const near = neighbours(dimId, p);
      const ont = near.find((k) => live.ontOnline.get(k));
      if (ont) return { online: true, type: "fiber", kbps: WIRED.speed.fiber, rack: live.oltOnline.get(live.ontOnline.get(ont)), why: "" };
      if (coax) {
        const cw = walkLine(dim, p, ID.coaxCable, MODEM, WIRED.maxCoaxRun);
        const m = cw.found.find((f) => live.modemOnline.get(f.key));
        if (m) return { online: true, type: "cable", kbps: WIRED.speed.cable, rack: live.modemOnline.get(m.key), why: "" };
      }
      const modem = near.find((k) => live.modemOnline.get(k));
      if (modem) return { online: true, type: "dsl", kbps: WIRED.speed.dsl, rack: live.modemOnline.get(modem), why: "" };
      const walk = walkLine(dim, p, ID.copperLine, MODEM, MAST.maxLineRun);
      const m = walk.found.find((f) => live.modemOnline.get(f.key));
      if (m) return { online: true, type: "dsl", kbps: WIRED.speed.dsl, rack: live.modemOnline.get(m.key), why: "" };
      let why = "No internet: connect an ONT (fiber), coax or copper line to a Modem, or Ethernet to a Router.";
      if (walk.found.length) why = "The modem at the end of the line is offline (check its rack).";
      else if (near.some((k) => db.nodes[k]?.k === "ont")) why = "The ONT next to it has no fiber link to an online OLT.";
      if (walk.blocked) why = "A Line Repeater on the line has no power.";
      return { online: false, type: "", kbps: 0, why };
    };

    // routers: internet from the line, 4 ports
    for (const key of loaded) {
      if (kindOf(key) !== "router") continue;
      const powered = live.powered.get(key) === true;
      const l = powered ? lineLink(parseKey(key), true) : { online: false, type: "", kbps: 0, why: "No power." };
      live.routerLink.set(key, { ...l, ports: WIRED.routerPorts, used: 0, upstream: undefined });
      if (l.online) now.routers.add(key);
    }

    /**
     * Ethernet upstream for a device: the first online router/switch it reaches that has a free port.
     * Takes the port. @returns the upstream link or a reason.
     */
    const ETH_UP = new Set(["router", "network_switch"]);
    const takePort = (key) => {
      const walk = walkLine(dim, parseKey(key), ID.ethernetCable, ETH_UP, WIRED.maxEthernetRun);
      const ups = walk.found.filter((f) => f.key !== key && live.routerLink.get(f.key)?.online);
      if (!ups.length) {
        if (walk.blocked) return { why: "A Line Repeater on the Ethernet line has no power." };
        return { why: walk.found.length ? "The router at the end of the Ethernet cable is offline." : "" };
      }
      const free = ups.find((f) => { const l = live.routerLink.get(f.key); return l.used < l.ports; });
      if (!free) {
        const up = live.routerLink.get(ups[0].key);
        up.overflow = true;
        return { why: `Every port on that ${up.kindName ?? "router"} is in use. Add a Network Switch.` };
      }
      const up = live.routerLink.get(free.key);
      up.used++;
      return { up, key: free.key };
    };

    // switches: Ethernet to an online router or switch (switches can chain), 8 ports, use one upstream port
    const switches = loaded.filter((k) => kindOf(k) === "network_switch");
    for (const key of switches) live.routerLink.set(key, { online: false, type: "", kbps: 0, why: "No Ethernet to an online Router.", ports: WIRED.switchPorts, used: 0, kindName: "switch" });
    for (const k of loaded) { const l = live.routerLink.get(k); if (l && kindOf(k) === "router") l.kindName = "router"; }
    for (let pass = 0; pass < 3; pass++) {
      for (const key of switches) {
        const me = live.routerLink.get(key);
        if (me.online) continue;
        if (live.powered.get(key) !== true) { me.why = "No power."; continue; }
        const r = takePort(key);
        if (r.up) Object.assign(me, { online: true, type: r.up.type, kbps: r.up.kbps, rack: r.up.rack, why: "", upstream: r.key });
        else if (r.why) me.why = r.why;
      }
    }

    // desktop PCs: ONT (fiber) > Ethernet to a router > coax (cable) > modem/copper (DSL)
    for (const key of loaded) {
      if (kindOf(key) !== "desktop_pc") continue;
      const p = parseKey(key);
      const powered = live.powered.get(key) === true;
      /** @type {{online:boolean, type:string, kbps:number, rack?:string, why:string, via?:string}} */
      let link = { online: false, type: "", kbps: 0, why: "No power." };
      if (powered) {
        const near = neighbours(dimId, p);
        const ont = near.find((k) => live.ontOnline.get(k));
        if (ont) {
          link = lineLink(p, false);
        } else {
          const r = takePort(key);
          if (r.up) link = { online: true, type: r.up.type, kbps: r.up.kbps, rack: r.up.rack, why: "", via: r.key };
          else {
            link = lineLink(p, true);
            if (!link.online && r.why) link.why = r.why;
          }
        }
      }
      live.pcLink.set(key, link);
      if (link.online && link.rack) live.rackUsers.set(link.rack, (live.rackUsers.get(link.rack) ?? 0) + 1);
    }

    // Wi-Fi routers: powered + Ethernet to a router or switch
    for (const key of loaded) {
      if (kindOf(key) !== "wifi_router") continue;
      const p = parseKey(key);
      let l = { online: false, type: "", kbps: 0, why: "No power.", ports: 0, used: 0 };
      if (live.powered.get(key) === true) {
        const r = takePort(key);
        if (r.up) l = { online: true, type: r.up.type, kbps: r.up.kbps, rack: r.up.rack, why: "", ports: 0, used: 0 };
        else l.why = r.why || "No Ethernet cable to an online Router or Switch.";
      }
      live.routerLink.set(key, l);
      if (l.online) {
        nextWifi.push({ key, dim: dimId, x: p.x + 0.5, y: p.y + 0.5, z: p.z + 0.5, radius: WIRED.wifiRadius, type: l.type, kbps: l.kbps, rack: l.rack });
        now.wifi.add(key);
      }
    }

    // charging docks
    for (const key of loaded) if (kindOf(key) === "charging_dock") live.dockActive.set(key, live.powered.get(key) === true);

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
      const copperModem = t.backhaul.includes("copper") ? copper.found.find((f) => live.modemOnline.get(f.key)) : undefined;
      const fiberOlt = t.backhaul.includes("fiber") ? fiber.found.find((f) => live.oltOnline.get(f.key)) : undefined;
      const copperOk = !!copperModem;
      const fiberOk = !!fiberOlt;
      const linked = copperOk || fiberOk;
      const online = st.complete && powered && linked && !n.outage;
      const endpoints = (t.backhaul.includes("copper") ? copper.found.length : 0) + (t.backhaul.includes("fiber") ? fiber.found.length : 0);
      const rack = fiberOlt ? live.oltOnline.get(fiberOlt.key) : copperModem ? live.modemOnline.get(copperModem.key) : undefined;
      live.towerStatus.set(key, {
        complete: st.complete, powered, linked, online, outage: !!n.outage,
        backhaul: fiberOk ? "fiber" : copperOk ? "copper" : "", rack,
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
        nextTowers.push({ key, dim: dimId, x: p.x + 0.5, y: p.y + t.segments + 1.5, z: p.z + 0.5, range: t.range, gen: t.gen, tier: t.tier, kbps: t.kbps, rack });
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
      if ((live.greenNow.get(key) ?? 0) > 0) now.green.add(key);
      if (live.gridLinked.get(key)) now.grid.add(key);
      try { ambience(dim, key, n, p); } catch {}
    }

    // achievements for things that just came online (players nearby earn them)
    try {
      for (const k of now.burning) if (!prev.burning.has(k)) awardNear(dim, parseKey(k), "first_power");
      for (const k of now.green) if (!prev.green.has(k)) { awardNear(dim, parseKey(k), "first_power"); awardNear(dim, parseKey(k), "clean_energy"); }
      for (const k of now.grid) if (!prev.grid.has(k)) awardNear(dim, parseKey(k), "on_the_grid", 48);
      for (const k of now.routers) if (!prev.routers.has(k)) awardNear(dim, parseKey(k), "home_network");
      for (const k of now.wifi) if (!prev.wifi.has(k)) awardNear(dim, parseKey(k), "wireless");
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
        const near = racksOnlineHere.filter((rk) => within(parseKey(rk), cp, COOLING.chillerRadius));
        if (near.length >= 3 && live.solves % 10 === 0) awardNear(dim, cp, "data_center");
      }
    } catch {}
  }

  for (const k of Object.keys(prev)) prev[k] = now[k];
  live.towers = nextTowers;
  live.wifi = nextWifi;
  live.capacity = capacity;
  live.solves++;
  if (byDim.size) markDirty(); // fuel, stored energy and heat changed
}

/**
 * Speed (kbps) a user really gets: the link speed, shared with the other users of the
 * same tower or Wi-Fi router, and capped by the serving rack's throughput.
 * @param {number} linkKbps @param {number} sharers users on the same tower / Wi-Fi @param {string|undefined} rack
 */
export function effectiveKbps(linkKbps, sharers, rack) {
  let k = linkKbps / Math.max(1, sharers);
  if (rack) {
    const cap = live.rackKbps.get(rack);
    if (cap !== undefined) k = Math.min(k, cap / Math.max(1, live.rackUsers.get(rack) ?? 1));
  }
  return Math.max(1, Math.round(k));
}

export function fmtKbps(k) {
  if (k >= 1000000) return `${(k / 1000000).toFixed(k >= 10000000 ? 0 : 1)} Gbps`;
  if (k >= 1000) return `${(k / 1000).toFixed(k >= 10000 ? 0 : 1)} Mbps`;
  return `${Math.round(k)} kbps`;
}

/** Draws the utility pole wires as a sagging line of particles near players. */
export function drawWires() {
  for (const w of live.wires) {
    const dim = dimension(w.dim);
    if (!dim) continue;
    const mid = { x: (w.a.x + w.b.x) / 2, y: (w.a.y + w.b.y) / 2, z: (w.a.z + w.b.z) / 2 };
    let near;
    try { near = dim.getPlayers({ location: mid, maxDistance: 48 }); } catch { continue; }
    if (!near.length) continue;
    const len = Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y, w.b.z - w.a.z);
    const steps = Math.max(2, Math.ceil(len / 0.5));
    const sag = Math.min(1.6, len * 0.06);
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const pos = {
        x: w.a.x + (w.b.x - w.a.x) * t,
        y: w.a.y + (w.b.y - w.a.y) * t - sag * 4 * t * (1 - t),
        z: w.a.z + (w.b.z - w.a.z) * t,
      };
      try { dim.spawnParticle("tc:wire", pos); } catch {}
    }
  }
}
