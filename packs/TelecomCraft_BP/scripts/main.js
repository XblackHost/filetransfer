// Author: HumanlyInfinite
// Telecom Craft — Release 1.0 "Connected World"
// Entry point: wires events, block components and the once-a-second network solve.

import { world, system, ItemStack, Player } from "@minecraft/server";
import { loadDb, saveDb, isLoaded } from "./lib/store.js";
import { posKey } from "./lib/util.js";
import { ID, KIND_BLOCK, isTowerKind } from "./net/defs.js";
import { registerBlockComponents, showStatus, setPcOpener } from "./net/machines.js";
import { getNode, registerNode } from "./net/registry.js";
import { solve, readWeather } from "./net/sim.js";
import { tickSignal } from "./phone/signal.js";
import { openPhone, setWapBrowser } from "./phone/os.js";
import { ensureNumber } from "./phone/profile.js";
import { tickCalls, inCall, endCallsFor } from "./phone/calls.js";
import { tickPending } from "./phone/sms.js";
import { openManual } from "./guide.js";
import { openBrowser, openPcBrowser } from "./craftnet/browser.js";
import { account, payOperators } from "./craftnet/economy.js";
import { deliverQueued, clearStrayDrones } from "./craftnet/drone.js";
import { dispatchTechnicians } from "./world/technician.js";
import { VERSION, CODENAME, ECONOMY } from "./config.js";

system.beforeEvents.startup.subscribe((ev) => {
  registerBlockComponents(ev.blockComponentRegistry);
});

setPcOpener((player, key) => openPcBrowser(player, key));
setWapBrowser((player) => openBrowser(player, { device: "phone" }));

world.afterEvents.worldLoad.subscribe(() => {
  loadDb();
  readWeather();
  clearStrayDrones();
  for (const p of world.getAllPlayers()) {
    ensureNumber(p);
    account(p.id);
  }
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
  } else if (id === ID.repairKit) {
    player.onScreenDisplay.setActionBar("§7Use the Repair Kit on the base of a tower that was struck by lightning.");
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

// Remember who built towers and racks: their owners earn network income.
const OWNED = new Set(["server_rack"]);
const KIND_BY_BLOCK = Object.fromEntries(Object.entries(KIND_BLOCK).map(([k, v]) => [v, k]));
world.afterEvents.playerPlaceBlock.subscribe((ev) => {
  const kind = KIND_BY_BLOCK[ev.block.typeId];
  if (!kind || !(OWNED.has(kind) || isTowerKind(kind))) return;
  const key = posKey(ev.dimension.id, ev.block.location);
  const node = getNode(key) ?? registerNode(key, kind);
  if (node) {
    node.owner = ev.player.id;
    node.ownerName = ev.player.name;
  }
});

// ---- players ----------------------------------------------------------------

world.afterEvents.playerSpawn.subscribe((ev) => {
  if (!ev.initialSpawn) return;
  const player = ev.player;
  system.runTimeout(() => {
    if (!player.isValid) return;
    if (isLoaded()) {
      ensureNumber(player);
      account(player.id);
      deliverQueued(player);
    }
    player.sendMessage(`§2[Telecom Craft]§r ${VERSION} "${CODENAME}" is active. Craft a §aTelecom Manual§r (book + copper ingot) and open the §eTutorial§r chapter to get started.`);
  }, 60);
});

world.afterEvents.playerLeave.subscribe((ev) => {
  endCallsFor(ev.playerId);
});

// ---- test helper ------------------------------------------------------------
// /scriptevent tc:kit      — one of every machine, cable and part
// /scriptevent tc:credits  — +1000 Credits (for testing the Market)
system.afterEvents.scriptEventReceive.subscribe((ev) => {
  const player = ev.sourceEntity;
  if (!(player instanceof Player)) return;
  if (ev.id === "tc:credits") {
    account(player.id).bal += 1000;
    player.sendMessage("§2[Telecom Craft]§r +1000 Credits.");
    return;
  }
  if (ev.id !== "tc:kit") return;
  const inv = player.getComponent("minecraft:inventory")?.container;
  if (!inv) return;
  /** @type {[string, number][]} */
  const kit = [
    [ID.brickPhone, 1], [ID.manual, 1], [ID.lineTester, 1], [ID.coalGenerator, 1], [ID.solarPanel, 2],
    [ID.batteryBank, 1], [ID.powerCable, 64], [ID.copperLine, 32], [ID.fiberCable, 64], [ID.modem, 1],
    [ID.olt, 1], [ID.ont, 1], [ID.desktopPc, 1], [ID.serverRack, 3], [ID.chiller, 1],
    [ID.cpu, 2], [ID.ram, 4], [ID.fan, 2], [ID.mastBase, 1], [ID.relayBase, 1], [ID.prismBase, 1],
    [ID.spireBase, 1], [ID.repairKit, 2], ["minecraft:lightning_rod", 2], ["minecraft:coal", 64],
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
  if (seconds % 10 === 0) {
    try { dispatchTechnicians(); } catch (e) { console.warn(`[Telecom Craft] technician dispatch failed: ${e}`); }
  }
  if (seconds % ECONOMY.payoutEverySeconds === 0) {
    try { payOperators(); } catch (e) { console.warn(`[Telecom Craft] payout failed: ${e}`); }
  }
}, 20);

system.beforeEvents.shutdown?.subscribe?.(() => {
  try { saveDb(true); } catch {}
});
