// Author: HumanlyInfinite
// The "Next Update?" page: shown in the Telecom Craft Menu, the guide and on Craftnet.
import { VERSION, CODENAME, NEXT_UPDATE } from "../config.js";

/** @param {boolean} [plain] without colour codes */
export function nextUpdateText(plain = false) {
  const text = [
    `§lTelecom Craft ${VERSION} "${CODENAME}"§r`,
    "",
    ...NEXT_UPDATE.paragraphs.flatMap((p) => [p, ""]),
    "§7Ideas, bugs or help: pick \"Suggest features & help\".§r",
  ].join("\n");
  return plain ? text.replace(/§./g, "") : text;
}
