// Author: HumanlyInfinite
import { world } from "@minecraft/server";
import {
    getPlayerProfile,
    getPlayerJSON,
    setPlayerJSON
} from "../core/storage.js";
import {
    createPhoneForm,
    createPhoneModal,
    playPhoneSound,
    getMinecraftTimeInfo,
    getRealWorldTimeInfo
} from "../core/ui_manager.js";
import { pushNotification } from "../core/notifications.js";

// In-memory active stopwatches and countdown timers per player ID
const activeStopwatches = new Map();
const activeTimers = new Map();

function parseTimeToMinutes(timeStr) {
    const m = String(timeStr || "").trim().match(/^(\d{1,2}):(\d{1,2})$/);
    if (!m) return -1;
    const hh = parseInt(m[1], 10);
    const mm = parseInt(m[2], 10);
    if (isNaN(hh) || isNaN(mm) || hh < 0 || hh > 23 || mm < 0 || mm > 59) return -1;
    return hh * 60 + mm;
}

/**
 * Called once per second (every 20 ticks) from main.js to process active Countdown Timers
 * and scheduled Minecraft-time Alarms/Reminders.
 */
export function tickClockBackgroundService() {
    const now = Date.now();
    const mcTime = getMinecraftTimeInfo(true);
    const curMins = parseInt(mcTime.hours24, 10) * 60 + parseInt(mcTime.minutes, 10);

    for (const player of world.getAllPlayers()) {
        // 1. Check active countdown timer
        const timer = activeTimers.get(player.id);
        if (timer && timer.running) {
            const remainingSec = Math.max(0, Math.ceil((timer.endAt - now) / 1000));
            if (remainingSec <= 0) {
                timer.running = false;
                activeTimers.delete(player.id);
                pushNotification(
                    player,
                    "clock",
                    "Timer Finished!",
                    `${timer.label || "Countdown Timer"} (${timer.totalSec}s) is complete!`
                );
                playPhoneSound(player, "note.bell", 1.2, 1.0);
                playPhoneSound(player, "random.levelup", 1.3, 0.9);
            }
        }

        // 2. Check scheduled alarms / reminders (5-minute window so 1.2m/sec MC time never skips!)
        const alarms = getPlayerJSON(player, "alarms", []);
        let changed = false;
        alarms.forEach(a => {
            if (!a.enabled || a.lastTriggeredDay === mcTime.mcDay) return;
            const targetMins = parseTimeToMinutes(a.time);
            if (targetMins < 0) return;
            const diff = curMins - targetMins;
            if (diff >= 0 && diff <= 5) {
                a.lastTriggeredDay = mcTime.mcDay;
                changed = true;
                pushNotification(
                    player,
                    "clock",
                    `Alarm: ${a.label}`,
                    `World Time ${a.time} (Day ${mcTime.mcDay})`
                );
                playPhoneSound(player, "note.bell", 1.4, 1.0);
                playPhoneSound(player, "random.levelup", 1.2, 0.9);
                try {
                    player.onScreenDisplay.setTitle(`§eALARM: ${a.label}`, {
                        subtitle: `§fWorld Time ${a.time} (Day ${mcTime.mcDay})`,
                        fadeInDuration: 5,
                        stayDuration: 45,
                        fadeOutDuration: 10
                    });
                } catch {}
            }
        });
        if (changed) {
            setPlayerJSON(player, "alarms", alarms);
        }
    }
}

/**
 * Stage 2: Clock, Stopwatch, Timer & Calendar Application
 */
