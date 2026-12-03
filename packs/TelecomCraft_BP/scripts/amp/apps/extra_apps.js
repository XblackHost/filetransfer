// Author: HumanlyInfinite
import { world } from "@minecraft/server";
import { ActionFormData } from "@minecraft/server-ui";
import {
    getPlayerProfile,
    getPlayerJSON,
    setPlayerJSON,
    getWorldJSON,
    setWorldJSON,
    getScore,
    addScore
} from "../core/storage.js";
import {
    createPhoneForm,
    createPhoneModal,
    playPhoneSound,
    getMinecraftTimeInfo
} from "../core/ui_manager.js";
import { pushNotification } from "../core/notifications.js";

// ============================================================================
// 1. SERVER BULLETIN BOARD APPLICATION (Stage 4 & 15)
// ============================================================================
export function openBulletinApp(player, returnHomeFn) {
    let posts = getWorldJSON("server_bulletins", []);
    if (posts.length === 0) {
        posts = [
            {
                id: "welcome_post",
                title: "Welcome to Actual Mobile Phone!",
                body: "Use this Server Bulletin Board to share announcements, events, market rules, and community coordinates with everyone in the world.",
                author: "Server System",
                pinned: true,
                day: 1,
                time: "06:00",
                timestamp: Date.now()
            }
        ];
        setWorldJSON("server_bulletins", posts);
    }

    posts.sort((a, b) => (Boolean(b.pinned) === Boolean(a.pinned) ? b.timestamp - a.timestamp : b.pinned ? 1 : -1));

    const body = `§7Active Server Announcements: §f${posts.length}\n§7Read community updates or publish a new bulletin below.`;
    const form = createPhoneForm(player, "Server Bulletin", body);
    form.button("§a! Publish Announcement", "textures/phone/ui/add");

    posts.forEach(p => {
        const pin = p.pinned ? "§e★ " : "§b• ";
        form.button(
            `${pin}§f${p.title}\n§8By ${p.author} (Day ${p.day} ${p.time})`,
            "textures/phone/icon/bulletin_app"
        );
    });

    form.show(player).then(res => {
        if (res.canceled) return;
        if (res.selection === 0) {
            if (returnHomeFn) returnHomeFn(player);
            return;
        }
        if (res.selection === 1) {
            const modal = createPhoneModal("New Bulletin");
            modal.textField("Announcement Title", "e.g. Spawn Market Opening!");
            modal.textField("Announcement Details", "Write announcement...");
            modal.toggle("Pin to Top ★", { defaultValue: Boolean(false) });
            modal.show(player).then(mRes => {
                if (!mRes.canceled && mRes.formValues) {
                    const title = String(mRes.formValues[0] || "").trim();
                    const content = String(mRes.formValues[1] || "").trim();
                    const pinned = Boolean(mRes.formValues[2]);
                    if (title && content) {
                        const mc = getMinecraftTimeInfo(true);
                        const list = getWorldJSON("server_bulletins", []);
                        list.unshift({
                            id: `bul_${Date.now()}`,
                            title,
                            body: content,
                            author: player.name,
                            pinned,
                            day: mc.mcDay,
                            time: mc.formatted,
                            timestamp: Date.now()
                        });
                        if (list.length > 25) list.length = 25;
                        setWorldJSON("server_bulletins", list);
                        // Broadcast notification to all online players
                        for (const p of world.getAllPlayers()) {
                            if (p.id !== player.id) {
                                pushNotification(p, "bulletin", `! Bulletin: ${title}`, `Posted by ${player.name}`);
                            }
                        }
                        playPhoneSound(player, "random.orb", 1.4, 0.8);
                    }
                }
                openBulletinApp(player, returnHomeFn);
            });
            return;
        }
        const chosen = posts[res.selection - 2];
        if (chosen) {
            openBulletinDetail(player, chosen.id, returnHomeFn);
        }
    });
}

