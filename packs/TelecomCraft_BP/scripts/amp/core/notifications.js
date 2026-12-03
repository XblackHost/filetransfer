// Author: HumanlyInfinite
import { world } from "@minecraft/server";
import {
    getPlayerProfile,
    savePlayerProfile,
    getPlayerJSON,
    setPlayerJSON,
    getWorldJSON,
    setWorldJSON
} from "./storage.js";
import {
    createPhoneForm,
    createPhoneModal,
    playConfiguredRingtone,
    playPhoneSound,
    getMinecraftTimeInfo
} from "./ui_manager.js";

const APP_ICONS = {
    messages: "textures/phone/icon/msg_app",
    calls: "textures/phone/icon/call_app",
    gps: "textures/phone/icon/maps_app",
    bank: "textures/phone/icon/bank_app",
    clock: "textures/phone/icon/clock_app",
    bulletin: "textures/phone/icon/bulletin_app",
    system: "textures/phone/icon/notif_app"
};

/**
 * Pushes a notification to a player (online or offline).
 * If the player is online, delivers immediately and shows a non-intrusive toast if not in DND.
 * If the player is offline, queues it in World Dynamic Properties for delivery upon join.
 */
export function pushNotification(targetNameOrPlayer, appCategory, title, message, silent = false) {
    const mcTime = getMinecraftTimeInfo(true);
    const notifObj = {
        id: `n_${Date.now()}_${Math.floor(Math.random() * 9999)}`,
        app: appCategory || "system",
        title,
        message,
        time: mcTime.formatted,
        day: mcTime.mcDay,
        read: false,
        timestamp: Date.now()
    };

    let targetPlayer = null;
    let targetName = "";

    if (typeof targetNameOrPlayer === "string") {
        targetName = targetNameOrPlayer;
        targetPlayer = world.getAllPlayers().find(p => p.name.toLowerCase() === targetName.toLowerCase()) || null;
    } else if (targetNameOrPlayer && targetNameOrPlayer.name) {
        targetPlayer = targetNameOrPlayer;
        targetName = targetPlayer.name;
    }

    if (targetPlayer) {
        const profile = getPlayerProfile(targetPlayer);
        // Check per-app notification toggle
        if (profile.appNotifs && profile.appNotifs[appCategory] === false) {
            return;
        }
        const list = getPlayerJSON(targetPlayer, "notifications", []);
        // Prevent duplicate notification spam within 2 seconds
        const isDup = list.some(
            n => n.title === title && n.message === message && Math.abs(notifObj.timestamp - n.timestamp) < 2000
        );
        if (isDup) return;

        list.unshift(notifObj);
        if (list.length > 40) list.length = 40;
        setPlayerJSON(targetPlayer, "notifications", list);

        if (!silent && !profile.dndMode) {
            playConfiguredRingtone(targetPlayer, appCategory === "calls");
            try {
                targetPlayer.onScreenDisplay.setActionBar(`§b [${title}] §f${message}`);
            } catch {}
            try {
                targetPlayer.sendMessage(`§8[§b Phone§8] §e${title}§7: §f${message}`);
            } catch {}
        }
    } else if (targetName) {
        // Queue for offline player
        const offlineQueues = getWorldJSON("offline_notifs", {});
        const key = targetName.toLowerCase();
        if (!offlineQueues[key]) offlineQueues[key] = [];
        offlineQueues[key].unshift(notifObj);
        if (offlineQueues[key].length > 30) offlineQueues[key].length = 30;
        setWorldJSON("offline_notifs", offlineQueues);
    }
}

/**
 * Flushes any queued offline notifications when a player joins/spawns
 */
export function deliverQueuedNotifications(player) {
    const offlineQueues = getWorldJSON("offline_notifs", {});
    const key = player.name.toLowerCase();
    const pending = offlineQueues[key];
    if (pending && pending.length > 0) {
        const list = getPlayerJSON(player, "notifications", []);
        const combined = [...pending, ...list].slice(0, 40);
        setPlayerJSON(player, "notifications", combined);
        delete offlineQueues[key];
        setWorldJSON("offline_notifs", offlineQueues);

        const profile = getPlayerProfile(player);
        if (!profile.dndMode) {
            playConfiguredRingtone(player, false);
            try {
                player.sendMessage(`§8[§b Phone§8] §aYou have §e${pending.length} §anew notification(s) while offline!`);
            } catch {}
        }
    }
}

/**
 * Opens the Notification Center App inside the smartphone UI
 */
