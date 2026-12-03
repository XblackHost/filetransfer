// Author: HumanlyInfinite
import { world, system } from "@minecraft/server";
import { ActionFormData } from "@minecraft/server-ui";
import { getPlayerJSON, setPlayerJSON } from "../core/storage.js";
import {
    createPhoneForm,
    createPhoneModal,
    playPhoneSound,
    getMinecraftTimeInfo
} from "../core/ui_manager.js";

// Camera modes per player.id: 0 = Rear (1x), 1 = Selfie (Front), 2 = Zoom (2x)
const playerCameraMode = new Map();
// Live free-aim camera sessions: Map<player.id, { mode: number, returnHomeFn: Function }>
const liveCameraSessions = new Map();

export function isPlayerInLiveCameraMode(player) {
    return liveCameraSessions.has(player.id);
}

export function setPlayerInputLocked(player, locked) {
    const state = locked ? "disabled" : "enabled";
    try {
        player.runCommand(`inputpermission set @s movement ${state}`);
        player.runCommand(`inputpermission set @s camera ${state}`);
    } catch {}
}

export function resetPlayerCamera(player) {
    playerCameraMode.delete(player.id);
    liveCameraSessions.delete(player.id);
    setPlayerInputLocked(player, false);
    try {
        player.removeTag("font_view");
        player.runCommand("camera @s clear");
    } catch {}
}

/**
 * Computes exact 3D camera transform (pos + rot) for Rear, Front Selfie, or 2x Zoom.
 */
function computeCameraTransform(player, mode) {
    const head = player.getHeadLocation();
    const rot = player.getRotation();
    const dir = player.getViewDirection();

    if (mode === 1) {
        const yawRad = (rot.y * Math.PI) / 180;
        const fx = -Math.sin(yawRad);
        const fz = Math.cos(yawRad);
        let selfieYaw = rot.y + 180;
        if (selfieYaw > 180) selfieYaw -= 360;
        if (selfieYaw < -180) selfieYaw += 360;
        const selfiePitch = Math.max(-25, Math.min(25, -rot.x * 0.35 + 4));

        return {
            x: Number((head.x + fx * 2.6).toFixed(2)),
            y: Number((head.y + 0.15).toFixed(2)),
            z: Number((head.z + fz * 2.6).toFixed(2)),
            rx: Number(selfiePitch.toFixed(1)),
            ry: Number(selfieYaw.toFixed(1))
        };
    }

    if (mode === 2) {
        return {
            x: Number((head.x + dir.x * 3.5).toFixed(2)),
            y: Number((head.y + dir.y * 3.5).toFixed(2)),
            z: Number((head.z + dir.z * 3.5).toFixed(2)),
            rx: Number(rot.x.toFixed(1)),
            ry: Number(rot.y.toFixed(1))
        };
    }

    return {
        x: Number(head.x.toFixed(2)),
        y: Number(head.y.toFixed(2)),
        z: Number(head.z.toFixed(2)),
        rx: Number(rot.x.toFixed(1)),
        ry: Number(rot.y.toFixed(1))
    };
}

function applyCameraMode(player, mode) {
    playerCameraMode.set(player.id, mode);
    try {
        if (mode === 0) {
            player.removeTag("font_view");
            player.runCommand("camera @s clear");
        } else if (mode === 1) {
            player.addTag("font_view");
            const tf = computeCameraTransform(player, 1);
            player.runCommand(
                `camera @s set minecraft:free ease 0.1 linear pos ${tf.x} ${tf.y} ${tf.z} rot ${tf.rx} ${tf.ry}`
            );
        } else if (mode === 2) {
            player.removeTag("font_view");
            const tf = computeCameraTransform(player, 2);
            player.runCommand(
                `camera @s set minecraft:free ease 0.1 linear pos ${tf.x} ${tf.y} ${tf.z} rot ${tf.rx} ${tf.ry}`
            );
        }
    } catch {}
}

/**
 * Called every 4 ticks from main.js to keep Live Camera HUD & Selfie/Zoom lens tracking smoothly
 */
export function tickLiveCameraService() {
    if (liveCameraSessions.size === 0) return;
    const onlineMap = new Map(world.getAllPlayers().map(p => [p.id, p]));
    const modeNames = ["Rear 1x", "Selfie", "2x Zoom"];

    for (const [pid, sess] of liveCameraSessions.entries()) {
        const player = onlineMap.get(pid);
        if (!player) {
            liveCameraSessions.delete(pid);
            continue;
        }
        if (sess.mode === 1 || sess.mode === 2) {
            applyCameraMode(player, sess.mode);
        }
        try {
            player.onScreenDisplay.setActionBar(
                `§b[CAM: ${modeNames[sess.mode]}] §aUse = Snap §8| §eSneak+Use = Lens / Gallery / Exit`
            );
        } catch {}
    }
}

/**
 * Handles phone Use while player is in Live Free-Aim Camera Mode:
 * - Normal Use/Tap: Snaps a photo immediately while aiming freely!
 * - Sneak + Use/Tap: Opens Camera Controls Menu (Switch Lens, Gallery, Exit)
 */