function openBulletinDetail(player, postId, returnHomeFn) {
    const posts = getWorldJSON("server_bulletins", []);
    const post = posts.find(p => p.id === postId);
    if (!post) {
        openBulletinApp(player, returnHomeFn);
        return;
    }

    const canManage =
        post.author.toLowerCase() === player.name.toLowerCase() ||
        player.hasTag("admin") ||
        player.hasTag("op");

    const info = [
        `§e${post.pinned ? "★ " : ""}${post.title}`,
        `§7Author: §b${post.author}  §8|  §7Day ${post.day} at ${post.time}`,
        `§8──────────────`,
        `§f${post.body}`
    ].join("\n");

    const form = createPhoneForm(player, "Announcement", info);
    if (canManage) {
        form.button(post.pinned ? "§e★ Unpin Bulletin" : "§e★ Pin Bulletin", "textures/phone/ui/star");
        form.button("§c Delete Bulletin", "textures/phone/ui/trash");
    }
    form.button("§7◄ Back to Bulletins", "textures/phone/button_background/arrow_icon");

    form.show(player).then(res => {
        if (res.canceled) return;
        if (canManage) {
            if (res.selection === 1) {
                post.pinned = !post.pinned;
                setWorldJSON("server_bulletins", posts);
                openBulletinDetail(player, postId, returnHomeFn);
                return;
            }
            if (res.selection === 2) {
                const rem = posts.filter(p => p.id !== postId);
                setWorldJSON("server_bulletins", rem);
                openBulletinApp(player, returnHomeFn);
                return;
            }
        }
        openBulletinApp(player, returnHomeFn);
    });
}

// ============================================================================
// 2. EMERALD BANK & WALLET APP (`bank_app`, `dep+with`, `send_money_bank`)
// ============================================================================
const bankKeypadInput = new Map();

const activeMusicTrack = new Map(); // player.id -> track number

export function openMusicApp(player, returnHomeFn) {
    const curTrack = activeMusicTrack.get(player.id);
    if (curTrack) {
        openMusicDeckScreen(player, returnHomeFn, curTrack);
        return;
    }

    const music = new ActionFormData();
    music.title("Musico2Ai_12");
    music.button("back");
    for (let i = 1; i <= 8; i++) {
        music.button(`music.song${i}`, `textures/cover_img/song${i}`);
    }

    music.show(player).then(result => {
        if (result.canceled) return;
        if (result.selection === 0) {
            if (returnHomeFn) returnHomeFn(player);
            return;
        }
        if (result.selection >= 1 && result.selection <= 8) {
            const trackId = result.selection;
            activeMusicTrack.set(player.id, trackId);
            try {
                player.runCommand("stopsound @s");
                player.addTag("PlayMusic");
                player.runCommand(`playsound spotify.song${trackId} @s`);
            } catch {}
            openMusicDeckScreen(player, returnHomeFn, trackId);
        }
    });
}

function openMusicDeckScreen(player, returnHomeFn, trackId) {
    const isPlaying = player.hasTag("PlayMusic");
    const music = new ActionFormData();
    music.title("Musico2Ai_12_b");
    music.button("back", "textures/phone/button_background/arrow_icon");
    if (isPlaying) {
        music.button("Play", "textures/phone/music/pause");
    } else {
        music.button("pause", "textures/phone/music/play");
    }
    music.button("|<", "textures/phone/music/left_go");
    music.button(">|", "textures/phone/music/right_go");
    music.button(`music.song${trackId}`, `textures/cover_img/song${trackId}`);
    music.button("back");

    music.show(player).then(result => {
        if (result.canceled) return;
        if (result.selection === 0) {
            activeMusicTrack.delete(player.id);
            try {
                player.removeTag("PlayMusic");
                player.runCommand("stopsound @s");
            } catch {}
            openMusicApp(player, returnHomeFn);
            return;
        }
        if (result.selection === 1) {
            if (isPlaying) {
                try {
                    player.removeTag("PlayMusic");
                    player.runCommand("stopsound @s");
                } catch {}
            } else {
                try {
                    player.addTag("PlayMusic");
                    player.runCommand(`playsound spotify.song${trackId} @s`);
                } catch {}
            }
            openMusicDeckScreen(player, returnHomeFn, trackId);
            return;
        }
        if (result.selection === 2) {
            const prevId = trackId === 1 ? 8 : trackId - 1;
            activeMusicTrack.set(player.id, prevId);
            try {
                player.addTag("PlayMusic");
                player.runCommand("stopsound @s");
                player.runCommand(`playsound spotify.song${prevId} @s`);
            } catch {}
            openMusicDeckScreen(player, returnHomeFn, prevId);
            return;
        }
        if (result.selection === 3) {
            const nextId = trackId === 8 ? 1 : trackId + 1;
            activeMusicTrack.set(player.id, nextId);
            try {
                player.addTag("PlayMusic");
                player.runCommand("stopsound @s");
                player.runCommand(`playsound spotify.song${nextId} @s`);
            } catch {}
            openMusicDeckScreen(player, returnHomeFn, nextId);
            return;
        }
        if (result.selection === 5) {
            // Keep music playing in background while returning to Home Screen!
            if (returnHomeFn) returnHomeFn(player);
            return;
        }
        openMusicDeckScreen(player, returnHomeFn, trackId);
    });
}

