// Author: HumanlyInfinite
import { world, ItemStack } from "@minecraft/server";

const CHUNK_SIZE = 28000;
const memoryCacheDevice = new Map();
const memoryCacheWorld = new Map();
const activePhoneByPlayer = new Map();

export const PHONE_DATA_KEYS = [
    "profile",
    "bank_balance",
    "contacts",
    "dm_threads",
    "notes",
    "waypoints",
    "photos",
    "alarms",
    "notifications",
    "call_history",
    "installed_apps",
    "virus_state",
    "pet_data"
];

/**
 * Safe Dynamic Property Reader (supports chunked strings > 32KB and memory fallback)
 */
function readRawProperty(target, propKey, cacheKey, cacheMap) {
    try {
        const meta = target.getDynamicProperty(`${propKey}__chunks`);
        if (typeof meta === "number" && meta > 1) {
            let full = "";
            for (let i = 0; i < meta; i++) {
                const part = target.getDynamicProperty(`${propKey}__c${i}`);
                if (typeof part === "string") full += part;
            }
            return full || undefined;
        }
        const val = target.getDynamicProperty(propKey);
        return typeof val === "string" ? val : undefined;
    } catch {
        return cacheMap.get(cacheKey);
    }
}

/**
 * Safe Dynamic Property Writer (automatically chunks large JSON strings)
 */
function writeRawProperty(target, propKey, cacheKey, strValue, cacheMap) {
    cacheMap.set(cacheKey, strValue);
    try {
        if (strValue.length <= CHUNK_SIZE) {
            const oldChunks = target.getDynamicProperty(`${propKey}__chunks`);
            if (typeof oldChunks === "number" && oldChunks > 1) {
                for (let i = 0; i < oldChunks; i++) {
                    target.setDynamicProperty(`${propKey}__c${i}`, undefined);
                }
                target.setDynamicProperty(`${propKey}__chunks`, undefined);
            }
            target.setDynamicProperty(propKey, strValue);
        } else {
            const count = Math.ceil(strValue.length / CHUNK_SIZE);
            target.setDynamicProperty(propKey, undefined);
            target.setDynamicProperty(`${propKey}__chunks`, count);
            for (let i = 0; i < count; i++) {
                target.setDynamicProperty(
                    `${propKey}__c${i}`,
                    strValue.slice(i * CHUNK_SIZE, (i + 1) * CHUNK_SIZE)
                );
            }
        }
    } catch {
        // Stored in memoryCache fallback
    }
}

function structuredCloneFallback(obj) {
    return JSON.parse(JSON.stringify(obj));
}

/**
 * Generates a unique physical phone serial ID (e.g. PH-48291736)
 */
export function generatePhoneSerialId() {
    const seq = (getWorldJSON("phone_seq", 1000) || 1000) + 1;
    setWorldJSON("phone_seq", seq);
    const rand = Math.floor(1000 + Math.random() * 9000);
    return `PH-${seq}${rand}`;
}

/**
 * Reads or permanently stamps a unique amp_phone_id onto a physical smartphone ItemStack.
 * Every crafted/spawned phone becomes an independent physical device with its own bank, battery, contacts, notes, etc.!
 */
export function getOrAssignPhoneId(player, itemStack, slotIndex = null) {
    if (!itemStack || !itemStack.typeId || itemStack.typeId !== "tc:smartphone") {
        return resolveActivePhoneId(player);
    }
    let phoneId = "";
    try {
        const existing = itemStack.getDynamicProperty("amp_phone_id");
        if (typeof existing === "string" && existing.length > 0) {
            phoneId = existing;
        }
    } catch {}

    if (!phoneId) {
        phoneId = generatePhoneSerialId();
        try {
            itemStack.setDynamicProperty("amp_phone_id", phoneId);
            itemStack.setLore([
                `§7Device ID: §b${phoneId}`,
                `§8Holds personal bank, battery & files`
            ]);
            if (player) {
                const inv = player.getComponent("minecraft:inventory");
                if (inv && inv.container) {
                    const targetSlot = typeof slotIndex === "number" ? slotIndex : player.selectedSlotIndex;
                    if (typeof targetSlot === "number" && targetSlot >= 0) {
                        inv.container.setItem(targetSlot, itemStack);
                    }
                }
            }
        } catch {}
    }

    if (player && phoneId) {
        setActivePhoneId(player, phoneId);
    }
    return phoneId;
}

