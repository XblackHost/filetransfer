// Author: HumanlyInfinite
import { ActionFormData } from "@minecraft/server-ui";
import { VERSION, CODENAME, FEEDBACK_LINKS, POWER, MAST, RACK, TOWERS, COOLING, STORM, PLANS } from "./config.js";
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
    title: "Server Rack",
    text:
      `Install parts by using them on the rack: up to ${RACK.maxCpu} CPUs, ${RACK.maxRam} RAM sticks and ${RACK.maxFans} fans.\n\n` +
      `Each RAM stick carries ${RACK.callsPerRam} calls. Each CPU handles ${RACK.callsPerCpu}.\n\n` +
      `CPUs make heat. At ${RACK.throttleAt}% the rack slows down, at ${RACK.shutdownAt}% it shuts down until it cools to ${RACK.restartBelow}%. One fan per CPU keeps it cool.`,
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
    title: "Desktop PC & Craftnet",
    text:
      `A Desktop PC (${POWER.load.pc} TE/t) opens Craftnet, the TeleCraft internet.\n\n` +
      "Fiber: PC next to an ONT. DSL: PC next to (or on Copper Line to) a Modem.\n\n" +
      "Sites: Mail, Market (drone delivery), Bank, ISP data plans, the Network Operations Center, Weather, the Wiki and player sites.\n\n" +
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
    title: "Technician",
    text:
      "When a tower goes on air for the first time, a TeleCraft field technician comes to visit.\n\n" +
      "Talk to him for your next step, a check-up of your network and spare parts (Repair Kits, Lightning Rods, fiber).",
  },
  {
    title: "Feedback",
    text:
      `This is Telecom Craft ${VERSION} "${CODENAME}".\n\n` +
      "Tell us what you think and vote on the next update:\n" +
      `Email: ${FEEDBACK_LINKS.email}\n` +
      `Discord: ${FEEDBACK_LINKS.discord}\n\n` +
      "Next up: 1.1 Threats & Security, 1.2 Beyond the Sky, 1.3 Other Dimensions.",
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
