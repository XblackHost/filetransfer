// Author: HumanlyInfinite
import { world } from "@minecraft/server";
import { ActionFormData, ModalFormData, MessageFormData } from "@minecraft/server-ui";
import { getPlayerProfile, getPlayerJSON, RINGTONE_LIST } from "./storage.js";
import { statusText } from "../tc/bridge.js";

const DAYS_OF_WEEK = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const SHORT_DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MOON_PHASES = [
    "Full Moon",
    "Waning Gibbous",
    "Third Quarter",
    "Waning Crescent",
    "New Moon",
    "Waxing Crescent",
    "First Quarter",
    "Waxing Gibbous"
];

/**
 * Returns formatted Minecraft World Time and Day/Calendar metrics
 */
export function getMinecraftTimeInfo(use24Hour = true) {
    const timeOfDay = world.getTimeOfDay(); // 0 = 6:00 AM, 6000 = 12:00 PM, 18000 = 12:00 AM
    const absoluteTime = world.getAbsoluteTime();
    const totalHoursFloat = ((timeOfDay + 6000) % 24000) / 1000;
    const hours24 = Math.floor(totalHoursFloat);
    const minutes = Math.floor((totalHoursFloat - hours24) * 60);

    const mcDay = Math.floor(absoluteTime / 24000) + 1;
    const dayOfWeek = DAYS_OF_WEEK[mcDay % 7];
    const shortDay = SHORT_DAYS[mcDay % 7];
    const moonPhase = MOON_PHASES[mcDay % 8];

    let period = "Day";
    if (timeOfDay >= 12000 && timeOfDay < 13800) period = "Sunset";
    else if (timeOfDay >= 13800 && timeOfDay < 22200) period = "Night";
    else if (timeOfDay >= 22200) period = "Sunrise";

    const mm = String(minutes).padStart(2, "0");
    let formatted = `${String(hours24).padStart(2, "0")}:${mm}`;
    if (!use24Hour) {
        const suffix = hours24 >= 12 ? "PM" : "AM";
        const h12 = hours24 % 12 || 12;
        formatted = `${h12}:${mm} ${suffix}`;
    }

    return {
        formatted,
        hours24: String(hours24).padStart(2, "0"),
        minutes: mm,
        mcDay,
        dayOfWeek,
        shortDay,
        moonPhase,
        period,
        timeOfDay
    };
}

/**
 * Returns Real-World Time based on system clock / configurable UTC offset
 */
export function getRealWorldTimeInfo(profile) {
    const now = new Date();
    const hh = String(now.getHours()).padStart(2, "0");
    const mm = String(now.getMinutes()).padStart(2, "0");
    const ss = String(now.getSeconds()).padStart(2, "0");
    const dayName = DAYS_OF_WEEK[now.getDay()];
    const dateStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
    return {
        formatted: `${hh}:${mm}`,
        formattedWithSec: `${hh}:${mm}:${ss}`,
        dayName,
        dateStr
    };
}

/**
 * Generates the compact status bar shown at the top of Smartphone App screens
 */
export function getStatusBar(player) {
    const profile = getPlayerProfile(player);
    const mcTime = getMinecraftTimeInfo(profile.use24Hour);
    const notifs = getPlayerJSON(player, "notifications", []);
    const unreadCount = notifs.filter(n => !n.read).length;

    const alertStr = profile.dndMode ? " §8| §cDND" : unreadCount > 0 ? ` §8| §e!${unreadCount}` : "";
    return `§7${mcTime.formatted} §8| ${statusText(player)}${alertStr}§r`;
}

/**
 * Creates a scrollable Smartphone App screen form (150x200 custom bezel UI).
 * Note: Button index 0 is bound to the physical circular Home/Back button on the bottom bezel!
 * All buttons added after createPhoneForm() start at selection index 1.
 */
export function createPhoneForm(player, appTitle, bodyText = "", themeOverride = null) {
    const profile = getPlayerProfile(player);
    const theme = (themeOverride || profile.uiTheme || "DARK").toUpperCase();
    const validThemes = ["DARK", "LIGHT", "NEON", "EMERALD", "CALL", "LOCK", "PLAY", "VIRUS", "MAP"];
    const activeTheme = validThemes.includes(theme) ? theme : "DARK";

    const form = new ActionFormData();
    form.title(`AMP_${activeTheme}_${appTitle}`);

    const statusBar = getStatusBar(player);
    const fullBody = bodyText ? `${statusBar}\n§8──────────────§r\n${bodyText}` : statusBar;
    form.body(fullBody);

    // Index 0: Hidden from the list and bound to the physical circular Home/Back button at bottom of phone
    form.button("buttonId1982", "textures/phone/button_background/back_button");
    return form;
}

/**
 * Creates a Smartphone Modal Input form (155x200 custom bezel UI)
 */
export function createPhoneModal(modalTitle) {
    const modal = new ModalFormData();
    modal.title(`AMP_MODAL_${modalTitle}`);
    return modal;
}

/**
 * Plays a sound on the player's device safely
 */
export function playPhoneSound(player, soundId = "random.click", pitch = 1.2, volume = 0.7) {
    try {
        player.playSound(soundId, { pitch, volume });
    } catch {
        try {
            player.runCommand(`playsound ${soundId} @s ~ ~ ~ ${volume} ${pitch}`);
        } catch {}
    }
}

/**
 * Plays the user's configured ringtone or notification sound
 */
export function playConfiguredRingtone(player, isCall = false) {
    const profile = getPlayerProfile(player);
    if (profile.dndMode || !profile.notifSoundEnabled) return;
    const tone = RINGTONE_LIST[profile.ringtoneIndex] || RINGTONE_LIST[0];
    playPhoneSound(player, tone.id, isCall ? tone.pitch : tone.pitch + 0.15, 0.85);
}
