// Author: HumanlyInfinite
// Phone OS home screens (imported from the Actual Mobile Phone add-on), wired to Telecom Craft.
import { ActionFormData } from "@minecraft/server-ui";
import {
    getPlayerProfile,
    savePlayerProfile,
    getPlayerJSON,
    getActivePhoneId
} from "./storage.js";
import {
    createPhoneForm,
    createPhoneModal,
    playPhoneSound,
    getMinecraftTimeInfo,
    getRealWorldTimeInfo
} from "./ui_manager.js";
import { openNotificationCenter } from "./notifications.js";
import { openCalculatorApp } from "../apps/calculator_app.js";
import { openNotesApp } from "../apps/notes_app.js";
import { openClockApp } from "../apps/clock_app.js";
import { openMapsApp } from "../apps/maps_app.js";
import { openCameraApp, openGalleryApp } from "../apps/camera_app.js";
import { openFlashlightApp, togglePlayerFlashlight, isFlashlightOn } from "../apps/flashlight_app.js";
import { openThemeWallpaperPicker, openSettingsApp } from "../apps/customization_app.js";
import {
    openBulletinApp,
    openMusicApp,
    openMinesGameApp,
    openCyberPetApp,
    openTicTacToeApp,
    openMemoryGameApp
} from "../apps/extra_apps.js";
import { getCall } from "../../phone/calls.js";
import { unreadCount } from "../../phone/sms.js";
import { openSmartApp, setSmartHome } from "../../phone/smart.js";
import { getProfile as tcProfile } from "../../phone/profile.js";
import { openBrowser } from "../../craftnet/browser.js";
import { openTelecomMenu, setSmartRenderer } from "../../tycoon/menu.js";
import { icon, iconFor } from "../../lib/icons.js";
import { showForm } from "../../phone/ui.js";
import { launchOnline, smartBattery, statusText, connection } from "../tc/bridge.js";

// Telecom Craft apps return to the phone OS home screen
setSmartHome(p => openHomeScreenPage1(p));

/** Error / info screen in the phone OS skin with one OK row. */
function phoneNotice(player, title, body, back) {
    const form = createPhoneForm(player, title, body);
    form.button("OK", icon("ok"));
    form.show(player).then(res => {
        if (res.canceled) return;
        back(player);
    });
}

/** Runs an online app through the network gate. */
function online(player, appId, back, open) {
    launchOnline(player, appId, back, open, phoneNotice).catch(e => console.warn(`[Telecom Craft] app error: ${e}`));
}

/** Telecom Craft's own apps (calls, texts, contacts...) on the phone network. */
function tcApp(player, app) {
    openSmartApp(player, app);
}

function openCraftnet(player, start, back) {
    online(player, "browser", back, p => {
        openBrowser(p, { device: "smart", start }).then(() => { if (p.isValid) back(p); });
    });
}

/** Telecom Craft Menu screens drawn in this phone's skin. */
const backed = new Set();
setSmartRenderer({
    async list(player, s) {
        backed.delete(player.id);
        const form = createPhoneForm(player, String(s.title).replace(/§./g, "").slice(0, 28), s.body ?? "");
        const rows = s.items.map(it => (typeof it === "string" ? { label: it } : it));
        for (const r of rows) {
            const ic = r.icon ? icon(r.icon) : iconFor(r.label);
            if (ic) form.button(r.label, ic); else form.button(r.label);
        }
        const res = await showForm(player, form);
        if (!res || res.canceled || res.selection === undefined) return null;
        if (res.selection === 0) { backed.add(player.id); return -1; }
        return res.selection - 1;
    }
});

function openTelecom(player, back) {
    online(player, "telecom", back, p => {
        openTelecomMenu(p, "smart").then(() => { if (p.isValid && backed.has(p.id)) { backed.delete(p.id); back(p); } });
    });
}

// Tracks players who have unlocked a specific physical phone's PIN during this session
const unlockedSessionMap = new Map();

function getUnlockKey(player) {
    return `${player.id}:${getActivePhoneId(player)}`;
}

/**
 * Entry point when a player uses their Smartphone item
 */
