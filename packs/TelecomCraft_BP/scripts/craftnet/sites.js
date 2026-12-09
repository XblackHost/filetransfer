// Author: HumanlyInfinite
// Every Craftnet site. route() turns an address into a page:
//   { title, body, links: [{ label, url } | { label, run(player, ctx) -> address? }] }
import { world } from "@minecraft/server";
import { ModalFormData, MessageFormData } from "@minecraft/server-ui";
import { NETWORK_NAME, PLANS, STORM, VERSION, CODENAME, ECONOMY, RACK, SUGGEST_TEXT, NEXT_UPDATE } from "../config.js";
import { nextUpdateText } from "../lib/nextupdate.js";
import { db, markDirty, getPlayerJSON, setPlayerJSON } from "../lib/store.js";
import { parseKey, posKey, clockText, dayNumber, blockAt, dimension, cleanText } from "../lib/util.js";
import { live, tierOf, fmtKbps } from "../net/sim.js";
import { isTowerKind, NICE_NAME, TOWER_BY_KIND } from "../net/defs.js";
import { GUIDE_PAGES } from "../guide.js";
import { ACHIEVEMENTS, earned, award } from "../achievements.js";
import { showForm } from "../phone/ui.js";
import { activeCalls } from "../phone/calls.js";
import {
  account, balance, pay, transfer, transferHooks, fmtCr, planOf, setPlan, dataLeft, fmtMb,
} from "./economy.js";
import { CATALOG, SELL_PRICES, buy, sellAll, sellable } from "./market.js";

/** Sites that never use data from the plan. */
export const FREE_SITES = new Set(["home", "isp", "bank", "wiki", ""]);

const back = (url) => ({ label: "« Back", url });

async function ask(player, form) {
  const res = await showForm(player, form);
  if (!res || res.canceled) return undefined;
  return res;
}

async function confirm(player, title, body, yes = "Yes") {
  const res = await ask(player, new MessageFormData().title(title).body(body).button1("Cancel").button2(yes));
  return !!res && res.selection === 1;
}

function knownPlayers(exceptId) {
  const seen = new Map();
  for (const e of Object.values(db.dir)) if (e.id !== exceptId) seen.set(e.id, e.name);
  for (const p of world.getAllPlayers()) if (p.id !== exceptId) seen.set(p.id, p.name);
  return [...seen.entries()].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name));
}

function onlineById(id) {
  return world.getAllPlayers().find((p) => p.id === id);
}

// ---------------------------------------------------------------------------
// Router
// ---------------------------------------------------------------------------

export async function route(player, ctx, url) {
  const path = url.slice("craft://".length);
  const [site, ...rest] = path.split("/");
  const arg = rest.join("/");
  switch (site) {
    case "":
    case "home": return home(player, ctx);
    case "search": return search(player, decodeURIComponent(arg));
    case "wiki": return wiki(arg);
    case "mail": return mail(player, arg);
    case "market": return market(player, ctx, arg);
    case "bank": return bank(player);
    case "isp": return isp(player);
    case "sites": return directory();
    case "my-site": return mySite(player, ctx);
    case "noc": return noc(player);
    case "weather": return noc(player); // the old Weather page now lives in Telecom Management
    case "achievements": return achievementsPage(player);
    case "chat": return chat(player, arg);
    case "maps": return maps(player, arg);
    case "next": return { title: NEXT_UPDATE.title, body: nextUpdateText(true), links: [{ label: "Suggest features & help", url: "craft://feedback" }, { label: "Back to Home", url: "craft://home" }] };
    case "feedback": return feedbackPage();
    default: {
      const s = db.sites?.[site];
      if (s) return userSite(player, site, s);
      return {
        title: "404 Not Found",
        body: `There is no site at craft://${site}.\n\nCheck the address, or look in the Sites directory.`,
        links: [{ label: "Sites directory", url: "craft://sites" }, { label: "Search Craftnet", run: searchPrompt }],
      };
    }
  }
}

// ---------------------------------------------------------------------------
// Portal + search
// ---------------------------------------------------------------------------

