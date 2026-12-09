// Author: HumanlyInfinite
// Credits (the Craftnet currency), the ISP data plans and operator payouts.
// Balances live in the world database so transfers work while a player is offline.
import { world } from "@minecraft/server";
import { ECONOMY, PLANS, RACK } from "../config.js";
import { db, markDirty } from "../lib/store.js";
import { dayNumber, clockText, parseKey } from "../lib/util.js";
import { live, tierOf } from "../net/sim.js";
import { award, awardById } from "../achievements.js";

/** @typedef {{bal:number, hist:{t:string, d:number, what:string}[], plan:string, used:number, day:number}} Account */

/** @returns {Account} */
export function account(playerId) {
  db.bank ??= {};
  let a = db.bank[playerId];
  if (!a) {
    a = { bal: ECONOMY.startBalance, hist: [{ t: `Day ${dayNumber()}`, d: ECONOMY.startBalance, what: "Welcome bonus" }], plan: "free", used: 0, day: dayNumber() };
    db.bank[playerId] = a;
    markDirty();
  }
  return a;
}

export function balance(playerId) {
  return Math.floor(account(playerId).bal);
}

export function fmtCr(n) {
  return `${Math.floor(n).toLocaleString()} ${ECONOMY.short}`;
}

/** Adds (or with a negative amount, takes) credits. Returns false if it would go below zero. */
export function pay(playerId, amount, what) {
  const a = account(playerId);
  if (a.bal + amount < 0) return false;
  a.bal += amount;
  a.hist.unshift({ t: `Day ${dayNumber()} ${clockText()}`, d: amount, what });
  a.hist = a.hist.slice(0, 15);
  markDirty();
  if (a.bal >= 1000) {
    const pl = world.getAllPlayers().find((p) => p.id === playerId);
    if (pl) award(pl, "tycoon");
  }
  return true;
}

/** Set by the tycoon: players with an open loan can't send Credits away (no hiding money from the bank). */
export const transferHooks = { block: (/** @type {string} */ fromId) => "" };

export function transfer(fromId, toId, amount, fromName, toName) {
  if (!(amount > 0) || fromId === toId) return false;
  if (transferHooks.block(fromId)) return false;
  if (!pay(fromId, -amount, `Sent to ${toName}`)) return false;
  pay(toId, amount, `From ${fromName}`);
  return true;
}

// ---- data plans -------------------------------------------------------------

export function planOf(playerId) {
  const a = account(playerId);
  rollDay(playerId, a);
  return PLANS.find((p) => p.id === a.plan) ?? PLANS[0];
}

/** New in-game day: reset usage and bill the plan (downgrade if unpaid). */
function rollDay(playerId, a) {
  const today = dayNumber();
  if (a.day === today) return;
  a.day = today;
  a.used = 0;
  const plan = PLANS.find((p) => p.id === a.plan) ?? PLANS[0];
  if (plan.price > 0 && !pay(playerId, -plan.price, `${plan.name} plan (day ${today})`)) {
    a.plan = "free";
    const pl = world.getAllPlayers().find((p) => p.id === playerId);
    pl?.sendMessage(`§e[TeleCraft ISP] Not enough Credits for the ${plan.name} plan. You are on the Free plan now.`);
  }
  markDirty();
}

export function dataLeft(playerId) {
  const plan = planOf(playerId);
  return plan.mbPerDay - account(playerId).used;
}

/** Uses data; returns false when the daily cap is reached. */
export function useData(playerId, mb) {
  const a = account(playerId);
  const plan = planOf(playerId);
  if (a.used + mb > plan.mbPerDay) return false;
  a.used += mb;
  markDirty();
  return true;
}

/** Switches plan and charges today's price straight away. */
export function setPlan(playerId, planId) {
  const plan = PLANS.find((p) => p.id === planId);
  if (!plan) return { ok: false, reason: "Unknown plan." };
  const a = account(playerId);
  if (a.plan === planId) return { ok: false, reason: "You are already on that plan." };
  if (plan.price > 0 && !pay(playerId, -plan.price, `${plan.name} plan (day ${dayNumber()})`)) {
    return { ok: false, reason: `You need ${fmtCr(plan.price)}.` };
  }
  a.plan = planId;
  a.day = dayNumber();
  markDirty();
  return { ok: true };
}

export function fmtMb(mb) {
  if (mb === Infinity) return "Unlimited";
  return mb >= 1000 ? `${(mb / 1000).toFixed(1)} GB` : `${Math.max(0, Math.round(mb))} MB`;
}

// ---- operator payouts ---------------------------------------------------------

/** Every few minutes the owners of working towers and racks are paid. */
export function payOperators() {
  const pay2 = new Map();
  const add = (owner, n) => owner && pay2.set(owner, (pay2.get(owner) ?? 0) + n);
  for (const t of live.towers) {
    const n = db.nodes[t.key];
    if (!n?.owner || db.ent?.[n.owner]) continue; // enterprises earn from their customers instead
    const users = live.towerUsers.get(t.key) ?? 0;
    add(n.owner, ECONOMY.towerBase * tierOf(n.k).tier + ECONOMY.towerPerUser * users);
  }
  for (const [key, online] of live.rackOnline) {
    if (!online) continue;
    const n = db.nodes[key];
    if (n?.owner && parseKey(key)) {
      add(n.owner, ECONOMY.rackPay);
      if ((n.gpu ?? 0) + (n.agpu ?? 0) > 0) {
        add(n.owner, RACK.gpuPay * (n.gpu ?? 0) + RACK.agpuPay * (n.agpu ?? 0));
        awardById(n.owner, "number_cruncher");
        if ((n.agpu ?? 0) > 0) awardById(n.owner, "next_gen");
      }
    }
  }
  for (const [owner, amount] of pay2) {
    pay(owner, amount, "Network operator income");
    const pl = world.getAllPlayers().find((p) => p.id === owner);
    pl?.onScreenDisplay.setActionBar(`§6+${fmtCr(amount)} §7network income`);
  }
}
