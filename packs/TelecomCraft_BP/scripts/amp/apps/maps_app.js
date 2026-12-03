// Author: HumanlyInfinite
import { world, system } from "@minecraft/server";
import { ActionFormData } from "@minecraft/server-ui";
import {
    getPlayerJSON,
    setPlayerJSON
} from "../core/storage.js";
import {
    createPhoneForm,
    createPhoneModal,
    playPhoneSound
} from "../core/ui_manager.js";
import { pushNotification } from "../core/notifications.js";
import { textPlayerByName } from "../tc/bridge.js";

const activeNavigationTargets = new Map();
const activeLiveShares = new Map();
const minimapPrefs = new Map(); // player.id -> { zoom: 1|2|4, hudOn: bool, shape: 'square'|'circle', pos: 'top'|'bottom' }

// Fast surface-block cache: key `${dimId}:${x}:${z}` -> { rgb: [r,g,b], y: number, tick: number }
const columnCache = new Map();
const CACHE_TTL_TICKS = 160;
const MAX_CACHE_ENTRIES = 28000;

const MAP_MARKER = "§A§M§P§M§A§P";
const ZOOM_MARKER = "§Z§O§O§M";
const BOTTOM_MARKER = "§B§O§T§T§O§M";
const CIRCLE_MARKER = "§C§I§R§C";
const DIR_MARKERS = ["§#§0", "§#§1", "§#§2", "§#§3", "§#§4", "§#§5", "§#§6", "§#§7"];

function getPrefs(player) {
    let p = minimapPrefs.get(player.id);
    if (!p) {
        const saved = getPlayerJSON(player, "map_prefs", null);
        p = {
            zoom: saved && saved.zoom ? saved.zoom : 1,
            hudOn: saved ? Boolean(saved.hudOn) : false,
            shape: saved && saved.shape === "circle" ? "circle" : "square",
            pos: saved && saved.pos === "bottom" ? "bottom" : "top"
        };
        minimapPrefs.set(player.id, p);
    }
    return p;
}

function savePrefs(player, prefs) {
    minimapPrefs.set(player.id, prefs);
    setPlayerJSON(player, "map_prefs", prefs);
}

/**
 * Quantizes RGB (0..255) to our 100% original 512-color glyph_E1 / glyph_E2 pixel font (U+E100..U+E2FF)
 */
export function rgbToPixelChar(r, g, b) {
    const rq = Math.max(0, Math.min(7, Math.round((r * 7) / 255)));
    const gq = Math.max(0, Math.min(7, Math.round((g * 7) / 255)));
    const bq = Math.max(0, Math.min(7, Math.round((b * 7) / 255)));
    return String.fromCharCode(0xE100 + (rq << 6) + (gq << 3) + bq);
}

/**
 * Maps Minecraft block identifiers to rich, accurate satellite terrain RGB colors
 */