function home(player, ctx) {
  const unread = (db.mail?.[player.id] ?? []).filter((m) => !m.read).length;
  const storm = live.thunder ? "\n§c! Thunderstorm: towers without a lightning rod can be knocked out." : "";
  return {
    title: "Craftnet Home",
    body: `Welcome to Craftnet, ${player.name}!\nDay ${dayNumber()}, ${clockText()}   •   ${live.towers.length} tower(s) on air${storm}`,
    links: [
      { label: "Search Craftnet", run: searchPrompt },
      { label: `Mail${unread ? ` (${unread} new)` : ""}`, url: "craft://mail" },
      { label: "Chat rooms", url: "craft://chat" },
      { label: "Maps", url: "craft://maps" },
      { label: "Market (drone delivery)", url: "craft://market" },
      { label: "Bank", url: "craft://bank" },
      { label: "TeleCraft ISP: data plans", url: "craft://isp" },
      { label: "Telecom Management (stats & weather)", url: "craft://noc" },
      { label: "Sites directory", url: "craft://sites" },
      ...(ctx.device === "pc" || ctx.device === "laptop" ? [{ label: "My site (publish)", url: "craft://my-site" }] : []),
      { label: "Telecom Wiki", url: "craft://wiki" },
      { label: "Achievements", url: "craft://achievements" },
      { label: `News: ${NEXT_UPDATE.title}`, url: "craft://next" },
      { label: "Suggest features & get help", url: "craft://feedback" },
    ],
  };
}

function feedbackPage() {
  return {
    title: "Suggest features & help",
    body: SUGGEST_TEXT,
    links: [{ label: NEXT_UPDATE.title, url: "craft://next" }, { label: "Back to Home", url: "craft://home" }],
  };
}

async function searchPrompt(player) {
  const res = await ask(player, new ModalFormData().title("Craftnet Search").textField("Search for", "fiber, 5G, repair..."));
  const q = String(res?.formValues?.[0] ?? "").trim();
  return q ? `craft://search/${encodeURIComponent(q.toLowerCase())}` : undefined;
}

function search(player, q) {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const hit = (text) => words.every((w) => text.toLowerCase().includes(w));
  const links = [];
  GUIDE_PAGES.forEach((p, i) => { if (hit(p.title + " " + p.text)) links.push({ label: `Wiki: ${p.title}`, url: `craft://wiki/${i}` }); });
  for (const [slug, s] of Object.entries(db.sites ?? {})) {
    if (hit(`${slug} ${s.title} ${(s.lines ?? []).join(" ")}`)) links.push({ label: `${s.title} (craft://${slug})`, url: `craft://${slug}` });
  }
  for (const [cat, items] of Object.entries(CATALOG)) {
    for (const it of items) if (hit(it.name)) links.push({ label: `Market: ${it.name} — ${fmtCr(it.price)}`, url: `craft://market/${cat}` });
  }
  return {
    title: `Search: ${q}`,
    body: links.length ? `${links.length} result(s) for "${q}".` : `No results for "${q}".`,
    links: [...links.slice(0, 20), { label: "New search", run: searchPrompt }],
  };
}

// ---------------------------------------------------------------------------
// Wiki
// ---------------------------------------------------------------------------

function wiki(arg) {
  if (arg !== "" && !Number.isNaN(Number(arg))) {
    const i = Number(arg);
    const p = GUIDE_PAGES[i];
    if (p) {
      const links = [];
      if (GUIDE_PAGES[i + 1]) links.push({ label: `Next: ${GUIDE_PAGES[i + 1].title}`, url: `craft://wiki/${i + 1}` });
      links.push({ label: "All articles", url: "craft://wiki" });
      return { title: `Wiki: ${p.title}`, body: p.text, links };
    }
  }
  return {
    title: "Telecom Wiki",
    body: "The free encyclopedia of the TeleCraft network. Wiki pages never use your data plan.",
    links: GUIDE_PAGES.map((p, i) => ({ label: p.title, url: `craft://wiki/${i}` })),
  };
}

// ---------------------------------------------------------------------------
// Mail
// ---------------------------------------------------------------------------

function mailbox(id) {
  db.mail ??= {};
  return (db.mail[id] ??= []);
}

