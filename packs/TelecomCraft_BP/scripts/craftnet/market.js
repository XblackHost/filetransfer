// Author: HumanlyInfinite
// Craftnet Market: what it sells (delivered by drone) and the raw materials it buys.
// Buy prices are always above sell prices so nothing can be flipped for profit.
import { pay, fmtCr } from "./economy.js";
import { sendDrone } from "./drone.js";

/** @type {Record<string, {id:string, name:string, count:number, price:number}[]>} */
export const CATALOG = {
  power: [
    { id: "tc:coal_generator", name: "Coal Generator", count: 1, price: 80 },
    { id: "tc:solar_panel", name: "Solar Panel", count: 1, price: 70 },
    { id: "tc:battery_bank", name: "Battery Bank", count: 1, price: 90 },
    { id: "tc:power_cable", name: "Power Cable", count: 16, price: 24 },
    { id: "tc:wind_turbine", name: "Wind Turbine", count: 1, price: 180 },
    { id: "tc:hydro_turbine", name: "Hydro Turbine", count: 1, price: 150 },
    { id: "tc:utility_pole", name: "Utility Pole", count: 1, price: 30 },
    { id: "tc:transformer", name: "Transformer", count: 1, price: 70 },
    { id: "tc:breaker", name: "Circuit Breaker", count: 1, price: 25 },
    { id: "tc:charging_dock", name: "Charging Dock", count: 1, price: 50 },
    { id: "tc:grid_connection", name: "Electricity Grid Connection", count: 1, price: 450 },
  ],
  network: [
    { id: "tc:copper_line", name: "Copper Telephone Line", count: 16, price: 16 },
    { id: "tc:fiber_cable", name: "Fiber Optic Cable", count: 16, price: 40 },
    { id: "tc:modem", name: "Modem", count: 1, price: 40 },
    { id: "tc:olt", name: "Optical Line Terminal", count: 1, price: 140 },
    { id: "tc:ont", name: "Optical Network Terminal", count: 1, price: 60 },
    { id: "tc:brick_phone", name: "Brick Phone", count: 1, price: 60 },
    { id: "tc:line_tester", name: "Line Tester", count: 1, price: 15 },
    { id: "tc:coax_cable", name: "Coax Cable", count: 16, price: 20 },
    { id: "tc:ethernet_cable", name: "Ethernet Cable", count: 16, price: 22 },
    { id: "tc:router", name: "Router", count: 1, price: 60 },
    { id: "tc:network_switch", name: "Network Switch", count: 1, price: 45 },
    { id: "tc:repeater", name: "Line Repeater", count: 1, price: 35 },
    { id: "tc:wifi_router", name: "Wi-Fi Router", count: 1, price: 90 },
  ],
  devices: [
    { id: "tc:flip_phone", name: "Flip Phone", count: 1, price: 120 },
    { id: "tc:smartphone", name: "Smartphone", count: 1, price: 300 },
    { id: "tc:laptop", name: "Laptop", count: 1, price: 260 },
    { id: "tc:sim_card", name: "SIM Card", count: 1, price: 20 },
    { id: "tc:headphones_basic", name: "Foam Headphones (Tier 1)", count: 1, price: 150 },
    { id: "tc:headphones_studio", name: "Studio Headphones (Tier 2)", count: 1, price: 650 },
    { id: "tc:headphones_pro", name: "Pro ANC Headphones (Tier 3)", count: 1, price: 2200 },
  ],
  towers: [
    { id: "tc:mast_base", name: "Tier I Mast (2G)", count: 1, price: 150 },
    { id: "tc:relay_base", name: "Tier II Relay (3G)", count: 1, price: 320 },
    { id: "tc:prism_base", name: "Tier III Prism (4G)", count: 1, price: 650 },
    { id: "tc:spire_base", name: "Tier IV Spire (5G)", count: 1, price: 1200 },
    { id: "tc:repair_kit", name: "Repair Kit", count: 1, price: 35 },
    { id: "minecraft:lightning_rod", name: "Lightning Rod", count: 1, price: 12 },
  ],
  computing: [
    { id: "tc:server_rack", name: "Server Rack", count: 1, price: 70 },
    { id: "tc:redstone_cpu", name: "Redstone Core CPU", count: 1, price: 45 },
    { id: "tc:ram_stick", name: "RAM Stick", count: 2, price: 30 },
    { id: "tc:cooling_fan", name: "Cooling Fan", count: 1, price: 18 },
    { id: "tc:chiller", name: "Chiller", count: 1, price: 220 },
    { id: "tc:desktop_pc", name: "Desktop PC", count: 1, price: 160 },
    { id: "tc:gpu", name: "GPU", count: 1, price: 140 },
    { id: "tc:storage_drive", name: "Storage Drive", count: 1, price: 50 },
    { id: "tc:psu", name: "Power Supply (PSU)", count: 1, price: 60 },
    { id: "tc:network_card", name: "Network Card", count: 1, price: 80 },
    { id: "tc:water_cooling_kit", name: "Water Cooling Kit", count: 1, price: 70 },
    { id: "tc:air_conditioner", name: "Air Conditioner", count: 1, price: 160 },
    { id: "tc:advanced_processor", name: "Advanced Processor", count: 1, price: 220 },
    { id: "tc:ddr5_ram", name: "DDR5 RAM", count: 2, price: 160 },
    { id: "tc:ai_gpu", name: "AI GPU", count: 1, price: 600 },
  ],
  supplies: [
    { id: "minecraft:coal", name: "Coal", count: 16, price: 24 },
    { id: "minecraft:copper_ingot", name: "Copper Ingot", count: 8, price: 12 },
    { id: "minecraft:iron_ingot", name: "Iron Ingot", count: 8, price: 24 },
    { id: "minecraft:redstone", name: "Redstone Dust", count: 16, price: 24 },
    { id: "minecraft:quartz", name: "Nether Quartz", count: 8, price: 14 },
    { id: "minecraft:glass", name: "Glass", count: 16, price: 10 },
  ],
};