function getBlockBaseRGB(typeId) {
    if (!typeId || typeId === "minecraft:air") return [20, 26, 38];
    const id = typeId.replace("minecraft:", "");

    // Water & Ice
    if (id.includes("water") || id.includes("kelp") || id.includes("seagrass") || id.includes("bubble")) return [36, 108, 212];
    if (id.includes("packed_ice") || id.includes("blue_ice")) return [126, 184, 245];
    if (id.includes("ice")) return [158, 206, 250];
    if (id.includes("snow")) return [238, 246, 252];

    // Lava & Fire
    if (id.includes("lava") || id.includes("fire")) return [236, 94, 28];
    if (id.includes("magma")) return [168, 54, 28];

    // Foliage & Trees
    if (id.includes("cherry_leaves") || id.includes("pink_petals")) return [236, 152, 192];
    if (id.includes("spruce_leaves")) return [44, 92, 56];
    if (id.includes("birch_leaves")) return [104, 154, 68];
    if (id.includes("dark_oak_leaves") || id.includes("mangrove_leaves")) return [52, 104, 42];
    if (id.includes("azalea") || id.includes("leaves") || id.includes("vine")) return [66, 134, 48];
    if (id.includes("grass_path") || id.includes("dirt_path")) return [168, 138, 84];
    if (id.includes("grass") || id.includes("moss") || id.includes("fern") || id.includes("bamboo") || id.includes("sugar_cane")) return [98, 168, 64];

    // Deserts & Sand
    if (id.includes("red_sand")) return [192, 102, 48];
    if (id.includes("sand") || id.includes("end_stone")) return [218, 204, 146];

    // Soil & Farming
    if (id.includes("mycelium")) return [128, 108, 126];
    if (id.includes("podzol")) return [114, 84, 48];
    if (id.includes("mud")) return [66, 62, 68];
    if (id.includes("farmland") || id.includes("dirt") || id.includes("soil")) return [136, 96, 62];
    if (id.includes("wheat") || id.includes("hay")) return [214, 182, 56];

    // Wood & Buildings
    if (id.includes("birch")) return [204, 186, 136];
    if (id.includes("spruce") || id.includes("dark_oak")) return [98, 68, 42];
    if (id.includes("planks") || id.includes("log") || id.includes("wood") || id.includes("fence") || id.includes("stairs") || id.includes("slab") || id.includes("door")) return [164, 126, 76];
    if (id.includes("brick") || id.includes("terracotta")) return [168, 92, 68];

    // Nether & End
    if (id.includes("crimson")) return [158, 38, 52];
    if (id.includes("warped")) return [34, 148, 142];
    if (id.includes("netherrack")) return [118, 42, 42];
    if (id.includes("obsidian") || id.includes("crying_obsidian")) return [38, 24, 58];
    if (id.includes("purpur") || id.includes("amethyst")) return [164, 108, 198];
    if (id.includes("glowstone") || id.includes("gold") || id.includes("lantern")) return [236, 198, 62];

    // Stone & Mountains
    if (id.includes("deepslate") || id.includes("blackstone") || id.includes("basalt")) return [68, 72, 82];
    if (id.includes("diorite") || id.includes("calcite") || id.includes("quartz")) return [214, 214, 218];
    if (id.includes("granite")) return [154, 108, 92];
    if (id.includes("copper")) return [186, 108, 78];
    if (id.includes("stone") || id.includes("cobble") || id.includes("gravel") || id.includes("andesite") || id.includes("tuff") || id.includes("clay") || id.includes("iron")) return [128, 132, 138];

    // Flowers / Colorful blocks
    if (id.includes("red") || id.includes("poppy") || id.includes("rose") || id.includes("tnt")) return [204, 52, 52];
    if (id.includes("yellow") || id.includes("dandelion") || id.includes("sunflower")) return [236, 212, 54];
    if (id.includes("blue") || id.includes("lapis") || id.includes("diamond")) return [64, 184, 224];
    if (id.includes("emerald") || id.includes("lime") || id.includes("green")) return [52, 192, 84];

    return [112, 152, 92];
}

function sampleColumn(dim, wx, wz, fallbackY, nowTick, budgetObj) {
    const key = `${dim.id}:${wx}:${wz}`;
    const cached = columnCache.get(key);
    if (cached && nowTick - cached.tick < CACHE_TTL_TICKS) {
        return cached;
    }
    if (budgetObj && budgetObj.left <= 0) {
        return cached || { rgb: [26, 36, 52], y: fallbackY, tick: 0 };
    }
    if (budgetObj) budgetObj.left--;

    let rgb = [26, 36, 52];
    let y = fallbackY;
    try {
        if (typeof dim.getTopmostBlock === "function") {
            const top = dim.getTopmostBlock({ x: wx, z: wz });
            if (top) {
                rgb = getBlockBaseRGB(top.typeId);
                y = top.location ? top.location.y : fallbackY;
            }
        } else {
            const blk = dim.getBlock({ x: wx, y: Math.max(-64, fallbackY - 1), z: wz });
            if (blk) {
                rgb = getBlockBaseRGB(blk.typeId);
                y = fallbackY - 1;
            }
        }
    } catch {
        return cached || { rgb: [26, 36, 52], y: fallbackY, tick: 0 };
    }

    const entry = { rgb, y, tick: nowTick };
    if (columnCache.size > MAX_CACHE_ENTRIES) {
        columnCache.clear();
    }
    columnCache.set(key, entry);
    return entry;
}

/**
 * Computes 8-way compass heading and arrow index (0=N, 1=NE, 2=E, 3=SE, 4=S, 5=SW, 6=W, 7=NW)
 */
