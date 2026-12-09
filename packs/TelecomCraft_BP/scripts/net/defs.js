// Author: HumanlyInfinite
// Block identifiers, tower tiers and how blocks connect.
import { TOWERS, GREEN } from "../config.js";

export const ID = {
  coalGenerator: "tc:coal_generator",
  solarPanel: "tc:solar_panel",
  batteryBank: "tc:battery_bank",
  powerCable: "tc:power_cable",
  copperLine: "tc:copper_line",
  fiberCable: "tc:fiber_cable",
  modem: "tc:modem",
  olt: "tc:olt",
  ont: "tc:ont",
  serverRack: "tc:server_rack",
  chiller: "tc:chiller",
  desktopPc: "tc:desktop_pc",
  mastBase: "tc:mast_base",
  mastSegment: "tc:mast_segment",
  mastAntenna: "tc:mast_antenna",
  relayBase: "tc:relay_base",
  relaySegment: "tc:relay_segment",
  relayAntenna: "tc:relay_antenna",
  prismBase: "tc:prism_base",
  prismSegment: "tc:prism_segment",
  prismAntenna: "tc:prism_antenna",
  spireBase: "tc:spire_base",
  spireSegment: "tc:spire_segment",
  spireAntenna: "tc:spire_antenna",
  brickPhone: "tc:brick_phone",
  lineTester: "tc:line_tester",
  cpu: "tc:redstone_cpu",
  ram: "tc:ram_stick",
  fan: "tc:cooling_fan",
  manual: "tc:telecom_manual",
  repairKit: "tc:repair_kit",
  // Beta content (merged into 1.0)
  coaxCable: "tc:coax_cable",
  ethernetCable: "tc:ethernet_cable",
  router: "tc:router",
  networkSwitch: "tc:network_switch",
  repeater: "tc:repeater",
  wifiRouter: "tc:wifi_router",
  chargingDock: "tc:charging_dock",
  windTurbine: "tc:wind_turbine",
  windPole: "tc:wind_pole",
  windHead: "tc:wind_head",
  hydroTurbine: "tc:hydro_turbine",
  utilityPole: "tc:utility_pole",
  poleSegment: "tc:pole_segment",
  poleTop: "tc:pole_top",
  transformer: "tc:transformer",
  breaker: "tc:breaker",
  airConditioner: "tc:air_conditioner",
  gridConnection: "tc:grid_connection",
  telecomMenu: "tc:telecom_menu",
  upgradeKit3g: "tc:upgrade_kit_3g",
  upgradeKit4g: "tc:upgrade_kit_4g",
  upgradeKit5g: "tc:upgrade_kit_5g",
  flipPhone: "tc:flip_phone",
  smartphone: "tc:smartphone",
  laptop: "tc:laptop",
  simCard: "tc:sim_card",
  gpu: "tc:gpu",
  storageDrive: "tc:storage_drive",
  psu: "tc:psu",
  networkCard: "tc:network_card",
  waterKit: "tc:water_cooling_kit",
  advancedCpu: "tc:advanced_processor",
  ddr5Ram: "tc:ddr5_ram",
  aiGpu: "tc:ai_gpu",
  drone: "tc:delivery_drone",
  technician: "tc:technician",
  gasSupplier: "tc:gas_supplier",
};

/**
 * Tower tiers with their block ids. Index by base node kind with TOWER_BY_KIND,
 * or by any tower block id with TOWER_BY_BLOCK.
 * @type {{tier:number, kind:string, name:string, gen:string, segments:number, range:number, load:number,
 *   backhaul:string[], kbps:number, base:string, segment:string, antenna:string}[]}
 */
