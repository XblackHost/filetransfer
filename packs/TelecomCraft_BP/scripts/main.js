// Author: HumanlyInfinite
// Telecom Craft — Alpha 0.1 "First Signal"
// Entry point: wires events, block components and the once-a-second network solve.

import { world, system, ItemStack, Player } from "@minecraft/server";
import { loadDb, saveDb, isLoaded } from "./lib/store.js";
import { ID } from "./net/defs.js";
import { registerBlockComponents, showStatus } from "./net/machines.js";
import { solve } from "./net/sim.js";
import { tickSignal } from "./phone/signal.js";
import { openPhone } from "./phone/os.js";
import { ensureNumber } from "./phone/profile.js";
import { tickCalls, inCall, endCallsFor } from "./phone/calls.js";
import { tickPending } from "./phone/sms.js";
import { openManual } from "./guide.js";
import { VERSION } from "./config.js";

system.beforeEvents.startup.subscribe((ev) => {
  registerBlockComponents(ev.blockComponentRegistry);
});

world.afterEvents.worldLoad.subscribe(() => {
  loadDb();
  for (const p of world.getAllPlayers()) ensureNumber(p);
});

// ---- items ----------------------------------------------------------------

const lastUse = new Map();
function debounce(player, ticks = 8) {
  const now = system.currentTick;
  if (now - (lastUse.get(player.id) ?? -999) < ticks) return false;
  lastUse.set(player.id, now);
  return true;
}

world.afterEvents.itemUse.subscribe((ev) => {
  const player = ev.source;
  const id = ev.itemStack?.typeId;
  if (id === ID.brickPhone) {
    if (debounce(player)) system.run(() => openPhone(player));
  } else if (id === ID.manual) {
    if (debounce(player)) system.run(() => openManual(player));
  } else if (id === ID.lineTester) {
    player.onScreenDisplay.setActionBar("§7Use the Line Tester on a Telecom Craft block or cable.");
  }
});

// The Line Tester works on every Telecom Craft block, including cables.
world.beforeEvents.playerInteractWithBlock.subscribe((ev) => {
  if (!ev.isFirstEvent) return;
  const id = ev.itemStack?.typeId;
  const block = ev.block;
  if (id === ID.lineTester && block.typeId.startsWith("tc:")) {
    ev.cancel = true;
    const player = ev.player;
    const dim = block.dimension;
    const loc = block.location;
    const typeId = block.typeId;
    system.run(() => showStatus(player, dim, loc, typeId));
  } else if (id === ID.brickPhone && !block.typeId.startsWith("tc:")) {
    const player = ev.player;
    if (debounce(player)) system.run(() => openPhone(player));
  }
});

// ---- players ----------------------------------------------------------------

world.afterEvents.playerSpawn.subscribe((ev) => {
  if (!ev.initialSpawn) return;
  const player = ev.player;
  system.runTimeout(() => {
    if (!player.isValid) return;
    if (isLoaded()) ensureNumber(player);
    player.sendMessage(`§2[Telecom Craft]§r ${VERSION} "First Signal" is active. Craft a §aTelecom Manual§r (book + copper ingot) to get started.`);
  }, 60);
});

world.afterEvents.playerLeave.subscribe((ev) => {
  endCallsFor(ev.playerId);
});

// ---- test helper ------------------------------------------------------------
// /scriptevent tc:kit  — gives one of everything (for testing the Alpha).
system.afterEvents.scriptEventReceive.subscribe((ev) => {
  if (ev.id !== "tc:kit") return;
  const player = ev.sourceEntity;
  if (!(player instanceof Player)) return;
  const inv = player.getComponent("minecraft:inventory")?.container;
  if (!inv) return;
  /** @type {[string, number][]} */
  const kit = [
    [ID.brickPhone, 1], [ID.manual, 1], [ID.lineTester, 1], [ID.coalGenerator, 1], [ID.solarPanel, 2],
    [ID.batteryBank, 1], [ID.powerCable, 32], [ID.copperLine, 32], [ID.modem, 1], [ID.serverRack, 1],
    [ID.cpu, 2], [ID.ram, 4], [ID.fan, 2], [ID.mastBase, 1], ["minecraft:coal", 32],
  ];
  for (const [id, n] of kit) {
    const rest = inv.addItem(new ItemStack(id, n));
    if (rest) player.dimension.spawnItem(rest, player.location);
  }
  player.sendMessage("§2[Telecom Craft]§r Test kit given.");
});

// ---- main loop ----------------------------------------------------------------

let seconds = 0;
system.runInterval(() => {
  if (!isLoaded()) return;
  seconds++;
  try { solve(); } catch (e) { console.warn(`[Telecom Craft] network solve failed: ${e}`); }
  try { tickSignal(inCall); } catch (e) { console.warn(`[Telecom Craft] signal tick failed: ${e}`); }
  try { tickCalls(); } catch (e) { console.warn(`[Telecom Craft] call tick failed: ${e}`); }
  if (seconds % 3 === 0) {
    try { tickPending(); } catch (e) { console.warn(`[Telecom Craft] SMS tick failed: ${e}`); }
  }
}, 20);

system.beforeEvents.shutdown?.subscribe?.(() => {
  try { saveDb(true); } catch {}
});