export function getCompassHeading(yaw) {
    const norm = ((yaw % 360) + 360) % 360;
    if (norm >= 157.5 && norm < 202.5) return { dir: "North", short: "N", arrow: "▲", idx: 0 };
    if (norm >= 202.5 && norm < 247.5) return { dir: "North-East", short: "NE", arrow: "▲", idx: 1 };
    if (norm >= 247.5 && norm < 292.5) return { dir: "East", short: "E", arrow: "►", idx: 2 };
    if (norm >= 292.5 && norm < 337.5) return { dir: "South-East", short: "SE", arrow: "►", idx: 3 };
    if (norm >= 337.5 || norm < 22.5)  return { dir: "South", short: "S", arrow: "▼", idx: 4 };
    if (norm >= 22.5 && norm < 67.5)   return { dir: "South-West", short: "SW", arrow: "▼", idx: 5 };
    if (norm >= 67.5 && norm < 112.5)  return { dir: "West", short: "W", arrow: "◄", idx: 6 };
    return { dir: "North-West", short: "NW", arrow: "▲", idx: 7 };
}

function getRelativeDirectionArrow(px, pz, playerYaw, tx, tz) {
    const dx = tx - px;
    const dz = tz - pz;
    const targetYaw = Math.atan2(-dx, dz) * (180 / Math.PI);
    const diff = ((targetYaw - playerYaw) % 360 + 540) % 360 - 180;
    if (diff >= -22.5 && diff <= 22.5) return "▲ Ahead";
    if (diff > 22.5 && diff <= 67.5) return "◄ Slight Left";
    if (diff > 67.5 && diff <= 112.5) return "◄ Left";
    if (diff > 112.5) return "▼ Behind Left";
    if (diff < -22.5 && diff >= -67.5) return "► Slight Right";
    if (diff < -67.5 && diff >= -112.5) return "► Right";
    return "▼ Behind Right";
}

/**
 * Renders a TRUE-COLOR pixel-by-pixel elevation-shaded satellite map string using glyph_E1/E2!
 * North (-Z) is UP, West (-X) is LEFT, East (+X) is RIGHT.
 */
export function buildTrueColorPixelMap(player, gridSize = 41, step = 1, circleClip = false, scanBudget = 2000) {
    const dim = player.dimension;
    const dimName = dim.id.replace("minecraft:", "");
    const px = Math.floor(player.location.x);
    const py = Math.floor(player.location.y);
    const pz = Math.floor(player.location.z);
    const half = Math.floor(gridSize / 2);
    const nowTick = system.currentTick || 0;
    const budgetObj = { left: scanBudget };

    // Pre-map waypoints & other online players to pixel coordinates
    const markers = new Map();
    const waypoints = getPlayerJSON(player, "waypoints", []);
    for (const wp of waypoints) {
        if (wp.dimension !== dimName) continue;
        const gx = Math.round((wp.x - px) / step);
        const gz = Math.round((wp.z - pz) / step);
        if (Math.abs(gx) <= half && Math.abs(gz) <= half) {
            // 3x3 cross pin so waypoints are clearly visible on high-res map!
            markers.set(`${gx},${gz}`, [255, 50, 50]);
            markers.set(`${gx + 1},${gz}`, [255, 110, 110]);
            markers.set(`${gx - 1},${gz}`, [255, 110, 110]);
            markers.set(`${gx},${gz + 1}`, [255, 110, 110]);
            markers.set(`${gx},${gz - 1}`, [255, 110, 110]);
        }
    }

    for (const other of world.getAllPlayers()) {
        if (other.id === player.id) continue;
        if (other.dimension.id !== dim.id) continue;
        const gx = Math.round((other.location.x - px) / step);
        const gz = Math.round((other.location.z - pz) / step);
        if (Math.abs(gx) <= half && Math.abs(gz) <= half) {
            markers.set(`${gx},${gz}`, [255, 65, 245]);
            markers.set(`${gx + 1},${gz}`, [255, 140, 250]);
            markers.set(`${gx},${gz + 1}`, [255, 140, 250]);
        }
    }

    const radius = half - 0.5;
    const rows = [];

    for (let rz = -half; rz <= half; rz++) {
        let halfRowW = half;
        if (circleClip) {
            if (Math.abs(rz) > radius) continue;
            halfRowW = Math.floor(Math.sqrt(radius * radius - rz * rz) * 0.96);
            if (halfRowW < 2) continue;
        }

        let line = "";
        const wz = pz + rz * step;
        const wzNorth = wz - step;

        for (let rx = -halfRowW; rx <= halfRowW; rx++) {
            const mKey = `${rx},${rz}`;
            const mk = markers.get(mKey);
            if (mk) {
                line += rgbToPixelChar(mk[0], mk[1], mk[2]);
                continue;
            }

            const wx = px + rx * step;
            const cur = sampleColumn(dim, wx, wz, py, nowTick, budgetObj);
            const north = sampleColumn(dim, wx, wzNorth, py, nowTick, budgetObj);

            // Subtle directional hill-shading comparing height to northern neighbor
            const dy = cur.y - north.y;
            let shade = 0;
            if (dy > 0) shade = Math.min(34, dy * 14);
            else if (dy < 0) shade = Math.max(-34, dy * 14);

            // Subtle checkerboard dithering on completely flat terrain so flat worlds still show distance scale!
            const dither = dy === 0 ? (((rx + rz) & 1) === 0 ? 4 : -4) : 0;

            const r = cur.rgb[0] + shade + dither;
            const g = cur.rgb[1] + shade + dither;
            const b = cur.rgb[2] + shade + dither;
            line += rgbToPixelChar(r, g, b);
        }
        rows.push(line);
    }

    return rows.join("\n");
}