export const TIERS = TOWERS.map((t) => {
  const stem = t.kind.replace("_base", "");
  return { ...t, base: `tc:${stem}_base`, segment: `tc:${stem}_segment`, antenna: `tc:${stem}_antenna` };
});
export const TOWER_BY_KIND = Object.fromEntries(TIERS.map((t) => [t.kind, t]));
export const TOWER_BY_BLOCK = Object.fromEntries(TIERS.flatMap((t) => [[t.base, t], [t.segment, t], [t.antenna, t]]));
export const TOWER_BASES = new Set(TIERS.map((t) => t.base));

export function isTowerKind(kind) {
  return !!TOWER_BY_KIND[kind];
}

/**
 * Every self-raising structure: towers, wind turbines and utility poles. They share
 * the build/collapse code. `antenna` is the top block.
 */
export const STRUCTS = [
  ...TIERS,
  { tier: 0, kind: "wind_turbine", name: "Wind Turbine", gen: "", segments: GREEN.windSegments, range: 0, load: 0, backhaul: [], kbps: 0,
    base: "tc:wind_turbine", segment: "tc:wind_pole", antenna: "tc:wind_head" },
  { tier: 0, kind: "utility_pole", name: "Utility Pole", gen: "", segments: GREEN.poleSegments, range: 0, load: 0, backhaul: [], kbps: 0,
    base: "tc:utility_pole", segment: "tc:pole_segment", antenna: "tc:pole_top" },
];
export const STRUCT_BY_KIND = Object.fromEntries(STRUCTS.map((t) => [t.kind, t]));
export const STRUCT_BY_BLOCK = Object.fromEntries(STRUCTS.flatMap((t) => [[t.base, t], [t.segment, t], [t.antenna, t]]));
export function isStructKind(kind) {
  return !!STRUCT_BY_KIND[kind];
}

/** node kind (from the block's tc:node component) -> block id */
export const KIND_BLOCK = {
  coal_generator: ID.coalGenerator,
  solar_panel: ID.solarPanel,
  battery_bank: ID.batteryBank,
  modem: ID.modem,
  olt: ID.olt,
  ont: ID.ont,
  server_rack: ID.serverRack,
  chiller: ID.chiller,
  desktop_pc: ID.desktopPc,
  router: ID.router,
  network_switch: ID.networkSwitch,
  repeater: ID.repeater,
  wifi_router: ID.wifiRouter,
  charging_dock: ID.chargingDock,
  hydro_turbine: ID.hydroTurbine,
  transformer: ID.transformer,
  breaker: ID.breaker,
  air_conditioner: ID.airConditioner,
  grid_connection: ID.gridConnection,
  ...Object.fromEntries(STRUCTS.map((t) => [t.kind, t.base])),
};

/** Blocks that take part in the power grid (power cables connect to these). */
export const POWER_BLOCKS = new Set([
  ID.powerCable, ID.coalGenerator, ID.solarPanel, ID.batteryBank, ID.serverRack, ID.modem, ID.olt, ID.ont,
  ID.chiller, ID.desktopPc, ...TOWER_BASES,
  ID.router, ID.networkSwitch, ID.repeater, ID.wifiRouter, ID.chargingDock, ID.windTurbine, ID.hydroTurbine,
  ID.transformer, ID.breaker, ID.airConditioner, ID.gridConnection,
]);

/** Blocks that take part in the copper data line (DSL). */
export const DATA_BLOCKS = new Set([ID.copperLine, ID.modem, ID.desktopPc, ID.router, ID.repeater, ...TOWER_BASES]);

/** Blocks that take part in the fiber network. */
export const FIBER_BLOCKS = new Set([ID.fiberCable, ID.olt, ID.ont, ...TOWER_BASES]);

/** Coax: cable broadband from a Modem to routers and PCs. */
export const COAX_BLOCKS = new Set([ID.coaxCable, ID.modem, ID.router, ID.desktopPc, ID.repeater]);

/** Ethernet: routers and switches to PCs and Wi-Fi routers. */
export const ETHERNET_BLOCKS = new Set([ID.ethernetCable, ID.router, ID.networkSwitch, ID.desktopPc, ID.wifiRouter, ID.repeater]);

