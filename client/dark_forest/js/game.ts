/** Main browser RTS controller for The Dark Forest. */

import { connectToGame, type GameConnection } from '../../shared/ts/game-connection.js';
import {
    BUILDING_MAP,
    BUILDINGS,
    CONFIG,
    getPlayerColor,
    getWorldHeight,
    getWorldWidth,
    SHIP_MAP,
    SHIPS
} from './config.js';
import {
    isMuted,
    playJoinBeep,
    playOrderAck,
    playPhaseShift,
    playSignalAlert,
    playSuperweaponAlarm,
    setMuted
} from './audio.js';
import { applyThemeColor, bindLobbyControls, renderLobby, resetLobbyCache, USERNAME_STORAGE_KEY } from './lobby.js';
import { renderDrawer, resetDrawerCache, type ChatEntry, type PanelContext } from './panels.js';
import { openRulesModal } from './pickers.js';
import { GalaxyRenderer, getBuildingVisualPos, screenToWorld, type CameraState, type RenderOverlayState } from './renderer.js';
import { FloatingTechTreeWindow } from './techTreeModal.js';
import type { GameAction, PlayerViewState, VisibleBuilding, VisibleShip, VisibleStar } from './types.js';

const RESUME_KEY = 'dark_forest_resume_token';
const THEME_KEY = 'dark_forest_theme';
const DEPTH_SCALE_Y = 0.42;

const renderer = new GalaxyRenderer();
const canvas = document.getElementById('galaxy-canvas') as HTMLCanvasElement;
const minimap = document.getElementById('minimap-canvas') as HTMLCanvasElement;
const ctxMenuEl = document.getElementById('ctx-menu') as HTMLElement;

let connection: GameConnection | null = null;
let view: PlayerViewState | null = null;
let serverTimeOffset = 0;
let lastPlayerCount = 0;
let lastPhase = '';
let lastInboxCount = 0;
let lastProjCount = 0;
let unreadChat = 0;
let unreadSignals = 0;
let cameraCentered = false;
let savedNameSent = false;

const camera: CameraState = {
    x: getWorldWidth() / 2,
    y: getWorldHeight() / 2,
    zoom: CONFIG.CAMERA.DEFAULT_ZOOM
};

const selectedShipIds = new Set<string>();
let selectedStarId: string | null = null;
let selectedBuildingId: string | null = null;
let hoveredStarId: string | null = null;
let placementMode: { starId: string; defId: string } | null = null;
let superweaponTargetMode: { buildingId: string } | null = null;
let dragBox: { x1: number; y1: number; x2: number; y2: number } | null = null;
let mouseWorld: { x: number; y: number } | null = null;
let showSensors = true;
let showBearings = true;
let panning = false;
let panStart = { sx: 0, sy: 0, cx: 0, cy: 0 };
const keysDown = new Set<string>();
const controlGroups = new Map<number, Array<string>>();
let lastGroupTap = { num: 0, time: 0 };

const chatMessages: Array<ChatEntry> = [];
let chatSeq = 1;

const techWindow = new FloatingTechTreeWindow(document.getElementById('tech-window-root')!, sendAction);

const panelCtx: PanelContext = {
    drawer: null,
    commsTab: 'inbox',
    attachedCoords: [],
    draftText: '',
    draftMedium: 'radio_targeted',
    draftRecipientId: '',
    draftEncrypted: false,
    draftShareTechId: '',
    draftFalsify: false,
    draftTargetStarId: '',
    strategyName: '',
    strategyDeadHand: true,
    strategySteps: [],
    strategyDraftShipIds: [],
    strategyDraftSiloId: '',
    strategyDraftTargetStarId: '',
    chatMessages,
    controlGroups,
    accentHex: '#39ff88',
    accentDim: '#1f8a4c',
    sendAction,
    sendChat,
    focusCoord,
    onRedraw: () => {
        if (view) renderDrawer(view, panelCtx, true);
    }
};

function getMapSize(): number {
    return view?.settings.mapSize || CONFIG.GALAXY.DEFAULT_MAP_SIZE;
}

function sendRaw(msg: Record<string, unknown>): void {
    connection?.send(msg);
}

function sendAction(action: GameAction): void {
    sendRaw({ type: 'MOVE', action });
}

function sendChat(text: string): void {
    sendRaw({ type: 'CHAT', message: text });
}

function showToast(text: string, variant: 'normal' | 'warn' | 'danger' = 'normal'): void {
    const stack = document.getElementById('toast-stack')!;
    const item = document.createElement('div');
    item.className = `toast${variant === 'warn' ? ' toast--warn' : variant === 'danger' ? ' toast--danger' : ''}`;
    item.textContent = text;
    stack.append(item);
    while (stack.children.length > 5) stack.firstElementChild?.remove();
    setTimeout(() => item.remove(), 4200);
}

function showError(text: string): void {
    const banner = document.getElementById('error-banner')!;
    document.getElementById('error-banner-text')!.textContent = text;
    banner.hidden = false;
}

function closeAllModals(): void {
    const modalRoot = document.getElementById('modal-root')!;
    modalRoot.replaceChildren();
    delete modalRoot.dataset.mode;

    const pickerRoot = document.getElementById('picker-modal-root');
    if (pickerRoot) pickerRoot.replaceChildren();

    closeContextMenu();
    techWindow.close();
    panelCtx.drawer = null;
    resetDrawerCache();
    const drawerEl = document.getElementById('drawer');
    if (drawerEl) drawerEl.hidden = true;
}

function focusCoord(coord: string): void {
    if (!view) return;
    const star = view.stars.find(s => s.coord === coord);
    if (!star) return;
    camera.x = star.x;
    camera.y = star.y;
    camera.zoom = Math.max(camera.zoom, 0.95);
    selectedStarId = star.id;
    selectedBuildingId = null;
    selectedShipIds.clear();
    renderHud();
}

function centerOnCoreworld(): void {
    if (!view?.me) return;
    const star = (view.me.coreworldStarId ? view.stars.find(s => s.id === view!.me!.coreworldStarId) : undefined)
        ?? view.stars.find(s => s.ownerId === view!.myPlayerId);
    if (!star) return;
    camera.x = star.x;
    camera.y = star.y;
    camera.zoom = 0.82;
}