export function openClockApp(player, returnHomeFn) {
    const profile = getPlayerProfile(player);
    const mc = getMinecraftTimeInfo(profile.use24Hour);
    const irl = getRealWorldTimeInfo(profile);

    const timer = activeTimers.get(player.id);
    let timerStatus = "§7Idle";
    if (timer && timer.running) {
        const rem = Math.max(0, Math.ceil((timer.endAt - Date.now()) / 1000));
        timerStatus = `§aRunning (${rem}s left)`;
    }

    const sw = activeStopwatches.get(player.id);
    let swStatus = "§70.00s";
    if (sw) {
        const elapsedMs = sw.elapsedMs + (sw.running ? Date.now() - sw.startedAt : 0);
        swStatus = `${sw.running ? "§a" : "§e"}${(elapsedMs / 1000).toFixed(2)}s`;
    }

    const body = [
        `§e MINECRAFT WORLD TIME`,
        `§f Clock: §b${mc.formatted} §7(${mc.period})`,
        `§f Calendar: §aDay ${mc.mcDay} §7(${mc.dayOfWeek})`,
        `§f Moon: §d${mc.moonPhase}`,
        `§8──────────────`,
        `§b REAL-WORLD SYSTEM TIME`,
        `§f Clock: §a${irl.formattedWithSec}`,
        `§f Date: §7${irl.dayName}, ${irl.dateStr}`,
        `§8──────────────`,
        `§7Stopwatch: ${swStatus} §8| §7Timer: ${timerStatus}`
    ].join("\n");

    const form = createPhoneForm(player, "Clock & Calendar", body);
    form.button("§b Stopwatch", "textures/phone/icon/clock_app");
    form.button("§e Countdown Timer", "textures/phone/icon/clock_app");
    form.button("§a World Calendar View", "textures/phone/icon/notes_app");
    form.button("§d! Alarms & Reminders", "textures/phone/icon/notif_app");
    form.button("§7 Refresh Time", "textures/phone/icon/clock_app");

    form.show(player).then(res => {
        if (res.canceled) return;
        if (res.selection === 0) {
            if (returnHomeFn) returnHomeFn(player);
            return;
        }
        if (res.selection === 1) {
            openStopwatchScreen(player, returnHomeFn);
            return;
        }
        if (res.selection === 2) {
            openTimerScreen(player, returnHomeFn);
            return;
        }
        if (res.selection === 3) {
            openCalendarScreen(player, returnHomeFn);
            return;
        }
        if (res.selection === 4) {
            openAlarmsScreen(player, returnHomeFn);
            return;
        }
        if (res.selection === 5) {
            openClockApp(player, returnHomeFn);
        }
    });
}

function openStopwatchScreen(player, returnHomeFn) {
    if (!activeStopwatches.has(player.id)) {
        activeStopwatches.set(player.id, {
            running: false,
            startedAt: 0,
            elapsedMs: 0,
            laps: []
        });
    }
    const sw = activeStopwatches.get(player.id);
    const totalMs = sw.elapsedMs + (sw.running ? Date.now() - sw.startedAt : 0);
    const secStr = (totalMs / 1000).toFixed(2);

    const lines = [
        `§b STOPWATCH`,
        `§fElapsed: §a§l${secStr} sec§r`,
        `§7State: ${sw.running ? "§aRunning..." : "§ePaused / Stopped"}`
    ];
    if (sw.laps.length > 0) {
        lines.push(`§8──────────────`, `§eLap Times:`);
        sw.laps.slice(-6).forEach((lap, idx) => {
            lines.push(`§7 Lap ${idx + 1}: §f${lap}s`);
        });
    }

    const form = createPhoneForm(player, "Stopwatch", lines.join("\n"));
    form.button(sw.running ? "§e|| Pause Stopwatch" : "§a► Start / Resume", "textures/phone/icon/clock_app");
    form.button("§b Record Lap / Refresh", "textures/phone/ui/star");
    form.button("§c Reset Stopwatch", "textures/phone/ui/trash");
    form.button("§7◄ Back to Clock", "textures/phone/button_background/arrow_icon");

    form.show(player).then(res => {
        if (res.canceled) return;
        if (res.selection === 0 || res.selection === 4) {
            openClockApp(player, returnHomeFn);
            return;
        }
        if (res.selection === 1) {
            if (sw.running) {
                sw.elapsedMs += Date.now() - sw.startedAt;
                sw.running = false;
            } else {
                sw.startedAt = Date.now();
                sw.running = true;
            }
            playPhoneSound(player, "random.click", 1.5, 0.6);
            openStopwatchScreen(player, returnHomeFn);
            return;
        }
        if (res.selection === 2) {
            if (sw.running) {
                const cur = ((sw.elapsedMs + (Date.now() - sw.startedAt)) / 1000).toFixed(2);
                sw.laps.push(cur);
                playPhoneSound(player, "random.orb", 1.4, 0.6);
            }
            openStopwatchScreen(player, returnHomeFn);
            return;
        }
        if (res.selection === 3) {
            activeStopwatches.set(player.id, {
                running: false,
                startedAt: 0,
                elapsedMs: 0,
                laps: []
            });
            playPhoneSound(player, "random.fizz", 1.2, 0.5);
            openStopwatchScreen(player, returnHomeFn);
        }
    });
}