// ============================================================================
// 5. ARCADE MINI-GAMES & EXTRA APPS (Mines 4x4, Cyber Bunny, Profile, Weather, Potions, Gamemode)
// ============================================================================
const minesClicked = new Map();
const minesBet = new Map();

export function openMinesGameApp(player, returnHomeFn) {
    const moneyScore = getScore(player, "emoney_em");
    const boomData = [...Array(16).keys()].sort(() => Math.random() - 0.5).slice(0, 6);

    const game = new ActionFormData();
    game.title("game_main_screen");
    game.button("back");
    game.button("Play");
    game.button("How to play");
    game.button("Bet with $5");

    game.show(player).then(result => {
        if (result.canceled) return;
        if (result.selection === 0) {
            if (returnHomeFn) returnHomeFn(player);
            return;
        }
        if (result.selection === 1) {
            minesClicked.set(player.id, []);
            openMinesBoard(player, returnHomeFn, boomData, "Free");
            return;
        }
        if (result.selection === 2) {
            const info = createPhoneForm(
                player,
                "How to Play Mines",
                "§e$ MINES (DIAMOND SWEEPER)\n§71. The 4x4 board hides 10 Cash Tiles and 6 TNT Mines.\n§72. Each safe tile multiplies your $5 Emerald bet by 1.5x!\n§73. Tap 'Cash Out' anytime to bank your winnings before hitting TNT!"
            );
            info.button("§7◄ Back to Mines", "textures/phone/button_background/arrow_icon");
            info.show(player).then(() => openMinesGameApp(player, returnHomeFn));
            return;
        }
        if (result.selection === 3) {
            if (moneyScore >= 5) {
                addScore(player, -5);
                minesClicked.set(player.id, []);
                minesBet.set(player.id, 5);
                openMinesBoard(player, returnHomeFn, boomData, "Paid");
            } else {
                playPhoneSound(player, "note.bass", 0.8, 0.8);
                try {
                    player.onScreenDisplay.setActionBar("§cNeed at least $5 in Emerald Bank to bet!");
                } catch {}
                openMinesGameApp(player, returnHomeFn);
            }
        }
    });
}

function openMinesBoard(player, returnHomeFn, boomData, modeType) {
    const clicked = minesClicked.get(player.id) || [];
    let betVal = minesBet.get(player.id) || 5;

    const game = new ActionFormData();
    game.title("game_start_play");
    game.body(modeType === "Free" ? ": Free" : `: $${Math.round(betVal)}`);

    for (let i = 0; i < 16; i++) {
        if (clicked.includes(i)) {
            game.button("Already Click", "textures/phone/mines_game/cash_icon");
        } else {
            game.button("Click Me", "textures/phone/mines_game/block_mines");
        }
    }

    game.button(clicked.length > 0 ? "Cash Out" : "Waiting");
    game.button("back");

    game.show(player).then(result => {
        if (result.canceled) return;
        const sel = result.selection;
        if (sel >= 0 && sel <= 15) {
            if (boomData.includes(sel)) {
                playPhoneSound(player, "random.explode", 1.1, 0.7);
                if (modeType === "Paid") {
                    openMinesGameOver(player, returnHomeFn, boomData, "loss", `: $${Math.round(betVal)}`, Math.round(betVal));
                } else {
                    openMinesGameOver(player, returnHomeFn, boomData, "loss", ": Free", 0);
                }
                return;
            }
            if (!clicked.includes(sel)) {
                clicked.push(sel);
                minesClicked.set(player.id, clicked);
                playPhoneSound(player, "random.orb", 1.4, 0.7);
                if (modeType === "Paid") {
                    betVal *= 1.5;
                    minesBet.set(player.id, betVal);
                    if (clicked.length === 10) {
                        addScore(player, 500);
                        openMinesGameOver(player, returnHomeFn, boomData, "win", `: $${Math.round(betVal)}`, 500);
                        return;
                    }
                } else if (clicked.length === 10) {
                    openMinesGameOver(player, returnHomeFn, boomData, "win", ": Free", 0);
                    return;
                }
            }
            openMinesBoard(player, returnHomeFn, boomData, modeType);
            return;
        }
        if (sel === 16 && clicked.length > 0) {
            playPhoneSound(player, "random.levelup", 1.3, 0.8);
            if (modeType === "Free") {
                openMinesGameOver(player, returnHomeFn, boomData, "win", ": Free", 0);
            } else {
                const payout = Math.round(betVal);
                addScore(player, payout);
                openMinesGameOver(player, returnHomeFn, boomData, "win", `: $${payout}`, payout);
            }
            return;
        }
        openMinesBoard(player, returnHomeFn, boomData, modeType);
    });
}