function fitGalaxy(): void {
    const rect = canvas.getBoundingClientRect();
    const mapSize = getMapSize();
    const worldW = getWorldWidth(mapSize);
    const worldH = getWorldHeight(mapSize);
    camera.x = worldW / 2;
    camera.y = worldH / 2;
    camera.zoom = Math.max(
        CONFIG.CAMERA.MIN_ZOOM,
        Math.min(CONFIG.CAMERA.MAX_ZOOM, Math.min((rect.width - 40) / worldW, (rect.height - 40) / worldH))
    );
}

function updateBadges(): void {
    const totalComms = unreadChat + unreadSignals;
    const commsBadge = document.getElementById('comms-badge')!;
    commsBadge.hidden = totalComms === 0;
    commsBadge.textContent = String(totalComms);

    const lobbyBadge = document.getElementById('lobby-chat-badge')!;
    lobbyBadge.hidden = unreadChat === 0;
    lobbyBadge.textContent = String(unreadChat);
}

function renderLobbyChat(): void {
    const box = document.getElementById('lobby-chat-messages')!;
    box.replaceChildren();
    for (const m of chatMessages) {
        const line = document.createElement('div');
        const strong = document.createElement('strong');
        strong.textContent = `${m.sender}: `;
        line.append(strong, document.createTextNode(m.text));
        box.append(line);
    }
    box.scrollTop = box.scrollHeight;
}

function recallGroup(num: number): void {
    if (!view) return;
    const ids = (controlGroups.get(num) ?? []).filter(id => view!.ships.some(s => s.id === id && s.isOwn));
    if (ids.length === 0) return;
    selectedShipIds.clear();
    for (const id of ids) selectedShipIds.add(id);
    selectedStarId = null;
    selectedBuildingId = null;

    const now = Date.now();
    if (lastGroupTap.num === num && now - lastGroupTap.time < 350) {
        const first = view.ships.find(s => s.id === ids[0]);
        if (first) {
            camera.x = first.x;
            camera.y = first.y;
        }
    }
    lastGroupTap = { num, time: now };
    renderHud();
}

function estimateCoreworldDefenseDamage(): number {
    const me = view?.me;
    let dmg = SHIP_MAP.corvette.attackDamage * CONFIG.COMBAT.COREWORLD_DEFENSE_CORVETTE_MULT;
    if (me) {
        if (me.completedTechs.includes('gamma_lasers')) dmg *= 1.25;
        if (me.loyalty === 'radicalization') dmg *= 1.35;
        if (me.completedTechs.includes('antimatter_bombs')) dmg *= 1.3;
        if (me.completedTechs.includes('rkvs')) dmg *= 1.35;
        if (me.completedTechs.includes('supernova_bombs')) dmg *= 1.4;
        if (me.completedTechs.includes('warp_cannon')) dmg *= 1.5;
    }
    return Math.round(dmg);
}

function renderHud(): void {
    if (!view || !view.me) return;
    const me = view.me;
    const color = getPlayerColor(me.colorId);
    panelCtx.accentHex = color.hex;
    panelCtx.accentDim = color.dim;

    const phaseBox = document.getElementById('phase-box')!;
    phaseBox.className = `phase-box${view.phase === 'realtime' ? ' phase-box--realtime' : ''}`;
    document.getElementById('phase-label')!.textContent = view.phase === 'turn'
        ? `Planning Phase · T${view.turn}`
        : `Real-time Phase · T${view.turn}`;
    document.getElementById('res-ap')!.textContent = `${me.ap}/${me.apMax}`;
    document.getElementById('res-mass')!.textContent = String(Math.floor(me.mass));
    document.getElementById('res-energy')!.textContent = String(Math.floor(me.energy));

    const coreStar = me.coreworldStarId ? view.stars.find(s => s.id === me.coreworldStarId) : undefined;
    document.getElementById('res-core')!.textContent = me.coreworldDestroyed
        ? 'LOST'
        : (coreStar?.coord ?? '-');

    const readyBtn = document.getElementById('btn-end-turn') as HTMLButtonElement;
    readyBtn.disabled = view.phase !== 'turn' || !me.alive;
    readyBtn.textContent = me.turnReady ? 'Waiting...' : 'End Planning [Space]';
    readyBtn.className = me.turnReady ? 'btn-active' : 'btn-primary';

    document.getElementById('btn-tech')!.className = techWindow.isOpen() ? 'btn-active' : '';
    document.getElementById('zoom-readout')!.textContent = `${Math.round(camera.zoom * 100)}%`;
    document.getElementById('commands-phase-hint')!.textContent = view.phase === 'turn' ? 'PLANNING PHASE' : 'REAL-TIME PHASE';

    const modeBanner = document.getElementById('map-mode-banner')!;
    const modeText = document.getElementById('map-mode-text')!;
    if (placementMode) {
        modeBanner.hidden = false;
        modeText.textContent = `Click orbit around star to place ${BUILDING_MAP[placementMode.defId]?.name ?? placementMode.defId}`;
    } else if (superweaponTargetMode) {
        modeBanner.hidden = false;
        modeText.textContent = 'Click any star system to launch superweapon';
    } else {
        modeBanner.hidden = true;
    }

    renderInspector();
    renderCommandActions();
    renderEventLog();
    if (techWindow.isOpen()) techWindow.update(view);
    if (panelCtx.drawer) renderDrawer(view, panelCtx);
    renderEndModal();
}

