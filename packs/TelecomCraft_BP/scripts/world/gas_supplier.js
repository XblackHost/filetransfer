// Author: HumanlyInfinite
// The Gas Supplier: a travelling trader who turns up next to a player working near their own
// equipment (generators, towers, racks). He sells fuel and Coal Generators cheaply, fills up
// every generator nearby for a small fee, and offers a fuel contract that keeps them topped up.
import { world, system, ItemStack } from "@minecraft/server";
import { ActionFormData } from "@minecraft/server-ui";
import { GAS_SUPPLIER, POWER } from "../config.js";
import { db, markDirty } from "../lib/store.js";
import { parseKey, blockAt } from "../lib/util.js";
import { ID, isTowerKind } from "../net/defs.js";
import { pay, balance, fmtCr } from "../craftnet/economy.js";
import { showForm } from "../phone/ui.js";

const OPS_KINDS = new Set(["coal_generator", "server_rack", "solar_panel", "battery_bank", "wind_turbine", "hydro_turbine", "grid_connection"]);
const COAL_SECS = POWER.fuelSeconds["minecraft:coal"] ?? 80;

/** player id -> tick of the last visit */
const lastVisit = new Map();

function give(player, id, count) {
  const inv = player.getComponent("minecraft:inventory")?.container;
  let left = count;
  while (left > 0) {
    const n = Math.min(64, left);
    left -= n;
    const rest = inv?.addItem(new ItemStack(id, n));
    if (rest) player.dimension.spawnItem(rest, player.location);
  }
}

/** Generators owned by this player (optionally only within `radius` of `near`). */
function ownGenerators(playerId, dimId, near, radius) {
  const out = [];
  for (const [k, n] of Object.entries(db.nodes)) {
    if (n.k !== "coal_generator" || n.owner !== playerId) continue;
    const p = parseKey(k);
    if (p.dim !== dimId) continue;
    if (near && Math.hypot(p.x - near.x, p.y - near.y, p.z - near.z) > radius) continue;
    out.push(n);
  }
  return out;
}

/** Is the player standing near their own operations? Returns the closest spot, or undefined. */
function nearOps(player) {
  const dimId = player.dimension.id;
  const loc = player.location;
  let best, bestD = GAS_SUPPLIER.nearOps;
  for (const [k, n] of Object.entries(db.nodes)) {
    if (n.owner !== player.id) continue;
    if (!OPS_KINDS.has(n.k) && !isTowerKind(n.k)) continue;
    const p = parseKey(k);
    if (p.dim !== dimId) continue;
    const d = Math.hypot(p.x - loc.x, p.z - loc.z);
    if (d < bestD) { bestD = d; best = p; }
  }
  return best;
}

function spawnNear(player) {
  const dim = player.dimension;
  const base = player.location;
  const tries = [[4, 0], [-4, 0], [0, 4], [0, -4], [3, 3], [-3, -3], [3, -3], [-3, 3], [6, 0], [0, 6]];
  for (const [dx, dz] of tries) {
    for (const dy of [0, 1, -1, 2, -2]) {
      const feet = { x: Math.floor(base.x) + dx, y: Math.floor(base.y) + dy, z: Math.floor(base.z) + dz };
      const below = blockAt(dim, { x: feet.x, y: feet.y - 1, z: feet.z });
      const at = blockAt(dim, feet);
      const head = blockAt(dim, { x: feet.x, y: feet.y + 1, z: feet.z });
      if (!below || below.isAir || below.isLiquid || !at?.isAir || !head?.isAir) continue;
      try {
        const e = dim.spawnEntity(ID.gasSupplier, { x: feet.x + 0.5, y: feet.y, z: feet.z + 0.5 });
        e.setDynamicProperty("tc:until", system.currentTick + GAS_SUPPLIER.visitMinutes * 1200);
        e.setDynamicProperty("tc:for", player.id);
        try { dim.playSound("note.bell", feet, { volume: 1, pitch: 1.2 }); } catch {}
        player.sendMessage("§6[Gas Supplier] §f\"Fuel's here! Cheap coal and generators, right from the truck.\" §7(talk to him, he stays a few minutes)");
        return true;
      } catch {
        return false;
      }
    }
  }
  return false;
}