function openMinesGameOver(player, returnHomeFn, boomData, outcome, bodyText, earn) {
    const game = new ActionFormData();
    game.title("game_over_screen");
    game.body(bodyText);
    for (let i = 0; i < 16; i++) {
        if (!boomData.includes(i)) {
            game.button("yes", "textures/phone/mines_game/cash_icon");
        } else {
            game.button("No", "textures/phone/mines_game/tnt_booms");
        }
    }
    game.button("Cash Out");
    game.button(`You ${outcome}`);
    if (bodyText === ": Free") {
        game.button(outcome === "win" ? "§2+$0" : "§4-$0");
    } else {
        game.button(outcome === "win" ? `§2+$${earn}` : `§4-$${earn}`);
    }
    game.button("Main menu");

    game.show(player).then(result => {
        if (result.canceled) return;
        openMinesGameApp(player, returnHomeFn);
    });
}

export function openCyberPetApp(player, returnHomeFn, animIndex = 0) {
    const pet = getPlayerJSON(player, "pet_data", { name: "Mochi", happy: 80, hunger: 80, energy: 85 });

    const moodLabels = [
        `§f${pet.name} §8• §a♥${pet.happy}% §8• §eFood ${pet.hunger}%`,
        `§6Yum! Crunchy Carrot! §a(Food ${pet.hunger}%)`,
        `§dWheee! Playtime! §a(♥${pet.happy}%)`,
        `§bZzz... Cozy Nap §a(Energy ${pet.energy}%)`
    ];

    const game = new ActionFormData();
    game.title("my_tom");
    game.body(moodLabels[animIndex] || moodLabels[0]);
    const animTextures = [
        "textures/game_assets/mouse_main",
        "textures/game_assets/filp_anim1_s",
        "textures/game_assets/joker_anim_2",
        "textures/game_assets/invisible_anim"
    ];
    game.button("Main_tom", animTextures[animIndex] || animTextures[0]);
    game.button("Feed", "textures/game_assets/carrat");
    game.button("Play", "textures/game_assets/bollon");
    game.button("Sleep", "textures/game_assets/invisible");
    game.button("back");

    game.show(player).then(r => {
        if (r.canceled) return;
        if (r.selection >= 0 && r.selection <= 3) {
            if (r.selection === 0) {
                pet.happy = Math.min(100, pet.happy + 5);
            } else if (r.selection === 1) {
                pet.hunger = Math.min(100, pet.hunger + 15);
                pet.happy = Math.min(100, pet.happy + 5);
            } else if (r.selection === 2) {
                pet.happy = Math.min(100, pet.happy + 15);
                pet.energy = Math.max(10, pet.energy - 5);
            } else if (r.selection === 3) {
                pet.energy = Math.min(100, pet.energy + 20);
            }
            setPlayerJSON(player, "pet_data", pet);
            playPhoneSound(player, "random.pop", 1.3 + r.selection * 0.15, 0.7);
            openCyberPetApp(player, returnHomeFn, r.selection);
            return;
        }
        if (r.selection === 4 && returnHomeFn) {
            returnHomeFn(player);
        }
    });
}