function renderInspector(): void {
    const titleEl = document.getElementById('inspector-title')!;
    const subEl = document.getElementById('inspector-sub')!;
    const bodyEl = document.getElementById('inspector-body')!;
    bodyEl.replaceChildren();
    if (!view || !view.me) return;

    const addStat = (k: string, v: string): void => {
        const row = document.createElement('div');
        row.className = 'stat-row';
        const lk = document.createElement('span');
        lk.textContent = k;
        const lv = document.createElement('span');
        lv.textContent = v;
        row.append(lk, lv);
        bodyEl.append(row);
    };

    if (selectedShipIds.size > 0) {
        const ships = view.ships.filter(s => selectedShipIds.has(s.id));
        if (ships.length === 1) {
            const s = ships[0];
            const def = SHIP_MAP[s.defId];
            titleEl.textContent = def?.name ?? s.defId;
            subEl.textContent = s.visibleOwnerLabel;
            addStat('HP / Shield', `${Math.ceil(s.hp)}/${s.maxHp} | ${Math.ceil(s.shield)}/${s.maxShield}`);
            const qLen = s.orderQueue?.length ?? 0;
            addStat('Order', `${s.order?.type.toUpperCase() ?? 'UNKNOWN'}${qLen > 0 ? ` (+${qLen} queued)` : ''}`);
            if (s.isOwn) addStat('IFF Beacon', s.iffOn ? 'ON' : 'OFF (STEALTH)');
        } else {
            titleEl.textContent = `FLEET (${ships.length})`;
            subEl.textContent = 'SELECTED';
            const counts: Record<string, number> = {};
            for (const s of ships) counts[s.defId] = (counts[s.defId] ?? 0) + 1;
            for (const [k, n] of Object.entries(counts)) addStat(SHIP_MAP[k]?.name ?? k, String(n));
        }
        return;
    }

    if (selectedBuildingId) {
        const b = view.buildings.find(x => x.id === selectedBuildingId);
        if (b) {
            const def = BUILDING_MAP[b.defId];
            titleEl.textContent = def?.name ?? b.defId;
            subEl.textContent = b.visibleOwnerLabel;
            addStat('Integrity', `${Math.ceil(b.hp)}/${b.maxHp}`);
            addStat('Status', b.completed ? 'OPERATIONAL' : `BUILDING ${b.apProgress}/${b.apRequired} AP`);
            if (b.prodQueue.length > 0) {
                addStat('Queue', `${b.prodQueue.length} (${Math.ceil(b.prodQueue[0].remainingSec)}s)`);
            }
            return;
        }
    }

    if (selectedStarId) {
        const star = view.stars.find(s => s.id === selectedStarId);
        if (star) {
            titleEl.textContent = `${star.coord} ${star.name}`;
            subEl.textContent = star.isCoreworld ? 'COREWORLD' : star.visibleOwnerLabel;
            addStat('System', `${star.starClass.replace('_', ' ').toUpperCase()} · ${star.planetCount} planets`);
            addStat('Yield', `M:${star.massRichness}x  E:${star.energyRichness}x`);
            if (star.researchBonus > 0) addStat('Research Bonus', `+${Math.round(star.researchBonus * 100)}%`);
            if (star.ownerId) addStat('Colony HP', `${Math.ceil(star.colonyHp)}/${star.colonyMaxHp}`);
            if (star.isCoreworld && star.ownerId === view.myPlayerId) {
                addStat('Defense Battery', `${estimateCoreworldDefenseDamage()} DMG / ${CONFIG.COMBAT.COREWORLD_DEFENSE_RANGE}u`);
            }
            if (view.me.relocation && view.me.relocation.targetStarId === star.id) {
                addStat('Relocation', `${view.me.relocation.apProgress}/${view.me.relocation.apRequired} AP (${view.me.relocation.turnsRemaining}T)`);
            }
            return;
        }
    }

    titleEl.textContent = 'CIVILIZATION';
    subEl.textContent = view.me.name;
    const colonies = view.stars.filter(s => s.ownerId === view!.myPlayerId && !s.destroyed).length;
    const ships = view.ships.filter(s => s.isOwn).length;
    addStat('Colonies', String(colonies));
    addStat('Fleet Size', String(ships));
    addStat('Techs Done', String(view.me.completedTechs.length));
    addStat('Doctrine', view.me.loyalty.toUpperCase());
}

