// Author: HumanlyInfinite
import { world, system } from "@minecraft/server";
import { PHONE, SIGNAL } from "../config.js";
import { getPlayerJSON, setPlayerJSON } from "../lib/store.js";
import { clockText, dayNumber, fmtDuration, cleanText } from "../lib/util.js";
import { live } from "../net/sim.js";
import { barsOf, tierNow } from "./signal.js";
import { award } from "../achievements.js";
import { getProfile, saveProfile, findByNumber, onlinePlayer, drainBattery, hasPhone, batteryOf, lineActive, RINGTONES } from "./profile.js";

/**
 * @typedef {{id:number, aId:string, aName:string, aNum:string, bId:string, bName:string, bNum:string,
 *   status:"ringing"|"connected", startTick:number, connectTick:number, lostA:number, lostB:number}} Call
 */

/** @type {Map<number, Call>} */
const calls = new Map();
/** @type {Map<string, number>} */
const byPlayer = new Map();
let nextId = 1;

export function getCall(player) {
  const id = byPlayer.get(player.id);
  return id === undefined ? undefined : calls.get(id);
}

export function inCall(player) {
  return byPlayer.has(player.id);
}

export function activeCalls() {
  return calls.size;
}

/** The other side of a call, from the point of view of `player`. */
export function peerOf(call, player) {
  const isA = call.aId === player.id;
  return { id: isA ? call.bId : call.aId, name: isA ? call.bName : call.aName, number: isA ? call.bNum : call.aNum, isCaller: isA };
}

function sound(player, id, pitch = 1, volume = 0.8) {
  if (!player) return;
  try { player.playSound(id, { pitch, volume }); } catch {}
}

export function logCall(player, entry) {
  const list = getPlayerJSON(player, "calllog", []);
  list.unshift({ ...entry, day: dayNumber(), time: clockText() });
  setPlayerJSON(player, "calllog", list.slice(0, PHONE.callLogSize));
}

export function callLog(player) {
  return getPlayerJSON(player, "calllog", []);
}

/** @returns {{ok:boolean, reason?:string}} */
export function startCall(player, number) {
  const me = getProfile(player);
  if (batteryOf(player) <= 0) return { ok: false, reason: "Battery empty." };
  if (!lineActive(player)) return { ok: false, reason: "No SIM. Use a SIM Card to activate your line." };
  if (barsOf(player) <= 0) return { ok: false, reason: "No service. Move closer to a tower." };
  if (inCall(player)) return { ok: false, reason: "You are already in a call." };
  const target = findByNumber(number);
  if (!target) return { ok: false, reason: `The number ${number} is not in service.` };
  if (target.id === player.id) return { ok: false, reason: "You can't call your own number." };
  const callee = onlinePlayer(target.id);
  if (!callee || !hasPhone(callee) || batteryOf(callee) <= 0 || barsOf(callee) <= 0) {
    logCall(player, { dir: "out", name: target.name, number, dur: 0, note: "unreachable" });
    return { ok: false, reason: `${target.name} can't be reached right now.` };
  }
  if (inCall(callee)) return { ok: false, reason: `${target.name}'s line is busy.` };
  if (calls.size >= live.capacity) {
    return { ok: false, reason: live.capacity === 0 ? "Network error: no server rack is online." : "Network busy: the server racks are at capacity. Add RAM or a CPU." };
  }
  /** @type {Call} */
  const call = {
    id: nextId++, aId: player.id, aName: player.name, aNum: me.number,
    bId: callee.id, bName: callee.name, bNum: getProfile(callee).number,
    status: "ringing", startTick: system.currentTick, connectTick: 0, lostA: 0, lostB: 0,
  };
  calls.set(call.id, call);
  byPlayer.set(player.id, call.id);
  byPlayer.set(callee.id, call.id);
  ring(call, callee, player);
  callee.sendMessage(`§2[Brick Phone] §fIncoming call from §a${player.name}§f. Use your phone to answer.`);
  return { ok: true };
}

function ring(call, callee, caller) {
  const tone = RINGTONES.find((r) => r.id === getProfile(callee).ringtone) ?? RINGTONES[0];
  if (tone.sound) sound(callee, tone.sound, 1, 1);
  sound(caller, "tc.ringback", 1, 0.5);
}

function finish(call, reason) {
  calls.delete(call.id);
  byPlayer.delete(call.aId);
  byPlayer.delete(call.bId);
  const a = onlinePlayer(call.aId);
  const b = onlinePlayer(call.bId);
  const dur = call.status === "connected" ? Math.floor((system.currentTick - call.connectTick) / 20) : 0;
  for (const [p, peerName, peerNum, dir] of [[a, call.bName, call.bNum, "out"], [b, call.aName, call.aNum, "in"]]) {
    if (!p) continue;
    sound(p, "tc.hangup", 1, 0.7);
    p.onScreenDisplay.setActionBar(`§7Call ended${reason ? ` — ${reason}` : ""} §8(${fmtDuration(dur)})`);
    if (call.status === "connected") logCall(p, { dir, name: peerName, number: peerNum, dur });
  }
}

export function answer(player) {
  const call = getCall(player);
  if (!call || call.status !== "ringing" || call.bId !== player.id) return false;
  call.status = "connected";
  call.connectTick = system.currentTick;
  const caller = onlinePlayer(call.aId);
  sound(player, "tc.connect");
  sound(caller, "tc.connect");
  caller?.sendMessage(`§2[Brick Phone] §a${player.name} §fanswered.`);
  award(player, "first_call");
  if (caller) award(caller, "first_call");
  return true;
}

