// Author: HumanlyInfinite
import { world, system, ItemStack, EquipmentSlot, GameMode } from "@minecraft/server";
import { ActionFormData } from "@minecraft/server-ui";
import { POWER, RACK, MAST, COOLING, GREEN, WIRED, DOCK, TOWERS, UPGRADE_KITS } from "../config.js";
import { SIDES, posKey, parseKey, blockAt, bar, fmtTE, fmtDuration } from "../lib/util.js";
import { db, markDirty } from "../lib/store.js";
import { ID, KIND_BLOCK, NICE_NAME, TOWER_BY_KIND, TOWER_BY_BLOCK, STRUCT_BY_KIND, STRUCT_BY_BLOCK, isTowerKind, isStructKind, RACK_PARTS, RACK_PART_BY_ITEM } from "./defs.js";
import { registerNode, unregisterNode, getNode } from "./registry.js";
import { refreshAround } from "./connections.js";
import { live, rackLoad, rackRawLoad, rackBudget, rackCapacity, rackThroughput, towerComplete, tierOf, lampFor, fmtKbps, climateOf, hasSource, cpusOf, ramsOf, rackChipHeat } from "./sim.js";
import { chargePhoneFromBank, deviceOfItem, batteryOf, setBattery, deviceName } from "../phone/profile.js";
import { award } from "../achievements.js";

/** Set by main.js: opens Craftnet on a Desktop PC. */
let openPc = (player, key) => {};
export function setPcOpener(fn) { openPc = fn; }

let suppressMastCascade = false;

// ---------------------------------------------------------------------------
// Custom components
// ---------------------------------------------------------------------------