export function launchSmartphoneOS(player, itemVariantIndex = null) {
    const profile = getPlayerProfile(player);

    // Sync held item case color if opened with a specific phone variant
    if (typeof itemVariantIndex === "number" && itemVariantIndex >= 0 && itemVariantIndex <= 9) {
        if (profile.caseVariant !== itemVariantIndex) {
            profile.caseVariant = itemVariantIndex;
            savePlayerProfile(player, profile);
        }
    }

    // Telecom Craft battery (charged on a Charging Dock)
    if (smartBattery(player) <= 0) {
        openDeadBatteryScreen(player);
        return;
    }

    // An incoming / active call takes over the screen
    if (getCall(player)) {
        tcApp(player, "phone");
        return;
    }

    // Check Lock Screen / PIN security (keyed per physical device ID!)
    if (profile.lockScreenEnabled && !unlockedSessionMap.get(getUnlockKey(player))) {
        openLockScreen(player);
        return;
    }

    openHomeScreenPage1(player);
}

function openDeadBatteryScreen(player) {
    const form = createPhoneForm(
        player,
        "Battery Empty (0%)",
        "§c BATTERY EMPTY\n§7The phone has shut down.\n\nPut it on a powered §aCharging Dock§7 (use the phone on the dock, or stand next to it) to charge it.",
        "LOCK"
    );
    form.show(player);
}

/**
 * Stage 1 & 15: Lock Screen with Clock, Notification Summary & Optional PIN Authentication
 */
export function openLockScreen(player) {
    const profile = getPlayerProfile(player);
    const mc = getMinecraftTimeInfo(profile.use24Hour);
    const irl = getRealWorldTimeInfo(profile);
    const notifs = getPlayerJSON(player, "notifications", []);
    const unreadNotifs = notifs.filter(n => !n.read);

    const lines = [
        `§b ${profile.phoneName}`,
        `§7Owner: §f${profile.ownerName} §8(#${profile.phoneNumber})`,
        `§8──────────────`,
        `§e World Time: §f§l${mc.formatted}§r §7(Day ${mc.mcDay} - ${mc.dayOfWeek})`,
        `§b Real Time: §f${irl.formatted} §7(${irl.dateStr})`,
        `§8──────────────`
    ];

    if (unreadNotifs.length === 0) {
        lines.push(`§7! No new notifications`);
    } else {
        lines.push(`§e! ${unreadNotifs.length} Unread Notification(s):`);
        unreadNotifs.slice(0, 3).forEach(n => {
            lines.push(`§8 • §f${n.title}: §7${n.message.slice(0, 22)}`);
        });
    }

    const form = createPhoneForm(player, "Lock Screen", lines.join("\n"), "LOCK");
    form.button(
        profile.pinCode ? "§a Enter PIN to Unlock" : "§a Swipe / Tap to Unlock",
        "textures/phone/ui/lock"
    );
    form.button("§e Toggle Flashlight", "textures/phone/icon/flashlight_app");
    form.button("§b Quick Camera", "textures/phone/icon/camera_app");

    form.show(player).then(res => {
        if (res.canceled || res.selection === 0) return;
        if (res.selection === 1) {
            if (!profile.pinCode) {
                unlockedSessionMap.set(getUnlockKey(player), true);
                playPhoneSound(player, "random.orb", 1.4, 0.7);
                openHomeScreenPage1(player);
            } else {
                const modal = createPhoneModal("Enter Security PIN");
                modal.textField(`PIN for ${profile.phoneName}`, "Enter your PIN code...");
                modal.show(player).then(mRes => {
                    if (mRes.canceled || !mRes.formValues) {
                        openLockScreen(player);
                        return;
                    }
                    const entered = String(mRes.formValues[0] || "").trim();
                    if (entered === profile.pinCode) {
                        unlockedSessionMap.set(getUnlockKey(player), true);
                        playPhoneSound(player, "random.levelup", 1.4, 0.8);
                        openHomeScreenPage1(player);
                    } else {
                        playPhoneSound(player, "note.bass", 0.8, 0.9);
                        try {
                            player.onScreenDisplay.setActionBar("§c Incorrect PIN Code!");
                        } catch {}
                        openLockScreen(player);
                    }
                });
            }
            return;
        }
        if (res.selection === 2) {
            togglePlayerFlashlight(player, false);
            openLockScreen(player);
            return;
        }
        if (res.selection === 3) {
            openCameraApp(player, p => openLockScreen(p));
        }
    });
}

/**
 * Stage 1 & 2: Home Screen Page 1 (`phoneScreen1`..`10` visual layout)
 */
