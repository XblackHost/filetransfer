# Telecom Craft — Release 1.0 "Connected World"

A Minecraft Bedrock add-on about building a real phone and internet network. You make power,
build server racks, run copper and fiber, raise towers from 2G up to 5G, call your friends on
a Brick Phone and browse Craftnet on a Desktop PC.

Targets **Minecraft Bedrock 1.26.60+** and uses only stable Script API modules
(`@minecraft/server` 2.11.0, `@minecraft/server-ui` 2.3.0). Players don't need any
experimental toggles.

Author: **HumanlyInfinite**

## What's in 1.0

| Area | Content |
| --- | --- |
| Power | Coal Generator, Solar Panel, Battery Bank, Power Cable |
| Towers | Tier I Mast (2G, 48 blocks), Tier II Relay (3G, 80), Tier III Prism (4G, 112, fiber only), Tier IV Spire (5G, 128, fiber only). Each tower raises itself, and its antenna lights up when it is on air. |
| Wired | Copper Telephone Line + Modem (2G/3G backhaul, DSL for PCs). Fiber Optic Cable + OLT + ONT (any tier, 1 Gbps for PCs). Line Tester |
| Computing | Server Rack (CPU, RAM, fans, heat), Chiller for data centers (stronger next to water) |
| Phone | Brick Phone with its own LCD + keypad UI: calls, texts, contacts, call log, ringtones, and Craftnet WAP on 3G+. Calls are clearer on 3G, and perfect on 4G/5G. |
| Desktop PC | Beige CRT computer with a retro "Craftnet Navigator" browser skin. Screen and lamp show its status. |
| Craftnet | Home and search, CraftMail, Market (drone delivery), Bank (Credits, transfers), TeleCraft ISP data plans with daily caps, player-hosted sites (hosted on your rack), Network Operations Center, Weather, Wiki, Achievements |
| World | Thunderstorms can knock towers off air: a Lightning Rod within 6 blocks protects them, and a Repair Kit fixes them. Storms also cost signal. |
| Content | TeleCraft Technician NPC (visits each new tower: tips, check-ups, parts), 16 achievements, a Tutorial chapter in the Telecom Manual that tracks your progress |
| Economy | Credits: sell ores on the Market. Tower and rack owners earn income every 5 minutes. |
| Feedback | Status lamp on every machine (red / yellow / green), sounds for generators, racks, chillers, towers, drones and PCs |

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
5. Put a **Lightning Rod** near every antenna.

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
scripts/phone/              phone numbers & battery, signal, Brick Phone OS, calls, texts
scripts/craftnet/           browser, sites, economy, market, delivery drones
scripts/world/technician.js the TeleCraft Technician NPC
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
  starts with `TCB:`, `TCK:` or `TCP:` get a Telecom Craft skin, and every other form keeps the
  normal look. Another add-on that also replaces the long form will conflict.
- Calls are text-based, because Bedrock has no voice API.
- Feedback contacts live in `scripts/config.js`.
