// Author: HumanlyInfinite
import { world, EquipmentSlot } from "@minecraft/server";
import { PHONE, SIGNAL, STORM, NETWORK_NAME, DEVICES } from "../config.js";
import { live, effectiveKbps, fmtKbps } from "../net/sim.js";
import { TIERS } from "../net/defs.js";
import { getProfile, ensureNumber, activeDevice, batteryOf, drainBattery, lineActive, deviceOfItem, deviceName } from "./profile.js";

/**
 * playerId -> { bars, mastKey, distance, gen, tier, towerTier, kbps, wifi, device, hasPhone }
 *   tier: the generation the phone actually uses (capped by the device)
 *   wifi: the Wi-Fi router the phone is on (Smartphones only), or undefined
 */
export const phoneState = new Map();
const drainClock = new Map();
const lastTower = new Map();

const GEN_BY_TIER = Object.fromEntries(TIERS.map((t) => [t.tier, t]));

const NONE = { bars: 0, mastKey: undefined, distance: Infinity, gen: "", tier: 0, towerTier: 0, kbps: 0, rack: undefined };

const jungleCache = new Map();
function inJungle(dim, loc) {
  if (dim.id !== "minecraft:overworld") return false;
  const ck = `${Math.floor(loc.x) >> 4},${Math.floor(loc.z) >> 4}`;
  let v = jungleCache.get(ck);
  if (v === undefined) {
    try { v = /jungle|bamboo/.test(String(dim.getBiome(loc)?.id ?? "")); } catch { v = false; }
    if (jungleCache.size > 4000) jungleCache.clear();
    jungleCache.set(ck, v);
  }
  return v;
}

/**
 * Signal (0-5 bars) for a player from the best online tower in range.
 * Higher tiers reach further; when two towers give the same bars the newer
 * generation wins. Roofs, water, jungle canopy, thunderstorms and (for 4G/5G) rain cost bars.
 * @param {import("@minecraft/server").Player} player
 * @param {string} [dev]
 */
export function computeSignal(player, dev = activeDevice(player)) {
  const maxTier = DEVICES[dev ?? "brick"]?.maxTier ?? 2;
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
    const tier = Math.min(m.tier, maxTier);
    if (b > bestBars || (b === bestBars && best && tier > Math.min(best.tier, maxTier))) {
      best = m; bestBars = b; bestDist = d;
    }
  }
  if (!best) return { ...NONE };
  let bars = bestBars;
  try {
    const top = player.dimension.getTopmostBlock({ x: loc.x, z: loc.z });
    if (top && top.y > loc.y + 1) bars -= SIGNAL.coveredPenalty;
  } catch {}
  if (player.isInWater) bars -= SIGNAL.waterPenalty;
  if (dimId === "minecraft:overworld") {
    if (live.thunder) bars -= STORM.signalPenalty;
    else if (live.raining && best.tier >= SIGNAL.rainFadeTier) bars -= 1; // rain fade on 4G/5G
    if (inJungle(player.dimension, loc)) bars -= SIGNAL.junglePenalty;
  }
  bars = Math.max(0, Math.min(5, bars));
  if (bars <= 0) return { ...NONE, distance: bestDist };
  const tier = Math.min(best.tier, maxTier);
  const t = GEN_BY_TIER[tier];
  return { bars, mastKey: best.key, distance: bestDist, gen: t?.gen ?? best.gen, tier, towerTier: best.tier, kbps: t?.kbps ?? best.kbps, rack: best.rack };
}