// ============================================================================
// 6. TIC-TAC-TOE (3x3 Visual Grid Game vs Smart AI Bot)
// ============================================================================
const tttBoards = new Map();
const TTT_WIN_LINES = [
    [0, 1, 2], [3, 4, 5], [6, 7, 8],
    [0, 3, 6], [1, 4, 7], [2, 5, 8],
    [0, 4, 8], [2, 4, 6]
];

function checkTttWinner(board) {
    for (const [a, b, c] of TTT_WIN_LINES) {
        if (board[a] && board[a] === board[b] && board[a] === board[c]) {
            return board[a];
        }
    }
    if (board.every(c => c !== "")) return "DRAW";
    return null;
}

function pickBotMove(board) {
    // 1. Win if possible
    for (const [a, b, c] of TTT_WIN_LINES) {
        const vals = [board[a], board[b], board[c]];
        if (vals.filter(v => v === "O").length === 2 && vals.includes("")) {
            return [a, b, c][vals.indexOf("")];
        }
    }
    // 2. Block player X
    for (const [a, b, c] of TTT_WIN_LINES) {
        const vals = [board[a], board[b], board[c]];
        if (vals.filter(v => v === "X").length === 2 && vals.includes("")) {
            return [a, b, c][vals.indexOf("")];
        }
    }
    // 3. Center or random open cell
    if (board[4] === "") return 4;
    const empty = [];
    for (let i = 0; i < 9; i++) {
        if (board[i] === "") empty.push(i);
    }
    return empty.length > 0 ? empty[Math.floor(Math.random() * empty.length)] : -1;
}

const mpTttMatches = new Map(); // matchId -> { id, p1Id, p1Name, p2Id, p2Name, board, turn, status }

export function openTicTacToeApp(player, returnHomeFn) {
    const stats = getPlayerJSON(player, "ttt_stats", { w: 0, l: 0, d: 0 });
    const myMatches = [];
    for (const m of mpTttMatches.values()) {
        if (m.p1Id === player.id || m.p2Id === player.id) {
            myMatches.push(m);
        }
    }

    const bodyLines = [
        `§b§lTIC-TAC-TOE ARCADE§r`,
        `§7Record: §a${stats.w}W §8| §c${stats.l}L §8| §e${stats.d}D`,
        `§8──────────────`,
        myMatches.length > 0
            ? `§aActive Multiplayer Matches: §f${myMatches.length}`
            : `§7Play solo vs AI Bot or challenge an online friend!`
    ];

    const form = createPhoneForm(player, "Tic-Tac-Toe", bodyLines.join("\n"));
    form.button("§bPlay vs AI Bot", "textures/phone/icon/tictac_app");
    form.button("§aInvite Online Player (PvP)", "textures/phone/ui/online");

    for (const m of myMatches) {
        const isP1 = m.p1Id === player.id;
        const oppName = isP1 ? m.p2Name : m.p1Name;
        const mySym = isP1 ? "X" : "O";
        let tag = "§7Ended";
        if (m.status === "ACTIVE") {
            tag = m.turn === mySym ? "§aYOUR TURN!" : `§e${oppName}'s turn`;
        } else if (m.status === "DRAW") {
            tag = "§eDraw";
        } else if ((m.status === "X_WIN" && mySym === "X") || (m.status === "O_WIN" && mySym === "O")) {
            tag = "§aYou Won!";
        } else {
            tag = "§cYou Lost";
        }
        form.button(`§fPvP vs ${oppName}\n${tag}`, "textures/phone/icon/tictac_app");
    }

    form.show(player).then(res => {
        if (res.canceled || res.selection === 0) {
            if (returnHomeFn) returnHomeFn(player);
            return;
        }
        if (res.selection === 1) {
            openTicTacToeSoloBoard(player, returnHomeFn);
            return;
        }
        if (res.selection === 2) {
            openTicTacToeInvitePicker(player, returnHomeFn);
            return;
        }
        const match = myMatches[res.selection - 3];
        if (match) {
            openTicTacToeMpBoard(player, match.id, returnHomeFn);
        }
    });
}