function openTimerScreen(player, returnHomeFn) {
    const timer = activeTimers.get(player.id);
    let body = "§7Set a countdown timer. It runs in the background and alerts you with a ringtone when finished!";
    if (timer && timer.running) {
        const rem = Math.max(0, Math.ceil((timer.endAt - Date.now()) / 1000));
        const mins = Math.floor(rem / 60);
        const secs = rem % 60;
        body = `§a ACTIVE TIMER: §f${timer.label}\n§eRemaining: §f${mins}m ${secs}s §7(of ${timer.totalSec}s)`;
    }

    const form = createPhoneForm(player, "Timer", body);
    form.button("§a+ Custom Timer...", "textures/phone/ui/add");
    form.button("§b Quick 15 Seconds", "textures/phone/icon/clock_app");
    form.button("§b Quick 1 Minute", "textures/phone/icon/clock_app");
    form.button("§b Quick 3 Minutes", "textures/phone/icon/clock_app");
    form.button("§b Quick 5 Minutes", "textures/phone/icon/clock_app");
    if (timer && timer.running) {
        form.button("§e Refresh Countdown", "textures/phone/icon/clock_app");
        form.button("§cx Cancel Active Timer", "textures/phone/ui/trash");
    }
    form.button("§7◄ Back to Clock", "textures/phone/button_background/arrow_icon");

    form.show(player).then(res => {
        if (res.canceled) return;
        if (res.selection === 0) {
            openClockApp(player, returnHomeFn);
            return;
        }
        if (res.selection === 1) {
            const modal = createPhoneModal("Set Timer");
            modal.textField("Timer Label", "e.g. Furnace Smelting", { defaultValue: String("Timer") });
            modal.slider("Minutes", 0, 30, { valueStep: 1, defaultValue: 1 });
            modal.slider("Seconds", 0, 55, { valueStep: 5, defaultValue: 0 });
            modal.show(player).then(mRes => {
                if (!mRes.canceled && mRes.formValues) {
                    const lbl = String(mRes.formValues[0] || "Timer").trim();
                    const mins = Number(mRes.formValues[1] || 0);
                    const secs = Number(mRes.formValues[2] || 0);
                    const total = Math.max(5, mins * 60 + secs);
                    startPlayerTimer(player, total, lbl);
                }
                openTimerScreen(player, returnHomeFn);
            });
            return;
        }
        if (res.selection === 2) {
            startPlayerTimer(player, 15, "15s Quick Timer");
            openTimerScreen(player, returnHomeFn);
            return;
        }
        if (res.selection === 3) {
            startPlayerTimer(player, 60, "1m Quick Timer");
            openTimerScreen(player, returnHomeFn);
            return;
        }
        if (res.selection === 4) {
            startPlayerTimer(player, 180, "3m Quick Timer");
            openTimerScreen(player, returnHomeFn);
            return;
        }
        if (res.selection === 5) {
            startPlayerTimer(player, 300, "5m Quick Timer");
            openTimerScreen(player, returnHomeFn);
            return;
        }
        if (timer && timer.running) {
            if (res.selection === 6) {
                openTimerScreen(player, returnHomeFn);
                return;
            }
            if (res.selection === 7) {
                activeTimers.delete(player.id);
                playPhoneSound(player, "random.fizz", 1.2, 0.6);
                openTimerScreen(player, returnHomeFn);
                return;
            }
        }
        openClockApp(player, returnHomeFn);
    });
}

function startPlayerTimer(player, durationSeconds, label) {
    activeTimers.set(player.id, {
        running: true,
        totalSec: durationSeconds,
        endAt: Date.now() + durationSeconds * 1000,
        label
    });
    playPhoneSound(player, "random.orb", 1.3, 0.7);
}

