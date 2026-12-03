// Author: HumanlyInfinite
// Telecom Craft — tuning values (Release 1.0 "Connected World").
// Energy is measured in Telecom Energy (TE). Rates are TE per tick (TE/t);
// the network is solved once per second, so 1 TE/t = 20 TE per solve.

export const VERSION = "1.0.1";
export const CODENAME = "Connected World";
export const NETWORK_NAME = "TeleCraft";

// Shown on the Feedback page of the in-game guide.
export const FEEDBACK_LINKS = {
  email: "xblackgamerz24@gmail.com",
  discord: "discord.gg/6SEd6kNSdG",
};

export const POWER = {
  coalGeneratorOutput: 40, // TE/t while burning
  fuelSeconds: { "minecraft:coal": 80, "minecraft:charcoal": 80, "minecraft:coal_block": 800 },
  maxFuelSeconds: 3200,
  solarOutput: 15, // TE/t at noon with open sky
  solarRainFactor: 0.4,
  batteryCapacity: 50000, // TE
  batteryRate: 100, // TE/t in or out
  load: {
    mast: 20, modem: 2, rackBase: 10, cpu: 15, fan: 2, olt: 8, ont: 3, pc: 5, chiller: 25,
    gpu: 25, nic: 3, storage: 2, water: 4, router: 3, switch: 2, repeater: 2, wifi: 4, dock: 6, aircon: 15,
  },
  solarHotBonus: 1.25, // deserts, badlands and savannas get more sun
};

export const RACK = {
  maxCpu: 2,
  maxRam: 4,
  maxFans: 2,
  maxGpu: 2,
  maxStorage: 4,
  maxPsu: 2,
  maxNic: 2,
  maxWater: 1,
  heatPerGpu: 2.0,
  waterCool: 3.0, // water cooling kit, needs water within 2 blocks of the rack
  spread: 0.1, // share of the heat difference that flows between touching racks each second
  psuBudget: 60, // TE/t a rack can draw without a PSU
  psuPerUnit: 120,
  psuSaving: 0.1, // each PSU cuts the rack's draw by 10%
  sitesPerDrive: 3,
  baseMbps: 10, // rack throughput without network cards
  nicMbps: 500,
  gpuPay: 3, // Credits per GPU per payout
  heatPerCpu: 1.2, // heat per second per CPU while powered
  coolPerFan: 1.2,
  passiveCool: 0.4,
  unpoweredCool: 1.0,
  throttleAt: 80,
  shutdownAt: 100,
  restartBelow: 40,
  callsPerRam: 2,
  callsPerCpu: 4,
};

export const MAST = {
  tier1Range: 48, // blocks (Tier I; other tiers are in TOWERS)
  segments: 3, // sections between base and antenna (Tier I)
  maxLineRun: 64, // copper line blocks from a tower or PC to a modem
  maxFiberRun: 256, // fiber blocks from a tower or ONT to an OLT
};

/**
 * Tower tiers. kind = the base block's node kind. backhaul says which data
 * line can feed the tower: copper (to a Modem) and/or fiber (to an OLT).
 */
export const TOWERS = [
  { tier: 1, kind: "mast_base", name: "Tier I Mast", gen: "2G", segments: 3, range: 48, load: 20, backhaul: ["copper", "fiber"], kbps: 56 },
  { tier: 2, kind: "relay_base", name: "Tier II Relay", gen: "3G", segments: 4, range: 80, load: 35, backhaul: ["copper", "fiber"], kbps: 2000 },
  { tier: 3, kind: "prism_base", name: "Tier III Prism", gen: "4G", segments: 5, range: 112, load: 50, backhaul: ["fiber"], kbps: 50000 },
  { tier: 4, kind: "spire_base", name: "Tier IV Spire", gen: "5G", segments: 6, range: 128, load: 80, backhaul: ["fiber"], kbps: 1000000 },
];

export const COOLING = {
  chillerRadius: 3, // racks within this many blocks (any direction) are chilled
  chillerCool: 3.0, // heat removed per second per rack
  waterBonus: 2, // multiplier when the chiller touches water
  airconRadius: 4,
  airconCool: 2.0,
  // biome climate: passive cooling multiplier, air conditioner multiplier, extra heat per second
  climate: {
    hot: { passive: 0.25, aircon: 0.5, heat: 0.2, name: "Hot" },
    mild: { passive: 1, aircon: 1, heat: 0, name: "Mild" },
    cold: { passive: 2, aircon: 1.5, heat: 0, name: "Cold" },
  },
};