function openTicTacToeInvitePicker(player, returnHomeFn) {
    const others = world.getAllPlayers().filter(p => p.id !== player.id);
    if (others.length === 0) {
        const form = createPhoneForm(
            player,
            "PvP Invite",
            "§7No other players are online right now.\n§7Play vs the AI Bot or invite a friend when they join!"
        );
        form.button("§bPlay vs AI Bot", "textures/phone/icon/tictac_app");
        form.button("§7◄ Back", "textures/phone/button_background/arrow_icon");
        form.show(player).then(res => {
            if (res.canceled || res.selection === 0 || res.selection === 2) {
                openTicTacToeApp(player, returnHomeFn);
            } else if (res.selection === 1) {
                openTicTacToeSoloBoard(player, returnHomeFn);
            }
        });
        return;
    }

    const form = createPhoneForm(
        player,
        "Challenge Player",
        "§7Pick an online player to start a live 3x3 Tic-Tac-Toe match:"
    );
    for (const opp of others) {
        form.button(`§a● §f${opp.name}\n§7Tap to challenge (You = X)`, "textures/phone/ui/online");
    }
    form.button("§7◄ Back", "textures/phone/button_background/arrow_icon");

    form.show(player).then(res => {
        if (res.canceled || res.selection === 0 || res.selection === others.length + 1) {
            openTicTacToeApp(player, returnHomeFn);
            return;
        }
        const opp = others[res.selection - 1];
        if (!opp) return;

        // Reuse existing match between these two players if one exists, otherwise create fresh
        let matchId = `ttt_${[player.id, opp.id].sort().join("_")}`;
        const match = {
            id: matchId,
            p1Id: player.id,
            p1Name: player.name,
            p2Id: opp.id,
            p2Name: opp.name,
            board: ["", "", "", "", "", "", "", "", ""],
            turn: "X",
            status: "ACTIVE"
        };
        mpTttMatches.set(matchId, match);
        pushNotification(opp, "messages", `Tic-Tac-Toe Invite`, `${player.name} challenged you! Open TicTac app.`);
        playPhoneSound(player, "random.orb", 1.35, 0.7);
        try {
            opp.onScreenDisplay.setActionBar(`§bTic-Tac-Toe: §e${player.name} §fchallenged you! Open TicTac app.`);
        } catch {}
        openTicTacToeMpBoard(player, matchId, returnHomeFn);
    });
}