/**
 * Fast 5-FPS HUD Minimap updater called every 4 ticks from main.js
 */
export function tickHudMinimapService() {
    const players = world.getAllPlayers();
    for (const player of players) {
        const prefs = getPrefs(player);
        if (!prefs.hudOn) continue;

        const compass = getCompassHeading(player.getRotation().y);
        const dirMark = DIR_MARKERS[compass.idx] || DIR_MARKERS[0];
        const isCircle = prefs.shape === "circle";
        const isBottom = prefs.pos === "bottom";
        const isZoom = Boolean(player.isSneaking);

        // Scan up to 240 fresh columns per tick (smooth streaming fill, zero lag!)
        const gridStr = buildTrueColorPixelMap(player, 43, prefs.zoom, isCircle, 240);
        const header =
            MAP_MARKER +
            dirMark +
            (isZoom ? ZOOM_MARKER : "") +
            (isBottom ? BOTTOM_MARKER : "") +
            (isCircle ? CIRCLE_MARKER : "");

        try {
            player.onScreenDisplay.setActionBar(header + gridStr);
        } catch {}
    }
}

/**
 * Runs once per second from main.js to update Waypoint Navigation & Live Shares
 */
export function tickGpsBackgroundService() {
    const players = world.getAllPlayers();

    for (const [senderId, share] of activeLiveShares.entries()) {
        const sender = players.find(p => p.id === senderId);
        if (!sender) continue;
        const receiver = players.find(p => p.name.toLowerCase() === share.targetName.toLowerCase());
        if (receiver) {
            const nav = activeNavigationTargets.get(receiver.id);
            if (nav && nav.isLiveShare && nav.liveSenderId === senderId) {
                nav.x = Math.floor(sender.location.x);
                nav.y = Math.floor(sender.location.y);
                nav.z = Math.floor(sender.location.z);
                nav.dimension = sender.dimension.id.replace("minecraft:", "");
            }
        }
    }

    for (const player of players) {
        const nav = activeNavigationTargets.get(player.id);
        if (!nav) continue;

        const curDim = player.dimension.id.replace("minecraft:", "");
        if (nav.dimension && nav.dimension !== curDim) {
            if (!getPrefs(player).hudOn) {
                try {
                    player.onScreenDisplay.setActionBar(`§dGPS [${nav.name}] §cIn ${nav.dimension}`);
                } catch {}
            }
            continue;
        }

        const px = player.location.x;
        const py = player.location.y;
        const pz = player.location.z;
        const dist2D = Math.round(Math.hypot(nav.x - px, nav.z - pz));
        const dy = Math.round(nav.y - py);

        if (dist2D <= 3 && Math.abs(dy) <= 4 && !nav.isLiveShare) {
            activeNavigationTargets.delete(player.id);
            playPhoneSound(player, "random.levelup", 1.3, 0.8);
            try {
                player.onScreenDisplay.setActionBar(`§a✓ Arrived at ${nav.name}!`);
            } catch {}
            continue;
        }

        // Only overwrite actionBar with text compass if pixel HUD Minimap is OFF
        if (!getPrefs(player).hudOn) {
            const rot = player.getRotation();
            const compass = getCompassHeading(rot.y);
            const steer = getRelativeDirectionArrow(px, pz, rot.y, nav.x, nav.z);
            const elev = dy > 2 ? ` (+${dy}y)` : dy < -2 ? ` (${dy}y)` : "";
            try {
                player.onScreenDisplay.setActionBar(
                    `§b[${compass.short} ${compass.arrow}] §f${nav.name} §8| §a${dist2D}m §8| §e${steer}${elev}`
                );
            } catch {}
        }
    }
}

