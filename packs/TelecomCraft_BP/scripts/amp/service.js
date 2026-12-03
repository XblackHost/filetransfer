// Author: HumanlyInfinite
// Phone OS (scripts/amp) background services and entry point, started from main.js.
import { world, system } from "@minecraft/server";
import { getPlayerProfile, registerPlayerInDirectory, getOrAssignPhoneId } from "./core/storage.js";
import { deliverQueuedNotifications } from "./core/notifications.js";
import { launchSmartphoneOS } from "./core/home_screen.js";
import { tickClockBackgroundService } from "./apps/clock_app.js";
import { tickGpsBackgroundService, tickHudMinimapService } from "./apps/maps_app.js";
import { tickFlashlightService, cleanupPlayerFlashlightBlock } from "./apps/flashlight_app.js";
import {
    isPlayerInLiveCameraMode,
    handleLiveCameraPhoneUse,
    tickLiveCameraService,
    resetPlayerCamera,
    setPlayerInputLocked
} from "./apps/camera_app.js";

/** Opens the smartphone (the held tc:smartphone item). @param {import("@minecraft/server").Player} player */
export function openPhoneOS(player) {
    try {
        const inv = player.getComponent("minecraft:inventory");
        const held = inv?.container?.getItem(player.selectedSlotIndex);
        if (held && held.typeId === "tc:smartphone") getOrAssignPhoneId(player, held, player.selectedSlotIndex);
    } catch {}
    if (isPlayerInLiveCameraMode(player)) {
        handleLiveCameraPhoneUse(player);
        return;
    }
    launchSmartphoneOS(player, null);
}

let started = false;
export function startPhoneOS() {
    if (started) return;
    started = true;

    world.afterEvents.playerSpawn.subscribe(ev => {
        if (!ev.initialSpawn) return;
        const player = ev.player;
        system.runTimeout(() => {
            try {
                setPlayerInputLocked(player, false);
                registerPlayerInDirectory(player, getPlayerProfile(player));
                deliverQueuedNotifications(player);
            } catch {}
        }, 40);
    });

    world.beforeEvents.playerLeave.subscribe(ev => {
        const p = ev.player;
        const pid = p.id;
        system.run(() => {
            cleanupPlayerFlashlightBlock(pid);
            try { if (p.isValid) resetPlayerCamera(p); } catch {}
        });
    });

    // every 4 ticks: flashlight beam, live camera, HUD minimap; every second: timers, alarms, GPS
    let n = 0;
    system.runInterval(() => {
        n++;
        try { tickFlashlightService(); } catch {}
        try { tickLiveCameraService(); } catch {}
        try { tickHudMinimapService(); } catch {}
        if (n % 5 === 0) {
            try { tickClockBackgroundService(); } catch {}
            try { tickGpsBackgroundService(); } catch {}
        }
    }, 4);
}
