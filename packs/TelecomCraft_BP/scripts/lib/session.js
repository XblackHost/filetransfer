// Author: HumanlyInfinite
// Menu sessions that can't lock a player out. A device (phone, PC, menu) runs one screen loop per
// player. If a screen is ever closed without the game answering it (so the loop waits forever),
// using the device again starts a fresh session and the stuck one is dropped, instead of the
// device doing nothing until /reload.
import { system } from "@minecraft/server";

export class Sessions {
  constructor() {
    /** @type {Map<string, {tok:number, t:number}>} */
    this.m = new Map();
  }

  /**
   * Starts a session. Returns 0 when one started less than a second ago (a double click),
   * otherwise a token; any older session for this player stops at its next screen.
   * @param {{id:string}} player
   */
  begin(player) {
    const cur = this.m.get(player.id);
    const now = system.currentTick;
    if (cur && now - cur.t < 20) return 0;
    const tok = (cur?.tok ?? 0) + 1;
    this.m.set(player.id, { tok, t: now });
    return tok;
  }

  /** Is this still the player's live session? */
  current(player, tok) {
    return this.m.get(player.id)?.tok === tok;
  }

  end(player, tok) {
    if (this.current(player, tok)) this.m.delete(player.id);
  }
}
