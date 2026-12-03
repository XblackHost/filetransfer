// Author: HumanlyInfinite
import { world, system, ItemStack, EquipmentSlot, GameMode } from "@minecraft/server";
import { ActionFormData } from "@minecraft/server-ui";
import { POWER, RACK, MAST, COOLING } from "../config.js";
import { SIDES, posKey, parseKey, blockAt, bar, fmtTE, fmtDuration } from "../lib/util.js";
import { db, markDirty } from "../lib/store.js";
import { ID, KIND_BLOCK, NICE_NAME, TOWER_BY_KIND, TOWER_BY_BLOCK, isTowerKind } from "./defs.js";
import { registerNode, unregisterNode, getNode } from "./registry.js";
import { refreshAround } from "./connections.js";
import { live, rackLoad, rackCapacity, towerComplete, tierOf, lampFor } from "./sim.js";
import { chargePhoneFromBank } from "../phone/profile.js";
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
      if (isTowerKind(kind)) {
        system.run(() => {
          const ok = buildMast(dim, block.location, kind);
          if (!ok) notifyNearby(dim, block.location, `§eThis tower needs ${tierOf(kind).segments + 1} clear blocks above its base. Clear the space, then use the base to raise it.`);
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
        const state = unregisterNode(key);
        if (state && kind === "server_rack") {
          dropItems(dim, center, [[ID.cpu, state.cpu], [ID.ram, state.ram], [ID.fan, state.fans]]);
        }
        if (state && kind === "coal_generator" && state.fuel >= 80) {
          dropItems(dim, center, [["minecraft:coal", Math.floor(state.fuel / 80)]]);
        }
      }
      if (isTowerKind(kind) || kind === "mast_part") {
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

/** Raises the sections and antenna of a tower (any tier) above its base. */
export function buildMast(dim, base, kind = "mast_base") {
  const t = tierOf(kind);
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
    blockAt(dim, { x: base.x, y: base.y + parts, z: base.z })?.setType(t.antenna);
  } finally {
    suppressMastCascade = false;
  }
  const node = getNode(posKey(dim.id, base));
  if (node) { node.built = true; markDirty(); }
  try { dim.playSound("random.anvil_use", { x: base.x + 0.5, y: base.y + 2, z: base.z + 0.5 }, { volume: 0.6, pitch: 1.2 + t.tier * 0.1 }); } catch {}
  return true;
}

/** Finds the base below any tower block. */
export function towerBaseOf(dim, loc, typeId) {
  const t = TOWER_BY_BLOCK[typeId];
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

/** When any piece of a tower breaks, the whole tower comes down and the base drops once. */
function cascadeMast(dim, loc, brokenType) {
  if (suppressMastCascade) return;
  const t = TOWER_BY_BLOCK[brokenType];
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
        unregisterNode(posKey(dim.id, base));
        dropItems(dim, { x: base.x + 0.5, y: base.y + 0.5, z: base.z + 0.5 }, [[t.base, 1]]);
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
    case "battery_bank":
      if (heldId === ID.brickPhone) return chargePhoneFromBank(player, node);
      break;
    case "server_rack":
      if (heldId === ID.cpu || heldId === ID.ram || heldId === ID.fan) return installPart(player, node, heldId);
      return openRackMenu(player, dim, loc, key);
    case "desktop_pc":
      return openPc(player, key);
  }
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
  const slot = heldId === ID.cpu ? ["cpu", RACK.maxCpu, "CPU"] : heldId === ID.ram ? ["ram", RACK.maxRam, "RAM stick"] : ["fans", RACK.maxFans, "cooling fan"];
  const [field, max, label] = slot;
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

async function openRackMenu(player, dim, loc, key) {
  const node = getNode(key);
  if (!node) return;
  const { title, lines } = statusLines(dim, loc, ID.serverRack);
  const form = new ActionFormData().title(title).body(lines.join("\n"));
  const actions = [];
  if (node.cpu > 0) { form.button(`Remove CPU (${node.cpu})`); actions.push(["cpu", ID.cpu]); }
  if (node.ram > 0) { form.button(`Remove RAM stick (${node.ram})`); actions.push(["ram", ID.ram]); }
  if (node.fans > 0) { form.button(`Remove cooling fan (${node.fans})`); actions.push(["fans", ID.fan]); }
  form.button("Close");
  const res = await form.show(player);
  if (res.canceled || res.selection === undefined || res.selection >= actions.length) return;
  const [field, item] = actions[res.selection];
  const fresh = getNode(key);
  if (!fresh || fresh[field] <= 0) return;
  fresh[field]--;
  markDirty();
  giveItem(player, item, 1);
  sound(player, "random.pop", 1.2);
  system.run(() => openRackMenu(player, dim, loc, key));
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
  const noSource = !info || info.members < 2 || info.generators + info.solars + info.batteries === 0;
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
      if (lamp === 0) return n.overheated ? "Overheated! It shut down. Add fans." : "Not wired to a power source (generator, solar or battery).";
      return n.cpu <= 0 || n.ram <= 0 ? "Needs at least 1 CPU and 1 RAM stick." : live.powered.get(key) !== true ? "Low voltage: the network is short on power." : "Running hot at half capacity. Add fans.";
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
      const n = node ?? { cpu: 0, ram: 0, fans: 0, heat: 0, overheated: false };
      const online = live.rackOnline.get(key);
      const throttled = live.rackThrottled.get(key);
      const powered = live.powered.get(key);
      lines.push(n.overheated ? "§cOVERHEATED — shut down until it cools" : online ? (throttled ? "§6Online — running hot, half capacity" : "§aOnline") : !powered && rackLoad(n) > 0 ? "§cNo power" : n.cpu <= 0 || n.ram <= 0 ? "§eNeeds at least 1 CPU and 1 RAM stick" : "§7Offline");
      const heatCol = n.heat >= RACK.throttleAt ? "§c" : n.heat >= 50 ? "§e" : "§a";
      lines.push(`§fHeat: ${heatCol}${Math.round(n.heat)}% §7[${bar(n.heat)}]`);
      lines.push(`§fCPU §7${n.cpu}/${RACK.maxCpu}   §fRAM §7${n.ram}/${RACK.maxRam}   §fFans §7${n.fans}/${RACK.maxFans}`);
      lines.push(`§fCalls it can carry: §b${online ? rackCapacity(n, throttled) : 0}`);
      lines.push(`§7Power draw: ${rackLoad(n)} TE/t`);
      const net = Math.round((RACK.heatPerCpu * n.cpu - RACK.coolPerFan * n.fans - RACK.passiveCool) * 10) / 10;
      if (n.cpu > 0) lines.push(net > 0 ? `§eHeating up by ${net}/s — add a fan.` : "§aCooling keeps up.");
      lines.push("§8Use CPUs, RAM sticks or fans on the rack to install them.", "");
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
      lines.push(link?.online ? `§aOnline — ${link.type === "fiber" ? "Fiber 1 Gbps" : "DSL 2 Mbps"}` : `§c${link?.why || "Offline"}`);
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
      lines.push("§8Copper lines carry 56 kbps — enough for 2G calls and texts.");
      break;
    }
  }
  if (!lines.length) lines.push("§7Nothing to report.");
  return { title, lines };
}
