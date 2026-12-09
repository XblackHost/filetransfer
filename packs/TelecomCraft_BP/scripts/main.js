// Author: HumanlyInfinite
// Telecom Craft — 1.1 "Tycoon"
// Entry point: wires events, block components and the once-a-second network solve.

import { world, system, ItemStack, Player, GameMode, EquipmentSlot } from "@minecraft/server";
import { ActionFormData } from "@minecraft/server-ui";
import { loadDb, saveDb, isLoaded, db, markDirty } from "./lib/store.js";
import { posKey, parseKey, blockAt, dimension } from "./lib/util.js";
import { ID, KIND_BLOCK, isTowerKind, isStructKind } from "./net/defs.js";
import { registerBlockComponents, showStatus, setPcOpener, towerHooks } from "./net/machines.js";
import { getNode, registerNode } from "./net/registry.js";
import { solve, readWeather, live, drawWires } from "./net/sim.js";
import { tickSignal } from "./phone/signal.js";
import { openPhone, setWapBrowser } from "./phone/os.js";
import { setSmartBrowser } from "./phone/smart.js";
import { openPhoneOS, startPhoneOS } from "./amp/service.js";
import { award } from "./achievements.js";
import { showForm } from "./phone/ui.js";
import { ensureNumber, getProfile, saveProfile, chargeCarried, ownedDevices, activeDevice, batteryOf, deviceName } from "./phone/profile.js";
import { tickCalls, inCall, endCallsFor } from "./phone/calls.js";
import { tickPending } from "./phone/sms.js";
import { openManual } from "./guide.js";
import { openBrowser, openPcBrowser } from "./craftnet/browser.js";
import { account, payOperators } from "./craftnet/economy.js";
import { deliverQueued, clearStrayDrones } from "./craftnet/drone.js";
import { dispatchTechnicians } from "./world/technician.js";
import "./world/gas_supplier.js";
import "./admin/admin.js";
import { VERSION, CODENAME, ECONOMY, DOCK, GREEN, TYCOON, NEXT_UPDATE, FEEDBACK_LINKS } from "./config.js";
import "./tycoon/finance.js";
import { openTelecomMenu, giveMenuOnce } from "./tycoon/menu.js";
import { tickEnterprises, towerLockReason, notePlaced, enterpriseOf, enterpriseSummary } from "./tycoon/enterprise.js";
import { setEnterpriseLines } from "./craftnet/sites.js";
import { setEnterpriseOpener } from "./phone/os.js";
import { TOWER_BY_KIND } from "./net/defs.js";
import { unregisterNode } from "./net/registry.js";

system.beforeEvents.startup.subscribe((ev) => {
  registerBlockComponents(ev.blockComponentRegistry);
});

setPcOpener((player, key) => openPcBrowser(player, key));
setWapBrowser((player, start) => openBrowser(player, { device: "phone", start }));
setSmartBrowser((player, start) => openBrowser(player, { device: "smart", start }));
startPhoneOS();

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

/** Opens whichever device the item is. Returns false for other items. */
function openDevice(player, id) {
  if (id === ID.brickPhone) system.run(() => openPhone(player, "brick"));
  else if (id === ID.flipPhone) system.run(() => openPhone(player, "flip"));
  else if (id === ID.smartphone) system.run(() => { ensureNumber(player); award(player, "smartphone_user"); openPhoneOS(player); });
  else if (id === ID.laptop) system.run(() => openBrowser(player, { device: "laptop" }));
  else return false;
  return true;
}
const DEVICE_ITEMS = new Set([ID.brickPhone, ID.flipPhone, ID.smartphone, ID.laptop]);

