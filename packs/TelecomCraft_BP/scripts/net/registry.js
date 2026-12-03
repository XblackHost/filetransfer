// Author: HumanlyInfinite
import { db, markDirty } from "../lib/store.js";
import { POWER, TOWERS } from "../config.js";

// Every machine (not cables) is registered here with its saved state.
// Cables are found by walking the world, so they never need registering.

/** @type {Record<string, () => any>} */
const DEFAULTS = {
  coal_generator: () => ({ fuel: 0 }),
  solar_panel: () => ({}),
  battery_bank: () => ({ stored: 0 }),
  modem: () => ({}),
  server_rack: () => ({ cpu: 0, ram: 0, fans: 0, gpu: 0, storage: 0, psu: 0, nic: 0, water: 0, heat: 0, overheated: false }),
  olt: () => ({}),
  ont: () => ({}),
  chiller: () => ({}),
  desktop_pc: () => ({}),
  router: () => ({}),
  network_switch: () => ({}),
  repeater: () => ({}),
  wifi_router: () => ({}),
  charging_dock: () => ({}),
  hydro_turbine: () => ({}),
  transformer: () => ({}),
  breaker: () => ({ closed: true, tripped: false }),
  air_conditioner: () => ({}),
  grid_connection: () => ({}),
  wind_turbine: () => ({ built: false }),
  utility_pole: () => ({ built: false }),
};
for (const t of TOWERS) DEFAULTS[t.kind] = () => ({ built: false, outage: false });

/** @param {string} key @param {string} kind */
export function registerNode(key, kind) {
  const existing = db.nodes[key];
  if (existing && existing.k === kind) return existing;
  const make = DEFAULTS[kind];
  if (!make) return undefined;
  db.nodes[key] = { k: kind, ...make() };
  markDirty();
  return db.nodes[key];
}

/** Removes a node and returns the state it had (for refunds such as rack parts). */
export function unregisterNode(key) {
  const n = db.nodes[key];
  if (n) {
    delete db.nodes[key];
    markDirty();
  }
  return n;
}

export function getNode(key) {
  return db.nodes[key];
}

export function allNodes() {
  return Object.entries(db.nodes);
}

export function batteryLevel(stored) {
  if (stored <= 0) return 0;
  return Math.max(1, Math.min(4, Math.round((stored / POWER.batteryCapacity) * 4)));
}