function mail(player, arg) {
  const box = mailbox(player.id);
  if (arg.startsWith("read/")) {
    const i = Number(arg.slice(5));
    const m = box[i];
    if (!m) return mail(player, "");
    if (!m.read) { m.read = true; markDirty(); }
    return {
      title: m.subject || "(no subject)",
      body: `From: ${m.fromName}\nDay ${m.day}, ${m.time}\n\n${m.body}`,
      links: [
        { label: "Reply", run: (pl) => compose(pl, m.from, `Re: ${m.subject}`.slice(0, 40)) },
        { label: "Delete", run: async () => { box.splice(i, 1); markDirty(); return "craft://mail"; } },
        back("craft://mail"),
      ],
    };
  }
  const unread = box.filter((m) => !m.read).length;
  return {
    title: "CraftMail",
    body: `${player.name}@craftnet   •   ${box.length} message(s), ${unread} unread`,
    links: [
      { label: "Write mail", run: (pl) => compose(pl) },
      ...box.map((m, i) => ({ label: `${m.read ? "" : "* "}${m.fromName}: ${m.subject || "(no subject)"}`, url: `craft://mail/read/${i}` })),
    ],
  };
}

async function compose(player, toId, subject = "") {
  const people = knownPlayers(player.id);
  if (!people.length) {
    player.sendMessage("§e[CraftMail] There is nobody else on the network to write to yet.");
    return undefined;
  }
  const idx = Math.max(0, people.findIndex((p) => p.id === toId));
  const res = await ask(player, new ModalFormData().title("Write mail")
    .dropdown("To", people.map((p) => p.name), { defaultValueIndex: idx })
    .textField("Subject", "Hello!", { defaultValue: subject })
    .textField("Message", "Write your message here"));
  if (!res?.formValues) return undefined;
  const to = people[Number(res.formValues[0])];
  const subj = cleanText(String(res.formValues[1] ?? "")).slice(0, 40);
  const body = cleanText(String(res.formValues[2] ?? "")).slice(0, 400);
  if (!to || !body) return undefined;
  const box = mailbox(to.id);
  box.unshift({ from: player.id, fromName: player.name, subject: subj, body, day: dayNumber(), time: clockText(), read: false });
  if (box.length > 30) box.length = 30;
  markDirty();
  const pl = onlineById(to.id);
  if (pl) {
    pl.sendMessage(`§b[CraftMail] New mail from ${player.name}: §f${subj || "(no subject)"} §7— read it on Craftnet.`);
    try { pl.playSound("tc.sms", { volume: 0.7, pitch: 0.8 }); } catch {}
  }
  player.onScreenDisplay.setActionBar(`§aMail sent to ${to.name}.`);
  return "craft://mail";
}

// ---------------------------------------------------------------------------
// Market
// ---------------------------------------------------------------------------

const CAT_NAMES = { power: "Power", network: "Networking", devices: "Devices", towers: "Towers", computing: "Computing", supplies: "Supplies" };

function market(player, ctx, arg) {
  if (arg === "sell") return sellPage(player);
  if (CATALOG[arg]) {
    return {
      title: `Market: ${CAT_NAMES[arg]}`,
      body: `Balance: ${fmtCr(balance(player.id))}\nOrders are flown to you by drone.`,
      links: [
        ...CATALOG[arg].map((it) => ({
          label: `${it.name}${it.count > 1 ? ` x${it.count}` : ""} — ${fmtCr(it.price)}`,
          run: async (pl) => {
            if (!(await confirm(pl, "Buy?", `${it.name}${it.count > 1 ? ` x${it.count}` : ""} for ${fmtCr(it.price)}?\n\nBalance: ${fmtCr(balance(pl.id))}`, "Buy"))) return undefined;
            const r = buy(pl, it);
            pl.onScreenDisplay.setActionBar(r.ok ? "§aOrder placed! A drone is on its way." : `§c${r.reason}`);
            return undefined;
          },
        })),
        back("craft://market"),
      ],
    };
  }
  return {
    title: "Craftnet Market",
    body: `Balance: ${fmtCr(balance(player.id))}\nBuy parts and supplies (delivered by drone), or sell raw materials for ${ECONOMY.currency}.`,
    links: [
      ...Object.keys(CATALOG).map((c) => ({ label: `Shop: ${CAT_NAMES[c]}`, url: `craft://market/${c}` })),
      { label: "Sell materials", url: "craft://market/sell" },
    ],
  };
}

