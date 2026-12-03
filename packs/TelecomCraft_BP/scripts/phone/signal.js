// Author: HumanlyInfinite
import { world, EquipmentSlot } from "@minecraft/server";
import { PHONE, SIGNAL, STORM, NETWORK_NAME } from "../config.js";
import { live } from "../net/sim.js";
import { getProfile, hasPhone, drainBattery, ensureNumber } from "./profile.js";

/** playerId -> { bars, mastKey, distance, gen, tier, hasPhone } */
export const phoneState = new Map();
const drainClock = new Map();

/**
 * Signal (0-5 bars) for a player from the best online tower in range.
 * Higher tiers reach further; when two towers give the same bars the newer
 * generation wins. Roofs, water and thunderstorms cost bars.
 * @param {import("@minecraft/server").Player} player
 * @returns {{bars:number, mastKey?:string, distance:number, gen:string, tier:number}}
 */
export function computeSignal(player) {
  const loc = player.getHeadLocation();
  const dimId = player.dimension.id;
  let best = undefined;
  let bestBars = 0;
  let bestDist = Infinity;
  for (const m of live.towers) {
    if (m.dim !== dimId) continue;
    const d = Math.hypot(m.x - loc.x, m.y - loc.y, m.z - loc.z);
    if (d > m.range) continue;
    const b = Math.ceil(5 * (1 - d / m.range));
    if (b > bestBars || (b === bestBars && best && m.tier > best.tier)) {
      best = m; bestBars = b; bestDist = d;
    }
  }
  if (!best) return { bars: 0, mastKey: undefined, distance: Infinity, gen: "", tier: 0 };
  let bars = bestBars;
  try {
    const top = player.dimension.getTopmostBlock({ x: loc.x, z: loc.z });
    if (top && top.y > loc.y + 1) bars -= SIGNAL.coveredPenalty;
  } catch {}
  if (player.isInWater) bars -= SIGNAL.waterPenalty;
  if (live.thunder && dimId === "minecraft:overworld") bars -= STORM.signalPenalty;
  bars = Math.max(0, Math.min(5, bars));
  return bars > 0
    ? { bars, mastKey: best.key, distance: bestDist, gen: best.gen, tier: best.tier }
    : { bars: 0, mastKey: undefined, distance: bestDist, gen: "", tier: 0 };
}

export function barsOf(player) {
  return phoneState.get(player.id)?.bars ?? 0;
}

/** "2G".."5G" or "" when there is no service. */
export function genOf(player) {
  return phoneState.get(player.id)?.gen ?? "";
}

/** Tower tier the phone is on (0 = no service). */
export function tierNow(player) {
  return phoneState.get(player.id)?.tier ?? 0;
}

function isHoldingPhone(player) {
  try {
    return player.getComponent("minecraft:equippable")?.getEquipment(EquipmentSlot.Mainhand)?.typeId === "tc:brick_phone";
  } catch {
    return false;
  }
}

/** Called once per second. `inCall` decides who gets the call HUD instead. */
export function tickSignal(inCall) {
  live.towerUsers.clear();
  for (const player of world.getAllPlayers()) {
    const owns = hasPhone(player);
    if (!owns) {
      phoneState.set(player.id, { bars: 0, mastKey: undefined, distance: Infinity, gen: "", tier: 0, hasPhone: false });
      continue;
    }
    const prof = getProfile(player);
    const sig = prof.battery > 0 ? computeSignal(player) : { bars: 0, mastKey: undefined, distance: Infinity, gen: "", tier: 0 };
    phoneState.set(player.id, { ...sig, hasPhone: true });
    if (sig.mastKey) live.towerUsers.set(sig.mastKey, (live.towerUsers.get(sig.mastKey) ?? 0) + 1);
    if (!prof.number) ensureNumber(player);

    // battery drain once a minute while the phone is switched on
    const t = (drainClock.get(player.id) ?? 0) + 1;
    drainClock.set(player.id, t % 60);
    if (t >= 60 && prof.battery > 0) {
      drainBattery(player, sig.bars > 0 ? PHONE.drainPerMinuteService : PHONE.drainPerMinuteSearching);
    }

    if (!inCall(player) && isHoldingPhone(player)) {
      const bat = Math.round(prof.battery);
      if (bat <= 0) {
        player.onScreenDisplay.setActionBar("§cBrick Phone: battery empty");
      } else {
        const bars = sig.bars > 0 ? `§a${"|".repeat(sig.bars)}§8${"|".repeat(5 - sig.bars)}` : "§8|||||";
        const net = sig.bars > 0 ? `§2${NETWORK_NAME} §f${sig.gen}` : live.thunder && live.towers.length ? "§7No service §8(storm)" : "§7No service";
        const batCol = bat > 30 ? "§a" : bat > 10 ? "§e" : "§c";
        player.onScreenDisplay.setActionBar(`${net}  ${bars}  §fBattery ${batCol}${bat}%`);
      }
    }
  }
}
