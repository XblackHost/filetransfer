// Author: HumanlyInfinite
import { smartBattery, connection } from "../tc/bridge.js";
import { SUGGEST_TEXT } from "../../config.js";
import { openSmartApp } from "../../phone/smart.js";
import { ActionFormData } from "@minecraft/server-ui";
import {
    getPlayerProfile,
    savePlayerProfile,
    swapHeldPhoneCaseColor,
    PHONE_COLOR_NAMES,
    RINGTONE_LIST
} from "../core/storage.js";
import {
    createPhoneForm,
    createPhoneModal,
    playPhoneSound
} from "../core/ui_manager.js";
import { openNotificationSettings } from "../core/notifications.js";

/**
 * Stage 5: Visual Wallpaper Gallery (`theme_application` custom 2-column thumbnail UI)
 */
export function openThemeWallpaperPicker(player, returnHomeFn, tabState = "Home") {
    const profile = getPlayerProfile(player);
    const gui = new ActionFormData();
    gui.title("theme_application");
    gui.button("back", "textures/phone/button_background/arrow_icon");

    if (tabState === "Home") {
        gui.button("Home", "textures/phone/button_background/icon_home");
        gui.button("New", "textures/phone/button_background/icon_creeper_1");
        for (let w = 1; w <= 8; w++) {
            gui.button(`wallpaper ${w}`, `textures/phone/theme_app/${w}_w`);
        }
    } else {
        gui.button("Home", "textures/phone/button_background/icon_home_1");
        gui.button("New", "textures/phone/button_background/icon_creeper");
        gui.button("wallpaper 9", "textures/phone/theme_app/9_w");
        gui.button("wallpaper 10", "textures/phone/theme_app/10_w");
        gui.button("wallpaper 1", "textures/phone/theme_app/1_w");
        gui.button("wallpaper 5", "textures/phone/theme_app/5_w");
        gui.button("wallpaper 6", "textures/phone/theme_app/6_w");
        gui.button("wallpaper 7", "textures/phone/theme_app/7_w");
        gui.button("wallpaper 8", "textures/phone/theme_app/8_w");
    }

    gui.show(player).then(result => {
        if (result.canceled) return;
        if (result.selection === 0) {
            if (returnHomeFn) returnHomeFn(player);
            return;
        }
        if (result.selection === 1) {
            openThemeWallpaperPicker(player, returnHomeFn, "Home");
            return;
        }
        if (result.selection === 2) {
            openThemeWallpaperPicker(player, returnHomeFn, "New");
            return;
        }

        let chosenWallpaper = profile.wallpaper || 1;
        if (tabState === "Home" && result.selection >= 3) {
            chosenWallpaper = result.selection - 2; // 1..8
        } else if (tabState === "New") {
            const mapNew = { 3: 9, 4: 10, 5: 1, 6: 5, 7: 6, 8: 7, 9: 8 };
            chosenWallpaper = mapNew[result.selection] || 1;
        }

        profile.wallpaper = chosenWallpaper;
        savePlayerProfile(player, profile);
        playPhoneSound(player, "random.orb", 1.4, 0.8);
        try {
            player.onScreenDisplay.setActionBar(`§a Wallpaper #${chosenWallpaper} Applied!`);
        } catch {}
        if (returnHomeFn) returnHomeFn(player);
    });
}

/**
 * Stage 1, 5 & 13: Full Settings & Customization Hub
 */