export function openHomeScreenPage1(player) {
    const profile = getPlayerProfile(player);
    const wp = Math.max(1, Math.min(10, profile.wallpaper || 1));
    const mc = getMinecraftTimeInfo(profile.use24Hour);

    const notifs = getPlayerJSON(player, "notifications", []);
    const unreadNotifs = notifs.filter(n => !n.read).length;
    const unreadDms = unreadCount(player) + (tcProfile(player).missed ?? 0);
    const totalAlerts = unreadNotifs + unreadDms;

    const batTxt = `${Math.round(smartBattery(player))}%`;
    const topBarLabel = totalAlerts > 0 ? `! ${totalAlerts} Alert(s) • ${batTxt}` : `Control • ${batTxt}`;

    const gui = new ActionFormData();
    gui.title(`phoneScreen${wp}`);
    gui.body(mc.formatted);

    // 0: Bottom physical circular Home button
    gui.button("back");

    // 1..4: Page 1 Featured App Row
    gui.button("Contacts", "textures/phone/icon/contacts_app");
    gui.button("Maps", "textures/phone/icon/maps_app");
    gui.button("Notes", "textures/phone/icon/notes_app");
    gui.button("Calc", "textures/phone/icon/caculator_app");

    // 5: Top Quick Control & Search Bar
    gui.button(topBarLabel, "textures/phone/button_background/search_icon");

    // 6..9: Bottom Pinned Dock (Calls, Messages, Camera, Settings)
    gui.button("", "textures/phone/icon/call_app");
    gui.button("", "textures/phone/icon/msg_app");
    gui.button("", "textures/phone/icon/camera_app");
    gui.button("", "textures/phone/icon/setting_app");

    // 10..12: Page Indicator Dots
    gui.button("pointer1", "textures/phone/button_background/pointer_button_point");
    gui.button("pointer2");
    gui.button("pointer3");

    // 13..14: Left / Right Page Arrows
    gui.button("SilderL");
    gui.button("SilderR");

    // 15: Day & Status Subtitle Widget
    gui.button(`${mc.shortDay} D${mc.mcDay}`);

    gui.show(player).then(result => {
        if (result.canceled || result.selection === 0) return;
        const s = result.selection;
        playPhoneSound(player, "random.click", 1.4, 0.45);

        if (s === 1) return tcApp(player, "contacts");
        if (s === 2) return online(player, "maps", openHomeScreenPage1, openMapsApp);
        if (s === 3) return openNotesApp(player, openHomeScreenPage1);
        if (s === 4) return openCalculatorApp(player, openHomeScreenPage1);
        if (s === 5) return openQuickSettingsPanel(player, openHomeScreenPage1);
        if (s === 6) return tcApp(player, "phone");
        if (s === 7) return tcApp(player, "messages");
        if (s === 8) return openCameraApp(player, openHomeScreenPage1);
        if (s === 9) return openSettingsApp(player, openHomeScreenPage1);
        if (s === 10) return openHomeScreenPage1(player);
        if (s === 11 || s === 14) return openHomeScreenPage2(player, 1);
        if (s === 12 || s === 13) return openHomeScreenPage2(player, 2);
        if (s === 15) return openClockApp(player, openHomeScreenPage1);
    });
}

/**
 * Stage 2: Home Screen Page 2 & Page 3 (`phoneScreen2_1`..`10` 8-app grid + 4-app dock)
 * pointer = 1 -> Page 2 (Core Utilities & Services)
 * pointer = 2 -> Page 3 (Multiplayer, Arcade & Tools)
 */