/**
 * Main Maps & True-Color Pixel Radar App (`AMP_RADAR_`)
 */
export function openMapsApp(player, returnHomeFn) {
    const loc = player.location;
    const x = Math.floor(loc.x);
    const y = Math.floor(loc.y);
    const z = Math.floor(loc.z);
    const dim = player.dimension.id.replace("minecraft:", "").toUpperCase();
    const compass = getCompassHeading(player.getRotation().y);
    const prefs = getPrefs(player);

    // Build crisp 39x39 true-color RGB satellite pixel map right inside the phone screen!
    const pixelMap = buildTrueColorPixelMap(player, 39, prefs.zoom, false, 1800);

    const form = new ActionFormData();
    form.title("AMP_RADAR_Maps & Radar");
    form.body(pixelMap);

    // 0: Bottom physical circular Home button
    form.button("buttonId1982");

    // 1: Center player arrow texture + coordinates badge strip
    form.button(
        `§bX:${x} Y:${y} Z:${z} §7(${compass.short} • ${prefs.zoom}x • ${dim})`,
        `textures/radar/arrow_${compass.idx}`
    );

    // 2..5: Compact 2x2 quick-action buttons below the pixel map
    form.button(prefs.hudOn ? "§aHUD Map: ON" : "§7HUD Map: OFF");
    form.button(`§bZoom: ${prefs.zoom}x`);
    form.button("§a+ Save Pin");
    form.button("§eGPS & Pins");

    form.show(player).then(res => {
        if (res.canceled) return;
        if (res.selection === 0) {
            if (returnHomeFn) returnHomeFn(player);
            return;
        }
        playPhoneSound(player, "random.click", 1.35, 0.55);
        if (res.selection === 2) {
            prefs.hudOn = !prefs.hudOn;
            savePrefs(player, prefs);
            if (!prefs.hudOn) {
                try { player.onScreenDisplay.setActionBar("§7HUD Minimap Disabled"); } catch {}
            } else {
                playPhoneSound(player, "random.orb", 1.4, 0.7);
            }
            openMapsApp(player, returnHomeFn);
            return;
        }
        if (res.selection === 3) {
            prefs.zoom = prefs.zoom === 1 ? 2 : prefs.zoom === 2 ? 4 : 1;
            savePrefs(player, prefs);
            openMapsApp(player, returnHomeFn);
            return;
        }
        if (res.selection === 4) {
            openSaveWaypointModal(player, x, y, z, player.dimension.id.replace("minecraft:", ""), returnHomeFn);
            return;
        }
        if (res.selection === 5) {
            openMapsControlHub(player, returnHomeFn);
            return;
        }
        openMapsApp(player, returnHomeFn);
    });
}

/**
 * Waypoints, HUD Radar Settings, Live Location Sharing & Vanilla Locator Map
 */
