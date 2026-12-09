// Author: HumanlyInfinite
// Achievements: earned once per player, shown as a title toast, listed in the
// Manual, on Craftnet and by the technician (who uses them to give the next tip).
import { world } from "@minecraft/server";
import { getPlayerJSON, setPlayerJSON } from "./lib/store.js";

/** In tutorial order: the guide's checklist walks through them top to bottom. */
export const ACHIEVEMENTS = [
  { id: "entrepreneur", name: "Entrepreneur", how: "Name your telecom enterprise in the Telecom Craft Menu." },
  { id: "first_power", name: "Let There Be Power", how: "Get a Coal Generator burning for a machine." },
  { id: "rack_online", name: "Server Room", how: "Bring a Server Rack online (CPU + RAM + power)." },
  { id: "on_air", name: "On Air", how: "Get any tower broadcasting." },
  { id: "first_call", name: "Hello?", how: "Make a phone call that connects." },
  { id: "first_text", name: "Thumbs Up", how: "Send a text message." },
  { id: "clean_energy", name: "Clean Energy", how: "Get a Wind Turbine or Hydro Turbine making power." },
  { id: "gen_3g", name: "Going 3G", how: "Get a Tier II Relay (3G) on air." },
  { id: "fiber_lit", name: "Light Speed", how: "Light up an ONT over fiber." },
  { id: "first_page", name: "Surfer", how: "Load a Craftnet page on a Desktop PC or phone." },
  { id: "home_network", name: "Home Network", how: "Bring a Router online (ONT, coax or copper to a Modem)." },
  { id: "wireless", name: "Cutting the Cord", how: "Get a Wi-Fi Router on air (Ethernet to an online Router)." },
  { id: "smartphone_user", name: "Smart Move", how: "Turn on a Smartphone." },
  { id: "gen_4g", name: "4G LTE", how: "Get a Tier III Prism (4G) on air." },
  { id: "first_purchase", name: "Special Delivery", how: "Buy something on the Market and catch the drone." },
  { id: "webmaster", name: "Webmaster", how: "Publish your own Craftnet site." },
  { id: "gen_5g", name: "The Spire", how: "Get a Tier IV Spire (5G) on air." },
  { id: "data_center", name: "Data Center", how: "Run 3 online racks next to a working Chiller." },
  { id: "on_the_grid", name: "On the Grid", how: "Carry power over Utility Poles between two Transformers." },
  { id: "number_cruncher", name: "Number Cruncher", how: "Earn Credits from a GPU in a Server Rack." },
  { id: "storm_proof", name: "Storm Proof", how: "Have a Lightning Rod save a tower from a strike." },
  { id: "repairman", name: "Field Technician", how: "Repair a tower knocked out by lightning." },
  { id: "tycoon", name: "Telecom Tycoon", how: "Hold 1,000 Credits at once." },
  { id: "open_for_business", name: "Open for Business", how: "Finish your enterprise's first setup." },
  { id: "first_customers", name: "Word of Mouth", how: "Reach 25 customers." },
  { id: "licensed", name: "Licensed", how: "Activate your first service licence." },
  { id: "hundred_club", name: "The Hundred Club", how: "Reach 100 customers." },
  { id: "mad_men", name: "Mad Men", how: "Run a promotion." },
  { id: "big_league", name: "Big League", how: "Reach 1,000 customers." },
  { id: "ai_pioneer", name: "AI Pioneer", how: "Switch on the ChatGPT service." },
  { id: "in_the_red", name: "In the Red", how: "Take a loan from TeleCraft Bank." },
  { id: "debt_free", name: "Debt Free", how: "Repay a loan." },
  { id: "rock_bottom", name: "Rock Bottom", how: "Go bankrupt." },
  { id: "next_gen", name: "Next-Gen Silicon", how: "Install an AI GPU in a Server Rack." },
  { id: "frontier_ai", name: "Frontier AI", how: "Switch on the Claude or Grok service." },
  { id: "phoenix", name: "Phoenix", how: "Found a new enterprise after going bankrupt." },
];

const BY_ID = Object.fromEntries(ACHIEVEMENTS.map((a) => [a.id, a]));

/** @param {import("@minecraft/server").Player} player */
export function earned(player) {
  return /** @type {Record<string, number>} */ (getPlayerJSON(player, "ach", {}));
}

/** @param {import("@minecraft/server").Player} player @param {string} id */
export function award(player, id) {
  const a = BY_ID[id];
  if (!a || !player?.isValid) return false;
  const got = earned(player);
  if (got[id]) return false;
  got[id] = Date.now();
  setPlayerJSON(player, "ach", got);
  try {
    player.onScreenDisplay.setTitle("§6Achievement!", { subtitle: `§f${a.name}`, fadeInDuration: 5, stayDuration: 50, fadeOutDuration: 10 });
    player.playSound("random.levelup", { volume: 0.7, pitch: 1.2 });
    player.sendMessage(`§6[Telecom Craft] Achievement unlocked: §f${a.name} §7— ${a.how}`);
  } catch {}
  return true;
}

/** Awards to every player within `radius` blocks of a position. */
export function awardNear(dim, p, id, radius = 24) {
  let players = [];
  try {
    players = dim.getPlayers({ location: { x: p.x + 0.5, y: p.y + 0.5, z: p.z + 0.5 }, maxDistance: radius });
  } catch {}
  for (const pl of players) award(pl, id);
}

/** The first achievement the player has not earned yet (the tutorial's "next step"). */
export function nextGoal(player) {
  const got = earned(player);
  return ACHIEVEMENTS.find((a) => !got[a.id]);
}

export function awardById(playerId, id) {
  const pl = world.getAllPlayers().find((p) => p.id === playerId);
  if (pl) award(pl, id);
}