/** Calls from the admin menu too. */
export function summonGasSupplier(player) {
  lastVisit.set(player.id, system.currentTick);
  return spawnNear(player);
}

function visitCheck() {
  const now = system.currentTick;
  for (const player of world.getAllPlayers()) {
    let mine = [];
    try {
      mine = player.dimension.getEntities({ type: ID.gasSupplier, location: player.location, maxDistance: 64 });
    } catch { continue; }
    if (mine.length) continue;
    const spot = nearOps(player);
    if (!spot) continue;
    const gens = ownGenerators(player.id, player.dimension.id);
    const low = gens.some((g) => (g.fuel ?? 0) < POWER.maxFuelSeconds * GAS_SUPPLIER.lowFuelShare);
    const wait = GAS_SUPPLIER.cooldownMinutes * 1200 * (low ? 0.4 : 1);
    if (now - (lastVisit.get(player.id) ?? -1e9) < wait) continue;
    if (spawnNear(player)) lastVisit.set(player.id, now);
  }
}

function despawnCheck() {
  const now = system.currentTick;
  for (const dimId of ["overworld", "nether", "the_end"]) {
    let list = [];
    try { list = world.getDimension(dimId).getEntities({ type: ID.gasSupplier }); } catch { continue; }
    for (const e of list) {
      try {
        const until = /** @type {number|undefined} */ (e.getDynamicProperty("tc:until"));
        if (until === undefined) e.setDynamicProperty("tc:until", now + GAS_SUPPLIER.visitMinutes * 1200);
        else if (now > until || until - now > GAS_SUPPLIER.visitMinutes * 1200 + 100) { // past his time, or left over from an earlier session
          try { e.dimension.spawnParticle("minecraft:basic_smoke_particle", e.location); } catch {}
          e.remove();
        }
      } catch {}
    }
  }
}

/** Fills every generator the player owns within 32 blocks. */
function refill(player, pricePerCoal, what) {
  const gens = ownGenerators(player.id, player.dimension.id, player.location, 32);
  let space = 0;
  for (const g of gens) space += Math.max(0, POWER.maxFuelSeconds - (g.fuel ?? 0));
  if (!gens.length) return "You don't own any Coal Generators within 32 blocks.";
  if (space < COAL_SECS / 2) return "Your generators are already full.";
  const coal = space / COAL_SECS;
  const cost = Math.max(1, Math.ceil(coal * pricePerCoal));
  if (!pay(player.id, -cost, what)) return `That's ${fmtCr(cost)} and you have ${fmtCr(balance(player.id))}.`;
  for (const g of gens) g.fuel = POWER.maxFuelSeconds;
  markDirty();
  player.sendMessage(`§a[Gas Supplier] Filled ${gens.length} generator${gens.length > 1 ? "s" : ""} (${Math.round(coal)} coal worth) for ${fmtCr(cost)}.`);
  return "";
}

/** Fuel contract: tops up the player's generators while they're online, billed per coal. */
function runContracts() {
  const contracts = db.fuelContract;
  if (!contracts) return;
  const online = new Map(world.getAllPlayers().map((p) => [p.id, p]));
  for (const id of Object.keys(contracts)) {
    if (!contracts[id]) continue;
    const pl = online.get(id);
    if (!pl) continue;
    let space = 0;
    const low = [];
    for (const n of Object.values(db.nodes)) {
      if (n.k !== "coal_generator" || n.owner !== id) continue;
      if ((n.fuel ?? 0) < POWER.maxFuelSeconds * 0.5) { low.push(n); space += POWER.maxFuelSeconds - (n.fuel ?? 0); }
    }
    if (!low.length) continue;
    const cost = Math.max(1, Math.ceil((space / COAL_SECS) * GAS_SUPPLIER.contractPricePerCoal));
    if (!pay(id, -cost, "Gas Supplier fuel contract")) {
      contracts[id] = false;
      pl.sendMessage("§c[Gas Supplier] Your fuel contract was cancelled: not enough Credits for the delivery.");
      continue;
    }
    for (const n of low) n.fuel = POWER.maxFuelSeconds;
    pl.onScreenDisplay.setActionBar(`§6[Fuel contract] §fTopped up ${low.length} generator${low.length > 1 ? "s" : ""} §7(-${fmtCr(cost)})`);
  }
  markDirty();
}

