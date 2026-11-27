// Author: HumanlyInfinite
import { system } from "@minecraft/server";
import { ActionFormData, FormCancelationReason } from "@minecraft/server-ui";
import { barsOf } from "./signal.js";
import { getProfile, batteryIcon } from "./profile.js";

// The Brick Phone UI (RP ui/tc_brick.json) is picked by the form title.
// Title format: "TCB:s<bars>b<battery>|<screen title>"  (TCK: = keypad layout)
// Button 0 is the red END key, button 1 the green CALL key. In the keypad
// layout buttons 2-13 are the digit keys; otherwise they are LCD menu rows.

export const KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "*", "0", "#"];

function title(layout, player, text) {
  const bars = Math.max(0, Math.min(5, barsOf(player)));
  const bat = batteryIcon(getProfile(player).battery);
  return `${layout === "K" ? "TCK" : "TCB"}:s${bars}b${bat}|${text}`;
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
 * @param {{layout?: "B"|"K", title: string, body?: string, green?: string, red?: string, items?: string[]}} s
 * @returns {Promise<{type:"close"}|{type:"red"}|{type:"green"}|{type:"key", key:string}|{type:"item", index:number}>}
 */
export async function screen(player, s) {
  const layout = s.layout ?? "B";
  const form = new ActionFormData().title(title(layout, player, s.title)).body(s.body ?? "");
  form.button("##" + (s.red ?? "Back"));
  form.button("##" + (s.green ?? "Select"));
  if (layout === "K") {
    for (const k of KEYS) form.button("##" + k);
  } else {
    for (const it of s.items ?? []) form.button(it.replace(/§./g, ""));
  }
  const res = await showForm(player, form);
  if (!res || res.canceled || res.selection === undefined) return { type: "close" };
  if (res.selection === 0) return { type: "red" };
  if (res.selection === 1) return { type: "green" };
  if (layout === "K") return { type: "key", key: KEYS[res.selection - 2] };
  return { type: "item", index: res.selection - 2 };
}

export function keyTone(player, key) {
  if (!getProfile(player).keyTones) return;
  const idx = Math.max(0, KEYS.indexOf(key));
  try { player.playSound("tc.key", { pitch: 0.8 + idx * 0.05, volume: 0.6 }); } catch {}
}
