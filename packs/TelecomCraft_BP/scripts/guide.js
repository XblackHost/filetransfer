// Author: HumanlyInfinite
import { ActionFormData } from "@minecraft/server-ui";
import { VERSION, FEEDBACK_LINKS, POWER, MAST, RACK } from "./config.js";

/** Plain-text pages shared by the Telecom Manual and the phone's Guide app. */
export const GUIDE_PAGES = [
  {
    title: "Getting started",
    text:
      "Telecom Craft lets you build a real phone network.\n\n" +
      "1. Make power (Coal Generator or Solar Panel).\n" +
      "2. Build a Server Rack with a CPU and RAM.\n" +
      "3. Put a Modem next to the rack.\n" +
      "4. Run Copper Telephone Line from the modem to a Tier I Mast.\n" +
      "5. Power the rack, modem and mast with Power Cable.\n" +
      "6. Craft a Brick Phone and call your friends!",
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
    title: "Status lights",
    text:
      "Every machine has a small lamp:\n\n" +
      "RED: not wired to what it needs (no power source, no rack, no copper line), or it cannot run (out of fuel, overheated).\n\n" +
      "YELLOW: connected, but low voltage, running hot, or not fully set up.\n\n" +
      "GREEN: everything is connected and working.\n\n" +
      "Use a Line Tester on a machine to read exactly what its light means.\n\n" +
      "You can also hear it: running generators chug, racks hum, and a mast on air pings. A mast that has power but no data link buzzes.",
  },
  {
    title: "Mast & lines",
    text:
      "Place a Tier I Mast. It raises itself if there are 4 clear blocks above it.\n\n" +
      `The mast needs ${POWER.load.mast} TE/t and a Copper Telephone Line (up to ${MAST.maxLineRun} blocks) to an online Modem.\n\n` +
      `A working mast broadcasts 2G for ${MAST.tier1Range} blocks and its red light turns on.\n\n` +
      "Use a Line Tester on any Telecom Craft block to see what is wrong.",
  },
  {
    title: "Brick Phone",
    text:
      "Use the phone to open it. You get your own number (555-xxxx).\n\n" +
      "Green key: call / select. Red key: back / end call.\n" +
      "Dial with the keypad: * deletes, # texts the number.\n\n" +
      "Signal bars drop with distance, indoors and underwater. On weak 2G, words get lost in calls.\n\n" +
      "Texts wait on the network until the other phone has signal.",
  },
  {
    title: "Feedback",
    text:
      `This is Telecom Craft ${VERSION} "First Signal".\n\n` +
      "Tell us what you think and what to build next:\n" +
      `Email: ${FEEDBACK_LINKS.email}\n` +
      `Discord: ${FEEDBACK_LINKS.discord}\n\n` +
      "Coming in the Beta: 3G and 4G towers, smartphones, Craftnet, Wi-Fi and real cooling.",
  },
];

/** Telecom Manual item: a normal (non-phone) book-style form. */
export async function openManual(player, page = -1) {
  if (page < 0) {
    const form = new ActionFormData().title("Telecom Manual").body(`Telecom Craft ${VERSION}\nPick a chapter:`);
    for (const p of GUIDE_PAGES) form.button(p.title);
    const res = await form.show(player);
    if (res.canceled || res.selection === undefined) return;
    return openManual(player, res.selection);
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