export function setActivePhoneId(player, phoneId) {
    if (!player || !phoneId) return;
    activePhoneByPlayer.set(player.id, phoneId);
    try {
        world.setDynamicProperty(`amp_last_ph_${player.id}`, phoneId);
    } catch {}
}

export function getActivePhoneId(player) {
    return resolveActivePhoneId(player);
}

/**
 * Resolves which physical phone device ID a player is currently operating.
 * Checks active session -> currently held phone -> any phone in inventory -> last used phone ID -> player fallback.
 */
export function resolveActivePhoneId(player) {
    if (!player) return "PH-DEFAULT";
    const cached = activePhoneByPlayer.get(player.id);
    if (cached) return cached;

    try {
        const inv = player.getComponent("minecraft:inventory");
        if (inv && inv.container) {
            const heldIdx = typeof player.selectedSlotIndex === "number" ? player.selectedSlotIndex : 0;
            const held = inv.container.getItem(heldIdx);
            if (held && held.typeId && held.typeId === "tc:smartphone") {
                return getOrAssignPhoneId(player, held, heldIdx);
            }
            for (let i = 0; i < inv.container.size; i++) {
                const it = inv.container.getItem(i);
                if (it && it.typeId && it.typeId === "tc:smartphone") {
                    return getOrAssignPhoneId(player, it, i);
                }
            }
        }
    } catch {}

    try {
        const last = world.getDynamicProperty(`amp_last_ph_${player.id}`);
        if (typeof last === "string" && last.length > 0) {
            activePhoneByPlayer.set(player.id, last);
            return last;
        }
    } catch {}

    return `PH-P-${player.id}`;
}

/**
 * Scans a player's entire inventory and returns metadata for every physical smartphone item they carry.
 */
export function scanInventoryPhones(player) {
    const phones = [];
    try {
        const inv = player.getComponent("minecraft:inventory");
        if (!inv || !inv.container) return phones;
        for (let i = 0; i < inv.container.size; i++) {
            const it = inv.container.getItem(i);
            if (it && it.typeId && it.typeId === "tc:smartphone") {
                const variant = 0;
                const phoneId = getOrAssignPhoneId(player, it, i);
                const prof = getDeviceJSON(phoneId, "profile", null);
                const bal = getDeviceBankBalance(phoneId);
                const notes = getDeviceJSON(phoneId, "notes", []);
                const contacts = getDeviceJSON(phoneId, "contacts", []);
                phones.push({
                    slot: i,
                    variant,
                    colorName: PHONE_COLOR_NAMES[variant] || PHONE_COLOR_NAMES[0],
                    phoneId,
                    phoneName: prof ? prof.phoneName : `New Phone`,
                    batteryLevel: prof ? Math.round(prof.batteryLevel) : 100,
                    balance: bal,
                    notesCount: Array.isArray(notes) ? notes.length : 0,
                    contactsCount: Array.isArray(contacts) ? contacts.length : 0,
                    isHeld: i === player.selectedSlotIndex
                });
            }
        }
    } catch {}
    return phones;
}

/**
 * Reads/writes a JSON data blob directly onto a specific physical phone device ID.
 */
export function getDeviceJSON(phoneId, key, defaultVal) {
    const propKey = `amp_d_${phoneId}_${key}`;
    const raw = readRawProperty(world, propKey, propKey, memoryCacheDevice);
    if (!raw) return structuredCloneFallback(defaultVal);
    try {
        return JSON.parse(raw);
    } catch {
        return structuredCloneFallback(defaultVal);
    }
}

