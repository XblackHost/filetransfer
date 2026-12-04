// Author: HumanlyInfinite
// Live rule overrides for the admin menu. Every tuning table in config.js can be edited in game;
// changes are saved in the world (db.rules) and applied again each time the world loads.
import * as CFG from "../config.js";
import { db, markDirty } from "../lib/store.js";

/** Tables the admin can edit, with a short description each. */
export const TABLES = {
  TYCOON: { obj: CFG.TYCOON, about: "Customers, growth, churn, purchases, maintenance, grid price" },
  SERVICES: { obj: CFG.SERVICES, about: "Licence prices, daily fees, market size, load" },
  CREDIT: { obj: CFG.CREDIT, about: "Credit score start, limits and changes" },
  LOANS: { obj: CFG.LOANS, about: "Loan sizes, interest, late fees, misses to bankruptcy" },
  ECONOMY: { obj: CFG.ECONOMY, about: "Starting Credits, payouts, prices" },
  POWER: { obj: CFG.POWER, about: "Generator output, fuel, machine power draw" },
  RACK: { obj: CFG.RACK, about: "Rack parts, heat, PSU budget, idle power" },
  GREEN: { obj: CFG.GREEN, about: "Wind, hydro, poles, grid supply limit" },
  COOLING: { obj: CFG.COOLING, about: "Chillers, air conditioners, climate" },
  STORM: { obj: CFG.STORM, about: "Lightning outages" },
  GAS_SUPPLIER: { obj: CFG.GAS_SUPPLIER, about: "Trader visits, shop prices, refill and contract prices" },
  SMART_NET: { obj: CFG.SMART_NET, about: "Smartphone app failures on bad signal" },
};

/** @param {any} v */
const isLeaf = (v) => typeof v === "number" || typeof v === "boolean";

/**
 * Flattens a table into editable fields: numbers and booleans, up to 3 levels deep.
 * @returns {{path:string, label:string, value:number|boolean}[]}
 */
export function fieldsOf(obj, prefix = "", labelPrefix = "", depth = 0) {
  /** @type {{path:string, label:string, value:number|boolean}[]} */
  const out = [];
  if (!obj || typeof obj !== "object" || depth > 3) return out;
  for (const [k, v] of Object.entries(obj)) {
    const path = prefix ? `${prefix}.${k}` : k;
    const name = Array.isArray(obj) && v && typeof v === "object" && "id" in v ? String(v.id) : k;
    const label = labelPrefix ? `${labelPrefix}.${name}` : name;
    if (isLeaf(v)) out.push({ path, label, value: v });
    else if (v && typeof v === "object") out.push(...fieldsOf(v, path, label, depth + 1));
  }
  return out;
}

function setPath(obj, path, value) {
  const parts = path.split(".");
  let o = obj;
  for (let i = 0; i < parts.length - 1; i++) {
    o = o?.[parts[i]];
    if (!o || typeof o !== "object") return false;
  }
  const last = parts[parts.length - 1];
  if (!(last in o) || !isLeaf(o[last])) return false;
  o[last] = value;
  return true;
}

/** Original values, captured before any override is applied. */
const DEFAULTS = Object.fromEntries(Object.entries(TABLES).map(([n, t]) => [n, JSON.parse(JSON.stringify(t.obj))]));

/** Re-applies every saved override (call after the world data loads). */
export function applyRules() {
  db.rules ??= {};
  let n = 0;
  for (const [table, paths] of Object.entries(db.rules)) {
    const t = TABLES[table];
    if (!t || !paths || typeof paths !== "object") continue;
    for (const [path, v] of Object.entries(paths)) if (setPath(t.obj, path, v)) n++;
  }
  return n;
}

/** Saves and applies one rule. */
export function setRule(table, path, value) {
  const t = TABLES[table];
  if (!t || !setPath(t.obj, path, value)) return false;
  db.rules ??= {};
  const saved = (db.rules[table] ??= {});
  const def = fieldsOf(DEFAULTS[table]).find((f) => f.path === path)?.value;
  if (def === value) delete saved[path];
  else saved[path] = value;
  markDirty();
  return true;
}

export function defaultOf(table, path) {
  return fieldsOf(DEFAULTS[table]).find((f) => f.path === path)?.value;
}

/** Puts a whole table back to the shipped values. */
export function resetTable(table) {
  const t = TABLES[table];
  if (!t) return;
  for (const f of fieldsOf(DEFAULTS[table])) setPath(t.obj, f.path, f.value);
  if (db.rules) delete db.rules[table];
  markDirty();
}

export function changedCount(table) {
  return Object.keys(db.rules?.[table] ?? {}).length;
}
