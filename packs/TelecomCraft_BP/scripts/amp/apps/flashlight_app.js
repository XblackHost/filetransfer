// Author: HumanlyInfinite
import { world, BlockPermutation } from "@minecraft/server";
import { getPlayerProfile } from "../core/storage.js";
import { createPhoneForm, playPhoneSound } from "../core/ui_manager.js";

/**
 * Active Flashlight States per player.id:
 * {
 *   enabled: boolean,
 *   beamLevel: number (8..15),
 *   nightVisionBoost: boolean,
 *   lastLightPos: { x, y, z, dimId } | null
 * }
 */
const flashlightStates = new Map();

export function isFlashlightOn(player) {
    const st = flashlightStates.get(player.id);
    return Boolean(st && st.enabled);
}

/**
 * Cleans up any placed dynamic light_block for a player
 */
export function cleanupPlayerFlashlightBlock(playerId) {
    const st = flashlightStates.get(playerId);
    if (!st || !st.lastLightPos) return;
    try {
        const dim = world.getDimension(st.lastLightPos.dimId);
        const blk = dim.getBlock({
            x: st.lastLightPos.x,
            y: st.lastLightPos.y,
            z: st.lastLightPos.z
        });
        if (blk && blk.typeId.startsWith("minecraft:light_block")) {
            blk.setType("minecraft:air");
        }
    } catch {}
    st.lastLightPos = null;
}

export function togglePlayerFlashlight(player, silent = false) {
    let st = flashlightStates.get(player.id);
    if (!st) {
        st = {
            enabled: false,
            beamLevel: 15,
            nightVisionBoost: false,
            lastLightPos: null
        };
        flashlightStates.set(player.id, st);
    }

    st.enabled = !st.enabled;
    if (!st.enabled) {
        cleanupPlayerFlashlightBlock(player.id);
        if (st.nightVisionBoost) {
            try {
                player.runCommand("effect @s night_vision 0 0 true");
            } catch {}
        }
        if (!silent) {
            playPhoneSound(player, "random.click", 0.9, 0.7);
            try {
                player.onScreenDisplay.setActionBar("§7 Flashlight: §cOFF");
            } catch {}
        }
    } else {
        if (!silent) {
            playPhoneSound(player, "random.click", 1.5, 0.7);
            try {
                player.onScreenDisplay.setActionBar(`§e Flashlight: §aON (Brightness ${st.beamLevel}/15)`);
            } catch {}
        }
        updatePlayerFlashlightBeam(player, st);
    }
    return st.enabled;
}

function updatePlayerFlashlightBeam(player, st) {
    try {
        const head = player.getHeadLocation();
        const dir = player.getViewDirection();
        const dim = player.dimension;

        // Auto-turn off if player is submerged and autoFlashlightOff is enabled
        const profile = getPlayerProfile(player);
        if (profile.autoFlashlightOff) {
            const headBlock = dim.getBlock({
                x: Math.floor(head.x),
                y: Math.floor(head.y),
                z: Math.floor(head.z)
            });
            if (headBlock && headBlock.typeId.includes("water")) {
                st.enabled = false;
                cleanupPlayerFlashlightBlock(player.id);
                try {
                    player.onScreenDisplay.setActionBar("§c Flashlight auto-off (Submerged in Water)");
                } catch {}
                return;
            }
        }

        // Probe 2 blocks ahead along look vector, fallback to 1 block or head pos for air block
        let targetPos = null;
        for (const dist of [2.2, 1.2, 0.0]) {
            const bx = Math.floor(head.x + dir.x * dist);
            const by = Math.floor(head.y + dir.y * dist);
            const bz = Math.floor(head.z + dir.z * dist);
            const blk = dim.getBlock({ x: bx, y: by, z: bz });
            if (blk && (blk.typeId === "minecraft:air" || blk.typeId.startsWith("minecraft:light_block"))) {
                targetPos = { x: bx, y: by, z: bz, dimId: dim.id };
                break;
            }
        }

        if (!targetPos) return;

        // Only update block if coordinates or dimension changed (zero unnecessary block updates!)
        if (
            st.lastLightPos &&
            st.lastLightPos.x === targetPos.x &&
            st.lastLightPos.y === targetPos.y &&
            st.lastLightPos.z === targetPos.z &&
            st.lastLightPos.dimId === targetPos.dimId
        ) {
            return;
        }

        cleanupPlayerFlashlightBlock(player.id);

        const targetBlk = dim.getBlock({ x: targetPos.x, y: targetPos.y, z: targetPos.z });
        if (targetBlk && targetBlk.typeId === "minecraft:air") {
            try {
                const perm = BlockPermutation.resolve("minecraft:light_block", {
                    block_light_level: st.beamLevel
                });
                targetBlk.setPermutation(perm);
                st.lastLightPos = targetPos;
            } catch {
                try {
                    player.runCommand(
                        `setblock ${targetPos.x} ${targetPos.y} ${targetPos.z} light_block ["block_light_level"=${st.beamLevel}]`
                    );
                    st.lastLightPos = targetPos;
                } catch {}
            }
        }

        if (st.nightVisionBoost) {
            try {
                player.runCommand("effect @s night_vision 15 0 true");
            } catch {}
        }
    } catch {}
}