/** Wind turbines, hydro turbines and the pole grid. */
export const GREEN = {
  windSegments: 2,
  windBase: 6, // TE/t at sea level (y 64)
  windPerBlock: 0.25, // extra TE/t per block of height above y 64
  windMax: 30,
  windRain: 1.3,
  windThunder: 1.6,
  hydroPerFlow: 6, // TE/t per flowing water block touching the turbine's sides
  hydroFalling: 12, // bonus for flowing water on top of the turbine
  hydroMax: 30,
  poleSegments: 2,
  poleReach: 24, // poles link to poles this close
  lineLoss: 0.05, // power that crosses the pole grid loses 5%
};

/** Home networking: cable reach, link speeds (kbps) and ports. */
export const WIRED = {
  maxCoaxRun: 128,
  maxEthernetRun: 32,
  routerPorts: 4,
  switchPorts: 8,
  wifiRadius: 24,
  speed: { fiber: 1000000, cable: 100000, dsl: 2000 },
};

/** Mobile devices. maxTier caps the generation the device can use. */
export const DEVICES = {
  brick: { item: "tc:brick_phone", name: "Brick Phone", field: "battery", maxTier: 2, drain: 1, sim: false },
  flip: { item: "tc:flip_phone", name: "Flip Phone", field: "flipBattery", maxTier: 2, drain: 0.6, sim: true },
  smart: { item: "tc:smartphone", name: "Smartphone", field: "smartBattery", maxTier: 4, drain: 1.4, sim: true },
};
export const LAPTOP = { item: "tc:laptop", field: "laptopBattery", drainPerPage: 0.6 };
export const DOCK = { radius: 2, chargePerSecond: 1 }; // % per second for each device in range

export const STORM = {
  strikeChancePerSecond: 1 / 420, // per complete tower during a thunderstorm
  rodRadius: 6, // a lightning rod this close to the antenna takes the strike
  signalPenalty: 1, // bars lost during thunder
};

export const ECONOMY = {
  currency: "Credits",
  short: "cr",
  startBalance: 100,
  payoutEverySeconds: 300, // operators are paid every 5 minutes
  towerBase: 4, // per online tower, per payout
  towerPerUser: 2, // per phone connected to the tower
  rackPay: 2, // per online rack
  deliverySeconds: 40, // drone gives up and teleports the parcel after this
};

/** ISP data plans. price is charged once per in-game day. */
export const PLANS = [
  { id: "free", name: "Free", mbPerDay: 40, price: 0 },
  { id: "basic", name: "Basic", mbPerDay: 200, price: 15 },
  { id: "pro", name: "Pro", mbPerDay: 2000, price: 40 },
  { id: "unlimited", name: "Unlimited", mbPerDay: Infinity, price: 90 },
];

export const PAGE_MB = { fiber: 1.5, cable: 1.2, dsl: 1, wifi: 1.2, mobile: 0.5, wap: 0.1 };
/** Page size for the loading delay. Slow links wait up to maxDelay seconds per page. */
export const PAGE_KB = { size: 60, maxDelay: 3 };

export const PHONE = {
  smsMaxLength: 160,
  inboxSize: 30,
  sentSize: 15,
  callLogSize: 20,
  ringTimeoutSec: 25,
  dropAfterNoSignalSec: 3,
  drainPerMinuteService: 0.4, // battery % per minute with signal
  drainPerMinuteSearching: 0.75, // searching for a network costs more
  drainPerCallHalfMinute: 1,
  drainPerSms: 0.2,
  chargeCostPerPercent: 20, // TE drawn from a Battery Bank per 1% charged
  numberPrefix: "555",
};

export const SIGNAL = {
  coveredPenalty: 2, // bars lost under a roof / underground
  waterPenalty: 1,
  // chance that a character is lost on a 2G call, indexed by the worse signal bar count
  garble: [1, 0.45, 0.25, 0.12, 0.05, 0],
  rainFadeTier: 3, // 4G and 5G lose a bar in rain
  junglePenalty: 1, // thick jungle canopy
};