function sellPage(player) {
  const have = sellable(player);
  return {
    title: "Market: Sell",
    body: have.length
      ? `Sell everything of one kind from your inventory.\nBalance: ${fmtCr(balance(player.id))}`
      : `You have nothing the Market buys.\n\nIt buys: ${Object.keys(SELL_PRICES).map((k) => k.replace("minecraft:", "").replace(/_/g, " ")).join(", ")}.`,
    links: [
      ...have.map((h) => ({
        label: `${h.name} x${h.count} — ${fmtCr(h.count * h.price)}`,
        run: async (pl) => {
          const got = sellAll(pl, h.id);
          pl.onScreenDisplay.setActionBar(got > 0 ? `§aSold for ${fmtCr(got)}` : "§eNothing sold.");
          return undefined;
        },
      })),
      back("craft://market"),
    ],
  };
}

// ---------------------------------------------------------------------------
// Bank
// ---------------------------------------------------------------------------

function bank(player) {
  const a = account(player.id);
  const hist = a.hist.slice(0, 8).map((h) => `${h.d >= 0 ? "+" : ""}${Math.round(h.d)}  ${h.what}  (${h.t})`).join("\n");
  return {
    title: "Bank of TeleCraft",
    body: `Account: ${player.name}\nBalance: ${fmtCr(a.bal)}\n\nRecent:\n${hist || "No transactions yet."}\n\nTower and rack owners earn income every 5 minutes while their equipment is on air.`,
    links: [{ label: "Send Credits", run: sendCredits }],
  };
}

async function sendCredits(player) {
  const people = knownPlayers(player.id);
  if (!people.length) { player.sendMessage("§e[Bank] There is nobody else to send Credits to yet."); return undefined; }
  const res = await ask(player, new ModalFormData().title("Send Credits")
    .dropdown("To", people.map((p) => p.name))
    .textField("Amount", "50"));
  if (!res?.formValues) return undefined;
  const to = people[Number(res.formValues[0])];
  const amount = Math.floor(Number(res.formValues[1]));
  if (!to || !(amount > 0)) { player.onScreenDisplay.setActionBar("§cEnter an amount above 0."); return undefined; }
  const blocked = transferHooks.block(player.id);
  if (blocked) { player.sendMessage(`§c[Bank] ${blocked}`); return undefined; }
  if (!transfer(player.id, to.id, amount, player.name, to.name)) {
    player.onScreenDisplay.setActionBar("§cNot enough Credits.");
    return undefined;
  }
  player.onScreenDisplay.setActionBar(`§aSent ${fmtCr(amount)} to ${to.name}.`);
  onlineById(to.id)?.sendMessage(`§6[Bank] ${player.name} sent you ${fmtCr(amount)}.`);
  return undefined;
}

// ---------------------------------------------------------------------------
// ISP
// ---------------------------------------------------------------------------

function isp(player) {
  const plan = planOf(player.id);
  const a = account(player.id);
  return {
    title: "TeleCraft ISP",
    body: `Your plan: ${plan.name}\nUsed today: ${fmtMb(a.used)} of ${fmtMb(plan.mbPerDay)}\nLeft: ${fmtMb(dataLeft(player.id))}\n\nPlans are billed once per in-game day. A page uses 1.5 MB on fiber, 1 MB on DSL and 0.1 MB on a phone.`,
    links: PLANS.map((p) => ({
      label: `${p.id === plan.id ? "> " : ""}${p.name}: ${fmtMb(p.mbPerDay)}/day — ${p.price ? `${fmtCr(p.price)}/day` : "free"}`,
      run: async (pl) => {
        if (p.id === plan.id) return undefined;
        if (!(await confirm(pl, "Change plan?", `Switch to ${p.name} (${fmtMb(p.mbPerDay)} per day) for ${p.price ? `${fmtCr(p.price)} per day` : "free"}?${p.price ? "\n\nToday's price is charged now." : ""}`, "Switch"))) return undefined;
        const r = setPlan(pl.id, p.id);
        pl.onScreenDisplay.setActionBar(r.ok ? `§aYou are on the ${p.name} plan.` : `§c${r.reason}`);
        return undefined;
      },
    })),
  };
}

// ---------------------------------------------------------------------------
// Player sites
// ---------------------------------------------------------------------------