/**
 * Called every 4 ticks from main.js — only iterates over players who currently have the flashlight ON!
 */
export function tickFlashlightService() {
    if (flashlightStates.size === 0) return;
    const onlineMap = new Map(world.getAllPlayers().map(p => [p.id, p]));

    for (const [pid, st] of flashlightStates.entries()) {
        if (!st.enabled) continue;
        const player = onlineMap.get(pid);
        if (!player) {
            cleanupPlayerFlashlightBlock(pid);
            flashlightStates.delete(pid);
            continue;
        }
        updatePlayerFlashlightBeam(player, st);
    }
}

/**
 * Stage 3: Flashlight Application UI
 */
export function openFlashlightApp(player, returnHomeFn) {
    let st = flashlightStates.get(player.id);
    if (!st) {
        st = {
            enabled: false,
            beamLevel: 15,
            nightVisionBoost: false,
            lastLightPos: null
        };
        flashlightStates.set(player.id, st);
    }

    const body = [
        `§e LED FLASHLIGHT TORCH`,
        `§fPower State: ${st.enabled ? "§a§lON (Illuminating)" : "§7OFF"}`,
        `§fBeam Intensity: §bLevel ${st.beamLevel} / 15`,
        `§fLong-Range Sensor: ${st.nightVisionBoost ? "§aActive (Night Vision)" : "§7Standard LED Beam"}`,
        `§8──────────────`,
        `§7Tap below to toggle your flashlight.`
    ].join("\n");

    const form = createPhoneForm(player, "Flashlight", body);
    form.button(
        st.enabled ? "§c Turn Flashlight OFF" : "§a Turn Flashlight ON",
        "textures/phone/icon/flashlight_app"
    );
    form.button(
        `§b Cycle Brightness (${st.beamLevel}/15)`,
        "textures/phone/icon/flashlight_app"
    );
    form.button(
        st.nightVisionBoost ? "§e Disable Long-Range Boost" : "§a Enable Long-Range Night Boost",
        "textures/phone/ui/online"
    );
    form.button("§7◄ Home Screen", "textures/phone/button_background/arrow_icon");

    form.show(player).then(res => {
        if (res.canceled) return;
        if (res.selection === 0 || res.selection === 4) {
            if (returnHomeFn) returnHomeFn(player);
            return;
        }
        if (res.selection === 1) {
            togglePlayerFlashlight(player, false);
            openFlashlightApp(player, returnHomeFn);
            return;
        }
        if (res.selection === 2) {
            const levels = [8, 12, 15];
            const nextIdx = (levels.indexOf(st.beamLevel) + 1) % levels.length;
            st.beamLevel = levels[nextIdx];
            cleanupPlayerFlashlightBlock(player.id);
            if (st.enabled) updatePlayerFlashlightBeam(player, st);
            playPhoneSound(player, "random.click", 1.4, 0.6);
            openFlashlightApp(player, returnHomeFn);
            return;
        }
        if (res.selection === 3) {
            st.nightVisionBoost = !st.nightVisionBoost;
            if (!st.nightVisionBoost) {
                try {
                    player.runCommand("effect @s night_vision 0 0 true");
                } catch {}
            } else if (st.enabled) {
                try {
                    player.runCommand("effect @s night_vision 15 0 true");
                } catch {}
            }
            playPhoneSound(player, "random.orb", 1.3, 0.7);
            openFlashlightApp(player, returnHomeFn);
        }
    });
}
