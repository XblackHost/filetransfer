// Author: HumanlyInfinite
import { world, EquipmentSlot } from "@minecraft/server";
import { MAST, PHONE, SIGNAL, NETWORK_NAME } from "../config.js";
import { live } from "../net/sim.js";
import { getProfile, hasPhone, drainBattery, ensureNumber } from "./profile.js";

/** playerId -> { bars, mastKey, distance, hasPhone } */
export const phoneState = new Map();
const drainClock = new Map();

/**
 * Signal bars (0-5) for a player from the nearest online mast.
 * @param {import("@minecraft/server").Player} player
 */
export function computeSignal(player) {
  const loc = player.getHeadLocation();
  const dimId = player.dimension.id;
  let best = undefined;
  let bestDist = Infinity;
  for (const m of live.masts) {
    if (m.dim !== dimId) continue;
    const d = Math.hypot(m.x - loc.x, m.y - loc.y, m.z - loc.z);
    if (d < bestDist) { bestDist = d; best = m; }
  }
  if (!best || bestDist > MAST.tier1Range) return { bars: 0, mastKey: undefined, distance: bestDist };
  let bars = Math.ceil(5 * (1 - bestDist / MAST.tier1Range));
  try {
    const top = player.dimension.getTopmostBlock({ x: loc.x, z: loc.z });
    if (top && top.y > loc.y + 1) bars -= SIGNAL.coveredPenalty;
  } catch {}
  if (player.isInWater) bars -= SIGNAL.waterPenalty;
  bars = Math.max(0, Math.min(5, bars));
  return { bars, mastKey: bars > 0 ? best.key : undefined, distance: bestDist };
}

export function barsOf(player) {
  return phoneState.get(player.id)?.bars ?? 0;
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
  for (const player of world.getAllPlayers()) {
    const owns = hasPhone(player);
    if (!owns) {
      phoneState.set(player.id, { bars: 0, mastKey: undefined, distance: Infinity, hasPhone: false });
      continue;
    }
    const prof = getProfile(player);
    const sig = prof.battery > 0 ? computeSignal(player) : { bars: 0, mastKey: undefined, distance: Infinity };
    phoneState.set(player.id, { ...sig, hasPhone: true });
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
        const net = sig.bars > 0 ? `§2${NETWORK_NAME} §f2G` : "§7No service";
        const batCol = bat > 30 ? "§a" : bat > 10 ? "§e" : "§c";
        player.onScreenDisplay.setActionBar(`${net}  ${bars}  §fBattery ${batCol}${bat}%`);
      }
    }
  }
}