function renderCommandActions(): void {
    const grid = document.getElementById('actions-grid')!;
    grid.replaceChildren();
    if (!view || !view.me || !view.me.alive) return;
    const me = view.me;
    const isTurn = view.phase === 'turn';

    const addBtn = (label: string, sub: string, disabled: boolean, onClick: () => void, danger = false): void => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = `act-btn${danger ? ' btn-danger' : ''}`;
        b.disabled = disabled;
        b.innerHTML = `<span>${label}</span><span class="act-btn__sub">${sub}</span>`;
        b.onclick = onClick;
        grid.append(b);
    };

    const ownSelectedShips = view.ships.filter(s => selectedShipIds.has(s.id) && s.isOwn);
    if (ownSelectedShips.length > 0) {
        addBtn('Toggle IFF [I]', 'Stealth beacon', false, () => {
            sendAction({ type: 'toggle_unit_iff', playerId: me.id, shipIds: ownSelectedShips.map(s => s.id) });
            playOrderAck();
        });
        addBtn('Stop [S]', 'Clear queue', false, () => {
            sendAction({
                type: 'issue_unit_order',
                playerId: me.id,
                shipIds: ownSelectedShips.map(s => s.id),
                order: { type: 'idle', x: ownSelectedShips[0].x, y: ownSelectedShips[0].y }
            });
            playOrderAck();
        });
        if (ownSelectedShips.length >= 2) {
            const hasMultiQueue = ownSelectedShips.some(s => (s.orderQueue?.length ?? 0) > 0);
            addBtn('Spread [Shift+G]', hasMultiQueue ? 'Split to queued' : 'Shift+RClick 2+ first', !hasMultiQueue, () => {
                sendAction({ type: 'spread_move_units', playerId: me.id, shipIds: ownSelectedShips.map(s => s.id) });
                playOrderAck();
            });
        }
        const nearWreck = view.wrecks.find(w => Math.hypot(w.x - ownSelectedShips[0].x, w.y - ownSelectedShips[0].y) < 360);
        if (nearWreck) {
            addBtn('Reclaim Wreck', `+${nearWreck.massValue}M`, false, () => {
                sendAction({
                    type: 'issue_unit_order',
                    playerId: me.id,
                    shipIds: ownSelectedShips.map(s => s.id),
                    order: { type: 'reclaim', x: nearWreck.x, y: nearWreck.y, targetId: nearWreck.id }
                });
                playOrderAck();
            });
        }
        return;
    }

    if (selectedBuildingId) {
        const b = view.buildings.find(x => x.id === selectedBuildingId && x.isOwn);
        if (b) {
            const def = BUILDING_MAP[b.defId];
            if (!b.completed) {
                addBtn('Advance +4 AP', `${b.apProgress}/${b.apRequired}`, !isTurn || me.ap <= 0, () => {
                    sendAction({ type: 'spend_ap_building', playerId: me.id, buildingId: b.id, amount: 4 });
                });
                addBtn('Finish Building', `All AP (${me.ap})`, !isTurn || me.ap <= 0, () => {
                    sendAction({ type: 'spend_ap_building', playerId: me.id, buildingId: b.id, amount: me.ap });
                });
                return;
            }
            if (def?.canBuildShips) {
                for (const ship of SHIPS) {
                    const locked = Boolean(ship.reqTech && !me.completedTechs.includes(ship.reqTech));
                    const canAfford = me.mass >= ship.massCost && me.energy >= ship.energyCost;
                    addBtn(
                        ship.shortName,
                        locked ? 'TECH REQ' : `${ship.massCost}M ${ship.energyCost}E`,
                        locked || !canAfford,
                        () => {
                            sendAction({ type: 'queue_ship', playerId: me.id, buildingId: b.id, shipDefId: ship.id });
                            playOrderAck();
                        }
                    );
                }
                return;
            }
            if (def?.isSuperweapon) {
                addBtn('LAUNCH STRIKE', b.superweaponFired ? 'EXPENDED' : '45E - Pick Star', b.superweaponFired || me.energy < 45, () => {
                    superweaponTargetMode = { buildingId: b.id };
                    renderHud();
                }, true);
                return;
            }
        }
    }

    if (selectedStarId) {
        const star = view.stars.find(s => s.id === selectedStarId);
        if (star && star.ownerId === me.id && !star.destroyed) {
            for (const bdef of BUILDINGS) {
                const locked = Boolean(bdef.reqTech && !me.completedTechs.includes(bdef.reqTech));
                addBtn(
                    bdef.shortName,
                    locked ? 'LOCKED' : `${bdef.apCost} AP`,
                    locked || !isTurn || me.ap < 1,
                    () => {
                        placementMode = { starId: star.id, defId: bdef.id };
                        renderHud();
                    },
                    Boolean(bdef.isSuperweapon)
                );
            }
            if (!star.isCoreworld) {
                if (me.relocation?.targetStarId === star.id) {
                    addBtn('Fund Relocate', `${me.relocation.apProgress}/${me.relocation.apRequired} AP`, !isTurn || me.ap < 1, () => {
                        sendAction({ type: 'spend_ap_relocate', playerId: me.id, amount: Math.min(me.ap, 8) });
                    });
                } else {
                    addBtn('Relocate Core', `${CONFIG.ECONOMY.COREWORLD_RELOCATE_AP} AP / 2T`, !isTurn, () => {
                        sendAction({ type: 'start_relocate_coreworld', playerId: me.id, targetStarId: star.id });
                    });
                }
            }
            return;
        }
    }

    addBtn('Energy -> Mass [E]', `-${CONFIG.ECONOMY.ENERGY_TO_MASS_COST}E -> +${CONFIG.ECONOMY.ENERGY_TO_MASS_GAIN}M`, me.energy < CONFIG.ECONOMY.ENERGY_TO_MASS_COST, () => {
        sendAction({ type: 'convert_energy_mass', playerId: me.id });
        playOrderAck();
    });
    addBtn('Tech Tree [T]', `${me.ap} AP avail`, false, () => toggleTechWindow());
    addBtn('Broadcast [B]', 'Signals & Diplo', false, () => toggleDrawer('comms'));
    addBtn('Dead-Hand [P]', `${me.strategies.length} plans`, false, () => toggleDrawer('strategy'));
}

function renderEventLog(): void {
    const list = document.getElementById('event-log-list')!;
    list.replaceChildren();
    if (!view) return;
    for (const ev of [...view.eventLog].reverse().slice(0, 20)) {
        const div = document.createElement('div');
        div.className = 'log-line';
        const s = document.createElement('strong');
        s.textContent = `T${ev.turn} `;
        div.append(s, document.createTextNode(ev.text));
        list.append(div);
    }
}

function renderEndModal(): void {
    const root = document.getElementById('modal-root')!;
    if (!view || view.status !== 'ended') {
        if (root.dataset.mode === 'end') {
            root.replaceChildren();
            delete root.dataset.mode;
        }
        return;
    }
    if (root.dataset.mode === 'end') return;
    root.dataset.mode = 'end';
    const winner = view.players.find(p => p.id === view!.winnerId);
    const isHost = Boolean(view.me?.isHost);

    const backdrop = document.createElement('div');
    backdrop.className = 'modal-backdrop';
    const box = document.createElement('div');
    box.className = 'modal-box';
    const h2 = document.createElement('h2');
    h2.textContent = winner ? `VICTORY: ${winner.name}` : 'MUTUAL ANNIHILATION';
    const sub = document.createElement('div');
    sub.textContent = `Match concluded on Turn ${view.turn}.`;
    box.append(h2, sub);

    if (isHost) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'btn-primary';
        btn.textContent = 'Return to Lobby';
        btn.onclick = () => {
            root.replaceChildren();
            delete root.dataset.mode;
            sendAction({ type: 'restart_lobby', playerId: view!.myPlayerId });
        };
        box.append(btn);
    }
    backdrop.append(box);
    root.replaceChildren(backdrop);
}

function toggleTechWindow(): void {
    techWindow.toggle(view);
    document.getElementById('btn-tech')!.className = techWindow.isOpen() ? 'btn-active' : '';
}

function toggleDrawer(kind: PanelContext['drawer']): void {
    panelCtx.drawer = panelCtx.drawer === kind ? null : kind;
    resetDrawerCache();
    if (panelCtx.drawer === 'comms') {
        unreadChat = 0;
        unreadSignals = 0;
        updateBadges();
    }
    if (view) renderDrawer(view, panelCtx, true);
}

function closeContextMenu(): void {
    ctxMenuEl.hidden = true;
}

