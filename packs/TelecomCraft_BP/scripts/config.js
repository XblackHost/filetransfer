// Author: HumanlyInfinite
// Telecom Craft — tuning values for Alpha 0.1 "First Signal".
// Energy is measured in Telecom Energy (TE). Rates are TE per tick (TE/t);
// the network is solved once per second, so 1 TE/t = 20 TE per solve.

export const VERSION = "Alpha 0.1";
export const NETWORK_NAME = "TeleCraft";

// Shown in the in-game guide. Replace with your real links before publishing.
export const FEEDBACK_LINKS = {
  curseforge: "curseforge.com/minecraft-bedrock/addons/telecom-craft",
  discord: "discord.gg/your-invite",
  survey: "forms.gle/your-survey",
};

export const POWER = {
  coalGeneratorOutput: 40, // TE/t while burning
  fuelSeconds: { "minecraft:coal": 80, "minecraft:charcoal": 80, "minecraft:coal_block": 800 },
  maxFuelSeconds: 3200,
  solarOutput: 15, // TE/t at noon with open sky
  solarRainFactor: 0.4,
  batteryCapacity: 50000, // TE
  batteryRate: 100, // TE/t in or out
  load: { mast: 20, modem: 2, rackBase: 10, cpu: 15, fan: 2 },
};

export const RACK = {
  maxCpu: 2,
  maxRam: 4,
  maxFans: 2,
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
  tier1Range: 48, // blocks
  segments: 3, // sections between base and antenna
  maxLineRun: 64, // copper line blocks from mast to modem
};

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
};