function directory() {
  const sites = Object.entries(db.sites ?? {}).sort((a, b) => (b[1].visits ?? 0) - (a[1].visits ?? 0));
  return {
    title: "Sites Directory",
    body: sites.length ? `${sites.length} site(s) hosted on the TeleCraft network.` : "Nobody has published a site yet. Be the first: open My site on a Desktop PC.",
    links: sites.map(([slug, s]) => ({ label: `${s.title} — craft://${slug}`, url: `craft://${slug}` })),
  };
}

function siteOf(playerId) {
  return Object.entries(db.sites ?? {}).find(([, s]) => s.owner === playerId);
}

/** Storage on a rack: sites it can hold (3 per drive) and sites it holds now. */
export function rackStorage(rackKey) {
  const n = rackKey ? db.nodes[rackKey] : undefined;
  const slots = (n?.storage ?? 0) * RACK.sitesPerDrive;
  const used = Object.values(db.sites ?? {}).filter((s) => s.host === rackKey).length;
  return { slots, used };
}

function mySite(player, ctx) {
  const mine = siteOf(player.id);
  const host = ctx.rack;
  const st = rackStorage(host);
  const space = host ? `\nHost rack storage: ${st.used} of ${st.slots} site(s) (${RACK.sitesPerDrive} per Storage Drive).` : "";
  return {
    title: "My Site",
    body: (mine
      ? `Your site: craft://${mine[0]}\nTitle: ${mine[1].title}\nVisits: ${mine[1].visits ?? 0}\n\nIt is hosted on the Server Rack that serves this computer. If that rack goes offline, your site goes down too.`
      : `Publish your own page on Craftnet!\n\nIt is hosted on the Server Rack that serves this computer${host ? "" : " (this computer has no rack right now)"}. The rack needs a Storage Drive.`) + space,
    links: [
      { label: mine ? "Edit my site" : "Create my site", run: (pl) => editSite(pl, ctx) },
      ...(mine ? [{ label: "View my site", url: `craft://${mine[0]}` }, { label: "Take my site down", run: async (pl) => {
        if (!(await confirm(pl, "Delete site?", `Delete craft://${mine[0]}?`, "Delete"))) return undefined;
        delete db.sites[mine[0]]; markDirty(); return "craft://my-site";
      } }] : []),
    ],
  };
}

const RESERVED = new Set(["next", "feedback", "home", "search", "wiki", "mail", "market", "bank", "isp", "sites", "my-site", "noc", "weather", "achievements", "chat", "maps"]);

async function editSite(player, ctx) {
  const mine = siteOf(player.id);
  const s = mine?.[1] ?? { title: `${player.name}'s page`, lines: [] };
  const form = new ModalFormData().title(mine ? "Edit site" : "Create site")
    .textField("Address (letters, numbers, -)", "my-shop", { defaultValue: mine?.[0] ?? player.name.toLowerCase().replace(/[^a-z0-9-]/g, "") })
    .textField("Title", "My Shop", { defaultValue: s.title });
  for (let i = 0; i < 5; i++) form.textField(`Paragraph ${i + 1}`, i === 0 ? "Welcome to my site!" : "", { defaultValue: s.lines?.[i] ?? "" });
  form.textField("Link to another site (optional)", "craft://market", { defaultValue: s.link ?? "" });
  const res = await ask(player, form);
  if (!res?.formValues) return undefined;
  const v = res.formValues.map((x) => String(x ?? ""));
  const slug = v[0].toLowerCase().replace(/[^a-z0-9-]/g, "").slice(0, 24);
  if (!slug || RESERVED.has(slug)) { player.onScreenDisplay.setActionBar("§cPick another address."); return undefined; }
  const taken = db.sites?.[slug];
  if (taken && taken.owner !== player.id) { player.onScreenDisplay.setActionBar("§cThat address is taken."); return undefined; }
  const host = ctx.rack ?? "";
  if (!host) { player.onScreenDisplay.setActionBar("§cThis computer has no Server Rack behind it to host the site."); return undefined; }
  if (!mine || mine[1].host !== host) {
    const st = rackStorage(host);
    if (st.used >= st.slots) {
      player.onScreenDisplay.setActionBar(st.slots ? "§cThe host rack's storage is full. Install another Storage Drive." : "§cThe host rack has no Storage Drive. Install one to host sites.");
      return undefined;
    }
  }
  db.sites ??= {};
  if (mine && mine[0] !== slug) delete db.sites[mine[0]];
  const link = v[7].trim();
  db.sites[slug] = {
    owner: player.id, ownerName: player.name,
    title: cleanText(v[1]).slice(0, 40) || slug,
    lines: v.slice(2, 7).map((x) => cleanText(x).slice(0, 200)).filter(Boolean),
    link: link ? link.toLowerCase() : "",
    host,
    updated: dayNumber(),
    visits: mine?.[1].visits ?? 0,
  };
  markDirty();
  award(player, "webmaster");
  player.onScreenDisplay.setActionBar(`§aPublished craft://${slug}`);
  return `craft://${slug}`;
}