/** The nearest online Wi-Fi router in range of a position, if any. */
export function wifiAt(dimId, loc) {
  let best, bestD = Infinity;
  for (const w of live.wifi) {
    if (w.dim !== dimId) continue;
    const d = Math.hypot(w.x - loc.x, w.y - loc.y, w.z - loc.z);
    if (d <= w.radius && d < bestD) { best = w; bestD = d; }
  }
  return best;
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

/** Mobile data speed (kbps) right now, shared with everyone on the same tower. */
export function speedOf(player) {
  return phoneState.get(player.id)?.kbps ?? 0;
}

function heldDevice(player) {
  try {
    return deviceOfItem(player.getComponent("minecraft:equippable")?.getEquipment(EquipmentSlot.Mainhand)?.typeId);
  } catch {
    return undefined;
  }
}

/** Called once per second. `inCall` decides who gets the call HUD instead. */
export function tickSignal(inCall) {
  live.towerUsers.clear();
  live.wifiUsers.clear();
  const players = world.getAllPlayers();
  const fresh = [];
  for (const player of players) {
    const dev = activeDevice(player);
    if (!dev) {
      phoneState.set(player.id, { ...NONE, hasPhone: false, device: undefined, wifi: undefined });
      continue;
    }
    const prof = getProfile(player);
    const battery = batteryOf(player, dev);
    const on = battery > 0 && lineActive(player, dev);
    const sig = on ? computeSignal(player, dev) : { ...NONE };
    const wifi = on && dev === "smart" ? wifiAt(player.dimension.id, player.getHeadLocation()) : undefined;
    if (sig.mastKey) live.towerUsers.set(sig.mastKey, (live.towerUsers.get(sig.mastKey) ?? 0) + 1);
    if (wifi) live.wifiUsers.set(wifi.key, (live.wifiUsers.get(wifi.key) ?? 0) + 1);
    const rack = wifi ? wifi.rack : sig.rack;
    if (rack) live.rackUsers.set(rack, (live.rackUsers.get(rack) ?? 0) + 1);
    fresh.push({ player, dev, prof, battery, on, sig, wifi });
  }

  for (const { player, dev, prof, battery, on, sig, wifi } of fresh) {
    const kbps = sig.mastKey ? effectiveKbps(sig.kbps, live.towerUsers.get(sig.mastKey) ?? 1, sig.rack) : 0;
    const wifiKbps = wifi ? effectiveKbps(wifi.kbps, live.wifiUsers.get(wifi.key) ?? 1, wifi.rack) : 0;
    phoneState.set(player.id, { ...sig, kbps, wifi: wifi ? { key: wifi.key, kbps: wifiKbps, type: wifi.type } : undefined, device: dev, hasPhone: true, line: on });
    if (!prof.number) ensureNumber(player);

    // handoff: a call moving from one tower to another
    const before = lastTower.get(player.id);
    if (sig.mastKey && before && before !== sig.mastKey && inCall(player)) {
      player.onScreenDisplay.setActionBar(`§bHandoff: §fyour call moved to another ${sig.gen} tower`);
      try { player.playSound("random.orb", { volume: 0.3, pitch: 1.8 }); } catch {}
    }
    if (sig.mastKey) lastTower.set(player.id, sig.mastKey);
    else if (!inCall(player)) lastTower.delete(player.id);

    // battery drain once a minute while the phone is switched on
    const t = (drainClock.get(player.id) ?? 0) + 1;
    drainClock.set(player.id, t % 60);
    if (t >= 60 && battery > 0) {
      drainBattery(player, sig.bars > 0 || wifi ? PHONE.drainPerMinuteService : PHONE.drainPerMinuteSearching, dev);
    }

    const held = heldDevice(player);
    if (!inCall(player) && held && held !== "laptop") {
      const bat = Math.round(batteryOf(player, held));
      const name = deviceName(held);
      if (bat <= 0) {
        player.onScreenDisplay.setActionBar(`§c${name}: battery empty`);
      } else if (!lineActive(player, held)) {
        player.onScreenDisplay.setActionBar(`§e${name}: no SIM §7— use a SIM Card to activate your line`);
      } else {
        const bars = sig.bars > 0 ? `§a${"|".repeat(sig.bars)}§8${"|".repeat(5 - sig.bars)}` : "§8|||||";
        const net = sig.bars > 0 ? `§2${NETWORK_NAME} §f${sig.gen}` : live.thunder && live.towers.length ? "§7No service §8(storm)" : "§7No service";
        const wf = held === "smart" && wifi ? `  §bWi-Fi §f${fmtKbps(wifiKbps)}` : sig.tier >= 2 ? `  §7${fmtKbps(kbps)}` : "";
        const batCol = bat > 30 ? "§a" : bat > 10 ? "§e" : "§c";
        player.onScreenDisplay.setActionBar(`${net}  ${bars}${wf}  §fBattery ${batCol}${bat}%`);
      }
    }
  }
}