export function openSettingsApp(player, returnHomeFn) {
    const profile = getPlayerProfile(player);
    const caseName = PHONE_COLOR_NAMES[profile.caseVariant] || PHONE_COLOR_NAMES[0];
    const ringtone = RINGTONE_LIST[profile.ringtoneIndex] || RINGTONE_LIST[0];

    const body = [
        `§bDevice: §f${profile.phoneName}`,
        `§bOwner: §f${profile.ownerName} §7(#${profile.phoneNumber})`,
        `§bWallpaper: §a#${profile.wallpaper}  §8|  §bUI Theme: §d${profile.uiTheme}`,
        `§bRingtone: §f${ringtone.name}`,
        `§bSecurity: ${profile.pinCode ? "§a PIN Protected" : "§7 No PIN"}`,
        `§bBattery: §a${Math.round(smartBattery(player))}%  §8|  §b${connection(player).label}`
    ].join("\n");

    const form = createPhoneForm(player, "Settings", body);
    form.button("§d Wallpapers Studio (10 Designs)", "textures/phone/icon/theme_app");
    form.button("§b Calls, SIM & Ringtone", "textures/phone/icon/call_app");
    form.button("§e Interface Theme (Dark/Light/Neon)", "textures/phone/icon/theme_app");
    form.button("§a Notification Sound", "textures/phone/icon/spotify");
    form.button("§f Device Name & Time Format", "textures/phone/icon/notes_app");
    form.button("§6 Security, PIN & Lock Screen", "textures/phone/ui/lock");
    form.button("§2 Battery & Network", "textures/phone/ui/battery");
    form.button("§c! Notification Preferences", "textures/phone/icon/notif_app");
    form.button("§7i About Actual Mobile Phone", "textures/phone/icon/setting_app");
    form.button("§b Suggest Features & Help", "textures/phone/icon/msg_app");

    form.show(player).then(res => {
        if (res.canceled) return;
        if (res.selection === 0) {
            if (returnHomeFn) returnHomeFn(player);
            return;
        }
        if (res.selection === 1) {
            openThemeWallpaperPicker(player, () => openSettingsApp(player, returnHomeFn), "Home");
            return;
        }
        if (res.selection === 2) {
            openSmartApp(player, "settings");
            return;
        }
        if (res.selection === 3) {
            openUiThemePicker(player, returnHomeFn);
            return;
        }
        if (res.selection === 4) {
            openRingtonePicker(player, returnHomeFn);
            return;
        }
        if (res.selection === 5) {
            openDeviceIdentityModal(player, returnHomeFn);
            return;
        }
        if (res.selection === 6) {
            openSecurityPinModal(player, returnHomeFn);
            return;
        }
        if (res.selection === 7) {
            openBatterySettingsScreen(player, returnHomeFn);
            return;
        }
        if (res.selection === 8) {
            openNotificationSettings(player, () => openSettingsApp(player, returnHomeFn));
            return;
        }
        if (res.selection === 10) {
            const f = createPhoneForm(player, "Suggest Features", SUGGEST_TEXT);
            f.button("§7◄ Back to Settings", "textures/phone/button_background/arrow_icon");
            f.show(player).then(r => { if (!r.canceled) openSettingsApp(player, returnHomeFn); });
            return;
        }
        if (res.selection === 9) {
            openAboutDeviceScreen(player, returnHomeFn);
        }
    });
}

function openCaseModelPicker(player, returnHomeFn) {
    const profile = getPlayerProfile(player);
    const current = PHONE_COLOR_NAMES[profile.caseVariant] || PHONE_COLOR_NAMES[0];
    const form = createPhoneForm(
        player,
        "Phone Cases",
        `§7Current 3D Case: §e${current}\n§7Selecting a case updates your held 3D Smartphone model and item icon!`
    );

    PHONE_COLOR_NAMES.forEach((name, idx) => {
        const activeTag = profile.caseVariant === idx ? " §a[EQUIPPED]" : "";
        form.button(`§f${name}${activeTag}`, `textures/items/smartphone_${idx}`);
    });
    form.button("§7◄ Back to Settings", "textures/phone/button_background/arrow_icon");

    form.show(player).then(res => {
        if (res.canceled || res.selection === 0 || res.selection === PHONE_COLOR_NAMES.length + 1) {
            openSettingsApp(player, returnHomeFn);
            return;
        }
        const idx = res.selection - 1;
        if (idx >= 0 && idx < PHONE_COLOR_NAMES.length) {
            profile.caseVariant = idx;
            savePlayerProfile(player, profile);
            // Update held smartphone item in mainhand while preserving physical Device ID & memory!
            swapHeldPhoneCaseColor(player, idx);
            playPhoneSound(player, "random.orb", 1.4, 0.8);
            openSettingsApp(player, returnHomeFn);
        }
    });
}

function openUiThemePicker(player, returnHomeFn) {
    const profile = getPlayerProfile(player);
    const themes = [
        { id: "DARK", label: "Dark OS (Midnight Slate)" },
        { id: "LIGHT", label: "Light OS (Daylight Frost)" },
        { id: "NEON", label: "Cyber Neon (Synthwave)" },
        { id: "EMERALD", label: "Emerald Glass (Survival Green)" }
    ];

    const form = createPhoneForm(
        player,
        "UI Themes",
        `§7Current UI Theme: §b${profile.uiTheme}\n§7Changes the appearance of all scrollable applications.`
    );
    themes.forEach(t => {
        const badge = profile.uiTheme === t.id ? " §a[ACTIVE]" : "";
        form.button(`§f${t.label}${badge}`, "textures/phone/icon/theme_app");
    });
    form.button("§7◄ Back to Settings", "textures/phone/button_background/arrow_icon");

    form.show(player).then(res => {
        if (res.canceled || res.selection === 0 || res.selection === themes.length + 1) {
            openSettingsApp(player, returnHomeFn);
            return;
        }
        const chosen = themes[res.selection - 1];
        if (chosen) {
            profile.uiTheme = chosen.id;
            savePlayerProfile(player, profile);
            playPhoneSound(player, "random.orb", 1.5, 0.8);
        }
        openSettingsApp(player, returnHomeFn);
    });
}