function handleMapRightClick(sx: number, sy: number, wx: number, wy: number, ev: MouseEvent): void {
    if (!view || !view.me || !view.me.alive) return;
    const me = view.me;
    const hitStar = findStarAt(wx, wy);
    const hitShip = findShipAt(wx, wy);
    const hitBld = findBuildingAt(wx, wy);
    const hitWreck = view.wrecks.find(w => Math.hypot(w.x - wx, w.y - wy) < 24);
    const hitWh = view.wormholes.find(w => !w.collapsed && (Math.hypot(w.ax - wx, w.ay - wy) < 26 || Math.hypot(w.bx - wx, w.by - wy) < 26));
    const ownShips = view.ships.filter(s => selectedShipIds.has(s.id) && s.isOwn);
    const shipIds = ownShips.map(s => s.id);
    const colonyShips = ownShips.filter(s => SHIP_MAP[s.defId]?.role === 'colony');

    // Build applicable ship actions at target location
    const shipActions: Array<{ label: string; run: (append: boolean) => void }> = [];
    if (ownShips.length > 0) {
        const destX = hitStar ? hitStar.x : wx;
        const destY = hitStar ? hitStar.y : wy;
        const moveAction = {
            label: `Move ${ownShips.length} ship(s) here`,
            run: (append: boolean) => {
                sendAction({ type: 'issue_unit_order', playerId: me.id, shipIds, order: { type: 'move', x: destX, y: destY }, append });
                playOrderAck();
            }
        };

        const specialActions: Array<{ label: string; run: (append: boolean) => void }> = [];
        if (hitShip && !hitShip.isOwn) {
            specialActions.push({
                label: `Attack ${hitShip.visibleOwnerLabel} ship`,
                run: append => {
                    sendAction({ type: 'issue_unit_order', playerId: me.id, shipIds, order: { type: 'attack_unit', x: hitShip.x, y: hitShip.y, targetId: hitShip.id }, append });
                    playOrderAck();
                }
            });
        }
        if (hitBld && !hitBld.isOwn) {
            specialActions.push({
                label: `Attack ${BUILDING_MAP[hitBld.defId]?.shortName ?? 'station'}`,
                run: append => {
                    sendAction({ type: 'issue_unit_order', playerId: me.id, shipIds, order: { type: 'attack_building', x: hitBld.x, y: hitBld.y, targetId: hitBld.id }, append });
                    playOrderAck();
                }
            });
        }
        if (hitStar && hitStar.ownerId && hitStar.ownerId !== me.id) {
            specialActions.push({
                label: `Bombard ${hitStar.coord}`,
                run: append => {
                    sendAction({ type: 'issue_unit_order', playerId: me.id, shipIds, order: { type: 'attack_star', x: hitStar.x, y: hitStar.y, targetId: hitStar.id }, append });
                    playOrderAck();
                }
            });
        }
        if (hitStar && !hitStar.ownerId && !hitStar.destroyed && colonyShips.length > 0) {
            specialActions.push({
                label: `Colonize ${hitStar.coord}`,
                run: append => {
                    sendAction({ type: 'issue_unit_order', playerId: me.id, shipIds: colonyShips.map(s => s.id), order: { type: 'colonize', x: hitStar.x, y: hitStar.y, targetId: hitStar.id }, append });
                    playOrderAck();
                }
            });
        }
        if (hitWreck) {
            specialActions.push({
                label: `Reclaim wreck (+${hitWreck.massValue}M)`,
                run: append => {
                    sendAction({ type: 'issue_unit_order', playerId: me.id, shipIds, order: { type: 'reclaim', x: hitWreck.x, y: hitWreck.y, targetId: hitWreck.id }, append });
                    playOrderAck();
                }
            });
        }
        if (hitWh && me.completedTechs.includes('wormhole_probing')) {
            specialActions.push({
                label: `Sabotage Wormhole ${hitWh.id}`,
                run: append => {
                    sendAction({ type: 'issue_unit_order', playerId: me.id, shipIds, order: { type: 'sabotage_wormhole', x: wx, y: wy, targetId: hitWh.id }, append });
                    playOrderAck();
                }
            });
        }

        // Shift+Right-Click immediately queues primary order (move or contextual target)
        if (ev.shiftKey && !ev.altKey) {
            if (specialActions.length > 0) specialActions[0].run(true);
            else moveAction.run(true);
            return;
        }

        shipActions.push(moveAction, ...specialActions);

        // Default action: if ships are selected and only 1 ship action applies, execute immediately
        if (!ev.altKey && shipActions.length === 1) {
            shipActions[0].run(false);
            return;
        }
    }

    ctxMenuEl.replaceChildren();
    const head = document.createElement('div');
    head.className = 'ctx-menu__head';
    head.textContent = hitStar ? `${hitStar.coord} ${hitStar.name}` : `SECTOR ${Math.round(wx)}, ${Math.round(wy)}`;
    ctxMenuEl.append(head);

    const addItem = (label: string, fn: () => void): void => {
        const b = document.createElement('button');
        b.type = 'button';
        b.textContent = label;
        b.onclick = () => {
            closeContextMenu();
            fn();
        };
        ctxMenuEl.append(b);
    };

    for (const act of shipActions) {
        addItem(act.label, () => act.run(false));
    }

    if (hitStar) {
        addItem(`Attach ${hitStar.coord} to Broadcast`, () => {
            if (!panelCtx.attachedCoords.includes(hitStar.coord)) panelCtx.attachedCoords.push(hitStar.coord);
            panelCtx.draftTargetStarId = hitStar.id;
            panelCtx.drawer = 'comms';
            panelCtx.commsTab = 'broadcast';
            resetDrawerCache();
            renderDrawer(view!, panelCtx, true);
        });
        if (hitStar.ownerId === me.id && view.phase === 'turn') {
            addItem('Inspect & Build Here', () => {
                selectedStarId = hitStar.id;
                selectedBuildingId = null;
                selectedShipIds.clear();
                renderHud();
            });
        }
    }

    addItem('Center Camera Here', () => {
        camera.x = wx;
        camera.y = wy;
    });

    ctxMenuEl.hidden = false;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const rect = ctxMenuEl.getBoundingClientRect();
    ctxMenuEl.style.left = `${Math.min(sx, vw - rect.width - 8)}px`;
    ctxMenuEl.style.top = `${Math.min(sy, vh - rect.height - 8)}px`;
}