function openCalendarScreen(player, returnHomeFn) {
    const profile = getPlayerProfile(player);
    const mc = getMinecraftTimeInfo(profile.use24Hour);
    const irl = getRealWorldTimeInfo(profile);

    // Build a 7-day Minecraft Week visual calendar strip
    const weekStart = Math.max(1, mc.mcDay - (mc.mcDay % 7));
    const calRows = [];
    for (let d = weekStart; d < weekStart + 7; d++) {
        const marker = d === mc.mcDay ? "§a► [TODAY]" : "§7 ";
        calRows.push(`${marker} §fWorld Day ${d}`);
    }

    const body = [
        `§e MINECRAFT WORLD CALENDAR`,
        `§fCurrent Day: §aDay ${mc.mcDay} (${mc.dayOfWeek})`,
        `§fWorld Time: §b${mc.formatted} (${mc.period})`,
        `§fMoon Cycle: §d${mc.moonPhase}`,
        `§8──────────────`,
        ...calRows,
        `§8──────────────`,
        `§b Real-World Date: §f${irl.dateStr}`
    ].join("\n");

    const form = createPhoneForm(player, "Calendar", body);
    form.button("§7◄ Back to Clock", "textures/phone/button_background/arrow_icon");
    form.show(player).then(() => openClockApp(player, returnHomeFn));
}

function openAlarmsScreen(player, returnHomeFn) {
    const alarms = getPlayerJSON(player, "alarms", []);
    const mc = getMinecraftTimeInfo(true);

    const body = `§7Current World Time: §b${mc.formatted}\n§7Alarms trigger at the specified 24h Minecraft World Time (e.g. 06:00 for Sunrise, 18:00 for Sunset).`;
    const form = createPhoneForm(player, "Alarms", body);
    form.button("§a+ Add New Alarm", "textures/phone/ui/add");

    alarms.forEach(a => {
        const st = a.enabled ? "§a[ON]" : "§7[OFF]";
        form.button(`${st} §f${a.time} §8- §e${a.label}`, "textures/phone/icon/clock_app");
    });

    form.button("§7◄ Back to Clock", "textures/phone/button_background/arrow_icon");

    form.show(player).then(res => {
        if (res.canceled) return;
        if (res.selection === 0 || res.selection === alarms.length + 2) {
            openClockApp(player, returnHomeFn);
            return;
        }
        if (res.selection === 1) {
            const modal = createPhoneModal("New Alarm");
            modal.textField("24h World Time (HH:MM)", "e.g. 06:00 or 18:30", { defaultValue: String("06:00") });
            modal.textField("Reminder Label", "e.g. Morning Harvest", { defaultValue: String("Wake Up") });
            modal.show(player).then(mRes => {
                if (!mRes.canceled && mRes.formValues) {
                    const tStr = String(mRes.formValues[0] || "06:00").trim();
                    const lbl = String(mRes.formValues[1] || "Alarm").trim();
                    alarms.push({
                        id: `alm_${Date.now()}`,
                        time: tStr,
                        label: lbl,
                        enabled: true,
                        lastTriggeredDay: -1
                    });
                    setPlayerJSON(player, "alarms", alarms);
                    playPhoneSound(player, "random.orb", 1.4, 0.7);
                }
                openAlarmsScreen(player, returnHomeFn);
            });
            return;
        }
        const idx = res.selection - 2;
        if (idx >= 0 && idx < alarms.length) {
            // Toggle or delete alarm
            const alm = alarms[idx];
            const sub = createPhoneForm(player, alm.label, `§bAlarm Time: §f${alm.time}\n§bStatus: ${alm.enabled ? "§aEnabled" : "§7Disabled"}`);
            sub.button(alm.enabled ? "§e|| Disable Alarm" : "§a► Enable Alarm", "textures/phone/icon/clock_app");
            sub.button("§c Delete Alarm", "textures/phone/ui/trash");
            sub.button("§7◄ Back", "textures/phone/button_background/arrow_icon");
            sub.show(player).then(sRes => {
                if (!sRes.canceled) {
                    if (sRes.selection === 1) {
                        alm.enabled = !alm.enabled;
                        setPlayerJSON(player, "alarms", alarms);
                    } else if (sRes.selection === 2) {
                        alarms.splice(idx, 1);
                        setPlayerJSON(player, "alarms", alarms);
                    }
                }
                openAlarmsScreen(player, returnHomeFn);
            });
        }
    });
}
