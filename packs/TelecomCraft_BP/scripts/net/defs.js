// Author: HumanlyInfinite
// Block identifiers, tower tiers and how blocks connect.
import { TOWERS } from "../config.js";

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
  drone: "tc:delivery_drone",
  technician: "tc:technician",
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
  ...Object.fromEntries(TIERS.map((t) => [t.kind, t.base])),
};

/** Blocks that take part in the power grid (power cables connect to these). */
export const POWER_BLOCKS = new Set([
  ID.powerCable, ID.coalGenerator, ID.solarPanel, ID.batteryBank, ID.serverRack, ID.modem, ID.olt, ID.ont,
  ID.chiller, ID.desktopPc, ...TOWER_BASES,
]);

/** Blocks that take part in the copper data line (DSL). */
export const DATA_BLOCKS = new Set([ID.copperLine, ID.modem, ID.desktopPc, ...TOWER_BASES]);

/** Blocks that take part in the fiber network. */
export const FIBER_BLOCKS = new Set([ID.fiberCable, ID.olt, ID.ont, ...TOWER_BASES]);

export const CABLES = new Set([ID.powerCable, ID.copperLine, ID.fiberCable]);

/** Which neighbours each cable connects to. */
export const CABLE_LINKS = {
  [ID.powerCable]: POWER_BLOCKS,
  [ID.copperLine]: DATA_BLOCKS,
  [ID.fiberCable]: FIBER_BLOCKS,
};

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
  ...Object.fromEntries(TIERS.flatMap((t) => [
    [t.base, `${t.name} (${t.gen})`], [t.segment, `${t.name} Section`], [t.antenna, `${t.name} Antenna`],
  ])),
};
