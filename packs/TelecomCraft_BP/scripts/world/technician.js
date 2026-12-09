// Author: HumanlyInfinite
// The TeleCraft field technician: a friendly NPC who turns up when a tower first
// goes on air. Talk to him for your next step, a network check-up or spare parts.
import { world, system, ItemStack } from "@minecraft/server";
import { ActionFormData } from "@minecraft/server-ui";
import { SUGGEST_TEXT } from "../config.js";
import { db, markDirty } from "../lib/store.js";
import { parseKey, dimension, blockAt } from "../lib/util.js";
import { ID, isTowerKind } from "../net/defs.js";
import { live, tierOf } from "../net/sim.js";
import { ACHIEVEMENTS, earned, nextGoal } from "../achievements.js";
import { pay, balance, fmtCr } from "../craftnet/economy.js";
import { showForm } from "../phone/ui.js";
import { openPartsShop } from "../tycoon/menu.js";

/** What to do next, keyed by the next unearned achievement. */
const TIPS = {
  first_power: "Start with power. Craft a Coal Generator, put coal in it and wire it to a machine with Power Cable. It only burns when something needs power.",
  rack_online: "Build a Server Rack and use a Redstone Core CPU and a RAM stick on it. Power it with cable. Add a Cooling Fan per CPU so it does not overheat.",
  on_air: "Put a Modem against the rack, run Copper Telephone Line from it to a Tier I Mast and power the mast. When the red light on top comes on, you are on air.",
  first_call: "Craft a Brick Phone, get a friend in range of the tower and dial their number with the keypad. Green key calls.",
  first_text: "On the phone, press # after a number to write a text. Texts wait on the network until the other phone has signal.",
  gen_3g: "Upgrade to a Tier II Relay. It reaches 80 blocks, makes calls clearer and gives phones Craftnet (WAP). Copper still works for it.",
  fiber_lit: "Fiber time! Put an OLT against your rack, run Fiber Optic Cable to an ONT and power both. The ONT's light goes green when the link is up.",
  first_page: "Place a Desktop PC next to the ONT (or on a copper line to a Modem), power it and use it. That's Craftnet!",
  gen_4g: "Tier III Prism towers need fiber backhaul to an OLT. They reach 112 blocks.",
  first_purchase: "Open the Market on Craftnet. Sell spare ores for Credits, then buy something and watch the drone bring it.",
  webmaster: "On a Desktop PC, open My site and publish your own page. It is hosted on your rack, so keep the rack online.",
  gen_5g: "The Tier IV Spire is the top of the line: 5G, 128 blocks, but it needs 80 TE/t and fiber.",
  data_center: "Racks get hot. Put three racks around a Chiller (touching water doubles its cooling) and you have a data center.",
  storm_proof: "Thunderstorms knock towers off air. A vanilla Lightning Rod within 6 blocks of the antenna takes the hit instead.",
  repairman: "If lightning ever does hit a tower, use a Repair Kit on its base to fix it.",
  clean_energy: "Coal runs out. A Wind Turbine makes more the higher you build it, and a Hydro Turbine in a stream or under a waterfall never stops.",
  home_network: "Put a Router next to an ONT, or run Coax Cable from a Modem to it. Then Ethernet Cable shares the connection with up to 4 PCs (add a Switch for more).",
  wireless: "A Wi-Fi Router on Ethernet from your Router covers 24 blocks. Smartphones and Laptops use it, and it saves your mobile data plan's speed.",
  smartphone_user: "Craft a Smartphone and a SIM Card. Use the SIM to activate your line. The Smartphone uses 4G, 5G and Wi-Fi.",
  on_the_grid: "Far-away base? Put a Transformer on each power network and a line of Utility Poles (up to 24 blocks apart) between them. Wires lose 5%.",
  number_cruncher: "Install a GPU in a Server Rack. It is hungry (25 TE/t) and hot, so add a PSU and cooling, but it earns Credits every payout.",
  next_gen: "AI GPUs, Advanced Processors and DDR5 RAM have their own rack slots. They run hot and hungry: add PSUs and a Chiller.",
  frontier_ai: "Claude and Grok are the heaviest services. Build a big data center of AI GPUs, Advanced Processors and DDR5, on 5G.",
  tycoon: "Tower and rack owners earn Credits every 5 minutes while their equipment works. More phones on your towers, more income.",
};

const SHOP = [
  { id: ID.repairKit, name: "Repair Kit", count: 1, price: 30 },
  { id: "minecraft:lightning_rod", name: "Lightning Rod", count: 1, price: 10 },
  { id: ID.fiberCable, name: "Fiber Optic Cable", count: 16, price: 36 },
  { id: ID.lineTester, name: "Line Tester", count: 1, price: 12 },
  { id: ID.ram, name: "RAM Stick", count: 2, price: 26 },
  { id: ID.simCard, name: "SIM Card", count: 1, price: 20 },
  { id: ID.ethernetCable, name: "Ethernet Cable", count: 16, price: 20 },
];

function give(player, id, count) {
  const inv = player.getComponent("minecraft:inventory")?.container;
  const rest = inv?.addItem(new ItemStack(id, count));
  if (rest) player.dimension.spawnItem(rest, player.location);
}

function hasItem(player, id) {
  const inv = player.getComponent("minecraft:inventory")?.container;
  if (!inv) return false;
  for (let i = 0; i < inv.size; i++) if (inv.getItem(i)?.typeId === id) return true;
  return false;
}