export function setDeviceJSON(phoneId, key, data) {
    const propKey = `amp_d_${phoneId}_${key}`;
    const raw = JSON.stringify(data);
    writeRawProperty(world, propKey, propKey, raw, memoryCacheDevice);
}

/**
 * Transfers 100% of stored data & bank balance from sourcePhoneId to destPhoneId.
 * Zeroes out sourcePhoneId's bank balance to prevent money duplication exploits!
 */
export function transferPhoneData(sourcePhoneId, destPhoneId, destVariantIndex = null) {
    if (!sourcePhoneId || !destPhoneId || sourcePhoneId === destPhoneId) return false;
    const srcBal = getDeviceBankBalance(sourcePhoneId);
    const dstBal = getDeviceBankBalance(destPhoneId);

    for (const key of PHONE_DATA_KEYS) {
        if (key === "bank_balance") continue;
        const val = getDeviceJSON(sourcePhoneId, key, null);
        if (val !== null) {
            if (key === "profile" && typeof destVariantIndex === "number") {
                val.caseVariant = destVariantIndex;
            }
            setDeviceJSON(destPhoneId, key, val);
        }
    }
    // Move bank cash (do not duplicate money!)
    setDeviceBankBalance(destPhoneId, srcBal + dstBal);
    setDeviceBankBalance(sourcePhoneId, 0);
    return true;
}

/**
 * Replaces the held smartphone item with a new case color while preserving its physical amp_phone_id & lore.
 */
export function swapHeldPhoneCaseColor(player, newVariantIndex) {
    try {
        const inv = player.getComponent("minecraft:inventory");
        if (!inv || !inv.container) return false;
        const slot = player.selectedSlotIndex;
        const oldItem = inv.container.getItem(slot);
        if (!oldItem || !oldItem.typeId || oldItem.typeId !== "tc:smartphone") return false;
        const phoneId = getOrAssignPhoneId(player, oldItem, slot);

        const newStack = new ItemStack("tc:smartphone", 1);
        try {
            newStack.setDynamicProperty("amp_phone_id", phoneId);
            newStack.setLore([
                `§7Device ID: §b${phoneId}`,
                `§8Holds personal bank, battery & files`
            ]);
        } catch {}
        inv.container.setItem(slot, newStack);
        setActivePhoneId(player, phoneId);
        return true;
    } catch {
        return false;
    }
}

export function getPlayerJSON(player, key, defaultVal) {
    const phoneId = resolveActivePhoneId(player);
    return getDeviceJSON(phoneId, key, defaultVal);
}

export function setPlayerJSON(player, key, data) {
    const phoneId = resolveActivePhoneId(player);
    setDeviceJSON(phoneId, key, data);
}

export function getWorldJSON(key, defaultVal) {
    const propKey = `amp_w_${key}`;
    const raw = readRawProperty(world, propKey, propKey, memoryCacheWorld);
    if (!raw) return structuredCloneFallback(defaultVal);
    try {
        return JSON.parse(raw);
    } catch {
        return structuredCloneFallback(defaultVal);
    }
}

export function setWorldJSON(key, data) {
    const propKey = `amp_w_${key}`;
    const raw = JSON.stringify(data);
    writeRawProperty(world, propKey, propKey, raw, memoryCacheWorld);
}

export const PHONE_COLOR_NAMES = [
    "Obsidian Black",
    "Pearl White",
    "Cyber Cyan",
    "Royal Gold",
    "Crimson Red",
    "Emerald Green",
    "Amethyst Purple",
    "Cobalt Blue",
    "Sakura Pink",
    "Titanium Stealth"
];

export const RINGTONE_LIST = [
    { id: "note.pling", name: "Classic Pling", pitch: 1.4 },
    { id: "note.chime", name: "Crystal Chime", pitch: 1.2 },
    { id: "note.bell", name: "Royal Bell", pitch: 1.0 },
    { id: "note.bit", name: "8-Bit Synth", pitch: 1.3 },
    { id: "note.flute", name: "Soft Flute", pitch: 1.2 },
    { id: "random.levelup", name: "Victory Fanfare", pitch: 1.1 }
];