/** SIM Card: activates the player's line on Flip Phones and Smartphones (or gives a new number). */
async function useSim(player) {
  const prof = getProfile(player);
  const consume = () => {
    if (player.getGameMode() === GameMode.Creative) return;
    const eq = player.getComponent("minecraft:equippable");
    const it = eq?.getEquipment(EquipmentSlot.Mainhand);
    if (!eq || it?.typeId !== ID.simCard) return;
    if (it.amount > 1) { it.amount--; eq.setEquipment(EquipmentSlot.Mainhand, it); } else eq.setEquipment(EquipmentSlot.Mainhand, undefined);
  };
  if (!prof.sim) {
    prof.sim = true;
    saveProfile(player, prof);
    ensureNumber(player);
    consume();
    try { player.playSound("tc.connect", { volume: 0.8 }); } catch {}
    player.sendMessage(`§2[TeleCraft] §fSIM activated. Your number is §a${getProfile(player).number}§f. Flip Phones and Smartphones can now call and text.`);
    return;
  }
  const res = await showForm(player, new ActionFormData().title("SIM Card")
    .body(`Your line is already active.\n\nNumber: ${prof.number}\n\nUse this SIM to get a new number? Your old number stops working.`)
    .button("Keep my number").button("Get a new number"));
  if (!res || res.canceled || res.selection !== 1) return;
  const old = prof.number;
  if (old && db.dir[old]?.id === player.id) { delete db.dir[old]; markDirty(); }
  prof.number = "";
  saveProfile(player, prof);
  ensureNumber(player);
  consume();
  player.sendMessage(`§2[TeleCraft] §fNew number: §a${getProfile(player).number}§f (was ${old}).`);
}

world.afterEvents.itemUse.subscribe((ev) => {
  const player = ev.source;
  const id = ev.itemStack?.typeId;
  if (id && DEVICE_ITEMS.has(id)) {
    if (debounce(player)) openDevice(player, id);
  } else if (id === ID.simCard) {
    if (debounce(player)) system.run(() => useSim(player));
  } else if (id === ID.manual) {
    if (debounce(player)) system.run(() => openManual(player));
  } else if (id === ID.telecomMenu) {
    if (debounce(player)) system.run(() => openTelecomMenu(player, "menu"));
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
  } else if (id && DEVICE_ITEMS.has(id) && !block.typeId.startsWith("tc:")) {
    const player = ev.player;
    if (debounce(player)) openDevice(player, id);
  }
});

// Remember who built towers, racks and power: their owners earn network income, and the
// Telecom Craft Menu lists them. Enterprise owners can only place unlocked tower generations.
const KIND_BY_BLOCK = Object.fromEntries(Object.entries(KIND_BLOCK).map(([k, v]) => [v, k]));
world.afterEvents.playerPlaceBlock.subscribe((ev) => {
  const kind = KIND_BY_BLOCK[ev.block.typeId];
  if (!kind) return;
  const key = posKey(ev.dimension.id, ev.block.location);
  const player = ev.player;
  // every Telecom Craft machine remembers who placed it (ownership, the 10 s ping, bankruptcy seizure)
  db.placed ??= {};
  db.placed[key] = { o: player.id, n: player.name, t: ev.block.typeId };
  markDirty();
  if (isTowerKind(kind)) {
    const tier = TOWER_BY_KIND[kind].tier;
    const why = towerLockReason(player.id, tier);
    if (why) {
      // undo before the tower raises itself (that happens next tick), and hand the kit back
      const typeId = ev.block.typeId;
      unregisterNode(key);
      try { ev.block.setType("minecraft:air"); } catch {}
      if (player.getGameMode() !== GameMode.Creative) {
        try { player.dimension.spawnItem(new ItemStack(typeId, 1), player.location); } catch {}
      }
      player.sendMessage(`§c[Telecom Craft] ${why}`);
      return;
    }
    const ent = enterpriseOf(player.id);
    if (ent) notePlaced(ent, tier, player);
  }
  if (kind === "grid_connection") {
    const ent = enterpriseOf(player.id);
    if (ent && ent.gen < TYCOON.gridUnlockGen) player.sendMessage("§e[Telecom Craft] Your enterprise rules only allow the Electricity Grid after the next network generation.");
    else player.sendMessage(`§a[Telecom Craft] Grid connected! It supplies up to ${GREEN.gridMax} TE/t when your own power runs short, billed to your bank (${Math.round(TYCOON.gridPricePerTE * 24000 * 100) / 100} cr per TE/t per day).`);
  }
  const node = getNode(key) ?? registerNode(key, kind);
  if (node) {
    node.owner = player.id;
    node.ownerName = player.name;
  }
});

