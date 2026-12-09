// Author: HumanlyInfinite
import { ActionFormData } from "@minecraft/server-ui";
import { VERSION, CODENAME, FEEDBACK_LINKS, SUGGEST_TEXT, NEXT_UPDATE, LOANS, POWER, MAST, RACK, TOWERS, COOLING, STORM, PLANS, GREEN, WIRED, DOCK } from "./config.js";
import { nextUpdateText } from "./lib/nextupdate.js";
import { ACHIEVEMENTS, earned, nextGoal } from "./achievements.js";

const towerLine = (t) => `${t.name} (${t.gen}): ${t.range} blocks, ${t.load} TE/t, ${t.segments + 1} blocks of space, backhaul: ${t.backhaul.join(" or ")}.`;

/** Plain-text pages shared by the Telecom Manual, the phone's Guide app and the Craftnet Wiki. */
export const GUIDE_PAGES = [
  {
    title: "Getting started",
    text:
      "Telecom Craft lets you build a real phone and internet network.\n\n" +
      "1. Make power (Coal Generator or Solar Panel).\n" +
      "2. Build a Server Rack with a CPU and RAM.\n" +
      "3. Put a Modem next to the rack.\n" +
      "4. Run Copper Telephone Line from the modem to a Tier I Mast.\n" +
      "5. Power the rack, modem and mast with Power Cable.\n" +
      "6. Craft a Brick Phone and call your friends!\n\n" +
      "Then: fiber, faster towers, Desktop PCs and Craftnet. The Tutorial chapter tracks your progress.",
  },
  {
    title: "Power",
    text:
      `Coal Generator: ${POWER.coalGeneratorOutput} TE/t. Use coal on it (sneak for a whole stack). It only burns fuel when something needs power.\n\n` +
      `Solar Panel: up to ${POWER.solarOutput} TE/t at noon. Needs open sky. Less in rain, none at night.\n\n` +
      `Battery Bank: stores ${POWER.batteryCapacity / 1000}k TE and covers you at night. Use a Brick Phone on it to charge the phone.\n\n` +
      "Power Cable joins everything. Machines touching each other also share power.",
  },
  {
    title: "Wind & water",
    text:
      `Wind Turbine: place the base with ${GREEN.windSegments + 1} clear blocks above it and it raises itself. It makes ${GREEN.windBase} TE/t at sea level and ${GREEN.windPerBlock} more for every block higher, up to ${GREEN.windMax}. Rain and storms blow harder. Keep blocks away from the rotor.\n\n` +
      `Hydro Turbine: ${GREEN.hydroPerFlow} TE/t for each side touching flowing water, +${GREEN.hydroFalling} for water falling on top (a waterfall), up to ${GREEN.hydroMax}. Still water does nothing. It runs day and night.`,
  },
  {
    title: "Power grid",
    text:
      `Utility Poles carry power across long distances. Each pole raises itself (${GREEN.poleSegments + 2} blocks tall) and wires itself to every pole within ${GREEN.poleReach} blocks.\n\n` +
      `Transformer: put one within 3 blocks of a pole and wire it to a power network with cable. A second Transformer at the far end of the pole line joins the two networks into one. Power over the poles loses ${Math.round(GREEN.lineLoss * 100)}%.\n\n` +
      "Circuit Breaker: passes power like a cable. If its network runs out of power it TRIPS and cuts the network in two, so the side with your generators keeps running. Use it to reset it or switch it by hand.",
  },
  {
    title: "Server Rack",
    text:
      `Install parts by using them on the rack: up to ${RACK.maxCpu} CPUs, ${RACK.maxRam} RAM sticks and ${RACK.maxFans} fans.\n\n` +
      `Each RAM stick carries ${RACK.callsPerRam} calls. Each CPU handles ${RACK.callsPerCpu}.\n\n` +
      `CPUs make heat. At ${RACK.throttleAt}% the rack slows down, at ${RACK.shutdownAt}% it shuts down until it cools to ${RACK.restartBelow}%. One fan per CPU keeps it cool.`,
  },
  {
    title: "Rack hardware",
    text:
      `GPU (up to ${RACK.maxGpu}): ${POWER.load.gpu} TE/t and ${RACK.heatPerGpu} heat/s, but earns ${RACK.gpuPay} Credits each payout.\n\n` +
      `Storage Drive (up to ${RACK.maxStorage}): hosts ${RACK.sitesPerDrive} Craftnet sites each. Publishing a site needs free space on the rack that serves your computer.\n\n` +
      `PSU (up to ${RACK.maxPsu}): a rack can only draw ${RACK.psuBudget} TE/t on its own. Each PSU adds ${RACK.psuPerUnit} TE/t and cuts the draw by ${Math.round(RACK.psuSaving * 100)}%. An overloaded rack will not boot.\n\n` +
      `Network Card (up to ${RACK.maxNic}): a rack moves ${RACK.baseMbps} Mbps on its own, shared by everyone it serves. Each card adds ${RACK.nicMbps} Mbps.\n\n` +
      `Water Cooling Kit: removes ${RACK.waterCool} heat/s, but needs water within 2 blocks of the rack.`,
  },
  {
    title: "AI Data Centers",
    text:
      "Next-generation parts have their own slots, so one rack holds far more hardware.\n\n" +
      `Advanced Processor (up to ${RACK.maxAcpu}): handles ${RACK.callsPerAcpu} calls (a Redstone Core CPU handles ${RACK.callsPerCpu}). ${POWER.load.acpu} TE/t and ${RACK.heatPerAcpu} heat/s. Counts as a CPU for booting the rack.\n\n` +
      `DDR5 RAM (up to ${RACK.maxDdr5}): handles ${RACK.callsPerDdr5} calls (a RAM stick handles ${RACK.callsPerRam}). Counts as RAM for booting the rack.\n\n` +
      `AI GPU (up to ${RACK.maxAgpu}): ${POWER.load.agpu} TE/t and ${RACK.heatPerAgpu} heat/s, earns ${RACK.agpuPay} Credits each payout and gives AI services 4x the compute of a GPU.\n\n` +
      "AI services: ChatGPT runs on GPUs and CPUs. Claude needs 12 AI GPUs, 12 Advanced Processors, 24 DDR5 and 10 Storage Drives; Grok needs 16, 16, 32 and 12. All AI services you run share one data center's compute, so running several needs more racks. Add PSUs: a fully loaded AI rack draws well over 60 TE/t.",
  },
  {
    title: "Heat & climate",
    text:
      "Touching racks share heat, so a hot rack warms its neighbours.\n\n" +
      "The biome matters: in deserts, badlands, savannas and the Nether racks cool slowly and air conditioners are weaker. In snowy and icy biomes racks cool twice as fast. Deserts give solar panels 25% more power.\n\n" +
      `Air Conditioner (${POWER.load.aircon} TE/t): removes ${COOLING.airconCool} heat/s from every rack within ${COOLING.airconRadius} blocks.`,
  },
  {
    title: "Data centers",
    text:
      `A Chiller (${POWER.load.chiller} TE/t) removes ${COOLING.chillerCool} heat per second from every Server Rack within ${COOLING.chillerRadius} blocks. ` +
      `Put it against water and it cools ${COOLING.waterBonus}x as much.\n\n` +
      "Group several racks around a chiller to build a data center: more racks means more calls and more hosting for Craftnet sites.",
  },
  {
    title: "Status lights",
    text:
      "Every machine has a small lamp:\n\n" +
      "RED: not wired to what it needs (no power source, no rack, no data line), or it cannot run (out of fuel, overheated, struck by lightning).\n\n" +
      "YELLOW: connected, but low voltage, running hot, or not fully set up.\n\n" +
      "GREEN: everything is connected and working.\n\n" +
      "Use a Line Tester on a machine to read exactly what its light means.\n\n" +
      "You can also hear it: running generators chug, racks hum, chillers whir, and a tower on air pings. A tower that has power but no data link buzzes.",
  },
  {
    title: "Towers",
    text:
      "Place a tower base. It raises itself if there is enough clear space above it (use the base to try again).\n\n" +
      TOWERS.map(towerLine).join("\n\n") +
      "\n\nPhones pick the strongest tower; on a tie, the newer generation wins. 2G calls lose words on weak signal, 3G loses fewer, 4G and 5G are clear.",
  },
  {
    title: "Copper & fiber",
    text:
      `Copper Telephone Line: up to ${MAST.maxLineRun} blocks from a Modem. Feeds Tier I/II towers and gives Desktop PCs DSL (2 Mbps).\n\n` +
      `Fiber Optic Cable: up to ${MAST.maxFiberRun} blocks from an OLT. Feeds every tier (Tier III/IV need it) and ONTs (1 Gbps).\n\n` +
      "OLT (Optical Line Terminal): put it against an online Server Rack and power it. It is the head end of your fiber.\n\n" +
      "ONT (Optical Network Terminal): the customer end. Power it, run fiber to it, and put a Desktop PC next to it.",
  },
  {
    title: "Home networks",
    text:
      `Router: gets internet from an ONT or Modem next to it, Coax Cable to a Modem (cable, ${WIRED.speed.cable / 1000} Mbps, up to ${WIRED.maxCoaxRun} blocks) or Copper Line to a Modem (DSL). It has ${WIRED.routerPorts} ports.\n\n` +
      `Ethernet Cable (up to ${WIRED.maxEthernetRun} blocks) connects the Router to PCs, Network Switches and Wi-Fi Routers. Each uses one port. A Network Switch adds ${WIRED.switchPorts} ports.\n\n` +
      `Wi-Fi Router: powered, on Ethernet to a Router or Switch. Smartphones and Laptops within ${WIRED.wifiRadius} blocks use it.\n\n` +
      "Line Repeater: put it in a Copper, Coax or Ethernet line and power it. It resets the cable length so the line can run that far again.\n\n" +
      "Speeds are shared: everyone on a tower, a Wi-Fi Router or a rack splits its bandwidth. Slow links load pages slowly.",
  },
  {
    title: "Storms",
    text:
      `During a thunderstorm, lightning can strike a tower and knock it OFF AIR. Phones also lose ${STORM.signalPenalty} bar.\n\n` +
      `A vanilla Lightning Rod within ${STORM.rodRadius} blocks of the antenna takes the strike instead.\n\n` +
      "Fix a struck tower by using a Repair Kit on its base. The Craftnet Weather page lists unprotected towers.",
  },
  {
    title: "Brick Phone",
    text:
      "Use the phone to open it. You get your own number (555-xxxx).\n\n" +
      "Green key: call / select. Red key: back / end call.\n" +
      "Dial with the keypad: * deletes, # texts the number.\n\n" +
      "Signal bars drop with distance, indoors, underwater and in storms.\n\n" +
      "On 3G or better the phone can browse Craftnet (text-only WAP).\n\n" +
      "Texts wait on the network until the other phone has signal.",
  },
  {
    title: "Mobile devices",
    text:
      "Brick Phone: 2G/3G, works out of the box.\n\n" +
      "Flip Phone: 3G, the same keypad, a battery that lasts longer, plus Maps and Chat.\n\n" +
      "Smartphone: 4G and 5G, Wi-Fi and a full phone OS: calls, texts, camera, notes, clock, games, Maps, Music, News, Browser and the Telecom app. Online apps need Wi-Fi or 3G+ data; on a slow connection they load slowly, can fail to open and can crash.\n\n" +
      "SIM Card: Flip Phones and Smartphones need one. Use it once to activate your line (use another to change your number).\n\n" +
      "Laptop: full Craftnet anywhere in Wi-Fi range. Every page uses a little battery.\n\n" +
      `Charging Dock: power it, then stand within ${DOCK.radius} blocks to charge everything you carry, or use a device on it for +25%.\n\n` +
      "Rain weakens 4G and 5G by a bar, and thick jungle costs a bar. When you walk between towers in a call, it hands off to the new tower.",
  },
  {
    title: "Desktop PC & Craftnet",
    text:
      `A Desktop PC (${POWER.load.pc} TE/t) opens Craftnet, the TeleCraft internet.\n\n` +
      "Fiber: PC next to an ONT. DSL: PC next to (or on Copper Line to) a Modem.\n\n" +
      "Sites: Mail, Chat, Maps, Market (drone delivery), Bank, ISP data plans, Telecom Management (network stats, your enterprise and the weather), the Wiki and player sites.\n\n" +
      "Maps shows towers, Wi-Fi, Charging Docks and technicians near you, and remembers your saved places. Chat has #general, #trade and #help rooms.\n\n" +
      "Click the address bar to type an address like craft://market.",
  },
  {
    title: "Credits & data",
    text:
      "Credits are Craftnet money. You start with some, earn more by selling ores on the Market, and tower and rack owners are paid every 5 minutes while their equipment works.\n\n" +
      "Data plans (billed per in-game day):\n" +
      PLANS.map((p) => `${p.name}: ${p.mbPerDay === Infinity ? "unlimited" : `${p.mbPerDay} MB`} — ${p.price ? `${p.price} cr` : "free"}`).join("\n") +
      "\n\nWiki, Bank, ISP and Home never use data.",
  },
  {
    title: "Your enterprise",
    text:
      "Open the Telecom Craft Menu (the item in your first hotbar slot; the Telecom Manual is in the second) to found your own telecom company. It's optional, and it rewards real problem solving.\n\n" +
      "1. Name it. 2. Build the starter tower, rack, power and modem from the kit. 3. Finish the checklist to get a Brick Phone and starting credits.\n\n" +
      "Customers join while your towers have signal and capacity. They pay for talk, data and the services you license (Chat, Music, Store, Games, Video, Cloud). Licences cost a fee every day; turning one off makes half its users leave.\n\n" +
      "Heavy services overload old towers. Build 3 towers of one generation to unlock the next, buy Upgrade Kits and use them on a tower base. Promotions bring customers faster for a while. From day one you can buy power from the Electricity Grid with a Grid Connection, and the Gas Supplier who visits your base sells cheap fuel.\n\n" +
      "ChatGPT (5G) is the heaviest service: 16 GPUs, 16 CPUs, 32 RAM sticks and 8 drives in ONLINE racks before you can switch it on, and each user needs GPU compute. It makes your racks run hot and hungry.\n\n" +
      `TeleCraft Bank lends by credit score (300-850) and earnings. Bills paid on time, profitable days and repaid loans raise it. Miss ${LOANS.missesToBankrupt} loan installments and you go bankrupt: the bank closes the company and seizes your blocks, Credits and equipment. You can start again the next day.\n\n` +
      "Your company only runs while you are online.",
  },
  {
    title: "Technician",
    text:
      "When a tower goes on air for the first time, a TeleCraft field technician comes to visit.\n\n" +
      "Talk to them for your next step, a check-up of your network and spare parts (Repair Kits, Lightning Rods, fiber, SIM Cards).",
  },
  {
    title: "Suggest features & help",
    text:
      `This is Telecom Craft ${VERSION} "${CODENAME}".\n\n` +
      SUGGEST_TEXT,
  },
  {
    title: NEXT_UPDATE.title,
    text: nextUpdateText(true),
  },
];