/** @param {import("@minecraft/server").Player} player */
export async function talk(player, entity) {
  try { entity.dimension.playSound("mob.villager.haggle", entity.location, { volume: 0.8 }); } catch {}
  for (let round = 0; round < 20; round++) {
    const goal = nextGoal(player);
    const got = earned(player);
    const done = ACHIEVEMENTS.filter((a) => got[a.id]).length;
    const form = new ActionFormData()
      .title("TeleCraft Technician")
      .body(`"Hey ${player.name}! Field service, at your command."\n\nYour progress: ${done}/${ACHIEVEMENTS.length} milestones.\n${goal ? `Next up: §e${goal.name}§r` : "§aYou've done everything. Impressive!"}`)
      .button("What should I do next?")
      .button("Check my network")
      .button(`Parts Shop: every item (${fmtCr(balance(player.id))})`);
    const manual = !hasItem(player, ID.manual);
    if (manual) form.button("Can I have a manual?");
    form.button("I have an idea for the game");
    form.button("Goodbye");
    const res = await showForm(player, form);
    if (!res || res.canceled || res.selection === undefined) return;
    const sel = res.selection;
    if (sel === 0) {
      await showForm(player, new ActionFormData().title(goal ? goal.name : "All done").body(goal ? `${TIPS[goal.id] ?? goal.how}\n\n§7Goal: ${goal.how}` : "Keep your towers safe from storms and your racks cool!").button("Thanks"));
    } else if (sel === 1) {
      await showForm(player, new ActionFormData().title("Network check-up").body(checkUp()).button("Thanks"));
    } else if (sel === 2) {
      await openPartsShop(player);
    } else if (manual && sel === 3) {
      give(player, ID.manual, 1);
      player.sendMessage("§a[Technician] Here you go. Everything is in there.");
    } else if (sel === (manual ? 4 : 3)) {
      await showForm(player, new ActionFormData().title("Got an idea?").body(`"Love to hear it! Head office reads everything."\n\n${SUGGEST_TEXT}`).button("Thanks"));
    } else {
      return;
    }
  }
}

function checkUp() {
  const out = [];
  let outages = 0, towers = 0, hot = 0, racks = 0, racksOn = 0;
  for (const [k, n] of Object.entries(db.nodes)) {
    if (n.k === "server_rack") {
      racks++;
      if (live.rackOnline.get(k)) racksOn++;
      if (n.heat >= 80 || n.overheated) hot++;
    }
    if (isTowerKind(n.k)) {
      towers++;
      if (n.outage) outages++;
    }
  }
  out.push(`Towers: ${live.towers.length} on air of ${towers}.`);
  if (outages) out.push(`§c${outages} tower(s) knocked out by lightning. Bring a Repair Kit.`);
  out.push(`Racks: ${racksOn} online of ${racks}. Calls the network can carry: ${live.capacity}.`);
  if (hot) out.push(`§e${hot} rack(s) running hot. More fans or a Chiller will help.`);
  if (live.thunder) out.push("§cThere's a storm right now. Make sure your antennas have lightning rods nearby!");
  if (!towers) out.push("No towers yet. A Tier I Mast is the place to start.");
  return out.join("\n\n");
}

async function shop(player) {
  const form = new ActionFormData().title("Technician's van").body(`"Spare parts at mate's rates."\nBalance: ${fmtCr(balance(player.id))}`);
  for (const it of SHOP) form.button(`${it.name}${it.count > 1 ? ` x${it.count}` : ""} — ${fmtCr(it.price)}`);
  form.button("Back");
  const res = await showForm(player, form);
  if (!res || res.canceled || res.selection === undefined || res.selection >= SHOP.length) return;
  const it = SHOP[res.selection];
  if (!pay(player.id, -it.price, `Technician: ${it.name}`)) {
    player.onScreenDisplay.setActionBar("§cNot enough Credits.");
    return;
  }
  give(player, it.id, it.count);
  player.onScreenDisplay.setActionBar(`§aBought ${it.name}.`);
}

/** Once in a while: send a technician to each tower that just went on air for the first time. */
export function dispatchTechnicians() {
  db.flags ??= {};
  const visited = (db.flags.techVisited ??= {});
  for (const t of live.towers) {
    if (visited[t.key]) continue;
    visited[t.key] = true;
    markDirty();
    const p = parseKey(t.key);
    const dim = dimension(p.dim);
    if (!dim) continue;
    try {
      if (dim.getEntities({ type: ID.technician, location: { x: p.x, y: p.y, z: p.z }, maxDistance: 64 }).length) continue;
    } catch { continue; }
    // stand him on solid ground a few blocks from the base
    for (const [dx, dz] of [[2, 0], [-2, 0], [0, 2], [0, -2], [2, 2], [-2, -2]]) {
      const feet = { x: p.x + dx, y: p.y, z: p.z + dz };
      const below = blockAt(dim, { x: feet.x, y: feet.y - 1, z: feet.z });
      const at = blockAt(dim, feet);
      const head = blockAt(dim, { x: feet.x, y: feet.y + 1, z: feet.z });
      if (below && !below.isAir && at?.isAir && head?.isAir) {
        try {
          dim.spawnEntity(ID.technician, { x: feet.x + 0.5, y: feet.y, z: feet.z + 0.5 });
          for (const pl of dim.getPlayers({ location: feet, maxDistance: 48 })) {
            pl.sendMessage(`§b[TeleCraft] A field technician arrived at your new ${tierOf(db.nodes[t.key]?.k).name}. Talk to him for tips and parts!`);
          }
        } catch {}
        break;
      }
    }
  }
}

world.afterEvents.playerInteractWithEntity.subscribe((ev) => {
  if (ev.target?.typeId !== ID.technician) return;
  const player = ev.player;
  const target = ev.target;
  system.run(() => talk(player, target));
});
