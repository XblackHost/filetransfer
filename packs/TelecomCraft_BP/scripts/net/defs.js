// Author: HumanlyInfinite
// Block identifiers and how they connect.

export const ID = {
  coalGenerator: "tc:coal_generator",
  solarPanel: "tc:solar_panel",
  batteryBank: "tc:battery_bank",
  powerCable: "tc:power_cable",
  copperLine: "tc:copper_line",
  modem: "tc:modem",
  serverRack: "tc:server_rack",
  mastBase: "tc:mast_base",
  mastSegment: "tc:mast_segment",
  mastAntenna: "tc:mast_antenna",
  brickPhone: "tc:brick_phone",
  lineTester: "tc:line_tester",
  cpu: "tc:redstone_cpu",
  ram: "tc:ram_stick",
  fan: "tc:cooling_fan",
  manual: "tc:telecom_manual",
};

/** node kind (from the block's tc:node component) -> block id */
export const KIND_BLOCK = {
  coal_generator: ID.coalGenerator,
  solar_panel: ID.solarPanel,
  battery_bank: ID.batteryBank,
  modem: ID.modem,
  server_rack: ID.serverRack,
  mast_base: ID.mastBase,
};

/** Blocks that take part in the power grid (cables connect to these). */
export const POWER_BLOCKS = new Set([
  ID.powerCable, ID.coalGenerator, ID.solarPanel, ID.batteryBank, ID.serverRack, ID.modem, ID.mastBase,
]);

/** Blocks that take part in the copper data line. */
export const DATA_BLOCKS = new Set([ID.copperLine, ID.modem, ID.mastBase]);

export const CABLES = new Set([ID.powerCable, ID.copperLine]);

export const NICE_NAME = {
  [ID.coalGenerator]: "Coal Generator",
  [ID.solarPanel]: "Solar Panel",
  [ID.batteryBank]: "Battery Bank",
  [ID.powerCable]: "Power Cable",
  [ID.copperLine]: "Copper Telephone Line",
  [ID.modem]: "Modem",
  [ID.serverRack]: "Server Rack",
  [ID.mastBase]: "Tier I Mast (2G)",
  [ID.mastSegment]: "Mast Section",
  [ID.mastAntenna]: "Mast Antenna",
};
