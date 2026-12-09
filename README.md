# Telecom Craft — 1.3.0 "AI Data Centers"

A Minecraft Bedrock add-on about building a real phone and internet network. You make power,
build server racks, run copper and fiber, raise towers from 2G up to 5G, call your friends on
a Brick Phone and browse Craftnet on a Desktop PC.

Targets **Minecraft Bedrock 1.26.60+** and uses only stable Script API modules
(`@minecraft/server` 2.11.0, `@minecraft/server-ui` 2.3.0). Players don't need any
experimental toggles.

Author: **HumanlyInfinite**

## What's new in 1.3.0 "AI Data Centers"

The final major update of Telecom Craft. Everything promised in game is now in.

| Area | Content |
| --- | --- |
| Improved models | Reworked, more detailed models across the add-on |
| Advanced Processor | Next-generation CPU with its own rack slots (2 per rack). Handles 10 calls (a Redstone Core CPU handles 4), 28 TE/t, 1.8 heat/s, gives AI services 4 compute. Counts as a CPU for booting a rack |
| DDR5 RAM | Next-generation memory with its own slots (4 per rack). Handles 5 calls (a RAM stick handles 2). Counts as RAM for booting a rack |
| AI GPU | AI accelerator with its own slots (2 per rack). 24 AI compute (a GPU gives 6), 45 TE/t, 3.5 heat/s, earns 8 cr every payout |
| Bigger data centers | A rack now holds 6 more parts. Several AI services share one data center's compute, so running more of them needs more racks. Enterprises can grow to 10,000 customers (was 5,000) |
| Claude | AI licence (5G, 14,000 cr + 900 cr/day): 12 AI GPUs, 12 Advanced Processors, 24 DDR5 and 10 Storage Drives in online racks. Customers buy the Claude Pro subscription (24 cr) |
| Grok | AI licence (5G, 18,000 cr + 1,200 cr/day): 16 AI GPUs, 16 Advanced Processors, 32 DDR5 and 12 Storage Drives. Customers buy SuperGrok (28 cr) |
| Shops | The new parts are in the Parts Shop and on the Craftnet Market (Advanced Processor 220 cr, DDR5 x2 160 cr, AI GPU 600 cr), and can be crafted |
| Next Update? | A page in the Telecom Craft Menu, the guide and on Craftnet (craft://next) about the future of the add-on. It replaces the countdown teaser |
| Guide and achievements | New "AI Data Centers" guide page. New achievements: Next-Gen Silicon and Frontier AI. The rack screen shows the new slots |

## What's new in 1.2.3

- **Parts Shop:** every Telecom Craft item can be bought from the Telecom Craft Menu (hotbar item, Brick/Flip Phone "My Enterprise", smartphone Telecom app), with or without an enterprise, and no Craftnet connection needed. Categories: Computing & cooling (racks, CPUs, RAM, GPUs, Storage Drives, PSUs, Network Cards, water cooling, Chiller, Air Conditioner, Desktop PC), Power (generators, solar, batteries, wind, hydro, Utility Poles, Transformers, breakers, cable, grid connection), Networking, Towers & upgrade kits, Phones, SIMs & devices, Manuals & tools, Supplies. Buy 1, 5 or 10 at a time; items go straight to your inventory. Also opened from the "My racks" screen and the Technician. The Craftnet Market (drone delivery) still works too.
- **Brick/Flip Phone UI:** the grey vanilla form (with "tckey:" buttons) no longer shows behind the phone. The check that hides it now compares the title's first characters, the same test the phone skins use.

## What's new in 1.2.2

- **Hotbar:** the Telecom Craft Menu is in the first hotbar slot and the Telecom Manual in the second. Players from older versions get theirs moved once (and a manual if they have none).
- **Bigger starter kit** when you found an enterprise, enough for your first customers: Tier I Mast, Server Rack, 2 Redstone Core CPUs, 4 RAM sticks, 2 Storage Drives, 2 Cooling Fans, a Chiller, a Modem, 3 Coal Generators with 64 coal and 4 Blocks of Coal, 128 Copper Line, 128 Power Cable, a Line Tester, a Charging Dock and a Lightning Rod.
- **Charging Dock:** charges every device you carry within 3 blocks at 2% a second (was 2 blocks, 1%), shows "Charging Brick Phone 47%" in the action bar and says when everything is full. A dock without power now says why (not wired, or the network is short on power). Using a phone on the dock still adds 25%. The Brick/Flip phone home screen shows the battery %.

## What's new in 1.2.1

- Brick/Flip Phone: phones, the Telecom Craft Menu, Craftnet and the smartphone apps can no longer lock up. If a screen ever closes without the game answering, using the device again opens it fresh (before, it did nothing until `/reload`).
- Brick/Flip Phone LCD: rows that aren't part of the screen (hidden key buttons, blank rows) stay hidden, and a click on one is ignored instead of breaking the phone.

## What's new in 1.2.0 "Power Up"

| Area | Content |
| --- | --- |
| Live sidebar | A scoreboard sidebar shows your customers (with the change over the last minute), Credits earned per minute, today's income and costs, bank balance, network load, towers on air, outage warnings and the last sale. With several owners online it becomes a small leaderboard. Sales play a chime. Turn it off with `TYCOON.sidebar` (or the admin menu) |
| Faster growth | Business ticks every 10 s instead of 30 s, towers bring bigger markets (20/45/90/180) and capacity (30/100/330/1100), customers join about four times faster and buy more often |
| Licence launch boost | The first time a licence is switched on (it now switches on straight after you buy it), a wave of customers signs up for that service at random moments over 60 seconds, each one buying its bundle (`TYCOON.licenceBoost`) |
| Fair outages | When the network is down or over capacity you keep earning for the rest of that day and chat warns you to fix it before the next day. From the next day customers start leaving, and only the share that doesn't fit leaves when you're overloaded. Back within capacity, they stop leaving |
| Gas Supplier | A new trader (red overalls, fuel can) visits you when you're near your own equipment: every 8 minutes, sooner when your generators run low. Coal from 12 cr for 32, Coal Generators from 30 cr, Grid Connections, "fill up my generators" for every generator within 32 blocks, and a fuel contract that tops up any generator under half while you play (`GAS_SUPPLIER`) |
| Electricity Grid from day one | Every player can buy a Grid Connection (Store 400 cr, Market, Gas Supplier) and pay per TE drawn, with or without an enterprise |
| Rack idle power | CPUs and GPUs draw and heat at 25% when nobody uses the rack, rising with users (phones, PCs, Wi-Fi) and with your enterprise's load and AI compute. The rack screen shows utilisation (`RACK.idleFloor`) |
| Admin menu | For players with the `tc_admin` tag only (an operator gives it: `/tag <name> add tc_admin`). Open with `/tc:admin`, `/scriptevent tc:admin` or the Admin button in the Telecom Craft Menu. Give or set Credits, add/remove/set customers, set the unlocked generation, finish setup, give every licence, re-run a launch boost, skip a day, set credit score, give/clear loans, miss an installment, trigger bankruptcy, spawn the Gas Supplier or Technician, strike or repair towers, and a **rules editor** for every tuning table (saved in the world, re-applied on load, reset per table) |
| Ownership & bankruptcy | Every machine remembers who placed it. A 10-second check keeps towers registered with their owner (fixes "no tower online" after an Upgrade Kit). After bankruptcy, the bankrupt player's machines turn to stone when anyone comes within 64 blocks |
| Cable icons | Power Cable, Ethernet, Copper Line, Coax and Fiber show as flat pixel icons in the inventory |
| UI | The vanilla form no longer shows behind the smartphone skin. Coloured menu titles, row subtitles on the dashboard, "Earning now" line. The Brick/Flip phone menu says "My Enterprise" |
| Next update | The AI Data Centers teaser (13 December) is now labelled 1.3 |

## What's new in 1.1.2

The pack names in the game's pack list now show the version ("Telecom Craft [BP] 1.1.2 Tycoon"), so it is easy to see which copy a world uses.

## What's new in 1.1.1

| Area | Content |
| --- | --- |
| AI services | **ChatGPT** licence (5G, 8000 cr + 600 cr/day). It needs 16 GPUs, 16 CPUs, 32 RAM sticks and 8 Storage Drives in *online* racks (at least 8 fully built racks). Each user needs GPU/CPU compute; when compute runs short, users leave fast. While it runs, all the owner's online racks run up to 60% hotter and draw up to 50% more power. **Claude** and **Grok** are listed as coming soon |
| Next update teaser | "Coming 13 December: AI Data Centers" (now 1.3) (Advanced Processors, DDR5 RAM, AI GPUs, Claude and Grok) in the menu, licences, Craftnet home, the guide and the join message. Text in `NEXT_UPDATE` (`config.js`) |
| TeleCraft Bank | **Credit score** (300-850, starts at 600): +2 for a day with all bills paid, +1/+2/+3 for profitable days (bigger profit, more points), +20 for a loan repaid on time; -15 per unpaid bill (max -40/day), -40 per missed installment. **Loans**: limit by score tier (600 to 12,000 cr) and by yesterday's income (300 + 6x), flat interest 8-25% plus 0/3/6% for 3/5/7-day terms, daily installments, 10% late fee. One loan at a time, at most one per day, and no Credit transfers while a loan is open |
| Bankruptcy | 3 missed installments (or declaring it yourself) closes the enterprise for good: the bank seizes every block the player owns (towers come down whole, no drops), all their Credits and the Telecom Craft equipment they carry (phones, SIM, laptop, headphones, menu and manual are kept). Credit score drops to 350. They can found a new enterprise the next in-game day, starting from scratch with no startup capital. Closed companies are listed under Enterprises |
| Suggest features | "Suggest features & help" (Discord via the CurseForge page, or email) in the Telecom Craft Menu, Brick/Flip phone home, smartphone Settings, Craftnet home and Maps (`craft://feedback`), the guide, the Technician and the join message |
| Achievements | AI Pioneer, In the Red, Debt Free, Rock Bottom, Phoenix |

## What's new in 1.1.0 "Tycoon"

| Area | Content |
| --- | --- |
| Enterprise (tycoon) | **Telecom Craft Menu** item (first hotbar slot, the Telecom Manual in the second). Name a company (saved in the world's enterprise list), get a starter kit, follow a 7-step setup checklist, and earn a Brick Phone and starting credits. Customers ("vbots") join where your towers have signal and capacity, buy talk and data bundles and use licensed services (Chat, Music, Store, Games, Video, Cloud). Recurring sales show in the action bar. Daily licence fees and tower upkeep. Turning a service off makes half its users leave and the rest spend less. Heavy services overload old generations. Build 3 towers of a generation to unlock the next, then use **Upgrade Kits** (3G/4G/5G) on a tower base. Promotions (flyers, billboard, TV) give a short boost for a fee. **Electricity Grid connection** (from 1.2.0 open to everyone from the start). A leaderboard and a daily report. Only runs while the owner is online. All numbers are in `TYCOON`/`SERVICES`/`PROMOTIONS` in `config.js` |
| Smartphone | New phone OS (imported from HumanlyInfinite's *Actual Mobile Phone*): home screens with wallpapers, lock screen, Camera, Gallery, Notes, Calculator, Clock (timers, alarms), Flashlight, Notifications, Themes, games. Calls, texts and contacts use the Telecom Craft network. Bank and Market open Craftnet, Play Store became **Browser**, and a new **Telecom** app runs your enterprise. **Online apps** (Maps, Music, News, Bank, Market, Browser, TicTac, Telecom) need Wi-Fi or 3G+ data and use plan data. When the speed is below what an app needs, it loads slowly, can fail to open and can crash at random (`SMART_APPS` in `config.js`). The add-on's cheat features (free emeralds, items, potions, gamemode, weather, instant charging) were removed |
| Headphones | Basic / Studio / Pro headphones (150 / 650 / 2200 cr on the Market, or craft them). They cut machine noise for the wearer only (60% / 30% / silent) |
| Racks | The rack menu shows used/max slots per part, with install-from-inventory and remove |
| UI | Icons on the PC toolbar, links, Brick/Flip phone menus and the Telecom Craft Menu. Weather was merged into **Telecom Management** (craft://noc) |
| Fixes | Air Conditioner recipe (snow block), Desktop PC lamp bones, Brick Phone skin binding |

## What's in 1.0.1

| Area | Content |
| --- | --- |
| Power | Coal Generator, Solar Panel (+25% in hot biomes), Battery Bank, Power Cable. **Wind Turbine** (raises itself, spinning rotor, more output when it is higher, stronger in rain and thunder), **Hydro Turbine** (runs on flowing or falling water next to it) |
| Power grid | **Utility Poles** (raise themselves, wires drawn between pole tops up to 24 blocks apart), **Transformer** (links a local network to the nearest pole; networks on the same pole line share power with 5% line loss), **Breaker** (use it to open or close it, and it trips when a network with a source can't meet demand) |
| Towers | Tier I Mast (2G, 48 blocks), Tier II Relay (3G, 80), Tier III Prism (4G, 112, fiber only), Tier IV Spire (5G, 128, fiber only). Each tower raises itself, and its antenna lights up when it is on air. Bandwidth is shared between everyone on a tower, rain fades 4G/5G by one bar, jungles cost one bar, and calls hand off between towers |
| Wired | Copper Telephone Line + Modem (2G/3G backhaul, DSL for PCs). Fiber Optic Cable + OLT + ONT (any tier, 1 Gbps). **Coax Cable** (modem to router, 100 Mbps cable internet), **Ethernet Cable**, **Router** (4 ports), **Network Switch** (8 ports, chains), **Repeater** (resets the copper/fiber/coax run length), **Wi-Fi Router** (24-block hotspot). Line Tester |
| Computing | Server Rack (CPU, RAM, fans) with **GPUs** (extra Credits, extra heat), **Storage Drives** (needed to host Craftnet sites), **PSUs** (power budget, 10% saving each), **Network Cards** (+500 Mbps throughput) and a **Water Cooling Kit** (needs water within 2 blocks). Heat spreads between touching racks. Biome climate changes cooling. Chiller and **Air Conditioner** |
| Devices | **Brick Phone** (LCD + keypad UI), **Flip Phone** (silver flip skin, 3G, adds Maps and Chat), **Smartphone** (its own touch-screen UI: Phone, Messages, Contacts, Browser, Maps, Chat, Mail, Market, Settings, Guide; 5G and Wi-Fi), **SIM Card** (activates a Flip or Smartphone line), **Laptop** (Craftnet over Wi-Fi, on battery), **Charging Dock** (charges the device in your hand nearby) |
| Desktop PC | Beige CRT computer with a retro "Craftnet Navigator" browser skin. Connects via ONT, Ethernet to a router or switch, coax or DSL, and shows its speed |
| Craftnet | Home and search, CraftMail, Market (drone delivery), Bank, TeleCraft ISP data plans, player-hosted sites (hosted on your rack's Storage Drives), **Chat** (general / trade / help rooms), **Maps** (towers, Wi-Fi, docks, technicians and saved places), Network Operations Center, Weather, Wiki, Achievements. Pages load at the speed of your link |
| World | Thunderstorms can knock towers off air: a Lightning Rod within 6 blocks protects them, and a Repair Kit fixes them. |
| Content | TeleCraft Technician NPC, 22 achievements, Telecom Manual with a Tutorial chapter and 19 guide pages |
| Economy | Credits: sell ores on the Market. Tower and rack owners earn income every 5 minutes, and GPUs add more. |
| Feedback | Status lamp on every machine (red / yellow / green) and sounds for machines, turbines, air conditioners, drones and PCs |

## Install / update

1. Run `python3 tools/package.py`, or grab the built `.mcaddon`.
2. Open `dist/TelecomCraft_<version>.mcaddon`. It keeps the same pack UUIDs with a higher
   version, so Minecraft replaces the Alpha in place and worlds keep their networks.
3. Turn on both packs for the world.

Test helpers (cheats on): `/scriptevent tc:kit` gives one of everything, and
`/scriptevent tc:credits` adds 1000 Credits.

## Build a network

1. Place a **Server Rack** and use a CPU, a RAM stick and a fan on it. Power it with **Power Cable**.
2. **2G/3G:** put a **Modem** against the rack and run **Copper Line** to a **Tier I Mast** or **Tier II Relay**.
3. **Fiber:** put an **OLT** against the rack. Run **Fiber Optic Cable** to a **Tier III Prism** or
   **Tier IV Spire**, and to **ONTs** for homes.
4. **Internet:** place a **Desktop PC** next to an ONT (fiber) or on copper to a modem (DSL),
   power it, and use it.
5. **Home network:** put a **Router** next to an ONT or modem (or coax to a modem). Run
   **Ethernet** to PCs or a **Network Switch**, and to a **Wi-Fi Router** for Smartphones and Laptops.
6. **Grid:** raise **Utility Poles**, put a **Transformer** within 3 blocks of a pole on each
   network, and add **Breakers** to cut sections off.
7. **Mobile:** use a **SIM Card** to activate a Flip Phone or Smartphone line.
8. Put a **Lightning Rod** near every antenna.

Use the **Line Tester** on any Telecom Craft block to see what is missing.

### Status lights

| Lamp | Meaning |
| --- | --- |
| Red | Not wired to what it needs (power source, rack, data line), out of fuel, overheated or struck by lightning |
| Yellow | Connected but low voltage, running hot, not fully set up, or the far end is offline |
| Green | Everything connected and working |

## Repository layout

```
packs/TelecomCraft_BP/      behavior pack (blocks, items, entities, recipes, scripts)
packs/TelecomCraft_RP/      resource pack (models, textures, UI, entities, sounds)
tools/build_assets.py       generates models, textures, icons, UI art, sounds and block/item/recipe JSON
tools/assets_release.py     1.0 models (towers, fiber, chiller, PC), entities and the PC browser UI
tools/assets_beta.py        1.0.1 models (home network, turbines, poles, devices), Flip frame, Smartphone UI, wire particle
tools/assets_tycoon.py      1.1 headphones, menu, upgrade kits, grid connection, worn models, UI icons
tools/import_amp.py         imports the phone OS UI/textures/sounds from tools/vendor/amp and merges server_form.json
tools/pixlib.py             pixel-art + Bedrock geometry helpers (handles Bedrock's mirrored X axis)
tools/preview.py            renders models to PNG, for checking them without the game
tools/package.py            rebuilds, validates JSON and UI rules, writes dist/*.mcaddon
```

Scripts:

```
scripts/main.js             events, startup, the once-a-second loop
scripts/config.js           every tuning number: tower tiers, cooling, storms, economy, data plans
scripts/achievements.js     achievements + tutorial goals
scripts/net/                registry, cables, line walking, the network solve, machine UIs
scripts/phone/              devices & batteries, signal & bandwidth, Brick/Flip OS, Smartphone OS, calls, texts
scripts/craftnet/           browser, sites, economy, market, delivery drones
scripts/world/technician.js the TeleCraft Technician NPC
scripts/world/headphones.js per-player machine sound volume (headphones)
scripts/tycoon/             enterprise simulation (enterprise.js), bank/loans/bankruptcy (finance.js) and the Telecom Craft Menu screens (menu.js)
scripts/amp/                smartphone OS (core/, apps/) and the Telecom Craft bridge (tc/bridge.js: network, battery, online-app gate)
scripts/lib/icons.js        button icon lookup
scripts/guide.js            shared guide pages (Manual, phone Guide, Craftnet Wiki)
```

## Developing

```
cd tools && npm install && npm run check   # type-checks scripts against the stable API typings
python3 tools/build_assets.py              # regenerate assets after editing the generators
python3 tools/package.py                   # build the .mcaddon
```

## Known limitations

- The Brick Phone and PC skins replace the game's `server_form` long form. Forms whose title
  starts with `TCB:`, `TCK:`, `TCP:` or `TCS:` get a Telecom Craft skin, and every other form keeps the
  normal look. Another add-on that also replaces the long form will conflict.
- The smartphone OS also overrides `hud_screen.json` (minimap, camera HUD) and adds its own branches
  (`AMP_` and `phoneScreen` titles) to `server_form.json`. Other add-ons that override either file
  will conflict.
- The enterprise only simulates while its owner is online, by design (no offline income).
- Calls are text-based, because Bedrock has no voice API.
- Smartphone and Laptop "touch screens" are styled forms: Bedrock forms are the only stable UI.
- The live sidebar uses the world's scoreboard sidebar slot (objective `tc_hud`). A map or another
  add-on that shows its own sidebar will take turns with it; turn ours off with `TYCOON.sidebar`.
- `/tc:admin` is a custom slash command. If a game version refuses to register it, use
  `/scriptevent tc:admin` (needs cheats) or the Admin button in the Telecom Craft Menu.
- Some rules edited in the admin menu are read once when the world loads (for example tables
  copied into other lists); reload the world if a change doesn't seem to apply.
- Feedback contacts live in `scripts/config.js`.
