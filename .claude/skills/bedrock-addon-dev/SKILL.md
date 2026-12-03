---
name: bedrock-addon-dev
description: Plan, build, verify and ship Minecraft Bedrock add-ons (behavior pack + resource pack) with the stable Script API. Use this skill whenever the user mentions Minecraft Bedrock, an addon/mcaddon/mcpack, custom blocks, items, entities, attachables, Script API (@minecraft/server, @minecraft/server-ui), JSON UI or form skinning, block/item/recipe JSON, CurseForge release phases (alpha/beta/release), or wants a game mod designed, phased and built end to end, even if they never say "Bedrock" explicitly.
---

# Bedrock add-on development

A playbook for taking a Bedrock add-on from a rough idea to an installable `.mcaddon`. It covers the working style that gave good results and the technical facts that were verified along the way.

## Working style

These habits matter because add-on work is expensive to get wrong: you usually cannot launch the game, so confidence has to come from checks you can run.

1. **Check feasibility before building.** Look up what the stable API can and cannot do, state it in one short paragraph, and then start. If something needs an experimental toggle, say so, and design around it or defer it to a later phase.
2. **Once feasibility is confirmed, build without asking at every step.** Make reasonable decisions, record them in the final summary, and only stop to ask when a choice is truly the user's (names, outward-facing links, anything destructive).
3. **Plan before code when the user gives a concept.** Produce a short plan, then split features into release phases (see "Phasing"). Use your own creativity to fill gaps in a rough concept.
4. **Treat reference material as reference.** If the user supplies an existing add-on, study how it works (structure, UI technique, API usage), then design something new. Do not copy its look or layout into a different product unless asked, and strip features the new product does not need.
5. **Hold a high quality bar for visuals.** Custom models, textures, icons, UI art and sounds should look intentional. Generate them procedurally (see "Asset pipeline"), render previews, look at them, and fix what is ugly before moving on.
6. **Verify with what you can run, and be honest about what you cannot.** Type-check scripts, parse all JSON, render models, build the package. Never claim in-game behavior is tested when it was not. List the untested assumptions in the final message.
7. **Keep the final report short and concrete:** what exists, what was verified, what was not, what the user must do (links, secrets, renames), and any conflict risks.
8. **Credit the author in every add-on.** The author name is **HumanlyInfinite**. Put it in both manifests (`metadata.authors: ["HumanlyInfinite"]`) and add a short author comment at the top of every code file (scripts, generator tools, build scripts), for example `// Author: HumanlyInfinite`. For Python tools use `# Author: HumanlyInfinite`. JSON UI and other JSON files can't hold comments, so the manifests carry the credit there. Also name the author in the README. Do this from the first file onward so it isn't forgotten.
9. **Git etiquette:** work on the branch the session names, commit with the required attribution lines, push, and do not open a pull request unless asked. Never put personal details (names, emails) into files, commits or external requests unless the user asks.

## Feasibility check (do this first)

- Find current stable module versions from the registry rather than memory: `npm view @minecraft/server dist-tags --json` (the `latest` tag is stable; `beta` and `rc` tags are preview) and `npm view @minecraft/server time --json` for release dates. Do the same for `@minecraft/server-ui`.
- Install the pinned typings in a scratch folder and grep `index.d.ts` for each API you plan to use. If the symbol is not in the stable typings, it is not available without experiments.
- The minimum engine version in manifests should match the game release the stable modules shipped with.
- Known stable-API gaps worth designing around: no voice or audio capture, no custom HUD elements from script (use forms, action bar, titles, or JSON UI), no direct per-block free-form storage (use block states, dynamic properties, or your own registry), no live weather query (listen to `weatherChange` and keep your own flag).

## Pack layout and manifests

```
packs/<Name>_BP/  manifest.json  blocks/  items/  recipes/  loot_tables/  scripts/  texts/
packs/<Name>_RP/  manifest.json  models/{blocks,entity}/  textures/  attachables/  animations/
                  render_controllers/  ui/  sounds/  texts/  blocks.json
```