export function handleLiveCameraPhoneUse(player) {
    const sess = liveCameraSessions.get(player.id);
    if (!sess) return false;

    if (player.isSneaking) {
        openCameraMenu(player, sess.returnHomeFn);
    } else {
        captureScenePhoto(player);
    }
    return true;
}

/**
 * Enters Live Free-Aim Camera Mode so the player can walk and aim freely!
 */
export function openCameraApp(player, returnHomeFn) {
    const mode = playerCameraMode.get(player.id) || 0;
    liveCameraSessions.set(player.id, { mode, returnHomeFn });
    applyCameraMode(player, mode);
    playPhoneSound(player, "random.click", 1.4, 0.6);
    try {
        player.onScreenDisplay.setActionBar(
            "§b[CAM: Rear 1x] §aAim & Use Phone = Snap §8| §eSneak+Use = Menu"
        );
    } catch {}
}

/**
 * Camera Controls Overlay (`camera_application` transparent UI) triggered via Sneak + Use
 */
export function openCameraMenu(player, returnHomeFn) {
    const sess = liveCameraSessions.get(player.id);
    const mode = sess ? sess.mode : (playerCameraMode.get(player.id) || 0);
    applyCameraMode(player, mode);

    const gui = new ActionFormData();
    gui.title("camera_application");
    gui.button("back");         // 0: Exit Camera -> Home Screen
    gui.button("take_photo");   // 1: Snap Photo right here
    gui.button("switcher");     // 2: Cycle Rear -> Selfie -> 2x Zoom & resume live aiming
    gui.button("photos_file");  // 3: Open Photo Gallery

    gui.show(player).then(result => {
        if (result.canceled) {
            // Closing menu returns to Live Free-Aim Camera Mode!
            return;
        }
        if (result.selection === 0) {
            resetPlayerCamera(player);
            if (returnHomeFn) returnHomeFn(player);
            return;
        }
        if (result.selection === 1) {
            captureScenePhoto(player);
            return;
        }
        if (result.selection === 2) {
            const nextMode = (mode + 1) % 3;
            const modeLabels = ["Rear Camera (1x)", "Selfie Camera", "Zoom Camera (2x)"];
            liveCameraSessions.set(player.id, { mode: nextMode, returnHomeFn });
            applyCameraMode(player, nextMode);
            playPhoneSound(player, "random.click", 1.5, 0.7);
            try {
                player.onScreenDisplay.setActionBar(`§bSwitched to ${modeLabels[nextMode]} — Aim & Use Phone to Snap!`);
            } catch {}
            return;
        }
        if (result.selection === 3) {
            resetPlayerCamera(player);
            openGalleryApp(player, () => openCameraApp(player, returnHomeFn));
        }
    });
}

function captureScenePhoto(player) {
    const sess = liveCameraSessions.get(player.id);
    const mode = sess ? sess.mode : (playerCameraMode.get(player.id) || 0);
    const modeNames = ["Rear", "Selfie", "2x Zoom"];
    const mcTime = getMinecraftTimeInfo(true);
    const tf = computeCameraTransform(player, mode);
    const head = player.getHeadLocation();
    const dir = player.getViewDirection();
    const dim = player.dimension.id.replace("minecraft:", "");

    // Detect entities in the camera view cone so subjects (like a Pig!) are recorded
    const subjects = [];
    try {
        const nearby = player.dimension.getEntities({ location: head, maxDistance: 28 });
        for (const ent of nearby) {
            if (ent.id === player.id) {
                if (mode === 1) subjects.push(player.name);
                continue;
            }
            const dx = ent.location.x - head.x;
            const dy = ent.location.y + 0.6 - head.y;
            const dz = ent.location.z - head.z;
            const dist = Math.hypot(dx, dy, dz);
            if (dist < 0.3) continue;
            const dot = (dx * dir.x + dy * dir.y + dz * dir.z) / dist;
            if (dot > 0.5) {
                const rawName = ent.nameTag || ent.typeId.replace("minecraft:", "").replace(/_/g, " ");
                const niceName = rawName.charAt(0).toUpperCase() + rawName.slice(1);
                if (!subjects.includes(niceName)) subjects.push(niceName);
            }
            if (subjects.length >= 4) break;
        }
    } catch {}

    // Shutter flash & click
    try {
        player.runCommand("camera @s fade time 0.06 0.08 0.14 color 255 255 255");
    } catch {}
    playPhoneSound(player, "random.orb", 1.8, 0.85);
    playPhoneSound(player, "random.click", 1.2, 1.0);

    const photos = getPlayerJSON(player, "photos", []);
    const photoNum = photos.length + 1;
    const defaultTitle = subjects.length > 0 ? `${subjects[0]} #${photoNum}` : `Photo ${photoNum}`;
    const newPhoto = {
        id: `img_${Date.now()}_${Math.floor(Math.random() * 999)}`,
        title: defaultTitle,
        mode: modeNames[mode] || "Rear",
        subjects,
        x: tf.x,
        y: tf.y,
        z: tf.z,
        rx: tf.rx,
        ry: tf.ry,
        dimension: dim,
        time: mcTime.formatted,
        day: mcTime.mcDay,
        timestamp: Date.now()
    };

    photos.unshift(newPhoto);
    if (photos.length > 30) photos.length = 30;
    setPlayerJSON(player, "photos", photos);

    try {
        const subTxt = subjects.length > 0 ? ` (${subjects.join(", ")})` : "";
        player.onScreenDisplay.setActionBar(`§aSaved ${newPhoto.title}${subTxt}`);
    } catch {}
}