export function getDefaultProfile(player, phoneId = "") {
    const phoneNum = String(Math.floor(10000000 + Math.random() * 90000000));
    return {
        phoneId: phoneId || "",
        phoneName: `${player.name}'s Phone`,
        ownerName: player.name,
        ownerId: player.id,
        phoneNumber: phoneNum,
        wallpaper: 1,       // 1..10
        caseVariant: 0,     // 0..9
        uiTheme: "DARK",    // DARK | LIGHT | NEON | EMERALD
        pinCode: "",        // "" = no PIN, or 4-digit string
        lockScreenEnabled: false,
        batteryEnabled: true,
        batteryLevel: 100,
        dndMode: false,
        ringtoneIndex: 0,
        notifSoundEnabled: true,
        timeOffsetHours: 5,
        use24Hour: true,
        showTimestamps: true,
        autoFlashlightOff: true,
        appNotifs: {
            messages: true,
            calls: true,
            gps: true,
            bank: true,
            clock: true,
            bulletin: true
        }
    };
}

export function getPlayerProfile(player) {
    const phoneId = resolveActivePhoneId(player);
    const def = getDefaultProfile(player, phoneId);
    const saved = getDeviceJSON(phoneId, "profile", null);
    if (!saved) {
        setDeviceJSON(phoneId, "profile", def);
        registerPlayerInDirectory(player, def);
        return def;
    }
    const merged = {
        ...def,
        ...saved,
        phoneId,
        appNotifs: { ...def.appNotifs, ...(saved.appNotifs || {}) }
    };
    return merged;
}

export function savePlayerProfile(player, profile) {
    const phoneId = resolveActivePhoneId(player);
    profile.phoneId = phoneId;
    setDeviceJSON(phoneId, "profile", profile);
    registerPlayerInDirectory(player, profile);
}

/**
 * Maintains a global phone directory in World Dynamic Properties
 */
export function registerPlayerInDirectory(player, profile) {
    const dir = getWorldJSON("directory", {});
    dir[player.name] = {
        name: player.name,
        id: player.id,
        phoneId: profile.phoneId || resolveActivePhoneId(player),
        phoneNumber: profile.phoneNumber,
        phoneName: profile.phoneName,
        lastSeen: Date.now()
    };
    setWorldJSON("directory", dir);
}

export function getGlobalDirectory() {
    return getWorldJSON("directory", {});
}

export function getDeviceBankBalance(phoneId) {
    const val = getDeviceJSON(phoneId, "bank_balance", null);
    if (typeof val === "number" && !isNaN(val)) return val;
    return 0;
}

export function setDeviceBankBalance(phoneId, amount) {
    const clean = Math.round(Number(amount) || 0);
    setDeviceJSON(phoneId, "bank_balance", clean);
    return clean;
}

/**
 * Reads the bank balance stored on the player's currently active physical phone!
 * If someone steals this phone, they access THIS phone's balance.
 */
export function getScore(player, objectiveId = "emoney_em") {
    const phoneId = resolveActivePhoneId(player);
    return getDeviceBankBalance(phoneId);
}

/**
 * Updates the bank balance stored on the player's currently active physical phone.
 * Pass allowNegative = true for virus debt penalties (e.g. -$10 when balance is $0).
 */
export function addScore(player, amount, objectiveId = "emoney_em", allowNegative = false) {
    const phoneId = resolveActivePhoneId(player);
    const current = getDeviceBankBalance(phoneId);
    let next = Math.round(current + amount);
    if (!allowNegative && amount < 0 && next < 0) {
        next = 0;
    }
    setDeviceBankBalance(phoneId, next);
    try {
        let obj = world.scoreboard.getObjective(objectiveId);
        if (!obj) {
            obj = world.scoreboard.addObjective(objectiveId, "Emerald Bank");
        }
        obj.setScore(player, next);
    } catch {}
    return next;
}