- Behavior pack manifest: a `data` module and a `script` module (`language: javascript`, `entry: scripts/main.js`); dependencies on the resource pack UUID plus `module_name`/`version` for each script module. Resource pack manifest: a `resources` module and a dependency on the behavior pack.
- Always set `"metadata": {"authors": ["HumanlyInfinite"], "product_type": "addon"}` in both manifests.
- Generate fresh UUIDs for each pack header and module; never reuse a reference pack's UUIDs.
- `.mcaddon` is just a zip containing both pack folders at its top level. Build it with a script so it can be reproduced.

## Script API patterns that worked

- Register block custom components inside `system.beforeEvents.startup` via `blockComponentRegistry.registerCustomComponent("ns:name", { onPlace, onBreak, onPlayerInteract, ... })`. Reference them in block JSON as `"ns:name": { ...params }`; params arrive as the second callback argument (`.params`). Defer world edits with `system.run`.
- Use `world.afterEvents.worldLoad` to load saved data (the old `worldInitialize` is gone in 2.x).
- Items: `world.afterEvents.itemUse` for right-click; `world.beforeEvents.playerInteractWithBlock` (check `isFirstEvent`, set `cancel` to override block behavior, then `system.run` for anything that mutates) when an item should act on a block.
- Persistence: dynamic properties on `world` and `player`. Strings have a size limit, so store one JSON document split into chunks (about 30k characters each) with a count key, load once, mark dirty on change, and save on an interval. Per-player data goes on the player.
- Simulation: solve networks once per second (`system.runInterval(fn, 20)`), not per tick, and rebuild graphs only from what is registered plus a bounded flood fill. Skip nodes whose chunk is unloaded (`dimension.getBlock` returns `undefined` or throws) and keep their saved state.
- Wrap every `getBlock`, `getComponent`, `playSound` and `setPermutation` in a safe helper: chunks unload, players leave, and entities become invalid mid-tick.
- Block states: declare them in the block `description.states`, switch visuals with `permutations` and `material_instances`, and use `minecraft:geometry` with `bone_visibility` driven by `q.block_state(...)` for connectable parts such as cables. Rotate machines with the `minecraft:placement_direction` trait plus `minecraft:transformation` permutations.
- Make tiered content data-driven: one table in `config.js` (tier, range, load, segments, backhaul types), block ids derived from it (`<stem>_base/_segment/_antenna`), and a single generic build, cascade, solve and status path. Adding a tier is then a table row plus models, with no new code paths.
- Graph walks for data lines (copper, fiber): one bounded BFS helper that takes the cable id, the target node kinds and the maximum run, and returns the endpoints and the run length. Reuse it for towers, PCs, ONTs and the Line Tester.
- Entities moved purely by script (delivery drones): `physics` without gravity or collision, a damage sensor that blocks damage, `is_summonable`, teleport every tick toward the target, and a client-synced bool entity property to toggle a bone (`part_visibility` with `q.property(...)`). Remove leftover ones on world load and hand the items over directly if anything fails.
- NPCs that open a script UI: add `minecraft:interact` with `interact_text` and an empty event, then handle `world.afterEvents.playerInteractWithEntity` and show forms from `system.run`.
- Multi-block structures: have one base block validate and build the rest, and cascade removal when any piece breaks (guard with a re-entrancy flag so your own `setType` calls do not recurse).
- Forms: `ActionFormData` and `ModalFormData`. When a form returns `canceled` with `FormCancelationReason.UserBusy`, wait a few ticks and retry. Avoid exotic Unicode in form text.

## JSON UI form skinning (custom screens from script forms)

To give a script form a custom look, override `server_form.json` and branch on the form title, since the title is the only channel from script to UI.

