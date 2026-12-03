// Author: HumanlyInfinite
// Small button icons (RP textures/ui/tc_icons). Menus pass them as the ActionFormData button icon,
// and the Brick/Flip Phone and PC skins draw them next to the label.

export const ICON_DIR = "textures/ui/tc_icons/";

/** @param {string} name */
export function icon(name) { return ICON_DIR + name; }

// first matching keyword wins
/** @type {[RegExp, string][]} */
const RULES = [
  [/^back|^close|^exit|^cancel/i, "back"], [/^home/i, "home"], [/refresh|reload|try again/i, "reload"],
  [/call log|history/i, "calllog"], [/^call|dial|answer|phone app|^phone/i, "call"], [/message|sms|text/i, "messages"],
  [/contact|directory/i, "contacts"], [/mail/i, "mail"], [/chat/i, "chat"], [/map|place/i, "maps"],
  [/market|shop|buy/i, "market"], [/bank|credit|pay|transfer/i, "bank"], [/isp|plan|wi-?fi|network &/i, "wifi"],
  [/telecom management|noc|stat|report|ledger/i, "report"], [/site|publish|host/i, "sites"], [/wiki|guide|manual|help|tutorial/i, "guide"],
  [/achiev/i, "star"], [/search/i, "search"], [/setting|ringtone|key tone/i, "settings"], [/enterprise|operation|company|business/i, "enterprise"],
  [/licen|service/i, "license"], [/promot|advert|campaign/i, "promo"], [/store|kit|upgrade/i, "store"], [/power|grid|electric/i, "power"],
  [/rack|server/i, "rack"], [/tower|mast|relay|prism|spire/i, "tower"], [/customer|people|player/i, "people"], [/weather/i, "weather"],
  [/craftnet|browser|web|internet|wap/i, "web"], [/game|arcade/i, "game"], [/music/i, "music"], [/^ok$|^yes|confirm|install|start|activate|save|send/i, "ok"],
  [/remove|delete|deactivate|^no$|decline|hang ?up|end/i, "close"], [/info|about|status/i, "info"],
];

/** Picks an icon for a menu label (or URL). Returns undefined when nothing fits. */
export function iconFor(label) {
  const t = String(label ?? "").replace(/§./g, "").trim();
  for (const [re, name] of RULES) if (re.test(t)) return icon(name);
  return undefined;
}