/** The tutorial checklist, built from the player's achievements. */
export function tutorialText(player) {
  const got = earned(player);
  const next = nextGoal(player);
  const lines = ACHIEVEMENTS.map((a) => `${got[a.id] ? "§a[X]" : a === next ? "§e[>]" : "§7[ ]"} ${a.name}§r${a === next ? `\n     §e${a.how}§r` : ""}`);
  const done = ACHIEVEMENTS.filter((a) => got[a.id]).length;
  return `${done} of ${ACHIEVEMENTS.length} done.\n\n${lines.join("\n")}`;
}

/** Telecom Manual item: a normal (non-phone) book-style form. */
export async function openManual(player, page = -1) {
  if (page === -2) {
    const form = new ActionFormData().title("Tutorial").body(tutorialText(player)).button("Contents");
    const res = await form.show(player);
    if (res.canceled) return;
    return openManual(player, -1);
  }
  if (page < 0) {
    const form = new ActionFormData().title("Telecom Manual").body(`Telecom Craft ${VERSION} "${CODENAME}"\nPick a chapter:`);
    form.button("Tutorial (your progress)");
    for (const p of GUIDE_PAGES) form.button(p.title);
    const res = await form.show(player);
    if (res.canceled || res.selection === undefined) return;
    return openManual(player, res.selection === 0 ? -2 : res.selection - 1);
  }
  const p = GUIDE_PAGES[page];
  const form = new ActionFormData().title(p.title).body(p.text);
  const hasNext = page < GUIDE_PAGES.length - 1;
  if (hasNext) form.button(`Next: ${GUIDE_PAGES[page + 1].title}`);
  form.button("Contents");
  const res = await form.show(player);
  if (res.canceled || res.selection === undefined) return;
  if (hasNext && res.selection === 0) return openManual(player, page + 1);
  return openManual(player, -1);
}