export function openTicTacToeMpBoard(player, matchId, returnHomeFn) {
    const match = mpTttMatches.get(matchId);
    if (!match) {
        openTicTacToeApp(player, returnHomeFn);
        return;
    }
    const isP1 = match.p1Id === player.id;
    const mySym = isP1 ? "X" : "O";
    const oppId = isP1 ? match.p2Id : match.p1Id;
    const oppName = isP1 ? match.p2Name : match.p1Name;

    let statusLine = "";
    if (match.status === "ACTIVE") {
        statusLine = match.turn === mySym
            ? `§aYour Turn (${mySym})`
            : `§eWaiting for ${oppName}...`;
    } else if (match.status === "DRAW") {
        statusLine = "§eDraw Game!";
    } else if ((match.status === "X_WIN" && mySym === "X") || (match.status === "O_WIN" && mySym === "O")) {
        statusLine = "§aYou Win!";
    } else {
        statusLine = `§c${oppName} Wins!`;
    }

    const form = new ActionFormData();
    form.title(`AMP_TTT_TTT vs ${oppName.slice(0, 10)}`);
    form.body(`${statusLine} §8(${mySym})`);
    form.button("buttonId1982"); // 0: Home/Back button

    for (let i = 0; i < 9; i++) {
        const cell = match.board[i];
        const tex = cell === "X"
            ? "textures/phone/ui/ttt_x"
            : cell === "O"
            ? "textures/phone/ui/ttt_o"
            : "textures/phone/ui/ttt_empty";
        form.button(cell || " ", tex);
    }

    form.button(
        match.status === "ACTIVE" ? "§bRefresh Board" : "§aRematch",
        "textures/phone/icon/tictac_app"
    ); // 10

    form.show(player).then(res => {
        if (res.canceled) return;
        if (res.selection === 0) {
            openTicTacToeApp(player, returnHomeFn);
            return;
        }
        if (res.selection === 10) {
            if (match.status !== "ACTIVE") {
                match.board = ["", "", "", "", "", "", "", "", ""];
                match.turn = "X";
                match.status = "ACTIVE";
                playPhoneSound(player, "random.click", 1.3, 0.6);
                const opp = world.getAllPlayers().find(p => p.id === oppId);
                if (opp) {
                    pushNotification(opp, "messages", "Tic-Tac-Toe Rematch", `${player.name} started a new round!`);
                }
            } else {
                playPhoneSound(player, "random.click", 1.4, 0.4);
            }
            openTicTacToeMpBoard(player, matchId, returnHomeFn);
            return;
        }

        const idx = res.selection - 1;
        if (idx >= 0 && idx < 9 && match.status === "ACTIVE") {
            if (match.turn !== mySym) {
                playPhoneSound(player, "note.bass", 0.9, 0.5);
                try {
                    player.onScreenDisplay.setActionBar(`§eWait for ${oppName}'s move!`);
                } catch {}
                openTicTacToeMpBoard(player, matchId, returnHomeFn);
                return;
            }
            if (match.board[idx] === "") {
                match.board[idx] = mySym;
                playPhoneSound(player, "random.click", 1.5, 0.6);
                const winner = checkTttWinner(match.board);
                const opp = world.getAllPlayers().find(p => p.id === oppId);

                if (winner === "X" || winner === "O") {
                    match.status = winner === "X" ? "X_WIN" : "O_WIN";
                    const myStats = getPlayerJSON(player, "ttt_stats", { w: 0, l: 0, d: 0 });
                    myStats.w++;
                    setPlayerJSON(player, "ttt_stats", myStats);
                    playPhoneSound(player, "random.levelup", 1.35, 0.85);
                    if (opp) {
                        const oppStats = getPlayerJSON(opp, "ttt_stats", { w: 0, l: 0, d: 0 });
                        oppStats.l++;
                        setPlayerJSON(opp, "ttt_stats", oppStats);
                        pushNotification(opp, "messages", "Tic-Tac-Toe Result", `${player.name} won the match!`);
                        playPhoneSound(opp, "note.bass", 0.8, 0.7);
                    }
                } else if (winner === "DRAW") {
                    match.status = "DRAW";
                    const myStats = getPlayerJSON(player, "ttt_stats", { w: 0, l: 0, d: 0 });
                    myStats.d++;
                    setPlayerJSON(player, "ttt_stats", myStats);
                    playPhoneSound(player, "random.orb", 1.1, 0.6);
                    if (opp) {
                        const oppStats = getPlayerJSON(opp, "ttt_stats", { w: 0, l: 0, d: 0 });
                        oppStats.d++;
                        setPlayerJSON(opp, "ttt_stats", oppStats);
                        pushNotification(opp, "messages", "Tic-Tac-Toe Result", `Match vs ${player.name} ended in a Draw!`);
                    }
                } else {
                    match.turn = mySym === "X" ? "O" : "X";
                    if (opp) {
                        try {
                            opp.onScreenDisplay.setActionBar(`§bTic-Tac-Toe: §aYour turn vs ${player.name}!`);
                        } catch {}
                        playPhoneSound(opp, "note.pling", 1.5, 0.55);
                    }
                }
            }
        }
        openTicTacToeMpBoard(player, matchId, returnHomeFn);
    });
}