/** @param {import("@minecraft/server").BlockComponentRegistry} registry */
export function registerBlockComponents(registry) {
  registry.registerCustomComponent("tc:node", {
    onPlace(e, p) {
      const kind = /** @type {any} */ (p.params)?.kind;
      const block = e.block;
      const dim = e.dimension;
      const key = posKey(dim.id, block.location);
      if (KIND_BLOCK[kind]) registerNode(key, kind);
      if (isStructKind(kind)) {
        const loc0 = { ...block.location };
        system.run(() => {
          if (blockAt(dim, loc0)?.typeId !== KIND_BLOCK[kind]) return; // placement was undone
          const ok = buildMast(dim, loc0, kind);
          const t = STRUCT_BY_KIND[kind];
          if (!ok) notifyNearby(dim, loc0, `§eThe ${t.name} needs ${t.segments + 1} clear blocks above its base. Clear the space, then use the base to raise it.`);
        });
      }
      refreshAround(dim, block.location);
    },
    onBreak(e, p) {
      const kind = /** @type {any} */ (p.params)?.kind;
      const dim = e.dimension;
      const loc = e.block.location;
      const key = posKey(dim.id, loc);
      const center = { x: loc.x + 0.5, y: loc.y + 0.5, z: loc.z + 0.5 };
      if (KIND_BLOCK[kind]) {
        // only if the node is still this kind: an upgraded tower replaces its base block, and the old
        // base's break event must not unregister the new tower
        const state = db.nodes[key]?.k === kind ? unregisterNode(key) : undefined;
        if (state && kind === "server_rack") {
          dropItems(dim, center, RACK_PARTS.map((rp) => [rp.item, state[rp.field] ?? 0]));
        }
        if (state && kind === "coal_generator" && state.fuel >= 80) {
          dropItems(dim, center, [["minecraft:coal", Math.floor(state.fuel / 80)]]);
        }
      }
      if (isStructKind(kind) || kind === "mast_part") {
        const typeId = e.brokenBlockPermutation.type.id;
        system.run(() => cascadeMast(dim, loc, typeId));
      }
      system.run(() => refreshAround(dim, loc));
    },
  });

  registry.registerCustomComponent("tc:machine", {
    onPlayerInteract(e) {
      const player = e.player;
      if (!player) return;
      const block = e.block;
      const dim = e.dimension;
      const key = posKey(dim.id, block.location);
      const held = getHeld(player);
      system.run(() => handleInteract(player, dim, block.location, block.typeId, key, held));
    },
  });
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** @param {import("@minecraft/server").Player} player */
export function getHeld(player) {
  try {
    return player.getComponent("minecraft:equippable")?.getEquipment(EquipmentSlot.Mainhand);
  } catch {
    return undefined;
  }
}

/** Removes `count` items from the player's main hand (unless in creative). */
function consumeHeld(player, count = 1) {
  if (player.getGameMode() === GameMode.Creative) return;
  const eq = player.getComponent("minecraft:equippable");
  const item = eq?.getEquipment(EquipmentSlot.Mainhand);
  if (!eq || !item) return;
  if (item.amount > count) {
    item.amount -= count;
    eq.setEquipment(EquipmentSlot.Mainhand, item);
  } else {
    eq.setEquipment(EquipmentSlot.Mainhand, undefined);
  }
}

function dropItems(dim, at, list) {
  for (const [id, count] of list) {
    let left = count;
    while (left > 0) {
      const n = Math.min(64, left);
      try { dim.spawnItem(new ItemStack(id, n), at); } catch {}
      left -= n;
    }
  }
}

/** Gives items to a player, dropping what does not fit. */
function giveItem(player, id, count) {
  const inv = player.getComponent("minecraft:inventory")?.container;
  let stack = new ItemStack(id, count);
  const rest = inv?.addItem(stack);
  if (rest) player.dimension.spawnItem(rest, player.location);
}

function notifyNearby(dim, at, msg) {
  for (const pl of dim.getPlayers({ location: { x: at.x + 0.5, y: at.y, z: at.z + 0.5 }, maxDistance: 8 })) {
    pl.sendMessage(msg);
  }
}

function sound(player, id, pitch = 1, volume = 0.8) {
  try { player.playSound(id, { pitch, volume }); } catch {}
}

// ---------------------------------------------------------------------------
// Mast structure
// ---------------------------------------------------------------------------

/** Raises the sections and top of a structure (tower, wind turbine, utility pole) above its base. */
export function buildMast(dim, base, kind = "mast_base") {
  const t = STRUCT_BY_KIND[kind] ?? tierOf(kind);
  const parts = t.segments + 1;
  for (let i = 1; i <= parts; i++) {
    const b = blockAt(dim, { x: base.x, y: base.y + i, z: base.z });
    if (!b) return false;
    const id = b.typeId;
    if (!(b.isAir || id === t.segment || id === t.antenna)) return false;
  }
  suppressMastCascade = true;
  try {
    for (let i = 1; i <= t.segments; i++) blockAt(dim, { x: base.x, y: base.y + i, z: base.z })?.setType(t.segment);
    const top = blockAt(dim, { x: base.x, y: base.y + parts, z: base.z });
    top?.setType(t.antenna);
    // the rotor / crossarm faces the same way as the base
    try {
      const dir = blockAt(dim, base)?.permutation.getState(/** @type {any} */ ("minecraft:cardinal_direction"));
      if (top && dir) top.setPermutation(top.permutation.withState(/** @type {any} */ ("minecraft:cardinal_direction"), dir));
    } catch {}
  } finally {
    suppressMastCascade = false;
  }
  const node = getNode(posKey(dim.id, base));
  if (node) { node.built = true; markDirty(); }
  try { dim.playSound(t.tier ? "random.anvil_use" : "dig.wood", { x: base.x + 0.5, y: base.y + 2, z: base.z + 0.5 }, { volume: 0.6, pitch: 1.2 + t.tier * 0.1 }); } catch {}
  return true;
}

/** Finds the base below any tower block. */
export function towerBaseOf(dim, loc, typeId) {
  const t = STRUCT_BY_BLOCK[typeId];
  if (!t) return undefined;
  if (typeId === t.base) return loc;
  for (let d = 1; d <= t.segments + 1; d++) {
    const p = { x: loc.x, y: loc.y - d, z: loc.z };
    const b = blockAt(dim, p);
    if (!b) break;
    if (b.typeId === t.base) return p;
    if (b.typeId !== t.segment) break;
  }
  return undefined;
}

/**
 * Turns a block seized by the bank (bankruptcy) into stone, without drops. Raised structures
 * (towers, turbines, poles) lose their upper blocks and the base becomes stone.
 * Returns false when the chunk is not loaded (try again later).
 * @param {any} dim @param {{x:number,y:number,z:number}} loc @param {string} typeId the block that was seized
 */
export function petrifySeized(dim, loc, typeId) {
  const b = blockAt(dim, loc);
  if (!b) return false;
  if (b.typeId !== typeId) return true; // already gone or replaced
  const t = STRUCT_BY_BLOCK[b.typeId];
  suppressMastCascade = true;
  try {
    if (t && b.typeId === t.base) {
      for (let i = 1; i <= t.segments + 1; i++) {
        const s2 = blockAt(dim, { x: loc.x, y: loc.y + i, z: loc.z });
        if (s2 && (s2.typeId === t.segment || s2.typeId === t.antenna)) s2.setType("minecraft:air");
      }
    }
    b.setType("minecraft:stone");
  } catch (e) {
    console.warn(`[Telecom Craft] could not seize block: ${e}`);
  } finally {
    suppressMastCascade = false;
  }
  try { dim.spawnParticle("minecraft:large_explosion", { x: loc.x + 0.5, y: loc.y + 0.5, z: loc.z + 0.5 }); } catch {}
  system.run(() => refreshAround(dim, loc));
  return true;
}

/** When any piece of a tower breaks, the whole tower comes down and the base drops once. */
function cascadeMast(dim, loc, brokenType) {
  if (suppressMastCascade) return;
  const t = STRUCT_BY_BLOCK[brokenType];
  if (!t) return;
  let base;
  if (brokenType === t.base) {
    base = loc;
  } else {
    for (let d = 1; d <= t.segments + 1; d++) {
      const p = { x: loc.x, y: loc.y - d, z: loc.z };
      const b = blockAt(dim, p);
      if (!b) break;
      if (b.typeId === t.base) { base = p; break; }
      if (b.typeId !== t.segment) break;
    }
  }
  if (!base) return;
  suppressMastCascade = true;
  try {
    for (let i = 1; i <= t.segments + 1; i++) {
      const b = blockAt(dim, { x: base.x, y: base.y + i, z: base.z });
      if (b && (b.typeId === t.segment || b.typeId === t.antenna)) b.setType("minecraft:air");
    }
    if (brokenType !== t.base) {
      const b = blockAt(dim, base);
      if (b && b.typeId === t.base) {
        b.setType("minecraft:air");
        const bk = posKey(dim.id, base);
        unregisterNode(bk);
        if (db.seize?.[bk]) delete db.seize[bk]; // seized by the bank: no refund
        else dropItems(dim, { x: base.x + 0.5, y: base.y + 0.5, z: base.z + 0.5 }, [[t.base, 1]]);
        refreshAround(dim, base);
      }
    }
  } finally {
    suppressMastCascade = false;
  }
}

// ---------------------------------------------------------------------------
// Interactions
// ---------------------------------------------------------------------------

function handleInteract(player, dim, loc, typeId, key, held) {
  const node = getNode(key) ?? (KIND_BLOCK_BY_ID[typeId] ? registerNode(key, KIND_BLOCK_BY_ID[typeId]) : undefined);
  if (!node) return;
  const heldId = held?.typeId;

  if (heldId === ID.lineTester) return showStatus(player, dim, loc, typeId);

  switch (node.k) {
    case "coal_generator": {
      const secs = POWER.fuelSeconds[heldId];
      if (secs) {
        const space = POWER.maxFuelSeconds - node.fuel;
        if (space < secs) {
          player.onScreenDisplay.setActionBar("§eThe firebox is full.");
          return;
        }
        const count = player.isSneaking ? Math.min(held.amount, Math.floor(space / secs)) : 1;
        node.fuel += secs * count;
        consumeHeld(player, count);
        markDirty();
        sound(player, "fire.ignite", 1, 0.6);
        player.onScreenDisplay.setActionBar(`§6Fuel added §7(+${count}) §f— burns for ${fmtDuration(node.fuel)}`);
        return;
      }
      break;
    }
    case "battery_bank": {
      const dev = deviceOfItem(heldId);
      if (dev) return chargePhoneFromBank(player, node, dev);
      break;
    }
    case "charging_dock": {
      const dev = deviceOfItem(heldId);
      if (dev) {
        if (live.powered.get(key) !== true) {
          const info = live.netInfo.get(key);
          const why = !info || !hasSource(info) ? "it isn't wired to a power source (run Power Cable from a generator)" : "the power network is short on power (add generators or fuel)";
          player.onScreenDisplay.setActionBar(`§cThe Charging Dock has no power: ${why}.`);
          return;
        }
        const before = batteryOf(player, dev);
        if (before >= 100) { player.onScreenDisplay.setActionBar(`§aYour ${deviceName(dev)} is already full.`); return; }
        setBattery(player, dev, before + DOCK.tapCharge);
        sound(player, "tc.connect", 1.2, 0.6);
        player.onScreenDisplay.setActionBar(`§a${deviceName(dev)} charged to ${Math.round(batteryOf(player, dev))}%`);
        return;
      }
      break;
    }
    case "breaker": {
      node.closed = !node.closed;
      node.tripped = false;
      markDirty();
      const b = blockAt(dim, loc);
      try { if (b) b.setPermutation(b.permutation.withState(/** @type {any} */ ("tc:closed"), node.closed)); } catch {}
      sound(player, "random.click", node.closed ? 1.1 : 0.7, 0.8);
      player.onScreenDisplay.setActionBar(node.closed ? "§aBreaker ON: power flows through." : "§eBreaker OFF: the circuit is open.");
      return;
    }
    case "server_rack":
      if (RACK_PART_BY_ITEM[heldId]) return installPart(player, node, heldId);
      return openRackMenu(player, dim, loc, key);
    case "desktop_pc":
      return openPc(player, key);
  }
  if (isStructKind(node.k) && !isTowerKind(node.k) && !towerComplete(dim, loc, node.k)) {
    const t = STRUCT_BY_KIND[node.k];
    if (buildMast(dim, loc, node.k)) player.onScreenDisplay.setActionBar(`§a${t.name} raised!`);
    else player.onScreenDisplay.setActionBar(`§eClear ${t.segments + 1} blocks of space above the base first.`);
    return;
  }
  if (isTowerKind(node.k) && UPGRADE_KITS[heldId]) return upgradeTower(player, dim, loc, node, heldId);
  if (isTowerKind(node.k)) {
    const t = tierOf(node.k);
    if (node.outage) {
      if (heldId === ID.repairKit) {
        node.outage = false;
        markDirty();
        consumeHeld(player, 1);
        sound(player, "random.anvil_use", 1.4, 0.7);
        player.onScreenDisplay.setActionBar(`§aThe ${t.name} is repaired!`);
        award(player, "repairman");
        return;
      }
      player.onScreenDisplay.setActionBar("§cOFF AIR after a lightning strike. Use a Repair Kit on the base.");
      return;
    }
    if (!towerComplete(dim, loc, node.k)) {
      if (buildMast(dim, loc, node.k)) player.onScreenDisplay.setActionBar(`§a${t.name} raised!`);
      else player.onScreenDisplay.setActionBar(`§eClear ${t.segments + 1} blocks of space above the base first.`);
      return;
    }
  }
  showStatus(player, dim, loc, typeId);
}

const KIND_BLOCK_BY_ID = Object.fromEntries(Object.entries(KIND_BLOCK).map(([k, v]) => [v, k]));

function installPart(player, node, heldId) {
  const rp = RACK_PART_BY_ITEM[heldId];
  const field = rp.field, max = RACK[rp.max], label = rp.label;
  node[field] ??= 0;
  if (node[field] >= max) {
    player.onScreenDisplay.setActionBar(`§eNo free ${label} slot (${max} max).`);
    return;
  }
  node[field]++;
  consumeHeld(player, 1);
  markDirty();
  sound(player, "random.click", 0.8);
  player.onScreenDisplay.setActionBar(`§aInstalled ${label} §7(${node[field]}/${max})`);
}

/** What each rack part does, shown in the slot view. */
const PART_INFO = {
  cpu: "Runs the rack. Each CPU adds call capacity and heat. At least 1 is needed to boot.",
  ram: "Needed to boot. Each stick lets the rack carry more calls.",
  fans: "Blows heat out of the rack.",
  gpu: "Earns extra Credits every payout, but makes a lot of heat.",
  storage: `Hosts Craftnet sites (${RACK.sitesPerDrive} per drive). Store and Cloud services need drives.`,
  psu: `Raises the power budget by ${RACK.psuPerUnit} TE/t and saves ${Math.round(RACK.psuSaving * 100)}% power each.`,
  nic: `Adds ${RACK.nicMbps} Mbps of throughput for phones and PCs.`,
  water: "Strong cooling. Needs water within 2 blocks of the rack.",
};
const PART_ICON = { cpu: "rack", ram: "rack", fans: "settings", gpu: "game", storage: "sites", psu: "power", nic: "web", water: "weather" };
const ICON = (n) => `textures/ui/tc_icons/${n}`;

/** Counts an item in the player's inventory. */
function countItem(player, id) {
  let n = 0;
  try {
    const inv = /** @type {any} */ (player.getComponent("minecraft:inventory")).container;
    for (let i = 0; i < inv.size; i++) { const it = inv.getItem(i); if (it?.typeId === id) n += it.amount; }
  } catch {}
  return n;
}

/** Takes one item from anywhere in the inventory. */
function takeItem(player, id) {
  if (player.getGameMode() === GameMode.Creative) return true;
  try {
    const inv = /** @type {any} */ (player.getComponent("minecraft:inventory")).container;
    for (let i = 0; i < inv.size; i++) {
      const it = inv.getItem(i);
      if (it?.typeId !== id) continue;
      if (it.amount > 1) { it.amount--; inv.setItem(i, it); } else inv.setItem(i, undefined);
      return true;
    }
  } catch {}
  return false;
}

function slotBar(n, max) {
  return "§8[§a" + "#".repeat(n) + "§7" + "-".repeat(Math.max(0, max - n)) + "§8]§r";
}

/** Server Rack menu: every component slot with how many are used and how many are free. */
async function openRackMenu(player, dim, loc, key) {
  const node = getNode(key);
  if (!node) return;
  const { title, lines } = statusLines(dim, loc, ID.serverRack);
  const used = RACK_PARTS.reduce((a, rp) => a + (node[rp.field] ?? 0), 0);
  const total = RACK_PARTS.reduce((a, rp) => a + RACK[rp.max], 0);
  const head = [lines[0], `§fSlots used: §b${used}/${total}§7 — tap a part to install or remove it.`, ""];
  const form = new ActionFormData().title(title).body(head.join("\n"));
  for (const rp of RACK_PARTS) {
    const n = node[rp.field] ?? 0, max = RACK[rp.max];
    const free = max - n;
    const tail = free <= 0 ? "§2FULL" : `§9${free} free`;
    form.button(`§l${rp.label.replace(/^./, (c) => c.toUpperCase())}§r  ${slotBar(n, max)}\n§0${n}/${max}  ${tail}`, ICON(PART_ICON[rp.field] ?? "rack"));
  }
  form.button("§lFull status", ICON("info"));
  form.button("§lClose", ICON("close"));
  const res = await form.show(player);
  if (res.canceled || res.selection === undefined) return;
  if (res.selection === RACK_PARTS.length) {
    const f2 = new ActionFormData().title(title).body(lines.join("\n")).button("Back", ICON("back"));
    await f2.show(player);
    return system.run(() => openRackMenu(player, dim, loc, key));
  }
  if (res.selection > RACK_PARTS.length) return;
  return openRackPart(player, dim, loc, key, RACK_PARTS[res.selection]);
}

async function openRackPart(player, dim, loc, key, rp) {
  const node = getNode(key);
  if (!node) return;
  const n = node[rp.field] ?? 0, max = RACK[rp.max];
  const have = countItem(player, rp.item);
  const body = [
    `§l${rp.label.replace(/^./, (c) => c.toUpperCase())}§r   ${slotBar(n, max)}  §7${n}/${max}`,
    "",
    `§f${PART_INFO[rp.field] ?? ""}`,
    "",
    n >= max ? "§2All slots for this part are filled." : `§9${max - n} more can be installed.`,
    have > 0 ? `§7You have §f${have}§7 in your inventory.` : `§7You don't have any. Craft one or buy it on the Craftnet Market.`,
  ];
  const form = new ActionFormData().title(title2(rp)).body(body.join("\n"));
  const acts = [];
  if (n < max && have > 0) { form.button("§lInstall one", ICON("ok")); acts.push("add"); }
  if (n > 0) { form.button("§lRemove one", ICON("close")); acts.push("del"); }
  form.button("§lBack", ICON("back")); acts.push("back");
  const res = await form.show(player);
  if (res.canceled || res.selection === undefined) return;
  const act = acts[res.selection];
  const fresh = getNode(key);
  if (!fresh) return;
  if (act === "add" && (fresh[rp.field] ?? 0) < max && takeItem(player, rp.item)) {
    fresh[rp.field] = (fresh[rp.field] ?? 0) + 1;
    markDirty();
    sound(player, "random.click", 0.8);
  } else if (act === "del" && (fresh[rp.field] ?? 0) > 0) {
    fresh[rp.field]--;
    markDirty();
    giveItem(player, rp.item, 1);
    sound(player, "random.pop", 1.2);
  }
  system.run(() => (act === "back" ? openRackMenu(player, dim, loc, key) : openRackPart(player, dim, loc, key, rp)));
}

function title2(rp) {
  return `Server Rack: ${rp.label}`;
}

/** Hooks set by main.js (tycoon rules) so machines.js doesn't import the tycoon module. */
export const towerHooks = {
  /** @type {(playerId:string, tier:number) => string|undefined} */ lock: () => undefined,
  /** @type {(player:any, tier:number) => void} */ placed: () => {},
};

/** Upgrade kit on a tower base: rebuilds it as the next tier in place (owner, wiring kept). */
function upgradeTower(player, dim, loc, node, kitId) {
  const from = UPGRADE_KITS[kitId];
  const t = tierOf(node.k);
  if (t.tier !== from) {
    player.onScreenDisplay.setActionBar(`§eThis kit upgrades a ${TOWERS[from - 1].name}. This is a ${t.name}.`);
    return;
  }
  if (node.owner && node.owner !== player.id) {
    player.onScreenDisplay.setActionBar(`§cOnly ${node.ownerName ?? "the owner"} can upgrade this tower.`);
    return;
  }
  const to = TOWERS[from];
  const why = towerHooks.lock(player.id, to.tier);
  if (why) { player.sendMessage(`§c[Telecom Craft] ${why}`); return; }
  const oldDef = TOWER_BY_KIND[node.k], newDef = TOWER_BY_KIND[to.kind];
  for (let i = 1; i <= to.segments + 1; i++) {
    const b = blockAt(dim, { x: loc.x, y: loc.y + i, z: loc.z });
    if (!b || !(b.isAir || b.typeId === oldDef.segment || b.typeId === oldDef.antenna)) {
      player.onScreenDisplay.setActionBar(`§eThe ${to.name} is taller: clear ${to.segments + 1} blocks above the base first.`);
      return;
    }
  }
  const saved = { ...node };
  const base = blockAt(dim, loc);
  let dir;
  try { dir = base?.permutation.getState(/** @type {any} */ ("minecraft:cardinal_direction")); } catch {}
  const key = posKey(dim.id, loc);
  suppressMastCascade = true;
  try {
    for (let i = 1; i <= oldDef.segments + 1; i++) blockAt(dim, { x: loc.x, y: loc.y + i, z: loc.z })?.setType("minecraft:air");
    base?.setType(KIND_BLOCK[to.kind]);
    if (dir) try { const b2 = blockAt(dim, loc); b2?.setPermutation(b2.permutation.withState(/** @type {any} */ ("minecraft:cardinal_direction"), dir)); } catch {}
  } finally {
    suppressMastCascade = false;
  }
  // keep the owner and history; only the kind changes
  delete db.nodes[key];
  const fresh = registerNode(key, to.kind);
  if (fresh) Object.assign(fresh, { owner: saved.owner ?? player.id, ownerName: saved.ownerName ?? player.name, outage: false });
  db.placed ??= {};
  db.placed[key] = { o: saved.owner ?? player.id, n: saved.ownerName ?? player.name, t: KIND_BLOCK[to.kind] };
  // the base swap fires block events a tick later: make sure the tower is registered and owned after them
  system.runTimeout(() => {
    const n = db.nodes[key] ?? registerNode(key, to.kind);
    if (n && n.k === to.kind) { n.owner ??= saved.owner ?? player.id; n.ownerName ??= saved.ownerName ?? player.name; markDirty(); }
  }, 5);
  buildMast(dim, loc, to.kind);
  refreshAround(dim, loc);
  consumeHeld(player, 1);
  sound(player, "random.anvil_use", 1.2, 0.8);
  player.sendMessage(`§a[Telecom Craft] Upgraded to a ${to.name} (${to.gen})!${to.backhaul.includes("copper") ? "" : " §eIt needs Fiber Optic Cable from an OLT now."}`);
  towerHooks.placed(player, to.tier);
  void newDef;
}

export async function showStatus(player, dim, loc, typeId) {
  const { title, lines } = statusLines(dim, loc, typeId);
  const form = new ActionFormData().title(title).body(lines.join("\n")).button("Close");
  await form.show(player);
}

// ---------------------------------------------------------------------------
// Status text (used by machines and the Line Tester)
// ---------------------------------------------------------------------------

function powerLines(info) {
  if (!info) return ["§7Not connected to any power."];
  const bal = info.supply - info.demand;
  const out = [
    `§fNetwork: §a${fmtTE(info.supply)} TE/t §7made, §e${fmtTE(info.demand)} TE/t §7used`,
    bal >= 0 ? `§7Spare: §a+${fmtTE(bal)} TE/t` : info.powered ? `§7Batteries cover §e${fmtTE(-bal)} TE/t` : `§cNot enough power! Short by ${fmtTE(-bal)} TE/t`,
  ];
  if (info.capacity > 0) out.push(`§7Batteries: §f${fmtTE(info.stored)} / ${fmtTE(info.capacity)} TE`);
  out.push(`§8${info.generators} generator(s), ${info.solars} solar, ${info.batteries} battery, ${info.consumers} machine(s), ${info.cables} cable(s)`);
  return out;
}

/** Walks copper lines from a position and reports what the line connects. */
function lineSummary(dim, start) {
  const seen = new Set([posKey(dim.id, start)]);
  const queue = [start];
  let lines = 0, modems = 0, modemsOnline = 0, masts = 0;
  while (queue.length && lines < 512) {
    const p = queue.shift();
    for (const s of SIDES) {
      const np = { x: p.x + s.dx, y: p.y + s.dy, z: p.z + s.dz };
      const nk = posKey(dim.id, np);
      if (seen.has(nk)) continue;
      seen.add(nk);
      const node = db.nodes[nk];
      if (node?.k === "modem") { modems++; if (live.modemOnline.get(nk)) modemsOnline++; continue; }
      if (node && (isTowerKind(node.k) || node.k === "desktop_pc")) { masts++; continue; }
      const b = blockAt(dim, np);
      if (b?.typeId === ID.copperLine) { lines++; queue.push(np); }
    }
  }
  return { lines: lines + 1, modems, modemsOnline, masts };
}

function fiberSummary(dim, start) {
  const seen = new Set([posKey(dim.id, start)]);
  const queue = [start];
  let lines = 0, olts = 0, oltsOnline = 0, ends = 0;
  while (queue.length && lines < 1024) {
    const p = queue.shift();
    for (const s of SIDES) {
      const np = { x: p.x + s.dx, y: p.y + s.dy, z: p.z + s.dz };
      const nk = posKey(dim.id, np);
      if (seen.has(nk)) continue;
      seen.add(nk);
      const node = db.nodes[nk];
      if (node?.k === "olt") { olts++; if (live.oltOnline.get(nk)) oltsOnline++; continue; }
      if (node && (node.k === "ont" || isTowerKind(node.k))) { ends++; continue; }
      const b = blockAt(dim, np);
      if (b?.typeId === ID.fiberCable) { lines++; queue.push(np); }
    }
  }
  return { lines: lines + 1, olts, oltsOnline, ends };
}

const LAMP_NAME = ["§cRED", "§eYELLOW", "§aGREEN"];

/** Plain-language reason for the machine's status lamp. */
function lampReason(kind, lamp, n, info, key) {
  const st = live.towerStatus.get(key);
  const noSource = !info || info.members < 2 || info.generators + info.solars + info.batteries + (info.greens ?? 0) + (info.grids ?? 0) === 0;
  if (lamp === 2) return "Everything it needs is connected and working.";
  switch (kind) {
    case "coal_generator":
      if (lamp === 0) return !info || info.members < 2 ? "Not wired to anything. Connect a Power Cable." : "Out of fuel. Add coal.";
      return n.fuel < 30 ? "Fuel is almost gone." : "The network is short on power (low voltage).";
    case "solar_panel":
      return lamp === 0 ? "Not wired to anything. Connect a Power Cable." : "Low sunlight (night, rain or shade).";
    case "battery_bank":
      return lamp === 0 ? "Not wired to anything. Connect a Power Cable." : "Low charge, or the network is short on power.";
    case "server_rack":
      if (lamp === 0) return n.overheated ? "Overheated! It shut down. Add fans, a Chiller, an Air Conditioner or water cooling." : "Not wired to a power source (generator, solar, wind, hydro or battery).";
      if (live.rackOverload.get(key)) return live.rackOverload.get(key);
      return cpusOf(n) <= 0 || ramsOf(n) <= 0 ? "Needs at least 1 CPU and 1 RAM stick." : live.powered.get(key) !== true ? "Low voltage: the network is short on power." : "Running hot at half capacity. Add cooling.";
    case "modem":
      if (lamp === 0) return noSource ? "Not wired to a power source." : "No Server Rack touching it.";
      return live.powered.get(key) !== true ? "Low voltage: the network is short on power." : "The Server Rack next to it is offline.";
    case "olt":
      if (lamp === 0) return noSource ? "Not wired to a power source." : "No Server Rack touching it.";
      return live.powered.get(key) !== true ? "Low voltage: the network is short on power." : "The Server Rack next to it is offline.";
    case "ont":
      if (lamp === 0) return noSource ? "Not wired to a power source." : "No Fiber Optic Cable to an OLT.";
      return live.powered.get(key) !== true ? "Low voltage: the network is short on power." : "The OLT at the other end is offline.";
    case "chiller":
      if (lamp === 0) return "Not wired to a power source.";
      return live.powered.get(key) !== true ? "Low voltage: the network is short on power." : `No Server Rack within ${COOLING.chillerRadius} blocks to cool.`;
    case "desktop_pc":
      if (lamp === 0) return noSource ? "Not wired to a power source." : "Low voltage: the network is short on power.";
      return live.pcLink.get(key)?.why || "Offline.";
    case "wind_turbine":
      if (!info || info.members < 2) return "Not wired to anything. Connect a Power Cable.";
      if (!live.towerStatus.get(key)?.complete) return "Not raised yet. Use the base to raise it.";
      return lamp === 0 ? "No wind here (the Nether has none)." : "Light wind. Build it higher, or wait for rain.";
    case "hydro_turbine":
      if (!info || info.members < 2) return "Not wired to anything. Connect a Power Cable.";
      return lamp === 0 ? "No flowing water touching it. Put it in a stream or under a waterfall." : "Weak flow. Add flowing water on more sides, or water falling on top.";
    case "utility_pole":
      return "Not raised yet. Use the base to raise it.";
    case "transformer":
      if (lamp === 0) return "Not wired to anything. Connect a Power Cable.";
      return "Not linked: put a Utility Pole within 3 blocks, and another Transformer at the far end of the pole line.";
    case "breaker":
      return n.tripped ? "TRIPPED: the circuit was overloaded. Add power or remove machines, then use it to reset." : "Switched OFF. Use it to turn it back on.";
    case "router":
    case "network_switch":
    case "wifi_router": {
      if (lamp === 0 && noSource) return "Not wired to a power source.";
      const l = live.routerLink.get(key);
      if (live.powered.get(key) !== true) return "Low voltage: the network is short on power.";
      if (l && l.online && l.overflow) return `More devices than ports (${l.ports} ports). Add a Network Switch.`;
      return l?.why || "No internet link.";
    }
    case "repeater":
      return lamp === 0 ? "Not wired to a power source." : "Low voltage: the network is short on power.";
    case "charging_dock":
      return lamp === 0 ? "Not wired to a power source." : "Low voltage: the network is short on power.";
    case "air_conditioner":
      if (lamp === 0) return "Not wired to a power source.";
      return live.powered.get(key) !== true ? "Low voltage: the network is short on power." : `No Server Rack within ${COOLING.airconRadius} blocks to cool.`;
    case "grid_connection":
      return lamp === 0 ? "The owner needs Credits in the bank to buy power." : "Not wired to anything. Connect a Power Cable.";
  }
  if (isTowerKind(kind)) {
    if (lamp === 0) {
      if (n.outage) return "Knocked out by lightning! Use a Repair Kit on the base.";
      if (noSource) return "Not wired to a power source.";
      return tierOf(kind).backhaul.includes("copper") ? "No data line: run Copper Line to a Modem or Fiber to an OLT." : "No data line: run Fiber Optic Cable to an OLT.";
    }
    if (!st?.complete) return "The tower is incomplete. Use the base to raise it.";
    if (!st?.powered) return "Low voltage: the network is short on power.";
    return st?.copperOnly ? "This tier needs FIBER. Copper is too slow for it." : "The Modem/OLT at the other end is offline (check the rack).";
  }
  return "";
}

export function statusLines(dim, loc, typeId) {
  const key = posKey(dim.id, loc);
  const node = getNode(key);
  const info = live.netInfo.get(key);
  const title = NICE_NAME[typeId] ?? "Telecom Craft";
  const lines = [];
  const lamp = node ? lampFor(dim, key, node) : undefined;
  if (lamp !== undefined) {
    lines.push(`§fStatus light: ${LAMP_NAME[lamp]}`, `§7${lampReason(node.k, lamp, node, info, key)}`, "");
  }
  switch (typeId) {
    case ID.coalGenerator: {
      const burning = node && node.fuel > 0 && info && (info.demand > info.solar || info.stored < info.capacity);
      lines.push(burning ? `§6Burning — ${POWER.coalGeneratorOutput} TE/t` : node?.fuel > 0 ? "§7Idle (nothing needs power)" : "§cOut of fuel");
      lines.push(`§7Fuel left: §f${fmtDuration(node?.fuel ?? 0)}`, "§8Use coal, charcoal or a coal block on it. Sneak to add the whole stack.", "");
      lines.push(...powerLines(info));
      break;
    }
    case ID.solarPanel: {
      lines.push(info ? `§eMaking ${fmtTE(info.solar / Math.max(1, info.solars))} TE/t now` : "§7Not connected.");
      lines.push("§8Needs open sky. Makes the most at noon, less in rain, none at night.", "");
      lines.push(...powerLines(info));
      break;
    }
    case ID.batteryBank: {
      const pct = node ? (node.stored / POWER.batteryCapacity) * 100 : 0;
      lines.push(`§fCharge: §a${pct.toFixed(0)}% §7[${bar(pct)}]`, `§7${fmtTE(node?.stored ?? 0)} / ${fmtTE(POWER.batteryCapacity)} TE`);
      lines.push("§8Use a Brick Phone on it to charge the phone.", "");
      lines.push(...powerLines(info));
      break;
    }
    case ID.serverRack: {
      const n = { cpu: 0, ram: 0, fans: 0, gpu: 0, storage: 0, psu: 0, nic: 0, water: 0, acpu: 0, ddr5: 0, agpu: 0, heat: 0, overheated: false, ...(node ?? {}) };
      const online = live.rackOnline.get(key);
      const throttled = live.rackThrottled.get(key);
      const powered = live.powered.get(key);
      const overload = live.rackOverload.get(key);
      lines.push(n.overheated ? "§cOVERHEATED — shut down until it cools" : overload ? "§cWon't boot — power supply overloaded" : online ? (throttled ? "§6Online — running hot, half capacity" : "§aOnline") : !powered && rackLoad(n) > 0 ? "§cNo power" : cpusOf(n) <= 0 || ramsOf(n) <= 0 ? "§eNeeds at least 1 CPU and 1 RAM stick" : "§7Offline");
      const heatCol = n.heat >= RACK.throttleAt ? "§c" : n.heat >= 50 ? "§e" : "§a";
      const climate = climateOf(dim, key);
      lines.push(`§fHeat: ${heatCol}${Math.round(n.heat)}% §7[${bar(n.heat)}]   §fClimate: §7${COOLING.climate[climate].name}`);
      lines.push(`§fCPU §7${n.cpu}/${RACK.maxCpu}   §fRAM §7${n.ram}/${RACK.maxRam}   §fFans §7${n.fans}/${RACK.maxFans}   §fGPU §7${n.gpu}/${RACK.maxGpu}`);
      lines.push(`§fStorage §7${n.storage}/${RACK.maxStorage}   §fPSU §7${n.psu}/${RACK.maxPsu}   §fNet card §7${n.nic}/${RACK.maxNic}   §fWater kit §7${n.water}/${RACK.maxWater}`);
      lines.push(`§dAdvanced CPU §7${n.acpu}/${RACK.maxAcpu}   §dDDR5 §7${n.ddr5}/${RACK.maxDdr5}   §dAI GPU §7${n.agpu}/${RACK.maxAgpu}`);
      lines.push(`§fCalls it can carry: §b${online ? rackCapacity(n, throttled) : 0}`);
      lines.push(`§fThroughput: §b${fmtKbps(rackThroughput(n, throttled))} §7shared by ${live.rackUsers.get(key) ?? 0} user(s)`);
      const sites = Object.values(db.sites ?? {}).filter((x) => x.host === key).length;
      lines.push(`§fSites hosted: §7${sites} / ${n.storage * RACK.sitesPerDrive}`);
      if (n.gpu + n.agpu > 0) lines.push(`§fGPUs earn §6${n.gpu * RACK.gpuPay + n.agpu * RACK.agpuPay} cr §fevery payout while online.`);
      lines.push(`§7Utilisation: ${Math.round((n.util ?? 0) * 100)}% §8(CPUs/GPUs idle at ${Math.round(RACK.idleFloor * 100)}% power when few people use it)`);
      lines.push(`§7Power draw: ${rackLoad(n)} TE/t (budget ${rackBudget(n)} TE/t${n.psu ? `, PSUs save ${Math.round(rackRawLoad(n) - rackLoad(n))}` : ""})`);
      if (overload) lines.push(`§c${overload}`);
      const cl = COOLING.climate[climate];
      const chill = live.chilled.get(key) ?? 0;
      const net = Math.round((rackChipHeat(n) + cl.heat - RACK.coolPerFan * n.fans - RACK.passiveCool * cl.passive - chill) * 10) / 10;
      if (cpusOf(n) > 0) lines.push(net > 0 ? `§eHeating up by about ${net}/s — add fans, a Chiller, an Air Conditioner or water cooling.` : "§aCooling keeps up.");
      if (n.water > 0) lines.push("§8The water cooling kit needs water within 2 blocks of the rack.");
      lines.push("§8Use CPUs, RAM, fans, GPUs, drives, PSUs, network cards, water kits, Advanced Processors, DDR5 or AI GPUs on the rack to install them.", "");
      lines.push(...powerLines(info));
      break;
    }
    case ID.windTurbine:
    case ID.windPole:
    case ID.windHead:
    case ID.utilityPole:
    case ID.poleSegment:
    case ID.poleTop: {
      const t = STRUCT_BY_BLOCK[typeId];
      const base = towerBaseOf(dim, loc, typeId) ?? loc;
      const bk = posKey(dim.id, base);
      const bn = getNode(bk);
      const st = live.towerStatus.get(bk) ?? {};
      lines.length = 0;
      const bl = bn ? lampFor(dim, bk, bn) : undefined;
      if (bl !== undefined) lines.push(`§fStatus light: ${LAMP_NAME[bl]}`, `§7${lampReason(bn.k, bl, bn, live.netInfo.get(bk), bk)}`, "");
      lines.push(`${st.complete ? "§a[OK]" : "§c[--]"} §fStructure ${st.complete ? "complete" : "incomplete — use the base to raise it"}`);
      if (t.kind === "wind_turbine") {
        lines.push(`§fMaking: §a${live.greenNow.get(bk) ?? 0} TE/t §7(max ${GREEN.windMax})`);
        lines.push(`§8Higher turbines catch more wind (+${GREEN.windPerBlock} TE/t per block above y 64). Rain adds ${Math.round((GREEN.windRain - 1) * 100)}%, storms ${Math.round((GREEN.windThunder - 1) * 100)}%. Keep the rotor clear of blocks.`);
        lines.push("", ...powerLines(live.netInfo.get(bk)));
      } else {
        const p = { x: base.x, y: base.y + GREEN.poleSegments + 1, z: base.z };
        const wires = live.wires.filter((w) => w.dim === dim.id && ((Math.floor(w.a.x) === p.x && Math.floor(w.a.z) === p.z) || (Math.floor(w.b.x) === p.x && Math.floor(w.b.z) === p.z))).length;
        lines.push(`§fWires to other poles: §7${wires} (reach ${GREEN.poleReach} blocks)`);
        lines.push("§8Poles carry power between Transformers. Put a Transformer within 3 blocks of the first and last pole, and wire each Transformer to its own power network.");
      }
      return { title: NICE_NAME[t.base] ?? title, lines };
    }
    case ID.hydroTurbine: {
      lines.push(`§fMaking: §a${live.greenNow.get(key) ?? 0} TE/t §7(max ${GREEN.hydroMax})`);
      lines.push(`§8${GREEN.hydroPerFlow} TE/t for each side touching flowing water, +${GREEN.hydroFalling} TE/t for water falling on top. Still water does nothing.`, "");
      lines.push(...powerLines(info));
      break;
    }
    case ID.transformer: {
      const poles = live.gridLinked.get(key);
      lines.push(poles ? `§aLinked over ${poles} utility pole(s) — ${Math.round(GREEN.lineLoss * 100)}% line loss` : "§eNot linked to another Transformer");
      lines.push("§8Bridges this power network onto the utility poles. Needs a pole within 3 blocks and another Transformer at the far end.", "");
      lines.push(...powerLines(info));
      break;
    }
    case ID.breaker: {
      lines.push(node?.closed ? "§aON — conducting" : node?.tripped ? "§cTRIPPED — overload" : "§eOFF");
      lines.push("§8A breaker passes power like a cable. If the network runs short of power it trips, splitting the network so the side with the generators keeps running. Use it to switch it on or off.", "");
      lines.push(...powerLines(info));
      break;
    }
    case ID.router:
    case ID.networkSwitch:
    case ID.wifiRouter: {
      const l = live.routerLink.get(key);
      const names = { fiber: "Fiber", cable: "Cable", dsl: "DSL" };
      lines.push(l?.online ? `§aOnline — ${names[l.type] ?? l.type} ${fmtKbps(l.kbps)}` : `§c${l?.why || "Offline"}`);
      if (typeId === ID.wifiRouter) {
        lines.push(`§fWireless range: §7${WIRED.wifiRadius} blocks   §fDevices connected: §7${live.wifiUsers.get(key) ?? 0}`);
        lines.push("§8Smartphones and Laptops in range use it. Run Ethernet Cable from a Router or Switch to it.");
      } else {
        lines.push(`§fPorts in use: §7${l?.used ?? 0} / ${l?.ports ?? (typeId === ID.router ? WIRED.routerPorts : WIRED.switchPorts)}`);
        lines.push(typeId === ID.router
          ? "§8Gets internet from an ONT or Modem next to it, Coax Cable to a Modem (cable), or Copper Line to a Modem (DSL). Ethernet Cable shares it with PCs, Switches and Wi-Fi Routers."
          : "§8Adds 8 Ethernet ports. Connect it to a Router (or another Switch) with Ethernet Cable.");
      }
      lines.push("");
      lines.push(...powerLines(info));
      break;
    }
    case ID.repeater: {
      lines.push(live.powered.get(key) ? "§aPowered — boosting the line" : "§cNo power — the line stops here");
      lines.push("§8Place it in a Copper, Coax or Ethernet line. It resets the cable length, so the line can run as far again.", "");
      lines.push(...powerLines(info));
      break;
    }
    case ID.chargingDock: {
      lines.push(live.dockActive.get(key) ? "§aReady to charge" : "§cNo power");
      lines.push(`§8Stand within ${DOCK.radius} blocks to charge every device you carry (${DOCK.chargePerSecond}%/s), or use a device on the dock for +25%.`, "");
      lines.push(...powerLines(info));
      break;
    }
    case ID.gridConnection: {
      const draw = live.gridDraw.get(key);
      const ok = lampFor(dim, key, node ?? { k: "grid_connection" }) > 0;
      lines.push(draw ? `§aSupplying ${fmtTE(draw)} TE/t` : ok ? "§7Connected — supplies power when your network needs it" : "§cNot supplying: the owner needs Credits in the bank");
      lines.push(`§7Owner: ${node?.ownerName ?? "nobody"}. Bought power is billed to the owner's bank every 20 seconds.`);
      lines.push(`§7Up to ${GREEN.gridMax} TE/t. Used after solar, wind and water, before coal.`, "");
      lines.push(...powerLines(info));
      break;
    }
    case ID.airConditioner: {
      const cl = COOLING.climate[climateOf(dim, key)];
      lines.push(live.airconActive.get(key) ? "§bCooling nearby racks" : !live.powered.get(key) ? "§cNo power" : `§eNo Server Rack within ${COOLING.airconRadius} blocks`);
      lines.push(`§7Removes ${Math.round(COOLING.airconCool * cl.aircon * 10) / 10} heat/s from every rack within ${COOLING.airconRadius} blocks (${cl.name} climate).`);
      lines.push("§8Weaker in hot biomes, stronger in cold ones.", "");
      lines.push(...powerLines(info));
      break;
    }
    case ID.olt:
    case ID.modem: {
      const powered = live.powered.get(key);
      const online = typeId === ID.olt ? live.oltOnline.get(key) : live.modemOnline.get(key);
      lines.push(online ? "§aOnline — linked to a server rack" : !powered ? "§cNo power" : "§ePlace it next to a working Server Rack");
      lines.push(typeId === ID.olt
        ? "§8The OLT is the head end of a fiber network. Run Fiber Optic Cable from it to ONTs and Tier III/IV towers."
        : "§8The modem sends the rack's data down copper lines to Tier I/II towers and to Desktop PCs (DSL).", "");
      lines.push(...powerLines(info));
      break;
    }
    case ID.ont: {
      const st = live.pcLink.get("ont:" + key) ?? {};
      lines.push(live.ontOnline.get(key) ? "§aFiber link UP — 1 Gbps" : !live.powered.get(key) ? "§cNo power" : st.olts ? "§eThe OLT is offline" : "§cNo fiber to an OLT");
      lines.push(`§7Fiber run: ${st.length ?? 0} block(s), ${st.olts ?? 0} OLT(s)`);
      lines.push("§8Put a Desktop PC next to the ONT to give it fiber internet.", "");
      lines.push(...powerLines(info));
      break;
    }
    case ID.chiller: {
      const active = live.chillerActive.get(key);
      lines.push(active ? "§bChilling nearby racks" : !live.powered.get(key) ? "§cNo power" : `§eNo Server Rack within ${COOLING.chillerRadius} blocks`);
      lines.push(`§7Removes ${COOLING.chillerCool} heat/s from every rack within ${COOLING.chillerRadius} blocks (x${COOLING.waterBonus} when touching water).`);
      lines.push(`§7Power draw: ${POWER.load.chiller} TE/t`, "");
      lines.push(...powerLines(info));
      break;
    }
    case ID.desktopPc: {
      const link = live.pcLink.get(key);
      const names = { fiber: "Fiber", cable: "Cable", dsl: "DSL" };
      lines.push(link?.online ? `§aOnline — ${names[link.type] ?? link.type} ${fmtKbps(link.kbps)}${link.via ? " via a Router" : ""}` : `§c${link?.why || "Offline"}`);
      lines.push("§8Use the PC to open Craftnet.", "");
      lines.push(...powerLines(info));
      break;
    }
    default: {
      const t = TOWER_BY_BLOCK[typeId];
      if (!t) break;
      lines.length = 0;
      const base = towerBaseOf(dim, loc, typeId) ?? loc;
      const bk = posKey(dim.id, base);
      const st = live.towerStatus.get(bk) ?? {};
      const users = live.towerUsers.get(bk) ?? 0;
      const bn = getNode(bk);
      const bl = bn ? lampFor(dim, bk, bn) : undefined;
      if (bl !== undefined) lines.push(`§fStatus light: ${LAMP_NAME[bl]}`, `§7${lampReason(bn.k, bl, bn, live.netInfo.get(bk), bk)}`, "");
      lines.push(st.outage ? "§cOFF AIR — struck by lightning" : st.online ? `§aON AIR — broadcasting ${t.gen}` : "§cOff air");
      lines.push(`${st.complete ? "§a[OK]" : "§c[--]"} §fStructure ${st.complete ? "complete" : "incomplete — use the base to raise it"}`);
      lines.push(`${st.powered ? "§a[OK]" : "§c[--]"} §fPower (${t.load} TE/t)`);
      const need = t.backhaul.includes("copper") ? "Copper line to a Modem or fiber to an OLT" : "Fiber to an OLT";
      lines.push(`${st.linked ? "§a[OK]" : "§c[--]"} §f${need} ${st.linked ? `(${st.backhaul}, ${st.lineLength} blocks)` : ""}`);
      if (st.copperOnly) lines.push("§e  Copper found, but this tier needs fiber.");
      lines.push(`${st.outage ? "§c[--]" : "§a[OK]"} §fNo storm damage`);
      lines.push(`§7Range: ${t.range} blocks   Phones connected: ${users}   Network capacity: ${live.capacity} call(s)`);
      lines.push("§8Keep a Lightning Rod within 6 blocks of the antenna to survive storms.");
      lines.push("", ...powerLines(live.netInfo.get(bk)));
      return { title: NICE_NAME[t.base] ?? title, lines };
    }
    case ID.powerCable:
      lines.push(...powerLines(info));
      break;
    case ID.copperLine: {
      const s = lineSummary(dim, loc);
      lines.push(`§fLine length: §7${s.lines} block(s)`, `§fModems: §7${s.modems} (${s.modemsOnline} online)`, `§fMasts: §7${s.masts}`);
      lines.push(`§8Copper lines run up to ${MAST.maxLineRun} blocks (a powered Line Repeater resets that). They feed Tier I/II towers and DSL.`);
      break;
    }
    case ID.fiberCable: {
      const s = fiberSummary(dim, loc);
      lines.push(`§fFiber run: §7${s.lines} block(s)`, `§fOLTs: §7${s.olts} (${s.oltsOnline} online)`, `§fEnds (ONTs, towers): §7${s.ends}`);
      lines.push(`§8Fiber runs up to ${MAST.maxFiberRun} blocks at 1 Gbps.`);
      break;
    }
    case ID.coaxCable:
      lines.push(`§fCoax Cable: §7cable broadband (${fmtKbps(WIRED.speed.cable)}) from a Modem to Routers and PCs, up to ${WIRED.maxCoaxRun} blocks.`);
      break;
    case ID.ethernetCable:
      lines.push(`§fEthernet Cable: §7links Routers and Switches to PCs and Wi-Fi Routers, up to ${WIRED.maxEthernetRun} blocks. Each device uses one port.`);
      break;
  }
  if (!lines.length) lines.push("§7Nothing to report.");
  return { title, lines };
}