/** Credits paid per item. */
export const SELL_PRICES = {
  "minecraft:coal": 1, "minecraft:charcoal": 1, "minecraft:raw_copper": 1, "minecraft:copper_ingot": 1,
  "minecraft:raw_iron": 2, "minecraft:iron_ingot": 2, "minecraft:raw_gold": 3, "minecraft:gold_ingot": 4,
  "minecraft:redstone": 1, "minecraft:lapis_lazuli": 1, "minecraft:quartz": 1, "minecraft:amethyst_shard": 1,
  "minecraft:emerald": 15, "minecraft:diamond": 25, "minecraft:netherite_ingot": 150,
};

function niceName(id) {
  const s = id.replace("minecraft:", "").replace(/_/g, " ");
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** @param {import("@minecraft/server").Player} player */
export function buy(player, item) {
  if (!pay(player.id, -item.price, `Market: ${item.name}${item.count > 1 ? ` x${item.count}` : ""}`)) {
    return { ok: false, reason: `Not enough Credits (${fmtCr(item.price)} needed).` };
  }
  sendDrone(player, [[item.id, item.count]]);
  return { ok: true };
}

/** What the player carries that the Market buys. */
export function sellable(player) {
  const inv = player.getComponent("minecraft:inventory")?.container;
  const counts = new Map();
  if (inv) {
    for (let i = 0; i < inv.size; i++) {
      const it = inv.getItem(i);
      if (it && SELL_PRICES[it.typeId] !== undefined) counts.set(it.typeId, (counts.get(it.typeId) ?? 0) + it.amount);
    }
  }
  return [...counts.entries()].map(([id, count]) => ({ id, count, price: SELL_PRICES[id], name: niceName(id) }));
}

/** Sells every item of this type; returns the Credits earned. */
export function sellAll(player, id) {
  const price = SELL_PRICES[id];
  const inv = player.getComponent("minecraft:inventory")?.container;
  if (!inv || price === undefined) return 0;
  let count = 0;
  for (let i = 0; i < inv.size; i++) {
    const it = inv.getItem(i);
    if (it?.typeId === id) {
      count += it.amount;
      inv.setItem(i, undefined);
    }
  }
  if (!count) return 0;
  const total = count * price;
  pay(player.id, total, `Sold ${niceName(id)} x${count}`);
  try { player.playSound("random.orb", { volume: 0.7 }); } catch {}
  return total;
}

