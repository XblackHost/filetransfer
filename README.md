# Telecom Craft — Alpha 0.1.1 "First Signal"

A Minecraft Bedrock add-on about building a real phone network: make power, build a server
rack, run copper telephone line to a mast, and call your friends on a Brick Phone.

Targets **Minecraft Bedrock 1.26.60+** and uses only stable Script API modules
(`@minecraft/server` 2.11.0, `@minecraft/server-ui` 2.3.0). Players don't need any
experimental toggles.

Author: **HumanlyInfinite**

## What's in the Alpha

| Area | Content |
| --- | --- |
| Power | Coal Generator (40 TE/t, burns only when needed), Solar Panel (up to 15 TE/t, sky + time of day + rain), Battery Bank (50k TE, 5-step charge meter), Power Cable |
| Wiring | Copper Telephone Line (up to 64 blocks), Modem, Line Tester |
| Computing | Server Rack with Redstone Core CPUs, RAM sticks and Cooling Fans; heat simulation (throttle at 80%, shutdown at 100%) |
| Tower | Tier I Mast (2G): raises itself (base + 3 lattice sections + antenna), 48-block range, red aviation light when on air |
| Phone | Brick Phone with its own retro LCD + keypad UI: calls, texts (160 chars, held until the other phone has signal), contacts, call log, ringtones, signal bars, battery |
| Guide | Telecom Manual item + Guide app on the phone, with feedback links |
| Feedback | Status lamp on every machine (red / yellow / green), running machines are audible (generator chug, rack hum, mast ping/fault buzz), generator smoke, solid cables |

## Install

1. Run `python3 tools/package.py` (or grab the built `.mcaddon`).
2. Open `dist/TelecomCraft_Alpha_<version>.mcaddon` — Minecraft imports both packs.
3. Turn on both packs for the world.

For a quick test, run `/scriptevent tc:kit` to get one of everything.

## Build a working network

1. Place a **Server Rack** and use 1 CPU, 1 RAM stick and 1 fan on it.
2. Put a **Modem** touching the rack.
3. Place a **Coal Generator** (add coal) or **Solar Panels**, and join them to the rack with **Power Cable**.
4. Place a **Tier I Mast** with 4 clear blocks above it, and power it with Power Cable.
5. Run **Copper Telephone Line** from the modem to the mast base.
6. When the mast's red light comes on, Brick Phones within 48 blocks have signal.

Use the **Line Tester** on any Telecom Craft block to see what is missing.

### Status lights

| Lamp | Meaning |
| --- | --- |
| Red | Not wired to what it needs (no power source, no rack, no copper line), out of fuel, or overheated |
| Yellow | Connected but low voltage, running hot, or not fully set up |
| Green | Everything connected and working |

## Repository layout

```
packs/TelecomCraft_BP/   behavior pack (blocks, items, recipes, scripts)
packs/TelecomCraft_RP/   resource pack (models, textures, UI, sounds)
tools/build_assets.py    generates every model, texture, icon, UI image, sound and block/item/recipe JSON
tools/pixlib.py          pixel-art + Bedrock geometry helpers used by build_assets.py
tools/preview.py         renders models to PNG (for checking models without the game)
tools/package.py         rebuilds assets, validates JSON, writes dist/*.mcaddon
```

Scripts:

```
scripts/main.js           events, startup, the once-a-second loop
scripts/config.js         every tuning number + feedback links
scripts/net/              registry, cable connections, power/rack/mast simulation, machine UIs
scripts/phone/            phone numbers & battery, signal, Brick Phone OS, calls, texts
scripts/guide.js          shared guide pages + Telecom Manual
```

## Developing

```
cd tools && npm install && npm run check   # type-checks scripts against the stable API typings
python3 tools/build_assets.py              # regenerate models/textures/sounds after editing the generator
python3 tools/package.py                   # build the .mcaddon
```

## Known limitations

- The Brick Phone UI replaces the game's `server_form` long form. Forms whose title starts
  with `TCB:` or `TCK:` get the phone skin, and every other form keeps the normal look. Another
  add-on that also replaces the long form (for example, a different phone add-on) will conflict.
  The pack higher in the list wins.
- Feedback contact details (Discord and email) live in `scripts/config.js`.
- Calls are text-based: Bedrock has no voice API, so what you say travels as text and gets
  garbled on weak 2G signal.