export function openHomeScreenPage2(player, pointer = 1) {
    const profile = getPlayerProfile(player);
    const wp = Math.max(1, Math.min(10, profile.wallpaper || 1));

    const gui = new ActionFormData();
    gui.title(`phoneScreen2_${wp}`);

    // 0: Bottom physical circular Home button -> returns to Page 1
    gui.button("back");

    // 1..4: Bottom Pinned Dock (Calls, Messages, Camera, Settings)
    gui.button("", "textures/phone/icon/call_app");
    gui.button("", "textures/phone/icon/msg_app");
    gui.button("", "textures/phone/icon/camera_app");
    gui.button("", "textures/phone/icon/setting_app");

    // 5..7: Page Indicator Dots
    gui.button("pointer1");
    if (pointer === 1) {
        gui.button("pointer2", "textures/phone/button_background/pointer_button_point");
        gui.button("pointer3");
    } else {
        gui.button("pointer2");
        gui.button("pointer3", "textures/phone/button_background/pointer_button_point");
    }

    // 8..9: Left / Right Page Arrows
    gui.button("SilderL");
    gui.button("SilderR");

    // 10..17: 8 App Icons (4x2 Grid)
    if (pointer === 1) {
        gui.button("Clock", "textures/phone/icon/clock_app");
        gui.button("Torch", "textures/phone/icon/flashlight_app");
        gui.button("Gallery", "textures/phone/icon/gallery_app");
        gui.button("Alerts", "textures/phone/icon/notif_app");
        gui.button("Themes", "textures/phone/icon/theme_app");
        gui.button("Bank", "textures/phone/icon/bank_app");
        gui.button("Shop", "textures/phone/icon/shop_app");
        gui.button("Music", "textures/phone/icon/spotify");
    } else {
        gui.button("Browser", "textures/phone/icon/edge_app");
        gui.button("News", "textures/phone/icon/bulletin_app");
        gui.button("Mines", "textures/phone/icon/profile_app");
        gui.button("Bunny", "textures/phone/icon/game_12");
        gui.button("TicTac", "textures/phone/icon/tictac_app");
        gui.button("Memory", "textures/phone/icon/memory_app");
        gui.button("Lock", "textures/phone/ui/lock");
        gui.button("Telecom", "textures/phone/icon/telecom_app");
    }

    const returnHere = p => openHomeScreenPage2(p, pointer);

    gui.show(player).then(result => {
        if (result.canceled) return;
        const s = result.selection;
        playPhoneSound(player, "random.click", 1.4, 0.45);

        if (s === 0 || s === 5) return openHomeScreenPage1(player);
        if (s === 1) return tcApp(player, "phone");
        if (s === 2) return tcApp(player, "messages");
        if (s === 3) return openCameraApp(player, returnHere);
        if (s === 4) return openSettingsApp(player, returnHere);
        if (s === 6) return openHomeScreenPage2(player, 1);
        if (s === 7) return openHomeScreenPage2(player, 2);
        if (s === 8) {
            if (pointer === 1) return openHomeScreenPage1(player);
            return openHomeScreenPage2(player, 1);
        }
        if (s === 9) {
            if (pointer === 1) return openHomeScreenPage2(player, 2);
            return openHomeScreenPage1(player);
        }

        if (pointer === 1) {
            if (s === 10) return openClockApp(player, returnHere);
            if (s === 11) return openFlashlightApp(player, returnHere);
            if (s === 12) return openGalleryApp(player, returnHere);
            if (s === 13) return openNotificationCenter(player, returnHere);
            if (s === 14) return openThemeWallpaperPicker(player, returnHere, "Home");
            if (s === 15) return openCraftnet(player, "craft://bank", returnHere);
            if (s === 16) return openCraftnet(player, "craft://market", returnHere);
            if (s === 17) return online(player, "music", returnHere, openMusicApp);
        } else {
            if (s === 10) return openCraftnet(player, "craft://home", returnHere);
            if (s === 11) return online(player, "news", returnHere, openBulletinApp);
            if (s === 12) return openMinesGameApp(player, returnHere);
            if (s === 13) return openCyberPetApp(player, returnHere, 0);
            if (s === 14) return online(player, "tictac", returnHere, openTicTacToeApp);
            if (s === 15) return openMemoryGameApp(player, returnHere);
            if (s === 16) {
                unlockedSessionMap.set(getUnlockKey(player), false);
                return openLockScreen(player);
            }
            if (s === 17) return openTelecom(player, returnHere);
        }
    });
}

/**
 * Stage 2 & 11: Quick Settings Control Center & Global App/Contact Search Panel
 */
