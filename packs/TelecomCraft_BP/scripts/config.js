// Author: HumanlyInfinite
// Telecom Craft — tuning values (Release 1.0 "Connected World").
// Energy is measured in Telecom Energy (TE). Rates are TE per tick (TE/t);
// the network is solved once per second, so 1 TE/t = 20 TE per solve.

export const VERSION = "1.3.0";
export const CODENAME = "AI Data Centers";
export const NETWORK_NAME = "TeleCraft";

// Shown on the Feedback page of the in-game guide.
export const FEEDBACK_LINKS = {
  email: "xblackgamerz24@gmail.com",
  discord: "discord.gg/6SEd6kNSdG",
};

/** "Suggest features / get help" text, shown in menus, the phones, Craftnet and the guide. */
export const SUGGEST_TEXT =
  "Got an idea for Telecom Craft, found a bug, or stuck?\n\n" +
  `Join our Discord server (the invite is on our CurseForge page): ${FEEDBACK_LINKS.discord}\n\n` +
  `Or email us: ${FEEDBACK_LINKS.email}\n\n` +
  "We read every suggestion, and the community votes on what comes next.";

/** "Next Update?" page: the state of Telecom Craft after 1.3. Shown in the menu, the guide and Craftnet. */
export const NEXT_UPDATE = {
  title: "Next Update?",
  paragraphs: [
    "Thank you for playing Telecom Craft. Many of you have built networks, run enterprises and sent us ideas, and every message has meant a great deal to us.",
    "We owe you an honest update. Building Telecom Craft has taken a very large amount of time and resources: every model, system and screen was made by hand and tested over many months. The number of downloads, however, has stayed far below what we expected, and below what it takes to keep development at this pace.",
    "For that reason, 1.3 \"AI Data Centers\" is the final major update of Telecom Craft. It delivers everything we promised: Advanced Processors, DDR5 RAM, AI GPUs, the Claude and Grok services, and racks that hold far more hardware.",
    "From now on we will release patches only: bug fixes, balance changes and compatibility updates for new Minecraft versions.",
    "If Telecom Craft reaches 10,000 downloads, development of new features will resume. If you enjoy the add-on, the best way to help is to share it with your friends, rate it and tell us what you would like to see next.",
    "It has been a joy to build this with you. Thank you for every call made, every tower raised and every idea sent. We hope your networks keep running for a long time.",
  ],
  goal: 10000,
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
    gpu: 25, acpu: 28, ddr5: 1, agpu: 45, nic: 3, storage: 2, water: 4, router: 3, switch: 2, repeater: 2, wifi: 4, dock: 6, aircon: 15,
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
  // 1.3 AI Data Centers: next-generation parts with their own slots (a rack now holds 6 more parts)
  maxAcpu: 2,
  maxDdr5: 4,
  maxAgpu: 2,
  callsPerAcpu: 10, // calls an Advanced Processor handles
  callsPerDdr5: 5, // calls a DDR5 stick handles
  heatPerAcpu: 1.8,
  heatPerAgpu: 3.5,
  agpuPay: 8, // Credits per AI GPU per payout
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
  idleFloor: 0.25, // CPUs and GPUs draw (and heat) 25% when nobody uses the rack, 100% at full load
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
  gridMax: 120, // TE/t one Electricity Grid Connection can supply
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
export const DOCK = { radius: 3, chargePerSecond: 2, tapCharge: 25 }; // % per second for each device carried within `radius` blocks; +tapCharge % when a device is used on the dock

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

/** Noise-cancelling headphones (worn on the head). volume = how loud machines are for the wearer. */
export const HEADPHONES = [
  { item: "tc:headphones_basic", name: "Foam Headphones", tier: 1, volume: 0.6 },
  { item: "tc:headphones_studio", name: "Studio Headphones", tier: 2, volume: 0.3 },
  { item: "tc:headphones_pro", name: "Pro ANC Headphones", tier: 3, volume: 0 },
];

// ---------------------------------------------------------------------------
// 1.1 Telecom Tycoon. Every number of the business simulation lives here.
// ---------------------------------------------------------------------------

/**
 * The business runs in "ticks" while its owner is online. Customers are counted, not simulated
 * one by one, so the cost per enterprise is the same with 10 or 10,000 customers.
 */
export const TYCOON = {
  tickSeconds: 10, // one business tick (sales show up every tick)
  startCash: 300, // given when the first setup is finished (on top of the bank's welcome bonus)
  nameMin: 3,
  nameMax: 24,
  // customers each ON AIR tower can attract (its "market"), by tier. Towers of the same owner
  // closer than overlapRange * their range share a market and only add overlapShare of it.
  marketPerTower: { 1: 20, 2: 45, 3: 90, 4: 180 },
  overlapRange: 0.6,
  overlapShare: 0.25,
  // load units one tower can carry, by tier (before Capacity Kits)
  capacityPerTower: { 1: 30, 2: 100, 3: 330, 4: 1100 },
  baseLoad: 1, // load per customer for calls and texts
  growthRate: 0.12, // share of the free market that signs up per tick (x satisfaction x promotion)
  baseChurn: 0.001, // share of customers that leave each tick anyway
  outageChurn: 0.04, // extra share leaving per tick when no tower is on air (from the day after it started)
  overflowLeave: 0.15, // share of the customers ABOVE capacity that leave per tick (from the day after)
  warnEvery: 120, // seconds between outage/overload warnings in chat
  sidebar: true, // live sidebar with customers and earnings (scoreboard)
  maxCustomers: 10000, // safety cap per enterprise
  purchaseRate: 0.03, // purchases per customer per tick (x satisfaction)
  maxPurchasesPerTick: 250,
  licenceBoost: { seconds: 60, customers: 0.6, chance: 0.45 }, // switching a new licence on: bonus customers (x the service's market) and their purchases arrive at random moments for 60 s
  feedEvery: 1, // show a purchase in the action bar every N ticks
  ledgerSize: 30,
  unhappyDecayDays: 3, // customers upset by a removed service calm down over this many days
  unhappySpend: 0.5, // upset customers spend half as much
  deactivateLoss: 0.5, // share of a service's customers that leave when you switch it off
  maintenancePerTower: { 1: 4, 2: 10, 3: 22, 4: 45 }, // per in-game day
  gridPricePerTE: 0.0003, // Credits per TE drawn from the Electricity Grid (1 TE/t for a whole day = 7.2 cr)
  gridUnlockGen: 1, // the Electricity Grid is open from the start (pay per TE you draw)
  unlockCount: 3, // towers of a generation you need before the next one unlocks
};

/** Bundles customers buy. weight = how often; service = only sold while that licence is active. */
export const PRODUCTS = [
  { id: "talk", name: "Talk & Text bundle", price: 4, weight: 6 },
  { id: "data1", name: "1 GB data bundle", price: 7, weight: 5, minGen: 2 },
  { id: "data5", name: "5 GB data bundle", price: 15, weight: 2, minGen: 3 },
  { id: "music", name: "Blockify Premium month", price: 9, weight: 4, service: "music" },
  { id: "video", name: "CraftFlix movie night", price: 12, weight: 4, service: "video" },
  { id: "games", name: "PixelPlay game pass", price: 10, weight: 4, service: "games" },
  { id: "store", name: "CubeStore app purchase", price: 3, weight: 6, service: "store" },
  { id: "cloud", name: "BlockCloud 100 GB plan", price: 14, weight: 3, service: "cloud" },
  { id: "chat", name: "ChatCube sticker pack", price: 2, weight: 5, service: "chat" },
  { id: "chatgpt", name: "ChatGPT Plus subscription", price: 20, weight: 4, service: "chatgpt" },
  { id: "claude", name: "Claude Pro subscription", price: 24, weight: 4, service: "claude" },
  { id: "grok", name: "SuperGrok subscription", price: 28, weight: 4, service: "grok" },
];

/**
 * Credit score and loans for enterprises.
 * Score 300..850. Goes up with on-time daily bills, profitable days (more for bigger earnings) and
 * loans repaid; goes down with unpaid bills and missed loan payments.
 */
export const CREDIT = {
  start: 600, min: 300, max: 850,
  onTimeDay: 2, // all of the day's bills paid
  profitDay: [[0, 1], [500, 2], [2000, 3]], // [daily profit at least, points]
  missedBill: -15, // each unpaid maintenance or licence fee (at most -40 a day)
  missedBillCap: -40,
  missedInstallment: -40,
  loanRepaid: 20, // only after at least one installment was paid on time
  afterBankruptcy: 350,
};

/** Loan offers by credit score. rate = total interest on the amount (flat), for the shortest term. */
export const LOANS = {
  tiers: [
    { minScore: 740, max: 12000, rate: 0.08, name: "Excellent" },
    { minScore: 670, max: 5000, rate: 0.12, name: "Good" },
    { minScore: 580, max: 2000, rate: 0.18, name: "Fair" },
    { minScore: 500, max: 600, rate: 0.25, name: "Poor" },
  ],
  minAmount: 200,
  terms: [[3, 0], [5, 0.03], [7, 0.06]], // [days, extra interest]
  earningsCap: 6, // a loan can't be more than 300 + 6x your best recent daily income
  lateFee: 0.1, // a missed installment adds 10% of it to what you owe
  missesToBankrupt: 3, // missed installments before the bank closes your business
  refoundDays: 1, // in-game days before a bankrupt player can found a new enterprise
};

/**
 * Service licences. price = one-time licence, fee = per in-game day while ACTIVE (charged when
 * switched on, then every new day). market = extra customers the service can attract per
 * generation it runs on. load = extra network load per customer while active.
 * minGen = lowest tower generation it works on (1 = 2G). needs = rack hardware required.
 */
export const SERVICES = [
  { id: "chat", name: "ChatCube Messenger", desc: "Group chats and stickers. Light on data.", price: 150, fee: 8, market: 10, load: 0.2, minGen: 1 },
  { id: "music", name: "Blockify Music", desc: "Music streaming. Very popular.", price: 400, fee: 25, market: 25, load: 0.8, minGen: 2 },
  { id: "store", name: "CubeStore", desc: "Player app store. Needs Storage Drives in your racks.", price: 350, fee: 18, market: 15, load: 0.4, minGen: 2, needs: { storage: 2 } },
  { id: "games", name: "PixelPlay Arcade", desc: "Online games. Needs GPUs and low lag.", price: 900, fee: 55, market: 40, load: 2, minGen: 3, needs: { gpu: 1 } },
  { id: "video", name: "CraftFlix", desc: "Video streaming. Huge data use.", price: 1200, fee: 70, market: 55, load: 3, minGen: 3 },
  { id: "cloud", name: "BlockCloud", desc: "Cloud storage. Needs lots of drives.", price: 2000, fee: 90, market: 70, load: 1.5, minGen: 4, needs: { storage: 6 } },
  // AI: needs a data center. ai.perUser = compute each user needs; ai.perGpu / perCpu = compute
  // each online GPU / CPU gives. When users need more compute than you have, answers slow down and
  // they leave fast. While it runs, every online rack works flat out: extra heat and power draw.
  {
    id: "chatgpt", name: "ChatGPT", desc: "AI assistant. Extremely heavy: a whole data center of GPUs, CPUs and RAM, 5G only.",
    price: 8000, fee: 600, market: 120, load: 2.5, minGen: 4,
    needs: { gpu: 16, cpu: 16, ram: 32, storage: 8 },
    ai: { perUser: 0.5, perGpu: 6, perCpu: 1, perAgpu: 24, perAcpu: 4, heat: 1.6, power: 1.5, churn: 0.12 },
  },
  // 1.3: the frontier AI services. They need the next-generation parts (AI GPUs, Advanced Processors, DDR5).
  {
    id: "claude", name: "Claude", desc: "Thoughtful AI assistant for writing, coding and research. Needs AI GPUs, Advanced Processors and DDR5 RAM, 5G only.",
    price: 14000, fee: 900, market: 170, load: 2.5, minGen: 4,
    needs: { agpu: 12, acpu: 12, ddr5: 24, storage: 10 },
    ai: { perUser: 1, perGpu: 0, perCpu: 0, perAgpu: 24, perAcpu: 4, heat: 1.4, power: 1.4, churn: 0.12 },
  },
  {
    id: "grok", name: "Grok", desc: "Fast, witty AI assistant with real-time answers. The heaviest service: a huge AI data center, 5G only.",
    price: 18000, fee: 1200, market: 220, load: 3, minGen: 4,
    needs: { agpu: 16, acpu: 16, ddr5: 32, storage: 12 },
    ai: { perUser: 1.2, perGpu: 0, perCpu: 0, perAgpu: 24, perAcpu: 4, heat: 1.7, power: 1.6, churn: 0.14 },
  },
];

/** Services announced but not yet available (none since 1.3). */
export const COMING_SOON_SERVICES = /** @type {{id:string, name:string, desc:string}[]} */ ([]);

/** Promotions: a short-term cost for faster growth. Only one runs at a time. */
export const PROMOTIONS = [
  { id: "flyers", name: "Flyers", desc: "+50% growth for 1 day", price: 120, growth: 1.5, market: 1, days: 1 },
  { id: "billboard", name: "Billboards", desc: "+100% growth and +10% market for 2 days", price: 450, growth: 2, market: 1.1, days: 2, minGen: 2 },
  { id: "tv", name: "TV campaign", desc: "+200% growth and +25% market for 3 days", price: 1600, growth: 3, market: 1.25, days: 3, minGen: 3 },
];

/** Telecom Store: kits sold through the Telecom Craft Menu. gen = generation needed (1 = 2G). */
export const STORE = [
  { id: "tc:mast_base", name: "Tier I Mast kit (2G)", count: 1, price: 250, gen: 1 },
  { id: "tc:copper_line", name: "Copper Telephone Line x64", count: 64, price: 40, gen: 1 },
  { id: "tc:power_cable", name: "Power Cable x64", count: 64, price: 50, gen: 1 },
  { id: "tc:upgrade_kit_3g", name: "3G Upgrade Kit (Tier I -> II)", count: 1, price: 600, gen: 2 },
  { id: "tc:relay_base", name: "Tier II Relay kit (3G)", count: 1, price: 900, gen: 2 },
  { id: "tc:fiber_cable", name: "Fiber Optic Cable x64", count: 64, price: 140, gen: 3 },
  { id: "tc:olt", name: "Optical Line Terminal", count: 1, price: 160, gen: 3 },
  { id: "tc:upgrade_kit_4g", name: "4G Upgrade Kit (Tier II -> III)", count: 1, price: 1800, gen: 3 },
  { id: "tc:prism_base", name: "Tier III Prism kit (4G)", count: 1, price: 2600, gen: 3 },
  { id: "tc:grid_connection", name: "Electricity Grid Connection", count: 1, price: 400, gen: 1 },
  { id: "tc:upgrade_kit_5g", name: "5G Upgrade Kit (Tier III -> IV)", count: 1, price: 5000, gen: 4 },
  { id: "tc:spire_base", name: "Tier IV Spire kit (5G)", count: 1, price: 7500, gen: 4 },
];

/** Upgrade kits: item -> the tower tier it upgrades FROM. */
export const UPGRADE_KITS = { "tc:upgrade_kit_3g": 1, "tc:upgrade_kit_4g": 2, "tc:upgrade_kit_5g": 3 };

/**
 * Online smartphone apps (imported phone OS). Each app needs a connection (Wi-Fi, or 3G+ mobile data).
 * kbps = speed it needs to run smoothly; kb = how much it loads at launch; mb = plan data per launch.
 * Below the needed speed an app loads slowly, can fail to launch and can crash while in use:
 *   shortfall = 1 - speed / kbps,  fail = min(maxFail, shortfall * failScale),
 *   crash = min(maxCrash, shortfall * crashScale) (one roll per launch, at a random time).
 */
export const SMART_APPS = {
  maps: { name: "Maps", kbps: 96, kb: 60, mb: 0.4 },
  bank: { name: "Bank", kbps: 32, kb: 12, mb: 0.1 },
  shop: { name: "Market", kbps: 64, kb: 40, mb: 0.3 },
  music: { name: "Music", kbps: 320, kb: 120, mb: 1.5 },
  news: { name: "News", kbps: 48, kb: 30, mb: 0.2 },
  tictac: { name: "TicTac Online", kbps: 64, kb: 20, mb: 0.2 },
  browser: { name: "Browser", kbps: 0, kb: 0, mb: 0 }, // the browser does its own loading and data
  telecom: { name: "Telecom", kbps: 48, kb: 16, mb: 0.1 },
};
export const SMART_NET = { failScale: 0.8, maxFail: 0.6, crashScale: 0.7, maxCrash: 0.5, maxDelay: 6, crashMinSec: 6, crashMaxSec: 25 };

/** The Gas Supplier: a trader who turns up near your operations and sells fuel and generators cheaply. */
export const GAS_SUPPLIER = {
  checkSeconds: 30, // how often we look for players near their equipment
  nearOps: 48, // blocks from one of your generators, towers or racks
  visitMinutes: 6, // how long he stays
  cooldownMinutes: 8, // time between visits (sooner when your generators run low)
  lowFuelShare: 0.25, // a generator under 25% fuel counts as "running low"
  shop: [
    { id: "minecraft:coal", name: "Coal", count: 32, price: 12 },
    { id: "minecraft:coal", name: "Coal", count: 64, price: 20 },
    { id: "minecraft:charcoal", name: "Charcoal", count: 32, price: 10 },
    { id: "minecraft:coal_block", name: "Block of Coal", count: 16, price: 40 },
    { id: "tc:coal_generator", name: "Coal Generator", count: 1, price: 30 },
    { id: "tc:coal_generator", name: "Coal Generator", count: 4, price: 100 },
    { id: "tc:grid_connection", name: "Electricity Grid Connection", count: 1, price: 400 },
  ],
  refillPricePerCoal: 0.3, // "Fill up my generators" service, per coal's worth of fuel
  contractPricePerCoal: 0.35, // fuel contract: keeps your generators topped up while you play
};