function userSite(player, slug, s) {
  if (s.host && !live.rackOnline.get(s.host)) {
    return {
      title: "Server not responding",
      body: `craft://${slug} is hosted on a Server Rack that is offline right now.\n\nTry again later (or tell ${s.ownerName}).`,
      links: [{ label: "Sites directory", url: "craft://sites" }],
    };
  }
  if (s.owner !== player.id) { s.visits = (s.visits ?? 0) + 1; markDirty(); }
  const links = [];
  if (s.link) links.push({ label: `Link: ${s.link}`, url: s.link });
  links.push({ label: `Mail ${s.ownerName}`, run: (pl) => compose(pl, s.owner, `About ${s.title}`.slice(0, 40)) });
  return { title: s.title, body: `${(s.lines ?? []).join("\n\n")}\n\n— by ${s.ownerName}, updated day ${s.updated}`, links };
}

// ---------------------------------------------------------------------------
// Telecom Management (was the Network Operations Center + Weather)
// ---------------------------------------------------------------------------

const DIRS = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];

function bearing(from, to) {
  const ang = Math.atan2(to.x - from.x, -(to.z - from.z)); // 0 = north
  return DIRS[((Math.round(ang / (Math.PI / 4)) % 8) + 8) % 8];
}

/** Hook set by the tycoon module: enterprise lines for a player (avoids an import cycle). */
let enterpriseLines = (player) => /** @type {string[]} */ ([]);
export function setEnterpriseLines(fn) { enterpriseLines = fn; }

/** Telecom Management: network stats, the enterprise summary and the weather (merged). */
function noc(player) {
  const towers = Object.entries(db.nodes).filter(([, n]) => isTowerKind(n.k));
  let racks = 0, racksOn = 0;
  for (const [k, n] of Object.entries(db.nodes)) if (n.k === "server_rack") { racks++; if (live.rackOnline.get(k)) racksOn++; }
  const me = player.location;
  const rows = towers.map(([k, n]) => {
    const p = parseKey(k);
    const t = tierOf(n.k);
    const st = live.towerStatus.get(k);
    const status = n.outage ? "OUTAGE" : st?.online ? "ON AIR" : st ? "OFF AIR" : "unloaded";
    const where = p.dim === player.dimension.id ? `${Math.round(Math.hypot(p.x - me.x, p.z - me.z))}m ${bearing(me, p)}` : p.dim.replace("minecraft:", "");
    return { line: `${t.gen} ${t.name.replace("Tier ", "T")} @ ${p.x},${p.z} (${where}) ${status}, ${live.towerUsers.get(k) ?? 0} user(s)`, bad: status !== "ON AIR" };
  }).sort((a, b) => Number(b.bad) - Number(a.bad));
  const outages = towers.filter(([, n]) => n.outage).length;
  const unprotected = [];
  for (const [k, n] of towers) {
    if (protectedTower(k, n) === false) {
      const p = parseKey(k);
      unprotected.push(`${tierOf(n.k).gen} tower at ${p.x}, ${p.z}`);
    }
  }
  const wx = live.thunder ? "THUNDERSTORM WARNING: lightning can knock out towers, signal -1 bar."
    : live.raining ? "Rain: solar panels make less power, 4G/5G lose a bar, wind turbines spin faster." : "Clear skies.";
  const ent = enterpriseLines(player);
  return {
    title: "Telecom Management",
    body: [
      `${NETWORK_NAME} — day ${dayNumber()} ${clockText()}`,
      ...(ent.length ? ["", "== Your enterprise ==", ...ent] : []),
      "",
      "== Weather ==",
      wx,
      unprotected.length ? `No Lightning Rod within ${STORM.rodRadius} blocks: ${unprotected.slice(0, 6).join("; ")}${unprotected.length > 6 ? "..." : ""}` : "Every loaded tower has a Lightning Rod.",
      "",
      "== Network ==",
      `Towers on air: ${live.towers.length} / ${towers.length}   Outages: ${outages}`,
      `Server racks online: ${racksOn} / ${racks}   Call capacity: ${live.capacity}   Calls now: ${activeCalls()}`,
      `Wi-Fi routers on air: ${live.wifi.length}   Rack throughput: ${fmtKbps([...live.rackKbps.values()].reduce((a, b) => a + b, 0))}`,
      "",
      rows.length ? rows.map((r) => r.line).join("\n") : "No towers have been built yet.",
    ].join("\n"),
    links: [{ label: "Refresh", url: "" }],
  };
}