export const CABLES = new Set([ID.powerCable, ID.copperLine, ID.fiberCable, ID.coaxCable, ID.ethernetCable]);

/** Which neighbours each cable connects to. */
export const CABLE_LINKS = {
  [ID.powerCable]: POWER_BLOCKS,
  [ID.copperLine]: DATA_BLOCKS,
  [ID.fiberCable]: FIBER_BLOCKS,
  [ID.coaxCable]: COAX_BLOCKS,
  [ID.ethernetCable]: ETHERNET_BLOCKS,
};

/** Rack parts: item -> node field, slot limit key in RACK and a label. */
export const RACK_PARTS = [
  { item: ID.cpu, field: "cpu", max: "maxCpu", label: "CPU" },
  { item: ID.ram, field: "ram", max: "maxRam", label: "RAM stick" },
  { item: ID.fan, field: "fans", max: "maxFans", label: "cooling fan" },
  { item: ID.gpu, field: "gpu", max: "maxGpu", label: "GPU" },
  { item: ID.storageDrive, field: "storage", max: "maxStorage", label: "storage drive" },
  { item: ID.psu, field: "psu", max: "maxPsu", label: "PSU" },
  { item: ID.networkCard, field: "nic", max: "maxNic", label: "network card" },
  { item: ID.waterKit, field: "water", max: "maxWater", label: "water cooling kit" },
  { item: ID.advancedCpu, field: "acpu", max: "maxAcpu", label: "Advanced Processor" },
  { item: ID.ddr5Ram, field: "ddr5", max: "maxDdr5", label: "DDR5 RAM stick" },
  { item: ID.aiGpu, field: "agpu", max: "maxAgpu", label: "AI GPU" },
];
export const RACK_PART_BY_ITEM = Object.fromEntries(RACK_PARTS.map((p) => [p.item, p]));

export const NICE_NAME = {
  [ID.coalGenerator]: "Coal Generator",
  [ID.solarPanel]: "Solar Panel",
  [ID.batteryBank]: "Battery Bank",
  [ID.powerCable]: "Power Cable",
  [ID.copperLine]: "Copper Telephone Line",
  [ID.fiberCable]: "Fiber Optic Cable",
  [ID.modem]: "Modem",
  [ID.olt]: "Optical Line Terminal (OLT)",
  [ID.ont]: "Optical Network Terminal (ONT)",
  [ID.serverRack]: "Server Rack",
  [ID.chiller]: "Chiller",
  [ID.desktopPc]: "Desktop PC",
  [ID.coaxCable]: "Coax Cable",
  [ID.ethernetCable]: "Ethernet Cable",
  [ID.router]: "Router",
  [ID.networkSwitch]: "Network Switch",
  [ID.repeater]: "Line Repeater",
  [ID.wifiRouter]: "Wi-Fi Router",
  [ID.chargingDock]: "Charging Dock",
  [ID.hydroTurbine]: "Hydro Turbine",
  [ID.transformer]: "Transformer",
  [ID.breaker]: "Circuit Breaker",
  [ID.airConditioner]: "Air Conditioner",
  [ID.advancedCpu]: "Advanced Processor",
  [ID.ddr5Ram]: "DDR5 RAM",
  [ID.aiGpu]: "AI GPU",
  [ID.gridConnection]: "Electricity Grid Connection",
  ...Object.fromEntries(TIERS.flatMap((t) => [
    [t.base, `${t.name} (${t.gen})`], [t.segment, `${t.name} Section`], [t.antenna, `${t.name} Antenna`],
  ])),
  [ID.windTurbine]: "Wind Turbine",
  [ID.windPole]: "Wind Turbine Tower",
  [ID.windHead]: "Wind Turbine Rotor",
  [ID.utilityPole]: "Utility Pole",
  [ID.poleSegment]: "Utility Pole",
  [ID.poleTop]: "Utility Pole Crossarm",
};