world.afterEvents.playerBreakBlock.subscribe((ev) => {
  const key = posKey(ev.dimension.id, ev.block.location);
  if (db.placed?.[key]) { delete db.placed[key]; markDirty(); }
});

// The 10 s ping: every placed machine in a loaded chunk is checked. A machine whose node went
// missing (for example after a tower upgrade) is registered again, and it always keeps its placer as owner.
system.runInterval(() => {
  if (!isLoaded() || !db.placed) return;
  for (const [key, rec] of Object.entries(db.placed)) {
    if (db.seize?.[key]) continue;
    const p = parseKey(key);
    const dim = dimension(p.dim);
    if (!dim) continue;
    const b = blockAt(dim, p);
    if (!b) continue; // chunk not loaded
    const kind = KIND_BY_BLOCK[b.typeId];
    if (!kind) { delete db.placed[key]; markDirty(); continue; }
    if (b.typeId !== rec.t) rec.t = b.typeId; // upgraded tower
    const node = getNode(key) ?? registerNode(key, kind);
    if (node && !node.owner) { node.owner = rec.o; node.ownerName = rec.n; markDirty(); }
  }
}, 200);

setEnterpriseLines((player) => enterpriseSummary(player.id));
towerHooks.lock = towerLockReason;
towerHooks.placed = (player, tier) => { const ent = enterpriseOf(player.id); if (ent) notePlaced(ent, tier, player); };
setEnterpriseOpener((player) => openTelecomMenu(player, "brick"));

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
      giveMenuOnce(player);
    }
    const ent = enterpriseOf(player.id);
    player.sendMessage(ent
      ? `§2[Telecom Craft]§r ${VERSION} "${CODENAME}". Welcome back to §6${ent.name}§r.`
      : `§2[Telecom Craft]§r ${VERSION} "${CODENAME}" is active. Open the §eTelecom Craft Menu§r to start your enterprise, or craft a §aTelecom Manual§r for the guide.`);
    player.sendMessage(`§d[${VERSION}]§r AI Data Centers is here: Advanced Processors, DDR5 RAM, AI GPUs, Claude and Grok, plus improved models. Read §e${NEXT_UPDATE.title}§r in the Telecom Craft Menu for news about the future of the add-on. §7Ideas or help: ${FEEDBACK_LINKS.discord} or ${FEEDBACK_LINKS.email}`);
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
    [ID.flipPhone, 1], [ID.smartphone, 1], [ID.laptop, 1], [ID.simCard, 2], [ID.chargingDock, 1],
    [ID.coaxCable, 32], [ID.ethernetCable, 32], [ID.router, 1], [ID.networkSwitch, 1], [ID.repeater, 2], [ID.wifiRouter, 1],
    [ID.windTurbine, 1], [ID.hydroTurbine, 1], [ID.utilityPole, 3], [ID.transformer, 2], [ID.breaker, 2], [ID.airConditioner, 1],
    [ID.gpu, 2], [ID.storageDrive, 2], [ID.psu, 2], [ID.networkCard, 2], [ID.waterKit, 1],
    [ID.advancedCpu, 2], [ID.ddr5Ram, 4], [ID.aiGpu, 2],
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
  try { tickDocks(); } catch (e) { console.warn(`[Telecom Craft] dock tick failed: ${e}`); }
  try { drawWires(); } catch (e) { console.warn(`[Telecom Craft] wires failed: ${e}`); }
  if (seconds % 3 === 0) {
    try { tickPending(); } catch (e) { console.warn(`[Telecom Craft] SMS tick failed: ${e}`); }
  }
  if (seconds % 10 === 0) {
    try { dispatchTechnicians(); } catch (e) { console.warn(`[Telecom Craft] technician dispatch failed: ${e}`); }
  }
  if (seconds % TYCOON.tickSeconds === 0) {
    try { tickEnterprises(); } catch (e) { console.warn(`[Telecom Craft] enterprise tick failed: ${e}`); }
  }
  if (seconds % ECONOMY.payoutEverySeconds === 0) {
    try { payOperators(); } catch (e) { console.warn(`[Telecom Craft] payout failed: ${e}`); }
  }
}, 20);

