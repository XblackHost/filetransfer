// Author: HumanlyInfinite
import { getPlayerJSON, setPlayerJSON } from "../core/storage.js";
import {
    createPhoneForm,
    createPhoneModal,
    playPhoneSound,
    getMinecraftTimeInfo
} from "../core/ui_manager.js";

/**
 * Stage 2: Persistent Notes Application
 * Features: Create, View, Edit, Delete, Custom Titles, Pin/Organize, Search, Persistent Storage
 */
export function openNotesApp(player, returnHomeFn, searchQuery = "") {
    let notes = getPlayerJSON(player, "notes", []);

    // Sort pinned notes first, then by most recently updated
    notes.sort((a, b) => {
        if (Boolean(b.pinned) !== Boolean(a.pinned)) return b.pinned ? 1 : -1;
        return (b.updatedAt || 0) - (a.updatedAt || 0);
    });

    const filtered = searchQuery
        ? notes.filter(
              n =>
                  n.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
                  n.content.toLowerCase().includes(searchQuery.toLowerCase())
          )
        : notes;

    let body = `§7Saved Notes: §f${notes.length}`;
    if (searchQuery) {
        body += `\n§eSearch: "${searchQuery}" (${filtered.length} found)`;
    } else if (notes.length === 0) {
        body += `\n§7Tap 'New Note' to save coordinates, crafting recipes, or reminders.`;
    }

    const form = createPhoneForm(player, "Notes", body);
    form.button("§a+ Create New Note", "textures/phone/ui/add");
    form.button("§b Search Notes", "textures/phone/button_background/search_icon");
    if (searchQuery) {
        form.button("§ex Clear Search", "textures/phone/ui/trash");
    }

    filtered.forEach(n => {
        const pinIcon = n.pinned ? "§e★ " : "";
        const preview = String(n.content || "").replace(/\n/g, " ").slice(0, 22);
        form.button(
            `${pinIcon}§f${n.title}\n§8[Day ${n.day || 1}] §7${preview}`,
            n.pinned ? "textures/phone/ui/star" : "textures/phone/icon/notes_app"
        );
    });

    form.show(player).then(res => {
        if (res.canceled) return;
        if (res.selection === 0) {
            if (returnHomeFn) returnHomeFn(player);
            return;
        }
        if (res.selection === 1) {
            openCreateOrEditNoteModal(player, null, returnHomeFn);
            return;
        }
        if (res.selection === 2) {
            const modal = createPhoneModal("Search Notes");
            modal.textField("Keyword", "Search title or content...");
            modal.show(player).then(mRes => {
                if (mRes.canceled || !mRes.formValues) {
                    openNotesApp(player, returnHomeFn, "");
                    return;
                }
                openNotesApp(player, returnHomeFn, String(mRes.formValues[0] || "").trim());
            });
            return;
        }
        let offset = 3;
        if (searchQuery) {
            if (res.selection === 3) {
                openNotesApp(player, returnHomeFn, "");
                return;
            }
            offset = 4;
        }
        const chosen = filtered[res.selection - offset];
        if (chosen) {
            openNoteDetail(player, chosen.id, returnHomeFn);
        }
    });
}

function openCreateOrEditNoteModal(player, existingNote, returnHomeFn) {
    const isEdit = Boolean(existingNote);
    const modal = createPhoneModal(isEdit ? "Edit Note" : "New Note");
    modal.textField("Note Title", "e.g. Nether Portal Coords", { defaultValue: String(isEdit ? existingNote.title : "") });
    modal.textField("Note Content", "Write your note here...", { defaultValue: String(isEdit ? existingNote.content : "") });
    modal.toggle("Pin to Top ★", { defaultValue: Boolean(isEdit ? Boolean(existingNote.pinned) : false) });

    modal.show(player).then(res => {
        if (res.canceled || !res.formValues) {
            if (isEdit) openNoteDetail(player, existingNote.id, returnHomeFn);
            else openNotesApp(player, returnHomeFn);
            return;
        }
        const title = String(res.formValues[0] || "").trim() || "Untitled Note";
        const content = String(res.formValues[1] || "").trim();
        const pinned = Boolean(res.formValues[2]);
        const mcTime = getMinecraftTimeInfo(true);

        const notes = getPlayerJSON(player, "notes", []);
        if (isEdit) {
            const target = notes.find(n => n.id === existingNote.id);
            if (target) {
                target.title = title;
                target.content = content;
                target.pinned = pinned;
                target.time = mcTime.formatted;
                target.day = mcTime.mcDay;
                target.updatedAt = Date.now();
            }
            setPlayerJSON(player, "notes", notes);
            playPhoneSound(player, "random.orb", 1.3, 0.7);
            openNoteDetail(player, existingNote.id, returnHomeFn);
        } else {
            const newId = `note_${Date.now()}_${Math.floor(Math.random() * 999)}`;
            notes.unshift({
                id: newId,
                title,
                content,
                pinned,
                time: mcTime.formatted,
                day: mcTime.mcDay,
                updatedAt: Date.now()
            });
            setPlayerJSON(player, "notes", notes);
            playPhoneSound(player, "random.orb", 1.3, 0.7);
            openNoteDetail(player, newId, returnHomeFn);
        }
    });
}

function openNoteDetail(player, noteId, returnHomeFn) {
    const notes = getPlayerJSON(player, "notes", []);
    const note = notes.find(n => n.id === noteId);
    if (!note) {
        openNotesApp(player, returnHomeFn);
        return;
    }

    const body = [
        `§e${note.pinned ? "★ " : ""}${note.title}`,
        `§8Updated: Day ${note.day || 1} at ${note.time || "00:00"}`,
        `§8──────────────`,
        `§f${note.content || "(Empty note)"}`
    ].join("\n");

    const form = createPhoneForm(player, "Read Note", body);
    form.button("§a Edit Note", "textures/phone/icon/notes_app");
    form.button(note.pinned ? "§e★ Unpin Note" : "§e★ Pin Note to Top", "textures/phone/ui/star");
    form.button("§c Delete Note", "textures/phone/ui/trash");
    form.button("§7◄ Back to Notes", "textures/phone/button_background/arrow_icon");

    form.show(player).then(res => {
        if (res.canceled) return;
        if (res.selection === 0 || res.selection === 4) {
            openNotesApp(player, returnHomeFn);
            return;
        }
        if (res.selection === 1) {
            openCreateOrEditNoteModal(player, note, returnHomeFn);
            return;
        }
        if (res.selection === 2) {
            note.pinned = !note.pinned;
            setPlayerJSON(player, "notes", notes);
            playPhoneSound(player, "random.click", 1.4, 0.6);
            openNoteDetail(player, noteId, returnHomeFn);
            return;
        }
        if (res.selection === 3) {
            const remaining = notes.filter(n => n.id !== noteId);
            setPlayerJSON(player, "notes", remaining);
            playPhoneSound(player, "random.fizz", 1.2, 0.6);
            openNotesApp(player, returnHomeFn);
        }
    });
}
