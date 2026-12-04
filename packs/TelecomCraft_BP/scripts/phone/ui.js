// Author: HumanlyInfinite
import { system } from "@minecraft/server";
import { ActionFormData, FormCancelationReason } from "@minecraft/server-ui";
import { barsOf } from "./signal.js";
import { getProfile, batteryIcon, batteryOf } from "./profile.js";
import { iconFor } from "../lib/icons.js";

// The Brick Phone / Flip Phone UI (RP ui/tc_brick.json) is picked by the form title.
// Title format: "TCB:s<bars>b<battery><device>|<screen title>"  (TCK: = dial layout)
// device: "b" = Brick Phone frame, "f" = Flip Phone frame. The prefix is always 10 characters.
// Buttons: 0 = red END key, 1 = green CALL key, 2-13 = the 12 keypad keys
// (live on every screen), 14+ = LCD menu rows. Fixed buttons carry the
// HIDE marker so the LCD list skips them. The marker must be plain letters:
// "#" starts a variable name inside UI expressions and breaks them.

const HIDE = "tckey:";
export const KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "*", "0", "#"];

/** playerId -> "brick" | "flip": which keypad phone is open (picks the frame and battery). */
const keypadDevice = new Map();
export function setKeypadDevice(player, dev) { keypadDevice.set(player.id, dev); }
export function keypadDeviceOf(player) { return keypadDevice.get(player.id) ?? "brick"; }

function title(layout, player, text) {
  const dev = keypadDeviceOf(player);
  const bars = Math.max(0, Math.min(5, barsOf(player)));
  const bat = batteryIcon(batteryOf(player, dev));
  return `${layout === "K" ? "TCK" : "TCB"}:s${bars}b${bat}${dev === "flip" ? "f" : "b"}|${text}`;
}

/** Shows a form, waiting politely if the player has another screen open. */
export async function showForm(player, form) {
  for (let i = 0; i < 40; i++) {
    const res = await form.show(player);
    if (res.canceled && res.cancelationReason === FormCancelationReason.UserBusy) {
      await new Promise((r) => system.runTimeout(() => r(undefined), 5));
      continue;
    }
    return res;
  }
  return undefined;
}

/**
 * @param {import("@minecraft/server").Player} player
 * @param {{layout?: "B"|"K", title: string, body?: string, green?: string, red?: string, items?: string[], digits?: boolean}} s
 *   digits: return keypad presses to the caller (otherwise they are ignored outside the dial screen)
 * @returns {Promise<{type:"close"}|{type:"red"}|{type:"green"}|{type:"key", key:string}|{type:"item", index:number}>}
 */
export async function screen(player, s) {
  const layout = s.layout ?? "B";
  for (let round = 0; round < 60; round++) {
    const form = new ActionFormData().title(title(layout, player, s.title)).body(s.body ?? "");
    form.button(HIDE + (s.red ?? "Back"));
    form.button(HIDE + (s.green ?? "Select"));
    for (const k of KEYS) form.button(HIDE + k);
    if (layout !== "K") {
      for (const it of s.items ?? []) {
        const label = it.replace(/§./g, "");
        const ic = iconFor(label);
        if (ic) form.button(label, ic); else form.button(label);
      }
    }
    const res = await showForm(player, form);
    if (!res || res.canceled || res.selection === undefined) return { type: "close" };
    if (res.selection === 0) return { type: "red" };
    if (res.selection === 1) return { type: "green" };
    if (res.selection < 14) {
      const key = KEYS[res.selection - 2];
      if (layout === "K" || s.digits) return { type: "key", key };
      keyTone(player, key); // keys do nothing on this screen: show it again
      continue;
    }
    const idx = res.selection - 14;
    if (layout === "K" || idx >= (s.items ?? []).length) continue; // a row that isn't on this screen: show it again
    return { type: "item", index: idx };
  }
  return { type: "close" };
}

export function keyTone(player, key) {
  if (!getProfile(player).keyTones) return;
  const idx = Math.max(0, KEYS.indexOf(key));
  try { player.playSound("tc.key", { pitch: 0.8 + idx * 0.05, volume: 0.6 }); } catch {}
}