function openMapsControlHub(player, returnHomeFn) {
    const loc = player.location;
    const x = Math.floor(loc.x);
    const y = Math.floor(loc.y);
    const z = Math.floor(loc.z);
    const dim = player.dimension.id.replace("minecraft:", "");
    const prefs = getPrefs(player);
    const waypoints = getPlayerJSON(player, "waypoints", []);
    const activeNav = activeNavigationTargets.get(player.id);
    const myLiveShare = activeLiveShares.get(player.id);

    const lines = [
        `§aHUD Minimap: ${prefs.hudOn ? "§aON" : "§7OFF"} §8| §b${prefs.shape.toUpperCase()} §8| §e${prefs.pos.toUpperCase()}-RIGHT`,
        `§7Tip: Sneak while HUD Minimap is ON to zoom larger!`,
        activeNav ? `§eActive GPS: §f${activeNav.name}` : `§7Saved Waypoints: §f${waypoints.length}`
    ];
    if (myLiveShare) lines.push(`§dLive Sharing -> ${myLiveShare.targetName}`);

    const form = createPhoneForm(player, "GPS & Pins", lines.join("\n"), "MAP");
    form.button(`§bHUD Shape: ${prefs.shape === "circle" ? "Circle -> Square" : "Square -> Circle"}`, "textures/phone/ui/compass");
    form.button(`§bHUD Corner: ${prefs.pos === "top" ? "Top -> Bottom" : "Bottom -> Top"}`, "textures/phone/ui/compass");
    form.button("§a+ Save New Waypoint", "textures/phone/ui/waypoint");
    if (activeNav) {
        form.button("§cStop Active Navigation", "textures/phone/ui/trash");
    }
    form.button("§bShare Location to Player", "textures/phone/ui/send");
    form.button(myLiveShare ? "§cStop Live GPS Share" : "§dStart Live GPS Share", "textures/phone/ui/compass");

    waypoints.forEach(wp => {
        const dist = wp.dimension === dim ? `${Math.round(Math.hypot(wp.x - x, wp.z - z))}m` : wp.dimension;
        form.button(`§e★ ${wp.name} §7(${dist})\n§8${wp.x}, ${wp.y}, ${wp.z}`, "textures/phone/ui/waypoint");
    });
    form.button("§7◄ Back to Live Radar", "textures/phone/button_background/arrow_icon");

    form.show(player).then(res => {
        if (res.canceled) return;
        if (res.selection === 0) {
            openMapsApp(player, returnHomeFn);
            return;
        }
        let cursor = 1;
        if (res.selection === cursor++) {
            prefs.shape = prefs.shape === "circle" ? "square" : "circle";
            savePrefs(player, prefs);
            playPhoneSound(player, "random.click", 1.4, 0.6);
            openMapsControlHub(player, returnHomeFn);
            return;
        }
        if (res.selection === cursor++) {
            prefs.pos = prefs.pos === "top" ? "bottom" : "top";
            savePrefs(player, prefs);
            playPhoneSound(player, "random.click", 1.4, 0.6);
            openMapsControlHub(player, returnHomeFn);
            return;
        }
        if (res.selection === cursor++) {
            openSaveWaypointModal(player, x, y, z, dim, returnHomeFn);
            return;
        }
        if (activeNav && res.selection === cursor++) {
            activeNavigationTargets.delete(player.id);
            playPhoneSound(player, "random.fizz", 1.2, 0.6);
            openMapsControlHub(player, returnHomeFn);
            return;
        }
        if (res.selection === cursor++) {
            openShareLocationPicker(player, returnHomeFn);
            return;
        }
        if (res.selection === cursor++) {
            if (myLiveShare) {
                activeLiveShares.delete(player.id);
                playPhoneSound(player, "random.fizz", 1.2, 0.6);
                openMapsControlHub(player, returnHomeFn);
            } else {
                openStartLiveShareModal(player, returnHomeFn);
            }
            return;
        }
        const wpIndex = res.selection - cursor;
        if (wpIndex >= 0 && wpIndex < waypoints.length) {
            openWaypointDetail(player, wpIndex, returnHomeFn);
            return;
        }
        openMapsApp(player, returnHomeFn);
    });
}

function openSaveWaypointModal(player, x, y, z, dim, returnHomeFn) {
    const modal = createPhoneModal("Save Waypoint");
    modal.textField("Waypoint Name", "e.g. Home Base");
    modal.textField("Coordinates (X, Y, Z)", `${x}, ${y}, ${z}`, { defaultValue: String(`${x}, ${y}, ${z}`) });
    modal.toggle("Start Navigation Now", { defaultValue: Boolean(true) });

    modal.show(player).then(res => {
        if (res.canceled || !res.formValues) {
            openMapsApp(player, returnHomeFn);
            return;
        }
        const name = String(res.formValues[0] || "").trim() || "Waypoint";
        const parts = String(res.formValues[1] || `${x},${y},${z}`)
            .split(",")
            .map(s => parseInt(s.trim(), 10));
        const wx = !isNaN(parts[0]) ? parts[0] : x;
        const wy = !isNaN(parts[1]) ? parts[1] : y;
        const wz = !isNaN(parts[2]) ? parts[2] : z;
        const startNav = Boolean(res.formValues[2]);

        const waypoints = getPlayerJSON(player, "waypoints", []);
        const wp = {
            id: `wp_${Date.now()}`,
            name,
            x: wx,
            y: wy,
            z: wz,
            dimension: dim,
            createdAt: Date.now()
        };
        waypoints.unshift(wp);
        setPlayerJSON(player, "waypoints", waypoints);

        if (startNav) {
            activeNavigationTargets.set(player.id, { ...wp });
        }
        playPhoneSound(player, "random.orb", 1.4, 0.7);
        openMapsApp(player, returnHomeFn);
    });
}