async function talk(player, entity) {
  try { entity.dimension.playSound("mob.villager.haggle", entity.location, { volume: 0.8, pitch: 0.9 }); } catch {}
  for (let round = 0; round < 20; round++) {
    db.fuelContract ??= {};
    const onContract = !!db.fuelContract[player.id];
    const gens = ownGenerators(player.id, player.dimension.id, player.location, 32);
    let space = 0;
    for (const g of gens) space += Math.max(0, POWER.maxFuelSeconds - (g.fuel ?? 0));
    const fillCost = Math.max(1, Math.ceil((space / COAL_SECS) * GAS_SUPPLIER.refillPricePerCoal));
    const form = new ActionFormData()
      .title("Gas Supplier")
      .body(`§f"Best prices in the valley, ${player.name}! Fuel, generators, the lot."\n\n§7Balance: §6${fmtCr(balance(player.id))}\n§7Your generators nearby: §f${gens.length}${gens.length ? ` §7(${Math.round(space / COAL_SECS)} coal to fill)` : ""}`);
    for (const it of GAS_SUPPLIER.shop) form.button(`${it.name} x${it.count}\n§2${fmtCr(it.price)}`);
    form.button(gens.length ? `Fill up my generators\n§2${fmtCr(fillCost)}` : "Fill up my generators\n§7none within 32 blocks");
    form.button(onContract ? "Fuel contract: §aON\n§7tap to cancel" : `Fuel contract: §cOFF\n§7auto top-up, ${GAS_SUPPLIER.contractPricePerCoal} cr per coal`);
    form.button("Goodbye");
    const res = await showForm(player, form);
    if (!res || res.canceled || res.selection === undefined) return;
    const sel = res.selection;
    const n = GAS_SUPPLIER.shop.length;
    if (sel < n) {
      const it = GAS_SUPPLIER.shop[sel];
      if (!pay(player.id, -it.price, `Gas Supplier: ${it.name} x${it.count}`)) {
        player.onScreenDisplay.setActionBar("§cNot enough Credits.");
        continue;
      }
      give(player, it.id, it.count);
      try { player.playSound("random.orb", { pitch: 1.2 }); } catch {}
      player.onScreenDisplay.setActionBar(`§aBought ${it.name} x${it.count}.`);
    } else if (sel === n) {
      const why = refill(player, GAS_SUPPLIER.refillPricePerCoal, "Gas Supplier: generator refill");
      if (why) player.onScreenDisplay.setActionBar(`§e${why}`);
    } else if (sel === n + 1) {
      db.fuelContract[player.id] = !onContract;
      markDirty();
      player.sendMessage(onContract
        ? "§e[Gas Supplier] Fuel contract cancelled."
        : `§a[Gas Supplier] Fuel contract signed! Any generator you own that drops under half gets filled while you play, at ${GAS_SUPPLIER.contractPricePerCoal} cr per coal.`);
    } else {
      return;
    }
  }
}

world.afterEvents.playerInteractWithEntity.subscribe((ev) => {
  if (ev.target?.typeId !== ID.gasSupplier) return;
  const player = ev.player;
  const target = ev.target;
  system.run(() => talk(player, target));
});

system.runInterval(() => {
  try { visitCheck(); } catch (e) { console.warn(`[Telecom Craft] gas supplier: ${e}`); }
  try { despawnCheck(); } catch {}
}, GAS_SUPPLIER.checkSeconds * 20);

system.runInterval(() => {
  try { runContracts(); } catch (e) { console.warn(`[Telecom Craft] fuel contract: ${e}`); }
}, 600);