- Put a recognizable prefix in the title (for example `TCB:` or `TCK:`), then in the `long_form` control bind `#title_text` and set `#visible` with a string-comparison expression such as `(('%.4s' * #title_text) = 'TCB:')`. Hide the vanilla form when the prefix matches and show your own panel instead.
- Pass small values (signal bars, battery level, screen title) in the title after the prefix and decode them with `-` string subtraction and `%.Ns` truncation in bindings. It is clumsy but reliable.
- Buttons come through the `form_buttons` collection by `collection_index`. Reserve the first indexes for fixed hardware-style keys (back/call) and use the rest for list rows or keypad digits. Hide rows with a marker prefix in the button text (for example `##`) and compare with string subtraction.
- Body text arrives as `#form_text`. Use a scrolling panel for long content.
- Register every UI file in `ui/_ui_defs.json`.
- Several skins can share the one override: add one branch per title prefix (`TCB:`/`TCK:` phone, `TCP:` PC browser), and hide the vanilla branch only when none of the prefixes match.
- Fixed bars (toolbar, address bar, status bar) work best as fixed-index buttons whose text carries a marker (`tcnav:`, `tcurl:`, `tcsts:`). Labels show `(#form_button_text - 'marker')`, and the factory rows hide anything with a marker. The address bar is a real button, and clicking it opens a `ModalFormData` text field.
- One skin can show device variants: add a character to the title payload (for example `TCB:s3b4f|...` where `f` = flip phone, `b` = brick) and toggle a second frame image with `('%.1s' * (#title_text - '%.8s' * #title_text)) = 'f'`. Re-render the frame art from the same generator with a different palette instead of recolouring pixels, which washes out labels.
- A third skin (`TCS:` smartphone) can reuse the PC's fixed-index button scheme (0 back, 1 home, 2 status, rows from 3) with its own frame, so phone and PC behave alike for script code.
- This replaces a shared vanilla screen, so it conflicts with any other add-on that overrides the same file. Say so in the README.

### JSON UI pitfalls that cost real debugging time

- **Never put `#` inside a string literal in a binding expression** (for example a `'##'` marker): `#` starts a variable name, the expression fails silently, and rules like "hide this row" simply never run. Use plain letters for markers (`'tckey:'`).
- **`collection_name` and `collection_index` are only valid on `stack_panel` (or `grid`) controls, and `collection_index` only on the direct children of one.** Putting `collection_name` on a plain `panel` makes the engine log "Unknown property [collection_name]/[collection_index]" and the buttons are never wired up (clicks do nothing). For fixed positions, use a horizontal `stack_panel` per row with fixed-size spacer panels between the buttons, and stack the rows in a vertical `stack_panel`.
- Read the content log after every UI change. Its "Unknown property" lines point at the exact control that is broken.
- **Images keep their texture's aspect ratio by default.** A 4x4 solid-colour texture stretched to `[96, 1]` shows as a single dot, and a hover background shows as a small square. Set `"keep_ratio": false` on every solid-fill or stretched image.
- **Hidden controls in a `stack_panel` still reserve space** when the hiding binding sits on an inner child. Put the `#visible` binding on the root of the factory-made row so the hidden row collapses, and then no offset hacks are needed.
- **Hover text must contrast with the hover background.** If the background fails to draw, light hover text becomes invisible. Check both together.
- If keys are drawn into the background image, make them real buttons on every screen. Players press them anywhere, and a decorative key that does nothing reads as a bug.
- Show script errors to the player in alpha builds (a chat line from the catch block). Silent failures look like "the UI closed on me".
- Overriding a vanilla form screen affects other add-ons' forms. Keep the vanilla branch identical to vanilla and tell the user about the conflict risk.

### Merging another UI add-on into yours