function openWaypointDetail(player, index, returnHomeFn) {
    const waypoints = getPlayerJSON(player, "waypoints", []);
    const wp = waypoints[index];
    if (!wp) {
        openMapsControlHub(player, returnHomeFn);
        return;
    }

    const px = player.location.x;
    const pz = player.location.z;
    const curDim = player.dimension.id.replace("minecraft:", "");
    const distStr = wp.dimension === curDim ? `${Math.round(Math.hypot(wp.x - px, wp.z - pz))}m` : wp.dimension;
    const steer = wp.dimension === curDim ? getRelativeDirectionArrow(px, pz, player.getRotation().y, wp.x, wp.z) : "Other Dimension";

    const body = [
        `§e★ ${wp.name}`,
        `§fX:${wp.x} Y:${wp.y} Z:${wp.z}`,
        `§7${wp.dimension.toUpperCase()} • ${distStr} • ${steer}`
    ].join("\n");

    const form = createPhoneForm(player, wp.name, body, "MAP");
    form.button("§a► Navigate Here", "textures/phone/ui/compass");
    form.button("§bShare to Player", "textures/phone/ui/send");
    form.button("§fRename", "textures/phone/icon/notes_app");
    form.button("§cDelete", "textures/phone/ui/trash");
    form.button("§7◄ Back", "textures/phone/button_background/arrow_icon");

    form.show(player).then(res => {
        if (res.canceled) return;
        if (res.selection === 0 || res.selection === 5) {
            openMapsControlHub(player, returnHomeFn);
            return;
        }
        if (res.selection === 1) {
            activeNavigationTargets.set(player.id, { ...wp });
            playPhoneSound(player, "random.orb", 1.4, 0.8);
            openMapsApp(player, returnHomeFn);
            return;
        }
        if (res.selection === 2) {
            const modal = createPhoneModal("Share Waypoint");
            modal.textField("Player Name", "e.g. Steve");
            modal.show(player).then(mRes => {
                if (!mRes.canceled && mRes.formValues) {
                    const target = String(mRes.formValues[0] || "").trim();
                    if (target) sendWaypointToPlayer(player, target, wp);
                }
                openWaypointDetail(player, index, returnHomeFn);
            });
            return;
        }
        if (res.selection === 3) {
            const modal = createPhoneModal("Rename Waypoint");
            modal.textField("New Name", "Enter name...", { defaultValue: String(wp.name) });
            modal.show(player).then(mRes => {
                if (!mRes.canceled && mRes.formValues) {
                    wp.name = String(mRes.formValues[0] || wp.name).trim();
                    setPlayerJSON(player, "waypoints", waypoints);
                }
                openWaypointDetail(player, index, returnHomeFn);
            });
            return;
        }
        if (res.selection === 4) {
            waypoints.splice(index, 1);
            setPlayerJSON(player, "waypoints", waypoints);
            playPhoneSound(player, "random.fizz", 1.2, 0.6);
            openMapsControlHub(player, returnHomeFn);
        }
    });
}

function sendWaypointToPlayer(senderPlayer, targetName, wp) {
    const shareText = `[GPS: ${wp.name}] X:${wp.x} Y:${wp.y} Z:${wp.z} (${wp.dimension})`;
    textPlayerByName(senderPlayer, targetName, shareText);

    const onlineRec = world.getAllPlayers().find(p => p.name.toLowerCase() === targetName.toLowerCase());
    if (onlineRec) {
        const recWps = getPlayerJSON(onlineRec, "waypoints", []);
        recWps.unshift({
            id: `wp_shared_${Date.now()}`,
            name: `${wp.name} (${senderPlayer.name})`,
            x: wp.x,
            y: wp.y,
            z: wp.z,
            dimension: wp.dimension,
            createdAt: Date.now()
        });
        setPlayerJSON(onlineRec, "waypoints", recWps);
        pushNotification(
            onlineRec,
            "gps",
            `GPS from ${senderPlayer.name}`,
            `${wp.name}: ${wp.x}, ${wp.y}, ${wp.z}`
        );
    }
    playPhoneSound(senderPlayer, "random.orb", 1.4, 0.7);
}