function openRingtonePicker(player, returnHomeFn) {
    const profile = getPlayerProfile(player);
    const form = createPhoneForm(
        player,
        "Ringtones",
        `§7Select a ringtone to preview and set it for incoming calls and notifications:`
    );
    RINGTONE_LIST.forEach((rt, idx) => {
        const badge = profile.ringtoneIndex === idx ? " §a[ACTIVE]" : "";
        form.button(`§b ${rt.name}${badge}`, "textures/phone/icon/spotify");
    });
    form.button("§7◄ Back to Settings", "textures/phone/button_background/arrow_icon");

    form.show(player).then(res => {
        if (res.canceled || res.selection === 0 || res.selection === RINGTONE_LIST.length + 1) {
            openSettingsApp(player, returnHomeFn);
            return;
        }
        const idx = res.selection - 1;
        if (idx >= 0 && idx < RINGTONE_LIST.length) {
            profile.ringtoneIndex = idx;
            savePlayerProfile(player, profile);
            const tone = RINGTONE_LIST[idx];
            playPhoneSound(player, tone.id, tone.pitch, 0.9);
            openRingtonePicker(player, returnHomeFn);
        }
    });
}

function openDeviceIdentityModal(player, returnHomeFn) {
    const profile = getPlayerProfile(player);
    const modal = createPhoneModal("Device Identity");
    modal.textField("Custom Phone Name", "e.g. Steve's Pro Max", { defaultValue: String(profile.phoneName) });
    modal.textField("Owner Signature", "Owner display name", { defaultValue: String(profile.ownerName) });
    modal.toggle("Use 24-Hour Clock Format", { defaultValue: Boolean(profile.use24Hour !== false) });
    modal.toggle("Show Message Timestamps", { defaultValue: Boolean(profile.showTimestamps !== false) });
    modal.toggle("Auto-Off Flashlight in Water", { defaultValue: Boolean(profile.autoFlashlightOff !== false) });

    modal.show(player).then(res => {
        if (!res.canceled && res.formValues) {
            profile.phoneName = String(res.formValues[0] || profile.phoneName).trim();
            profile.ownerName = String(res.formValues[1] || profile.ownerName).trim();
            profile.use24Hour = Boolean(res.formValues[2]);
            profile.showTimestamps = Boolean(res.formValues[3]);
            profile.autoFlashlightOff = Boolean(res.formValues[4]);
            savePlayerProfile(player, profile);
            playPhoneSound(player, "random.orb", 1.4, 0.7);
        }
        openSettingsApp(player, returnHomeFn);
    });
}

function openSecurityPinModal(player, returnHomeFn) {
    const profile = getPlayerProfile(player);
    const modal = createPhoneModal("Device Security");
    modal.toggle("Show Lock Screen on Open", { defaultValue: Boolean(Boolean(profile.lockScreenEnabled)) });
    modal.textField("4-Digit PIN Code (Leave blank for no PIN)", "e.g. 1234", { defaultValue: String(profile.pinCode || "") });

    modal.show(player).then(res => {
        if (!res.canceled && res.formValues) {
            profile.lockScreenEnabled = Boolean(res.formValues[0]);
            const rawPin = String(res.formValues[1] || "").trim();
            profile.pinCode = rawPin;
            if (rawPin.length > 0) {
                profile.lockScreenEnabled = true;
            }
            savePlayerProfile(player, profile);
            playPhoneSound(player, "random.orb", 1.4, 0.7);
        }
        openSettingsApp(player, returnHomeFn);
    });
}

function openBatterySettingsScreen(player, returnHomeFn) {
    const conn = connection(player);
    const body = [
        `§a BATTERY & NETWORK`,
        `§fBattery: §a${Math.round(smartBattery(player))}%`,
        `§fConnection: §b${conn.label}`,
        `§8──────────────`,
        `§7Charge the phone on a powered Charging Dock (use it on the dock, or stand next to one).`,
        `§7Online apps (Maps, Music, News, Bank, Market, Browser, Telecom) need Wi-Fi or 3G+ data. On a slow connection they load slowly, can fail to open and can crash.`
    ].join("\n");

    const form = createPhoneForm(player, "Battery & Network", body);
    form.button("§b Network details", "textures/phone/icon/setting_app");
    form.button("§7◄ Back to Settings", "textures/phone/button_background/arrow_icon");

    form.show(player).then(res => {
        if (res.canceled) return;
        if (res.selection === 1) {
            openSmartApp(player, "settings");
            return;
        }
        openSettingsApp(player, returnHomeFn);
    });
}

function openAboutDeviceScreen(player, returnHomeFn) {
    const profile = getPlayerProfile(player);
    const info = [
        `§b§lACTUAL MOBILE PHONE OS§r`,
        `§7Version: §f3.0 Pro (Bedrock 1.21+)`,
        `§7Device ID: §b${profile.phoneId || "PH-LOCAL"}`,
        `§7Device Name: §e${profile.phoneName}`,
        `§7Owner: §f${profile.ownerName}`,
        `§7Phone Number: §b#${profile.phoneNumber}`,
        `§7Memory: §aStored on this physical phone`,
        `§7Upgrade Tip: §fCraft a §bData Transferer §fto move your bank, contacts & files to a new phone!`
    ].join("\n");

    const form = createPhoneForm(player, "About Device", info);
    form.button("§7◄ Back to Settings", "textures/phone/button_background/arrow_icon");

    form.show(player).then(() => {
        openSettingsApp(player, returnHomeFn);
    });
}