/**
 * Clean, Modern Photo Gallery Application
 */
export function openGalleryApp(player, returnHomeFn) {
    const photos = getPlayerJSON(player, "photos", []);

    const body = photos.length === 0
        ? "§7No photos yet.\nOpen Camera to take your first shot."
        : `§f${photos.length} Photo${photos.length === 1 ? "" : "s"}`;

    const form = createPhoneForm(player, "Photos", body);
    form.button("§bOpen Camera", "textures/phone/icon/camera_app");

    photos.forEach(p => {
        form.button(
            `§f${p.title}\n§7Day ${p.day} • ${p.time} • ${p.mode}`,
            "textures/phone/icon/gallery_app"
        );
    });

    if (photos.length > 0) {
        form.button("§cClear All Photos", "textures/phone/ui/trash");
    }

    form.show(player).then(res => {
        if (res.canceled) return;
        if (res.selection === 0) {
            if (returnHomeFn) returnHomeFn(player);
            return;
        }
        if (res.selection === 1) {
            openCameraApp(player, returnHomeFn);
            return;
        }
        const photoIdx = res.selection - 2;
        if (photoIdx >= 0 && photoIdx < photos.length) {
            openPhotoDetail(player, photoIdx, returnHomeFn);
            return;
        }
        if (photos.length > 0 && res.selection === photos.length + 2) {
            setPlayerJSON(player, "photos", []);
            playPhoneSound(player, "random.fizz", 1.2, 0.6);
            openGalleryApp(player, returnHomeFn);
        }
    });
}

function openPhotoDetail(player, index, returnHomeFn) {
    const photos = getPlayerJSON(player, "photos", []);
    const p = photos[index];
    if (!p) {
        openGalleryApp(player, returnHomeFn);
        return;
    }

    const curDim = player.dimension.id.replace("minecraft:", "");
    const dist = curDim === p.dimension
        ? Math.round(Math.hypot(player.location.x - p.x, player.location.z - p.z))
        : 999999;
    const canView = curDim === p.dimension && dist <= 96;

    const subLine = p.subjects && p.subjects.length > 0 ? `\n§aIn Photo: §f${p.subjects.join(", ")}` : "";
    const info = `§f${p.title}\n§7Day ${p.day} • ${p.time} • ${p.mode}${subLine}`;

    const form = createPhoneForm(player, p.title, info);
    if (canView) {
        form.button("§a► View Photo", "textures/phone/icon/camera_app");
    }
    form.button("§fRename", "textures/phone/icon/notes_app");
    form.button("§cDelete", "textures/phone/ui/trash");
    form.button("§7◄ Back to Photos", "textures/phone/button_background/arrow_icon");

    form.show(player).then(res => {
        if (res.canceled) return;
        let sel = res.selection;
        if (sel === 0) {
            openGalleryApp(player, returnHomeFn);
            return;
        }
        if (canView) {
            if (sel === 1) {
                // Lock player movement & camera input safely while reviewing the photo
                setPlayerInputLocked(player, true);
                try {
                    player.runCommand(
                        `camera @s set minecraft:free ease 0.25 in_out_quad pos ${p.x} ${p.y} ${p.z} rot ${p.rx} ${p.ry}`
                    );
                    const tag = p.subjects && p.subjects.length > 0 ? ` | ${p.subjects.join(", ")}` : "";
                    player.onScreenDisplay.setActionBar(`§f${p.title} §7(${p.mode}${tag})`);
                } catch {}
                system.runTimeout(() => {
                    setPlayerInputLocked(player, false);
                    try {
                        player.runCommand("camera @s clear");
                    } catch {}
                    openPhotoDetail(player, index, returnHomeFn);
                }, 70);
                return;
            }
            sel -= 1;
        }
        if (sel === 1) {
            const modal = createPhoneModal("Rename Photo");
            modal.textField("Photo Name", "Enter name...", { defaultValue: String(p.title) });
            modal.show(player).then(mRes => {
                if (!mRes.canceled && mRes.formValues) {
                    p.title = String(mRes.formValues[0] || p.title).trim();
                    setPlayerJSON(player, "photos", photos);
                }
                openPhotoDetail(player, index, returnHomeFn);
            });
            return;
        }
        if (sel === 2) {
            photos.splice(index, 1);
            setPlayerJSON(player, "photos", photos);
            playPhoneSound(player, "random.fizz", 1.2, 0.6);
            openGalleryApp(player, returnHomeFn);
            return;
        }
        openGalleryApp(player, returnHomeFn);
    });
}