export function openNotificationCenter(player, returnHomeFn) {
    const list = getPlayerJSON(player, "notifications", []);
    const unread = list.filter(n => !n.read).length;

    const body = list.length === 0
        ? "§7No notifications yet.\nIncoming messages, calls, GPS shares, bank alerts, and reminders appear here."
        : `§eUnread: §f${unread}  §8|  §7Total: §f${list.length}`;

    const form = createPhoneForm(player, "Notifications", body);
    form.button("§a✓ Mark All as Read", "textures/phone/ui/online");
    form.button("§c Clear All History", "textures/phone/ui/trash");
    form.button("§b⚙ Notification Settings", "textures/phone/icon/setting_app");

    list.forEach(n => {
        const badge = n.read ? "§7" : "§e● §f";
        const icon = APP_ICONS[n.app] || APP_ICONS.system;
        form.button(`${badge}${n.title}\n§8[Day ${n.day} ${n.time}] §7${n.message.slice(0, 22)}`, icon);
    });

    form.show(player).then(res => {
        if (res.canceled) return;
        if (res.selection === 0) {
            if (returnHomeFn) returnHomeFn(player);
            return;
        }
        if (res.selection === 1) {
            list.forEach(n => (n.read = true));
            setPlayerJSON(player, "notifications", list);
            playPhoneSound(player, "random.orb", 1.3, 0.6);
            openNotificationCenter(player, returnHomeFn);
            return;
        }
        if (res.selection === 2) {
            setPlayerJSON(player, "notifications", []);
            playPhoneSound(player, "random.fizz", 1.2, 0.6);
            openNotificationCenter(player, returnHomeFn);
            return;
        }
        if (res.selection === 3) {
            openNotificationSettings(player, returnHomeFn);
            return;
        }
        const idx = res.selection - 4;
        if (idx >= 0 && idx < list.length) {
            viewSingleNotification(player, idx, returnHomeFn);
        }
    });
}

function viewSingleNotification(player, index, returnHomeFn) {
    const list = getPlayerJSON(player, "notifications", []);
    const item = list[index];
    if (!item) {
        openNotificationCenter(player, returnHomeFn);
        return;
    }
    item.read = true;
    setPlayerJSON(player, "notifications", list);

    const detail = `§bApp: §f${item.app.toUpperCase()}\n§bTime: §fDay ${item.day} at ${item.time}\n§bTitle: §e${item.title}\n\n§f${item.message}`;
    const form = createPhoneForm(player, "Alert Detail", detail);
    form.button("§c Delete Notification", "textures/phone/ui/trash");
    form.button("§7◄ Back to Alerts", "textures/phone/button_background/arrow_icon");

    form.show(player).then(res => {
        if (res.canceled) return;
        if (res.selection === 1) {
            list.splice(index, 1);
            setPlayerJSON(player, "notifications", list);
        }
        openNotificationCenter(player, returnHomeFn);
    });
}

export function openNotificationSettings(player, returnHomeFn) {
    const profile = getPlayerProfile(player);
    const modal = createPhoneModal("Alert Settings");
    modal.toggle("Do Not Disturb (Silence All)", { defaultValue: Boolean(profile.dndMode) });
    modal.toggle("Notification Sound Chimes", { defaultValue: Boolean(profile.notifSoundEnabled) });
    modal.toggle("Messages & Group Alerts", { defaultValue: Boolean(profile.appNotifs.messages !== false) });
    modal.toggle("Incoming Call Alerts", { defaultValue: Boolean(profile.appNotifs.calls !== false) });
    modal.toggle("GPS Location Share Alerts", { defaultValue: Boolean(profile.appNotifs.gps !== false) });
    modal.toggle("Emerald Bank Alerts", { defaultValue: Boolean(profile.appNotifs.bank !== false) });
    modal.toggle("Timer & Alarm Alerts", { defaultValue: Boolean(profile.appNotifs.clock !== false) });
    modal.toggle("Server Bulletin Alerts", { defaultValue: Boolean(profile.appNotifs.bulletin !== false) });

    modal.show(player).then(res => {
        if (res.canceled || !res.formValues) {
            openNotificationCenter(player, returnHomeFn);
            return;
        }
        profile.dndMode = Boolean(res.formValues[0]);
        profile.notifSoundEnabled = Boolean(res.formValues[1]);
        profile.appNotifs = {
            messages: Boolean(res.formValues[2]),
            calls: Boolean(res.formValues[3]),
            gps: Boolean(res.formValues[4]),
            bank: Boolean(res.formValues[5]),
            clock: Boolean(res.formValues[6]),
            bulletin: Boolean(res.formValues[7])
        };
        savePlayerProfile(player, profile);
        playPhoneSound(player, "random.orb", 1.4, 0.7);
        openNotificationCenter(player, returnHomeFn);
    });
}