// ---------------------------------------------------------------------------
// Storm protection (used by Telecom Management)
// ---------------------------------------------------------------------------

function protectedTower(k, n) {
  const p = parseKey(k);
  const dim = dimension(p.dim);
  if (!dim) return undefined;
  const t = tierOf(n.k);
  const top = { x: p.x, y: p.y + t.segments + 1, z: p.z };
  if (!blockAt(dim, top)) return undefined;
  const r = STORM.rodRadius;
  for (let dy = -r; dy <= 2; dy++) for (let dx = -r; dx <= r; dx++) for (let dz = -r; dz <= r; dz++) {
    if (blockAt(dim, { x: top.x + dx, y: top.y + dy, z: top.z + dz })?.typeId === "minecraft:lightning_rod") return true;
  }
  return false;
}

// ---------------------------------------------------------------------------
// Achievements
// ---------------------------------------------------------------------------

function achievementsPage(player) {
  const got = earned(player);
  const n = ACHIEVEMENTS.filter((a) => got[a.id]).length;
  return {
    title: "Achievements",
    body: `${n} of ${ACHIEVEMENTS.length} unlocked\n\n` + ACHIEVEMENTS.map((a) => `${got[a.id] ? "[X]" : "[ ]"} ${a.name} — ${a.how}`).join("\n"),
    links: [],
  };
}

// ---------------------------------------------------------------------------
// Chat rooms
// ---------------------------------------------------------------------------

export const CHAT_ROOMS = { general: "General", trade: "Trade", help: "Help" };

function room(id) {
  db.chat ??= {};
  return (db.chat[id] ??= []);
}

function chat(player, arg) {
  const id = arg in CHAT_ROOMS ? arg : "";
  if (!id) {
    return {
      title: "Craftnet Chat",
      body: "Talk to everyone on the network. Players with a Flip Phone, Smartphone or Laptop see new posts as they arrive.",
      links: Object.entries(CHAT_ROOMS).map(([k, name]) => {
        const last = room(k)[room(k).length - 1];
        return { label: `#${k} — ${name}${last ? ` (last: ${last.name})` : ""}`, url: `craft://chat/${k}` };
      }),
    };
  }
  const msgs = room(id).slice(-15);
  return {
    title: `#${id}`,
    body: msgs.length ? msgs.map((m) => `[${m.time}] ${m.name}: ${m.text}`).join("\n") : "Nobody has said anything yet. Say hi!",
    links: [
      { label: "Post a message", run: (pl) => postChat(pl, id) },
      { label: "Refresh", url: "" },
      ...Object.keys(CHAT_ROOMS).filter((k) => k !== id).map((k) => ({ label: `Go to #${k}`, url: `craft://chat/${k}` })),
    ],
  };
}

const CHAT_DEVICES = new Set(["tc:flip_phone", "tc:smartphone", "tc:laptop"]);

function carriesChatDevice(pl) {
  try {
    const inv = pl.getComponent("minecraft:inventory")?.container;
    if (!inv) return false;
    for (let i = 0; i < inv.size; i++) if (CHAT_DEVICES.has(inv.getItem(i)?.typeId ?? "")) return true;
  } catch {}
  return false;
}