export function shareCurrentLocationToTarget(player, targetName, callbackFn) {
    const x = Math.floor(player.location.x);
    const y = Math.floor(player.location.y);
    const z = Math.floor(player.location.z);
    const dim = player.dimension.id.replace("minecraft:", "");
    sendWaypointToPlayer(player, targetName, {
        name: `${player.name}'s Spot`,
        x,
        y,
        z,
        dimension: dim
    });
    if (callbackFn) callbackFn();
}

function openShareLocationPicker(player, returnHomeFn) {
    const online = world.getAllPlayers().filter(p => p.name !== player.name);
    const contacts = getPlayerJSON(player, "contacts", []);
    const names = [];
    const seen = new Set();

    online.forEach(p => {
        seen.add(p.name.toLowerCase());
        names.push(p.name);
    });
    contacts.forEach(c => {
        if (!seen.has(c.name.toLowerCase())) {
            seen.add(c.name.toLowerCase());
            names.push(c.name);
        }
    });

    const form = createPhoneForm(player, "Share GPS", "§7Choose a player:", "MAP");
    form.button("§eEnter Gamertag", "textures/phone/ui/send");
    names.forEach(n => form.button(`§f${n}`, "textures/phone/ui/waypoint"));
    form.button("§7◄ Back", "textures/phone/button_background/arrow_icon");

    form.show(player).then(res => {
        if (res.canceled) return;
        if (res.selection === 0 || res.selection === names.length + 2) {
            openMapsControlHub(player, returnHomeFn);
            return;
        }
        if (res.selection === 1) {
            const modal = createPhoneModal("Share Location");
            modal.textField("Player Name", "e.g. Alex");
            modal.show(player).then(mRes => {
                if (!mRes.canceled && mRes.formValues) {
                    const t = String(mRes.formValues[0] || "").trim();
                    if (t) shareCurrentLocationToTarget(player, t);
                }
                openMapsControlHub(player, returnHomeFn);
            });
            return;
        }
        const chosen = names[res.selection - 2];
        if (chosen) {
            shareCurrentLocationToTarget(player, chosen, () => openMapsControlHub(player, returnHomeFn));
        }
    });
}

function openStartLiveShareModal(player, returnHomeFn) {
    const online = world.getAllPlayers().filter(p => p.name !== player.name);
    if (online.length === 0) {
        const form = createPhoneForm(player, "Live GPS Share", "§7No other players are online right now.", "MAP");
        form.button("§7◄ Back", "textures/phone/button_background/arrow_icon");
        form.show(player).then(() => openMapsControlHub(player, returnHomeFn));
        return;
    }

    const form = createPhoneForm(player, "Live GPS Share", "§7Stream your live position to:", "MAP");
    online.forEach(p => form.button(`§a● §f${p.name}`, "textures/phone/ui/online"));
    form.button("§7◄ Back", "textures/phone/button_background/arrow_icon");

    form.show(player).then(res => {
        if (res.canceled || res.selection === 0 || res.selection === online.length + 1) {
            openMapsControlHub(player, returnHomeFn);
            return;
        }
        const target = online[res.selection - 1];
        if (target) {
            activeLiveShares.set(player.id, { senderName: player.name, targetName: target.name });
            activeNavigationTargets.set(target.id, {
                name: `LIVE: ${player.name}`,
                x: Math.floor(player.location.x),
                y: Math.floor(player.location.y),
                z: Math.floor(player.location.z),
                dimension: player.dimension.id.replace("minecraft:", ""),
                isLiveShare: true,
                liveSenderId: player.id
            });
            pushNotification(target, "gps", `Live GPS: ${player.name}`, `${player.name} is sharing live coordinates`);
            playPhoneSound(player, "random.orb", 1.4, 0.8);
            openMapsControlHub(player, returnHomeFn);
        }
    });
}