function findStarAt(wx: number, wy: number): VisibleStar | undefined {
    if (!view) return undefined;
    const thresh = Math.max(24, 24 / camera.zoom);
    return view.stars.find(s => Math.hypot(s.x - wx, (s.y - s.z * DEPTH_SCALE_Y) - wy) <= thresh);
}

function findBuildingAt(wx: number, wy: number): VisibleBuilding | undefined {
    if (!view) return undefined;
    const thresh = Math.max(14, 14 / camera.zoom);
    const isStrategic = camera.zoom < CONFIG.CAMERA.STRATEGIC_ZOOM_THRESHOLD;
    const nowMs = performance.now();
    return view.buildings.find(b => {
        if (isStrategic) return Math.hypot(b.x - wx, b.y - wy) <= thresh;
        const star = view!.stars.find(s => s.id === b.starId);
        const pos = getBuildingVisualPos(b, star, nowMs);
        return Math.hypot(pos.x - wx, pos.y - wy) <= thresh;
    });
}

function findShipAt(wx: number, wy: number): VisibleShip | undefined {
    if (!view) return undefined;
    const thresh = Math.max(14, 14 / camera.zoom);
    return view.ships.find(u => Math.hypot(u.x - wx, u.y - wy) <= thresh);
}

function bindCanvasEvents(): void {
    canvas.addEventListener('contextmenu', ev => {
        ev.preventDefault();
        if (!view) return;
        const rect = canvas.getBoundingClientRect();
        const w = screenToWorld(ev.clientX - rect.left, ev.clientY - rect.top, canvas, camera);
        handleMapRightClick(ev.clientX, ev.clientY, w.x, w.y, ev);
    });

    canvas.addEventListener('mousedown', ev => {
        closeContextMenu();
        if (!view) return;
        const rect = canvas.getBoundingClientRect();
        const sx = ev.clientX - rect.left;
        const sy = ev.clientY - rect.top;
        const w = screenToWorld(sx, sy, canvas, camera);

        if (ev.button === 1 || (ev.button === 0 && ev.altKey)) {
            panning = true;
            panStart = { sx, sy, cx: camera.x, cy: camera.y };
            return;
        }
        if (ev.button !== 0) return;

        if (placementMode) {
            sendAction({
                type: 'place_building',
                playerId: view.myPlayerId,
                starId: placementMode.starId,
                defId: placementMode.defId,
                x: w.x,
                y: w.y
            });
            placementMode = null;
            playOrderAck();
            renderHud();
            return;
        }

        if (superweaponTargetMode) {
            const star = findStarAt(w.x, w.y);
            if (star) {
                sendAction({
                    type: 'launch_superweapon',
                    playerId: view.myPlayerId,
                    buildingId: superweaponTargetMode.buildingId,
                    targetStarId: star.id
                });
                superweaponTargetMode = null;
                playSuperweaponAlarm();
                renderHud();
            }
            return;
        }

        dragBox = { x1: sx, y1: sy, x2: sx, y2: sy };
    });

    window.addEventListener('mousemove', ev => {
        if (!view) return;
        const rect = canvas.getBoundingClientRect();
        const sx = ev.clientX - rect.left;
        const sy = ev.clientY - rect.top;
        mouseWorld = screenToWorld(sx, sy, canvas, camera);

        if (panning) {
            camera.x = panStart.cx - (sx - panStart.sx) / camera.zoom;
            camera.y = panStart.cy - (sy - panStart.sy) / camera.zoom;
            return;
        }
        if (dragBox) {
            dragBox.x2 = sx;
            dragBox.y2 = sy;
            return;
        }
        const st = findStarAt(mouseWorld.x, mouseWorld.y);
        hoveredStarId = st?.id ?? null;
    });

    window.addEventListener('mouseup', ev => {
        if (panning) {
            panning = false;
            return;
        }
        if (!dragBox || !view) return;
        const box = dragBox;
        dragBox = null;

        const dist = Math.hypot(box.x2 - box.x1, box.y2 - box.y1);
        const w1 = screenToWorld(Math.min(box.x1, box.x2), Math.min(box.y1, box.y2), canvas, camera);
        const w2 = screenToWorld(Math.max(box.x1, box.x2), Math.max(box.y1, box.y2), canvas, camera);

        if (dist > 8) {
            if (!ev.shiftKey) selectedShipIds.clear();
            for (const u of view.ships) {
                if (u.isOwn && u.x >= w1.x && u.x <= w2.x && u.y >= w1.y && u.y <= w2.y) {
                    selectedShipIds.add(u.id);
                }
            }
            if (selectedShipIds.size > 0) {
                selectedStarId = null;
                selectedBuildingId = null;
            }
            renderHud();
            return;
        }

        const ship = findShipAt(w1.x, w1.y);
        const bld = findBuildingAt(w1.x, w1.y);
        const star = findStarAt(w1.x, w1.y);

        if (ship) {
            if (!ev.shiftKey) selectedShipIds.clear();
            selectedShipIds.add(ship.id);
            selectedBuildingId = null;
            selectedStarId = null;
        } else if (bld) {
            selectedShipIds.clear();
            selectedBuildingId = bld.id;
            selectedStarId = null;
        } else if (star) {
            selectedShipIds.clear();
            selectedBuildingId = null;
            selectedStarId = star.id;
        } else {
            selectedShipIds.clear();
            selectedBuildingId = null;
            selectedStarId = null;
        }
        renderHud();
    });

    canvas.addEventListener('wheel', ev => {
        ev.preventDefault();
        const rect = canvas.getBoundingClientRect();
        const sx = ev.clientX - rect.left;
        const sy = ev.clientY - rect.top;
        const before = screenToWorld(sx, sy, canvas, camera);
        const factor = ev.deltaY < 0 ? 1.14 : 1 / 1.14;
        camera.zoom = Math.max(CONFIG.CAMERA.MIN_ZOOM, Math.min(CONFIG.CAMERA.MAX_ZOOM, camera.zoom * factor));
        const after = screenToWorld(sx, sy, canvas, camera);
        camera.x += before.x - after.x;
        camera.y += before.y - after.y;
        document.getElementById('zoom-readout')!.textContent = `${Math.round(camera.zoom * 100)}%`;
    }, { passive: false });

    const moveMinimap = (ev: MouseEvent): void => {
        const r = minimap.getBoundingClientRect();
        const mapSize = getMapSize();
        const nx = Math.max(0, Math.min(1, (ev.clientX - r.left) / r.width));
        const ny = Math.max(0, Math.min(1, (ev.clientY - r.top) / r.height));
        camera.x = nx * getWorldWidth(mapSize);
        camera.y = ny * getWorldHeight(mapSize);
    };
    let mmDown = false;
    minimap.addEventListener('mousedown', ev => {
        mmDown = true;
        moveMinimap(ev);
    });
    window.addEventListener('mousemove', ev => {
        if (mmDown) moveMinimap(ev);
    });
    window.addEventListener('mouseup', () => {
        mmDown = false;
    });
}