async function postChat(player, id) {
  const res = await ask(player, new ModalFormData().title(`Post in #${id}`).textField("Message", "Hello everyone!"));
  const text = cleanText(String(res?.formValues?.[0] ?? "")).slice(0, 160);
  if (!text) return undefined;
  const r = room(id);
  r.push({ id: player.id, name: player.name, text, day: dayNumber(), time: clockText() });
  if (r.length > 40) r.splice(0, r.length - 40);
  markDirty();
  for (const pl of world.getAllPlayers()) {
    if (pl.id === player.id || !carriesChatDevice(pl)) continue;
    try { pl.sendMessage(`§b[#${id}] §f${player.name}: §7${text}`); } catch {}
  }
  return undefined;
}

// ---------------------------------------------------------------------------
// Maps
// ---------------------------------------------------------------------------

function places(player) {
  return /** @type {{name:string,x:number,y:number,z:number,dim:string}[]} */ (getPlayerJSON(player, "places", []));
}

function where(player, p) {
  const me = player.location;
  return `${Math.round(Math.hypot(p.x - me.x, p.z - me.z))}m ${bearing(me, p)}`;
}

function maps(player, arg) {
  const me = player.location;
  const dimId = player.dimension.id;
  const near = (list, n = 5) => list.sort((a, b) => a.d - b.d).slice(0, n);
  const towers = near(live.towers.filter((t) => t.dim === dimId).map((t) => ({ d: Math.hypot(t.x - me.x, t.z - me.z), line: `${t.gen} tower — ${where(player, t)} (range ${t.range})` })));
  const wifi = near(live.wifi.filter((w) => w.dim === dimId).map((w) => ({ d: Math.hypot(w.x - me.x, w.z - me.z), line: `Wi-Fi (${w.type}) — ${where(player, w)}` })));
  const docks = near(Object.keys(db.nodes).filter((k) => db.nodes[k].k === "charging_dock").map(parseKey).filter((p) => p.dim === dimId)
    .map((p) => ({ d: Math.hypot(p.x - me.x, p.z - me.z), line: `Charging Dock — ${where(player, p)}${live.dockActive.get(posKey(p.dim, p)) ? "" : " (no power)"}` })));
  let techs = [];
  try {
    techs = near(player.dimension.getEntities({ type: "tc:technician", location: me, maxDistance: 512 })
      .map((e) => ({ d: Math.hypot(e.location.x - me.x, e.location.z - me.z), line: `Technician — ${where(player, e.location)}` })), 3);
  } catch {}
  const saved = places(player);
  const section = (title, rows) => `${title}:\n${rows.length ? rows.map((r) => "  " + r.line).join("\n") : "  none nearby"}`;
  return {
    title: "Craftnet Maps",
    body: [
      `You are at ${Math.floor(me.x)}, ${Math.floor(me.y)}, ${Math.floor(me.z)} (${dimId.replace("minecraft:", "")})`,
      "",
      section("Towers on air", towers),
      section("Wi-Fi", wifi),
      section("Charging Docks", docks),
      section("Technicians", techs),
      "",
      `Saved places:\n${saved.length ? saved.map((p) => `  ${p.name} — ${p.dim === dimId ? where(player, p) : p.dim.replace("minecraft:", "")} (${p.x}, ${p.y}, ${p.z})`).join("\n") : "  none yet"}`,
    ].join("\n"),
    links: [
      { label: "Save this place", run: savePlace },
      { label: "Refresh", url: "" },
      { label: "Missing a place or feature? Suggest it", url: "craft://feedback" },
      ...saved.map((p, i) => ({ label: `Forget "${p.name}"`, run: async (pl) => {
        const list = places(pl);
        list.splice(i, 1);
        setPlayerJSON(pl, "places", list);
        return undefined;
      } })),
    ],
  };
}

async function savePlace(player) {
  const res = await ask(player, new ModalFormData().title("Save this place").textField("Name", "Home base"));
  const name = cleanText(String(res?.formValues?.[0] ?? "")).slice(0, 24);
  if (!name) return undefined;
  const list = places(player);
  const l = player.location;
  list.push({ name, x: Math.floor(l.x), y: Math.floor(l.y), z: Math.floor(l.z), dim: player.dimension.id });
  if (list.length > 12) list.shift();
  setPlayerJSON(player, "places", list);
  player.onScreenDisplay.setActionBar(`§aSaved "${name}".`);
  return undefined;
}