function openTicTacToeSoloBoard(player, returnHomeFn) {
    if (!tttBoards.has(player.id)) {
        tttBoards.set(player.id, {
            board: ["", "", "", "", "", "", "", "", ""],
            status: "Your Turn (X)",
            over: false
        });
    }
    const state = tttBoards.get(player.id);
    const stats = getPlayerJSON(player, "ttt_stats", { w: 0, l: 0, d: 0 });

    const form = new ActionFormData();
    form.title("AMP_TTT_Tic-Tac-Toe (AI)");
    form.body(`${state.status}  §7(W:${stats.w} L:${stats.l})`);
    form.button("buttonId1982"); // 0: Back to TTT Hub

    for (let i = 0; i < 9; i++) {
        const cell = state.board[i];
        const tex = cell === "X"
            ? "textures/phone/ui/ttt_x"
            : cell === "O"
            ? "textures/phone/ui/ttt_o"
            : "textures/phone/ui/ttt_empty";
        form.button(cell || " ", tex);
    }

    form.button("§aNew Round", "textures/phone/icon/tictac_app"); // 10: Reset button

    form.show(player).then(res => {
        if (res.canceled) return;
        if (res.selection === 0) {
            openTicTacToeApp(player, returnHomeFn);
            return;
        }
        if (res.selection === 10) {
            tttBoards.set(player.id, {
                board: ["", "", "", "", "", "", "", "", ""],
                status: "Your Turn (X)",
                over: false
            });
            playPhoneSound(player, "random.click", 1.3, 0.6);
            openTicTacToeSoloBoard(player, returnHomeFn);
            return;
        }
        const idx = res.selection - 1;
        if (idx >= 0 && idx < 9 && !state.over && state.board[idx] === "") {
            state.board[idx] = "X";
            playPhoneSound(player, "random.click", 1.5, 0.6);

            let winner = checkTttWinner(state.board);
            if (!winner) {
                const botIdx = pickBotMove(state.board);
                if (botIdx !== -1) state.board[botIdx] = "O";
                winner = checkTttWinner(state.board);
            }

            if (winner === "X") {
                state.over = true;
                state.status = "§aYou Win!";
                stats.w++;
                setPlayerJSON(player, "ttt_stats", stats);
                playPhoneSound(player, "random.levelup", 1.3, 0.8);
            } else if (winner === "O") {
                state.over = true;
                state.status = "§cBot Wins!";
                stats.l++;
                setPlayerJSON(player, "ttt_stats", stats);
                playPhoneSound(player, "note.bass", 0.8, 0.8);
            } else if (winner === "DRAW") {
                state.over = true;
                state.status = "§eDraw Game!";
                stats.d++;
                setPlayerJSON(player, "ttt_stats", stats);
                playPhoneSound(player, "random.orb", 1.1, 0.6);
            } else {
                state.status = "Your Turn (X)";
            }
        }
        openTicTacToeSoloBoard(player, returnHomeFn);
    });
}

// ============================================================================
// 7. MEMORY MATCH (4x4 Visual Card-Flip Matching Game)
// ============================================================================
const memoryStates = new Map();

function createNewMemoryGame() {
    const deck = [0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7].sort(() => Math.random() - 0.5);
    return {
        deck,
        matched: new Set(),
        flipped: [],
        moves: 0,
        won: false
    };
}

export function openMemoryGameApp(player, returnHomeFn) {
    if (!memoryStates.has(player.id)) {
        memoryStates.set(player.id, createNewMemoryGame());
    }
    const st = memoryStates.get(player.id);

    const game = new ActionFormData();
    game.title("game_start_play");
    game.body(st.won ? `: WIN! ${st.moves}m` : `: ${st.matched.size / 2}/8 (${st.moves})`);

    for (let i = 0; i < 16; i++) {
        const isOpen = st.matched.has(i) || st.flipped.includes(i);
        if (isOpen) {
            game.button("Open", `textures/phone/ui/mem_${st.deck[i]}`);
        } else {
            game.button("Hidden", "textures/phone/ui/mem_back");
        }
    }

    game.button(st.won ? "Play Again" : "Restart"); // 16
    game.button("back");                            // 17

    game.show(player).then(res => {
        if (res.canceled) return;
        const sel = res.selection;
        if (sel === 17) {
            if (returnHomeFn) returnHomeFn(player);
            return;
        }
        if (sel === 16) {
            memoryStates.set(player.id, createNewMemoryGame());
            playPhoneSound(player, "random.click", 1.3, 0.6);
            openMemoryGameApp(player, returnHomeFn);
            return;
        }
        if (sel >= 0 && sel <= 15 && !st.won) {
            // If 2 non-matching cards were left visible, flip them back on next tap
            if (st.flipped.length >= 2) {
                st.flipped = [];
            }
            if (!st.matched.has(sel) && !st.flipped.includes(sel)) {
                st.flipped.push(sel);
                playPhoneSound(player, "random.click", 1.5, 0.5);
                if (st.flipped.length === 2) {
                    st.moves++;
                    const [a, b] = st.flipped;
                    if (st.deck[a] === st.deck[b]) {
                        st.matched.add(a);
                        st.matched.add(b);
                        st.flipped = [];
                        playPhoneSound(player, "random.orb", 1.4, 0.7);
                        if (st.matched.size === 16) {
                            st.won = true;
                            playPhoneSound(player, "random.levelup", 1.3, 0.85);
                            try {
                                player.onScreenDisplay.setActionBar(`§aMemory Match Clear in ${st.moves} moves!`);
                            } catch {}
                        }
                    }
                }
            }
        }
        openMemoryGameApp(player, returnHomeFn);
    });
}