function bindUiAndHotkeys(): void {
    document.getElementById('error-banner-close')!.onclick = () => {
        document.getElementById('error-banner')!.hidden = true;
    };
    document.getElementById('lobby-rules-btn')!.onclick = () => openRulesModal();
    document.getElementById('btn-rules')!.onclick = () => openRulesModal();

    document.getElementById('btn-end-turn')!.onclick = () => {
        if (view) sendAction({ type: 'end_turn_ready', playerId: view.myPlayerId });
    };
    document.getElementById('btn-tech')!.onclick = () => toggleTechWindow();
    document.getElementById('btn-comms')!.onclick = () => toggleDrawer('comms');
    document.getElementById('btn-strategy')!.onclick = () => toggleDrawer('strategy');
    document.getElementById('drawer-close')!.onclick = () => toggleDrawer(null);
    document.getElementById('map-mode-cancel')!.onclick = () => {
        placementMode = null;
        superweaponTargetMode = null;
        renderHud();
    };

    const toggleMute = (): void => {
        setMuted(!isMuted());
        const lbl = isMuted() ? 'Off' : 'On';
        document.getElementById('lobby-mute-btn')!.textContent = `Sound: ${lbl}`;
        document.getElementById('btn-mute')!.textContent = isMuted() ? 'Mute' : 'Snd';
    };
    document.getElementById('lobby-mute-btn')!.onclick = toggleMute;
    document.getElementById('btn-mute')!.onclick = toggleMute;

    document.getElementById('cam-home')!.onclick = centerOnCoreworld;
    document.getElementById('cam-fit')!.onclick = fitGalaxy;
    document.getElementById('cam-in')!.onclick = () => {
        camera.zoom = Math.min(CONFIG.CAMERA.MAX_ZOOM, camera.zoom * 1.25);
    };
    document.getElementById('cam-out')!.onclick = () => {
        camera.zoom = Math.max(CONFIG.CAMERA.MIN_ZOOM, camera.zoom / 1.25);
    };

    const sensorBtn = document.getElementById('toggle-sensors')!;
    sensorBtn.onclick = () => {
        showSensors = !showSensors;
        sensorBtn.className = showSensors ? 'btn-active' : '';
    };
    const brgBtn = document.getElementById('toggle-bearings')!;
    brgBtn.onclick = () => {
        showBearings = !showBearings;
        brgBtn.className = showBearings ? 'btn-active' : '';
    };

    const lobbyChatForm = document.getElementById('lobby-chat-form') as HTMLFormElement;
    const lobbyChatInput = document.getElementById('lobby-chat-input') as HTMLInputElement;
    lobbyChatForm.onsubmit = ev => {
        ev.preventDefault();
        const t = lobbyChatInput.value.trim();
        if (!t) return;
        sendChat(t);
        lobbyChatInput.value = '';
    };

    window.addEventListener('keydown', ev => {
        const tag = (ev.target as HTMLElement | null)?.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
        if (!view || view.status !== 'playing') return;

        // Ignore game hotkeys if a picker/rules modal is currently open
        const pickerRoot = document.getElementById('picker-modal-root');
        if (pickerRoot && pickerRoot.childElementCount > 0) return;

        const key = ev.key.toLowerCase();
        keysDown.add(key);

        if (key === 'escape') {
            placementMode = null;
            superweaponTargetMode = null;
            closeContextMenu();
            if (panelCtx.drawer) toggleDrawer(null);
            if (techWindow.isOpen()) toggleTechWindow();
            renderHud();
        } else if (key === 'h') {
            centerOnCoreworld();
        } else if (key === 'f') {
            fitGalaxy();
        } else if (key === 't') {
            toggleTechWindow();
        } else if (key === 'b') {
            toggleDrawer('comms');
        } else if (key === 'p') {
            toggleDrawer('strategy');
        } else if (key === 'v') {
            sensorBtn.click();
        } else if (key === 'g' && ev.shiftKey) {
            ev.preventDefault();
            const ownIds = [...selectedShipIds].filter(id => view!.ships.some(s => s.id === id && s.isOwn));
            if (ownIds.length >= 2) {
                sendAction({ type: 'spread_move_units', playerId: view.myPlayerId, shipIds: ownIds });
                playOrderAck();
            } else {
                showToast('Select 2+ ships and Shift+Right-Click multiple targets first', 'warn');
            }
        } else if (key === 'g') {
            brgBtn.click();
        } else if (key === 'e') {
            sendAction({ type: 'convert_energy_mass', playerId: view.myPlayerId });
        } else if (key === 'i' && selectedShipIds.size > 0) {
            sendAction({ type: 'toggle_unit_iff', playerId: view.myPlayerId, shipIds: [...selectedShipIds] });
        } else if (key === ' ' && view.phase === 'turn') {
            ev.preventDefault();
            sendAction({ type: 'end_turn_ready', playerId: view.myPlayerId });
        } else if (key === '=' || key === '+') {
            camera.zoom = Math.min(CONFIG.CAMERA.MAX_ZOOM, camera.zoom * 1.2);
        } else if (key === '-') {
            camera.zoom = Math.max(CONFIG.CAMERA.MIN_ZOOM, camera.zoom / 1.2);
        } else if (/^[1-9]$/.test(key)) {
            const num = Number(key);
            if (ev.ctrlKey || ev.metaKey) {
                ev.preventDefault();
                controlGroups.set(num, [...selectedShipIds]);
                showToast(`Assigned ${selectedShipIds.size} ship(s) to Group ${num}`);
            } else {
                recallGroup(num);
            }
        }
    });

    window.addEventListener('keyup', ev => {
        keysDown.delete(ev.key.toLowerCase());
    });
}