/** player id -> was charging last second (for the "fully charged" message) */
const dockCharging = new Map();

/** Charging Docks charge every device carried by players standing next to them. */
function tickDocks() {
  /** @type {Map<string, any>} players charged this second */
  const charged = new Map();
  const near = new Map(); // players near a dock this second -> dock had power
  for (const [key, n] of Object.entries(db.nodes)) {
    if (n.k !== "charging_dock") continue;
    const p = parseKey(key);
    const dim = dimension(p.dim);
    if (!dim) continue;
    let players = [];
    try { players = dim.getPlayers({ location: { x: p.x + 0.5, y: p.y + 0.5, z: p.z + 0.5 }, maxDistance: DOCK.radius + 0.5 }); } catch {}
    if (!players.length) continue;
    const on = live.dockActive.get(key) ?? live.powered.get(key) === true;
    for (const pl of players) {
      near.set(pl.id, (near.get(pl.id) ?? false) || on);
      if (!on || charged.has(pl.id)) continue; // one dock's worth per second
      if (chargeCarried(pl, DOCK.chargePerSecond)) charged.set(pl.id, pl);
    }
  }
  for (const [id, pl] of charged) {
    const dev = activeDevice(pl) ?? [...ownedDevices(pl)][0];
    try {
      pl.onScreenDisplay.setActionBar(`§aCharging§r ${dev ? `${deviceName(dev)} §e${Math.floor(batteryOf(pl, dev))}%` : ""}`);
      if (live.solves % 3 === 0) pl.playSound("random.orb", { volume: 0.15, pitch: 2 });
    } catch {}
    dockCharging.set(id, true);
  }
  for (const pl of world.getAllPlayers()) {
    if (charged.has(pl.id)) continue;
    if (dockCharging.get(pl.id) && near.get(pl.id)) {
      try { pl.onScreenDisplay.setActionBar("§aAll your devices are fully charged."); } catch {}
    } else if (near.get(pl.id) === false && live.solves % 4 === 0 && ownedDevices(pl).size) {
      try { pl.onScreenDisplay.setActionBar("§cThis Charging Dock has no power. §7Wire it to a generator with Power Cable."); } catch {}
    }
    dockCharging.delete(pl.id);
  }
}

// Wind turbine rotors: the rotor block has four blade angles (22.5 degree steps).
// Turning ones step every few ticks while a player is near enough to see them.
system.runInterval(() => {
  if (!isLoaded()) return;
  for (const [key, out] of live.greenNow) {
    if (out <= 0 || db.nodes[key]?.k !== "wind_turbine") continue;
    const p = parseKey(key);
    const dim = dimension(p.dim);
    if (!dim) continue;
    const hub = { x: p.x, y: p.y + GREEN.windSegments + 1, z: p.z };
    try { if (!dim.getPlayers({ location: hub, maxDistance: 64 }).length) continue; } catch { continue; }
    const head = blockAt(dim, hub);
    if (!head || head.typeId !== ID.windHead) continue;
    try {
      const a = Number(head.permutation.getState(/** @type {any} */ ("tc:angle")) ?? 0);
      head.setPermutation(head.permutation.withState(/** @type {any} */ ("tc:angle"), (a + 1) % 4));
    } catch {}
  }
}, 3);

system.beforeEvents.shutdown?.subscribe?.(() => {
  try { saveDb(true); } catch {}
});