- When importing another add-on's form skins, keep its `server_form.json` as the base, append your own skin controls to `long_form.controls`, and AND the vanilla control's `#visible` condition with "not any of my prefixes". Strip `//` comments when re-writing its JSON (Bedrock tolerates them; Python's parser does not, use `json.loads(text, strict=False)` for raw control characters).
- Overrides of vanilla screens (`hud_screen.json`, `server_form.json`) only work at the vanilla path (`ui/<name>.json`); put the imported custom screens in a subfolder and list every file in `_ui_defs.json`.
- Form button icons: bind `#form_button_texture` to `#texture` and `#form_button_texture_file_system` to `#texture_file_system` inside the factory row, and hide the image with `(not ((#texture = '') or (#texture = 'loading')))`.
- `@minecraft/server-ui` 2.x changed signatures: `textField(label, placeholder, { defaultValue })`, `toggle(label, { defaultValue })`, `slider(label, min, max, { valueStep, defaultValue })`. Old positional calls fail the type-check. `runCommandAsync` is gone; use `runCommand`.
- Strip cheat features from imported content (free items via `give`, gamemode/weather switches, instant recharges) and route money/battery/network through your own systems with a small bridge module.
- "Online" apps over a simulated network: check the connection before launching, charge plan data, delay by `size / speed`, roll a failure chance from the speed shortfall, and for random crashes schedule a timer that calls `uiManager.closeAllForms(player)` if the same app session is still open.

## Tycoon / economy simulation that stays cheap and fair

- Simulate aggregate counts (customers per source), not individual agents, on a slow interval (for example every 20 s), and cap every per-tick quantity (purchases, growth) so a huge network cannot spike CPU or income.
- Turn random purchases into an expected value plus a fractional accumulator, so income is smooth and cannot be farmed by reloading.
- Tie demand to real infrastructure (tower coverage, capacity per generation, service load multiplied by a "too old generation" strain) so upgrades are the only way to grow; overlap between towers counts only a share of extra market.
- Charge recurring costs (daily licences, upkeep) once per in-game day with an "ensure day rolled" check before any payment, and make switching services off cost customers so toggling is never a loophole.
- Run an owner's company only while they are online, so idle or AFK income is impossible.

## Machine feedback and feel (what players expect)

- Every machine needs a visible state. A three-colour lamp (red = not connected or cannot run, yellow = connected but low voltage, running hot or incomplete, green = working) is cheap: put three small cubes in separate bones and drive `bone_visibility` from one block state (`tc:lamp`). Add a tool or UI that explains the exact reason for the colour.
- Make working machines audible and visible: a 2 second seamless loop clip played every 2 seconds only when a player is within about 30 blocks (generator chug, rack hum), a periodic ping for a transmitter, a different buzz for a fault, and particles (smoke, sparks). Generate loop clips with integer cycles per second and cross-fade the seam.
- Animate blocks without entities: put each animation frame in its own bone (for example rotor blades at 0/22.5/45/67.5 degrees), drive `bone_visibility` from a small integer state, and step that state from a `system.runInterval` only for loaded blocks near players.
- Draw overhead wires between blocks with a custom particle (`minecraft:particle_appearance_billboard`, short lifetime) spawned along a sagging curve every second near players. It costs nothing when nobody is near and needs no entities.
- Multi-block structures that "raise themselves" generalise well: describe each as {base block, segment block, top block, segment count}, and let one build routine copy the base's `minecraft:cardinal_direction` to the top.
- Placed cables and wires must collide. Use `minecraft:collision_box` permutations that stretch the core box to full length along each connected axis, instead of `collision_box: false`.

## Asset pipeline: generate, preview, iterate

Write the assets as code so they can be tuned and rebuilt:

- A small Python toolkit (Pillow) with a canvas (rect, frame, bevel, noise, line, circle, tiny pixel font) and a model class that takes cubes plus per-face painters, packs a texture atlas, and writes Bedrock geometry (`format_version 1.16.0`, per-face `uv`/`uv_size`, `down` faces use a negative `uv_size` height). Use a deterministic seed (do not use Python's randomized `hash()`).
- **Bedrock block geometry has a mirrored X axis.** Model +X renders toward world WEST, while the face named `east` is drawn on the model's -X side (Blockbench negates X on export for this reason). Design in world terms (x = 16 is the east edge) and mirror X on export: `origin_x = 8 - x - width`, `pivot_x = 8 - px`, and negate the Y and Z rotations. Face names stay the same. If you skip this, a cable's `east` arm (shown when the east neighbour connects) appears on the west side, and a cable placed between two others looks connected to only one of them. Make the previewer un-mirror too, so it shows the real in-game result.
- Block models live in 0..16 space with x/z shifted by -8 for block geometry; held items use an attachable plus `rightItem` bone binding (`q.item_slot_to_bone_name(c.item_slot)`) and separate first- and third-person animations.
- Write a tiny renderer that draws the geometry from two angles into a contact sheet. Read the PNG, look for stray faces, z-fighting, noisy lattices and unreadable details, and fix before shipping. Thin lattices need a deliberate pattern (one diagonal per bay), not random lines.
- Ringtones and UI sounds can be generated with square/sine waves into `.wav`, defined in `sounds/sound_definitions.json`. Compose original melodies rather than reproducing existing tunes.
- Generate the block, item, recipe, lang, `terrain_texture.json`, `item_texture.json` and `blocks.json` files from the same script so names and texture keys cannot drift apart.

## Releasing updates so players upgrade in place

- Keep every UUID (pack headers and modules) unchanged between releases and **raise `header.version` and each module `version`** (for example 0.1.0 to 0.1.1). Minecraft then replaces the installed copy when the `.mcaddon` is opened instead of adding a second one.
- Update the `version` in each pack's dependency on the other pack to the new number, and put the version in the package file name and in any in-game version text.
- Bump the version for every fix the player will install, even a one-line one.

## Verification checklist (run before reporting done)

1. **Type-check the scripts** against the pinned typings: a `jsconfig.json` with `checkJs`, `paths` mapping `@minecraft/*` into `node_modules`, and a `globals.d.ts` declaring `console`. Fix every error; JSDoc casts are fine for state names typed as string literals.
2. **Parse every JSON file** in both packs (a package script that fails on bad JSON).
3. **Recipes:** shaped patterns must be rectangular and trimmed; do not pad with blank rows or columns.
4. **Render the models and UI** and look at them (see above).
5. **Build the `.mcaddon`** and confirm it unzips with both packs at the top level.
6. **Read the output of each tool.** A silent success is not proof; check counts and listings.
7. **Lint the JSON UI in the package script**: fail the build when `collection_name` sits on a control that is not a `stack_panel`/`grid`, when `collection_index` sits on a control whose parent is not one, or when a quoted literal in a binding expression contains `#`.

## Phasing (Alpha, Beta, release, updates)

When the user wants to test interest before committing to the whole design:

- **Alpha:** one small, polished vertical slice that proves the idea and is fun alone. Include an in-game guide with feedback links and a test command to hand out items. Gate: no lost saves, works on realms and multiplayer, enough feedback to prioritize.
- **Beta:** most systems, tuned for balance and performance at scale. Gate: large setups stay smooth, no game-breaking bugs.
- **Release (1.0):** the complete core loop plus polish and onboarding.
- **Updates:** one theme each (for example security, endgame tech, new dimensions, community picks), ordered by player votes.
- Keep every tuning number in one config file so balance can change without touching logic. Put real links (store page, community server, survey) behind clearly named placeholders and tell the user to replace them.

## Documentation to leave behind

- A README with: feature table per phase, install steps, a short "build a working example" walk-through, repo layout, developer commands (type-check, rebuild assets, package), and a known-limitations list (UI override conflicts, text-only substitutes for unsupported features, placeholders to replace).
- Plans for non-technical readers belong in a shareable doc, with a diagram when the structure is a chain or a roadmap.

## Honest reporting template

End with: what was built, what was checked and how, what was not checked (anything that needs the game), conflicts and risks, and the few things only the user can do. Do not claim success for in-game behavior that was never run.