export function openQuickSettingsPanel(player, returnHomeFn) {
    const profile = getPlayerProfile(player);
    const torchOn = isFlashlightOn(player);
    const notifs = getPlayerJSON(player, "notifications", []);
    const unread = notifs.filter(n => !n.read).length;

    const body = [
        `§b QUICK CONTROL CENTER`,
        `§fDevice: §e${profile.phoneName} §7(#${profile.phoneNumber})`,
        `§fFlashlight: ${torchOn ? "§aON " : "§7OFF"}  §8|  §fDND: ${profile.dndMode ? "§cON x" : "§aOFF !"}`,
        `§fBattery: §a${Math.round(smartBattery(player))}%  §8|  §f${connection(player).label}`
    ].join("\n");

    const form = createPhoneForm(player, "Control Center", body);
    form.button(`§e! Notifications (${unread} Unread)`, "textures/phone/icon/notif_app");
    form.button(
        torchOn ? "§c Turn Flashlight OFF" : "§a Turn Flashlight ON",
        "textures/phone/icon/flashlight_app"
    );
    form.button(
        profile.dndMode ? "§a! Disable Do Not Disturb" : "§cx Enable Do Not Disturb",
        "textures/phone/icon/notif_app"
    );
    form.button("§b Global App & Contact Search", "textures/phone/button_background/search_icon");
    form.button("§d Change Wallpaper / Theme", "textures/phone/icon/theme_app");
    form.button("§6 Lock Phone Screen", "textures/phone/ui/lock");
    form.button("§7◄ Home Screen", "textures/phone/button_background/arrow_icon");

    form.show(player).then(res => {
        if (res.canceled) return;
        if (res.selection === 0 || res.selection === 7) {
            if (returnHomeFn) returnHomeFn(player);
            return;
        }
        if (res.selection === 1) {
            openNotificationCenter(player, () => openQuickSettingsPanel(player, returnHomeFn));
            return;
        }
        if (res.selection === 2) {
            togglePlayerFlashlight(player, false);
            openQuickSettingsPanel(player, returnHomeFn);
            return;
        }
        if (res.selection === 3) {
            profile.dndMode = !profile.dndMode;
            savePlayerProfile(player, profile);
            playPhoneSound(player, "random.click", 1.4, 0.6);
            openQuickSettingsPanel(player, returnHomeFn);
            return;
        }
        if (res.selection === 4) {
            openGlobalPhoneSearch(player, returnHomeFn);
            return;
        }
        if (res.selection === 5) {
            openThemeWallpaperPicker(player, returnHomeFn, "Home");
            return;
        }
        if (res.selection === 6) {
            unlockedSessionMap.set(getUnlockKey(player), false);
            openLockScreen(player);
        }
    });
}

function openGlobalPhoneSearch(player, returnHomeFn) {
    const modal = createPhoneModal("Phone Search");
    modal.textField("Search Apps, Contacts or Notes", "e.g. Maps, Camera, Steve...");

    modal.show(player).then(res => {
        if (res.canceled || !res.formValues) {
            openHomeScreenPage1(player);
            return;
        }
        const q = String(res.formValues[0] || "").trim().toLowerCase();
        if (!q) {
            openHomeScreenPage1(player);
            return;
        }

        if (q.includes("calc")) return openCalculatorApp(player, returnHomeFn);
        if (q.includes("cam") || q.includes("photo")) return openCameraApp(player, returnHomeFn);
        if (q.includes("gal")) return openGalleryApp(player, returnHomeFn);
        if (q.includes("map") || q.includes("gps") || q.includes("coord") || q.includes("way")) return online(player, "maps", returnHomeFn, openMapsApp);
        if (q.includes("msg") || q.includes("text") || q.includes("sms")) return tcApp(player, "messages");
        if (q.includes("call") || q.includes("dial") || q.includes("phone")) return tcApp(player, "phone");
        if (q.includes("contact") || q.includes("people")) return tcApp(player, "contacts");
        if (q.includes("clock") || q.includes("time") || q.includes("timer") || q.includes("alarm")) return openClockApp(player, returnHomeFn);
        if (q.includes("flash") || q.includes("torch") || q.includes("light")) return openFlashlightApp(player, returnHomeFn);
        if (q.includes("bank") || q.includes("money") || q.includes("credit")) return openCraftnet(player, "craft://bank", returnHomeFn);
        if (q.includes("web") || q.includes("browser") || q.includes("craft")) return openCraftnet(player, "craft://home", returnHomeFn);
        if (q.includes("shop") || q.includes("buy") || q.includes("store") || q.includes("market")) return openCraftnet(player, "craft://market", returnHomeFn);
        if (q.includes("telecom") || q.includes("enterprise") || q.includes("business")) return openTelecom(player, returnHomeFn);
        if (q.includes("guide") || q.includes("help")) return tcApp(player, "guide");
        if (q.includes("music") || q.includes("song") || q.includes("spot")) return online(player, "music", returnHomeFn, openMusicApp);
        if (q.includes("mine") || q.includes("game")) return openMinesGameApp(player, returnHomeFn);
        if (q.includes("news") || q.includes("bul")) return online(player, "news", returnHomeFn, openBulletinApp);
        if (q.includes("set") || q.includes("theme") || q.includes("wall") || q.includes("case")) return openSettingsApp(player, returnHomeFn);
        if (q.includes("note")) return openNotesApp(player, returnHomeFn, "");

        // Otherwise: contacts
        tcApp(player, "contacts");
    });
}