export function decline(player) {
  const call = getCall(player);
  if (!call) return;
  if (call.status === "ringing" && call.bId === player.id) {
    const caller = onlinePlayer(call.aId);
    caller?.sendMessage(`§2[Brick Phone] §c${player.name} declined the call.`);
    logCall(player, { dir: "missed", name: call.aName, number: call.aNum, dur: 0, note: "declined" });
    if (caller) logCall(caller, { dir: "out", name: call.bName, number: call.bNum, dur: 0, note: "declined" });
    calls.delete(call.id); byPlayer.delete(call.aId); byPlayer.delete(call.bId);
    sound(player, "tc.hangup"); sound(caller, "tc.hangup");
    return;
  }
  hangup(player);
}

export function hangup(player, reason = "") {
  const call = getCall(player);
  if (!call) return;
  if (call.status === "ringing") {
    const callee = onlinePlayer(call.bId);
    if (callee && call.aId === player.id) {
      logCall(callee, { dir: "missed", name: call.aName, number: call.aNum, dur: 0 });
      const prof = getProfile(callee);
      prof.missed = (prof.missed ?? 0) + 1;
      saveProfile(callee, prof);
    }
    logCall(player, { dir: "out", name: call.bName, number: call.bNum, dur: 0, note: "cancelled" });
    calls.delete(call.id); byPlayer.delete(call.aId); byPlayer.delete(call.bId);
    sound(player, "tc.hangup"); sound(callee, "tc.hangup");
    callee?.onScreenDisplay.setActionBar(`§cMissed call from ${call.aName}`);
    return;
  }
  finish(call, reason);
}

/** Voice is text here: on 2G letters get lost when the signal is weak, 3G loses
 * half as many, 4G/5G are crystal clear (except with no signal at all). */
function garble(text, bars, tier) {
  let p = SIGNAL.garble[Math.max(0, Math.min(5, bars))];
  if (bars > 0 && tier >= 3) p = 0;
  else if (bars > 0 && tier === 2) p /= 2;
  if (p <= 0) return text;
  let out = "";
  for (const ch of text) out += ch !== " " && Math.random() < p ? (Math.random() < 0.5 ? "~" : "-") : ch;
  return out;
}

export function say(player, raw) {
  const call = getCall(player);
  if (!call || call.status !== "connected") return;
  const text = cleanText(raw).slice(0, 120);
  if (!text) return;
  const peer = onlinePlayer(peerOf(call, player).id);
  const bars = Math.min(barsOf(player), peer ? barsOf(peer) : 0);
  const tier = Math.min(tierNow(player), peer ? tierNow(peer) : 0);
  const heard = garble(text, bars, tier);
  player.sendMessage(`§7[Call] §fYou: ${text}`);
  if (peer) {
    peer.sendMessage(`§7[Call] §a${player.name}§f: ${heard}`);
    sound(peer, "tc.key", 0.6, 0.4);
  }
}

/** Once per second. */
export function tickCalls() {
  // Drop calls the network can no longer carry (newest first)
  if (calls.size > live.capacity) {
    const list = [...calls.values()].sort((x, y) => y.startTick - x.startTick);
    for (const c of list.slice(0, calls.size - live.capacity)) {
      const a = onlinePlayer(c.aId);
      if (c.status === "ringing") { calls.delete(c.id); byPlayer.delete(c.aId); byPlayer.delete(c.bId); a?.sendMessage("§c[Brick Phone] Call failed: network busy."); }
      else finish(c, "network overloaded");
    }
  }
  for (const call of [...calls.values()]) {
    const a = onlinePlayer(call.aId);
    const b = onlinePlayer(call.bId);
    if (!a || !b) {
      finish(call, "the other phone disconnected");
      continue;
    }
    const elapsed = Math.floor((system.currentTick - call.startTick) / 20);
    if (call.status === "ringing") {
      if (barsOf(b) <= 0 || barsOf(a) <= 0) {
        hangup(a, "signal lost");
        continue;
      }
      if (elapsed >= PHONE.ringTimeoutSec) {
        a.sendMessage(`§2[Brick Phone] §7${call.bName} didn't answer.`);
        hangup(a);
        continue;
      }
      if (elapsed % 2 === 0) ring(call, b, a);
      b.onScreenDisplay.setActionBar(`§a(( Incoming call )) §f${call.aName} §7— use your phone to answer (${PHONE.ringTimeoutSec - elapsed}s)`);
      a.onScreenDisplay.setActionBar(`§bCalling §f${call.bName}§b... §7ringing`);
      continue;
    }
    // connected
    call.lostA = barsOf(a) <= 0 ? call.lostA + 1 : 0;
    call.lostB = barsOf(b) <= 0 ? call.lostB + 1 : 0;
    if (call.lostA >= PHONE.dropAfterNoSignalSec || call.lostB >= PHONE.dropAfterNoSignalSec) {
      finish(call, "call dropped (no signal)");
      continue;
    }
    const talk = Math.floor((system.currentTick - call.connectTick) / 20);
    if (talk > 0 && talk % 30 === 0) {
      drainBattery(a, PHONE.drainPerCallHalfMinute);
      drainBattery(b, PHONE.drainPerCallHalfMinute);
      if (batteryOf(a) <= 0 || batteryOf(b) <= 0) {
        finish(call, "a battery died");
        continue;
      }
    }
    for (const [p, peer] of /** @type {[import("@minecraft/server").Player, string][]} */ ([[a, call.bName], [b, call.aName]])) {
      const bars = barsOf(p);
      p.onScreenDisplay.setActionBar(`§aIn call §f${peer} §8[${fmtDuration(talk)}] §7signal ${"|".repeat(bars)}`);
    }
  }
}

export function endCallsFor(playerId) {
  const id = byPlayer.get(playerId);
  if (id === undefined) return;
  const call = calls.get(id);
  if (call) finish(call, "disconnected");
}