function handleServerMessage(msg: Record<string, unknown>): void {
    if (msg.type === 'ERROR' && typeof msg.error === 'string') {
        showError(msg.error);
        return;
    }

    if (msg.type === 'CHAT' && typeof msg.message === 'string') {
        const sender = typeof msg.username === 'string' ? msg.username : 'Player';
        chatMessages.push({ id: chatSeq++, sender, text: msg.message });
        if (chatMessages.length > 100) chatMessages.shift();
        renderLobbyChat();
        if (panelCtx.drawer === 'comms' && panelCtx.commsTab === 'chat' && view) {
            renderDrawer(view, panelCtx, true);
        } else if (view?.status === 'playing') {
            unreadChat++;
            updateBadges();
        }
        return;
    }

    if (msg.type === 'SYNC' && msg.view && typeof msg.view === 'object') {
        const nextView = msg.view as PlayerViewState;
        if (typeof msg.serverTime === 'number') {
            serverTimeOffset = msg.serverTime - Date.now();
        }

        const prevStatus = view?.status;
        if (nextView.status === 'lobby' && lastPlayerCount > 0 && nextView.players.length > lastPlayerCount) {
            playJoinBeep();
        }
        lastPlayerCount = nextView.players.length;

        if (nextView.me) {
            applyThemeColor(nextView.me.colorId);
            localStorage.setItem(RESUME_KEY, nextView.me.id);
        }

        if (nextView.status === 'playing') {
            if (lastPhase && lastPhase !== nextView.phase) {
                playPhaseShift(nextView.phase === 'realtime');
                showToast(nextView.phase === 'realtime' ? `Turn ${nextView.turn}: Real-time Phase` : `Turn ${nextView.turn}: Planning Phase`);
            }
            lastPhase = nextView.phase;

            if (nextView.inbox.length > lastInboxCount) {
                playSignalAlert();
                if (panelCtx.drawer !== 'comms') {
                    unreadSignals += nextView.inbox.length - lastInboxCount;
                    updateBadges();
                }
                showToast('Incoming cosmic signal detected', 'warn');
            }
            lastInboxCount = nextView.inbox.length;

            if (nextView.projectiles.length > lastProjCount) {
                playSuperweaponAlarm();
                showToast('WARNING: Superweapon trajectory detected!', 'danger');
            }
            lastProjCount = nextView.projectiles.length;
        }

        view = nextView;

        if (!savedNameSent && nextView.status === 'lobby') {
            savedNameSent = true;
            const saved = localStorage.getItem(USERNAME_STORAGE_KEY);
            if (saved && nextView.me && saved !== nextView.me.name) {
                sendRaw({ type: 'USERNAME', username: saved });
            }
        }

        document.getElementById('loading-screen')!.hidden = true;
        document.getElementById('lobby')!.hidden = view.status !== 'lobby';
        document.getElementById('game-shell')!.hidden = view.status === 'lobby';

        if (view.status === 'lobby') {
            if (prevStatus && prevStatus !== 'lobby') {
                closeAllModals();
                resetLobbyCache();
            } else {
                renderEndModal();
            }
            cameraCentered = false;
            lastPhase = '';
            renderLobby(view, { sendAction, sendRaw });
        } else {
            if (!cameraCentered || prevStatus === 'lobby') {
                cameraCentered = true;
                centerOnCoreworld();
            }
            renderHud();
        }
    }
}

let lastFrameMs = performance.now();
function frameLoop(nowMs: number): void {
    const dt = Math.min(0.1, (nowMs - lastFrameMs) / 1000);
    lastFrameMs = nowMs;

    if (view && view.status !== 'lobby') {
        const pan = (CONFIG.CAMERA.PAN_SPEED_PX_SEC / camera.zoom) * dt;
        if (keysDown.has('w') || keysDown.has('arrowup')) camera.y -= pan;
        if (keysDown.has('s') || keysDown.has('arrowdown')) camera.y += pan;
        if (keysDown.has('a') || keysDown.has('arrowleft')) camera.x -= pan;
        if (keysDown.has('d') || keysDown.has('arrowright')) camera.x += pan;

        const mapSize = getMapSize();
        camera.x = Math.max(-200, Math.min(getWorldWidth(mapSize) + 200, camera.x));
        camera.y = Math.max(-200, Math.min(getWorldHeight(mapSize) + 200, camera.y));

        const remSec = Math.max(0, Math.ceil((view.phaseEndsAt - (Date.now() + serverTimeOffset)) / 1000));
        const timerEl = document.getElementById('phase-timer');
        if (timerEl) timerEl.textContent = `${remSec}s`;

        const color = getPlayerColor(view.me?.colorId ?? 0);
        const overlay: RenderOverlayState = {
            selectedShipIds,
            selectedStarId,
            selectedBuildingId,
            hoveredStarId,
            placementMode,
            superweaponTargetMode,
            dragBox,
            mouseWorld,
            showSensors,
            showBearings,
            accentHex: color.hex,
            accentDim: color.dim
        };

        renderer.render(canvas, view, camera, overlay, nowMs);
        renderer.renderMinimap(minimap, view, camera, canvas, color.hex);
    }

    requestAnimationFrame(frameLoop);
}

function init(): void {
    try {
        localStorage.setItem(THEME_KEY, 'dark');
    } catch {
        // Ignore storage errors
    }

    bindLobbyControls({ sendAction, sendRaw }, () => view?.myPlayerId ?? '');
    bindCanvasEvents();
    bindUiAndHotkeys();

    const resumeToken = localStorage.getItem(RESUME_KEY) ?? '';
    connection = connectToGame({
        gameType: CONFIG.GAME_TYPE,
        onMessage: handleServerMessage,
        resume: resumeToken ? { resumeToken, nextTick: 0 } : undefined,
        pingIntervalInMilliseconds: CONFIG.TIMING.PING_INTERVAL_MS,
        disconnectBanner: document.getElementById('disconnect-banner')!
    });

    requestAnimationFrame(frameLoop);
}

init();
