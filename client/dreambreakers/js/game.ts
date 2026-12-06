/** Main browser client controller for Dreambreakers. */

import { connectToGame } from '../../shared/ts/game-connection.js';
import type { GameConnection } from '../../shared/ts/game-connection.js';
import { copyInviteLink } from '../../shared/ts/copy-invite-link.js';
import { BOARD_EDGES, BOARD_NODES, getNode, SpaceType } from './boardGraph.js';
import { BOTTOM_CARD_DEFS, CardInstance, getEffectiveCost, TOP_CARD_DEFS } from './cards.js';
import { CONFIG, getTowerBySlot, SUN_NODE_ID } from './config.js';
import {
    applyGameAction,
    canAffordSunNow,
    canUseActiveBottomAbility,
    createMockGameState,
    GameAction,
    GameEvent,
    GameState,
    getCurrentPlayer,
    getPlayer,
    PlayerState
} from './engine.js';
import {
    createCardBackElement,
    createCardElement,
    createFannedDreamBacks,
    spawnCardFlight,
    stackDreamCards
} from './cardsUi.js';
import { DiceOverlayController } from './diceUi.js';
import {
    createCastlePieceElement,
    createSunTokenElement,
    getMultiPieceOffset
} from './pieces.js';
import {
    isSoundMuted,
    playCardDeal,
    playClashClang,
    playDiceRoll,
    playExplosion,
    playHop,
    playJoinBeep,
    playSunChime,
    playVictoryFanfare,
    setSoundMuted
} from './sound.js';

function byId<T extends HTMLElement>(id: string): T {
    const el = document.getElementById(id);
    if (!el) throw new Error(`Missing element #${id}`);
    return el as T;
}

const TOWER_MINIMAP_POS: ReadonlyArray<{ left: string; top: string }> = [
    { left: '12%', top: '13%' },
    { left: '88%', top: '13%' },
    { left: '12%', top: '87%' },
    { left: '88%', top: '87%' }
];

const TOWER_CASTLE_POS: ReadonlyArray<{ x: number; y: number }> = [
    { x: 240, y: 255 },
    { x: 1760, y: 245 },
    { x: 230, y: 1725 },
    { x: 1765, y: 1695 }
];

function getDebugNodeColor(kind: string): string {
    if (kind === 'red') return '#ef4444';
    if (kind === 'green') return '#22c55e';
    if (kind === 'blue') return '#3b82f6';
    if (kind === 'gray') return '#94a3b8';
    if (kind === 'sun') return '#facc15';
    if (kind === 'shop_top') return '#f97316';
    if (kind === 'shop_bottom') return '#10b981';
    return '#e879f9';
}

const params = new URLSearchParams(window.location.search);
const isMockMode = params.has('mock');
const autoStartRequested = params.has('autostart');

let state: GameState | null = null;
let playerId = '';
let serverTimeOffset = 0;
let lastEventSeq = 0;
let showRules = false;
let showDebugGraph = false;
let logOpen = false;
let logTab: 'log' | 'chat' = 'log';
let lastSeenChatCount = 0;
let autoStartTriggered = false;
let connection: GameConnection | null = null;

interface ChatItem {
    id: number;
    senderName: string;
    isSelf: boolean;
    text: string;
}

const chatMessages: Array<ChatItem> = [];
let chatSeq = 1;

const animatedNodeOverrides: Record<string, number> = {};
const hoppingPlayerIds = new Set<string>();
const hopTimers: Array<ReturnType<typeof setTimeout>> = [];
const explodingTowerSlots = new Set<number>();
let activeHoverAnchor: HTMLElement | null = null;
let timerRafId = 0;
let modalDelayUntil = 0;
let modalDelayTimer: ReturnType<typeof setTimeout> | null = null;
let heldHandPlayers: Array<PlayerState> | null = null;
let savedUsernameApplied = false;
let heldDecks: GameState['decks'] | null = null;
let heldHandTimer: ReturnType<typeof setTimeout> | null = null;

const camera: { x: number; y: number; zoom: number } = { x: 0, y: 0, zoom: CONFIG.BOARD.DEFAULT_ZOOM };
let cameraInitialized = false;
let dragging = false;
let dragStart = { x: 0, y: 0, camX: 0, camY: 0 };

const loadingEl = byId<HTMLElement>('loading-screen');
const lobbyEl = byId<HTMLElement>('lobby');
const gameEl = byId<HTMLElement>('game');
const viewportEl = byId<HTMLElement>('viewport');
const worldEl = byId<HTMLElement>('world');
const decksLayer = byId<HTMLElement>('decks-layer');
const opponentsLayer = byId<HTMLElement>('opponents-layer');
const debugGraphSvg = document.getElementById('debug-graph') as unknown as SVGSVGElement;
const spotsLayer = byId<HTMLElement>('spots-layer');
const towersStatusLayer = byId<HTMLElement>('towers-status-layer');
const sunCenterLayer = byId<HTMLElement>('sun-center-layer');
const targetsLayer = byId<HTMLElement>('targets-layer');
const piecesLayer = byId<HTMLElement>('pieces-layer');
const explosionLayer = byId<HTMLElement>('explosion-layer');
const leaderboardList = byId<HTMLElement>('leaderboard-list');
const phaseTurnLabel = byId<HTMLElement>('phase-turn-label');
const turnTimerLabel = byId<HTMLElement>('turn-timer-label');
const turnTimerBar = byId<HTMLElement>('turn-timer-bar');
const hudPhaseTurnLabel = byId<HTMLElement>('hud-phase-turn-label');
const hudTurnTimerLabel = byId<HTMLElement>('hud-turn-timer-label');
const hudTurnTimerBar = byId<HTMLElement>('hud-turn-timer-bar');
const hudActions = byId<HTMLElement>('hud-actions');
const hudSunSlot = byId<HTMLElement>('hud-sun-slot');
const hudDreams = byId<HTMLElement>('hud-dreams');
const hudAbilities = byId<HTMLElement>('hud-abilities');
const toastStack = byId<HTMLElement>('toast-stack');
const flightLayer = byId<HTMLElement>('flight-layer');
const hoverPreview = byId<HTMLElement>('hover-preview');
const modalRoot = byId<HTMLElement>('modal-root');
const statusPill = byId<HTMLElement>('status-pill');
const mockToolbar = byId<HTMLElement>('mock-toolbar');
const disconnectBanner = byId<HTMLElement>('disconnect-banner');
const errorBanner = byId<HTMLElement>('error-banner');
const errorBannerText = byId<HTMLElement>('error-banner-text');

const lobbyPlayersHeading = byId<HTMLElement>('lobby-players-heading');
const lobbyPlayersList = byId<HTMLElement>('lobby-players');
const addBotBtn = byId<HTMLButtonElement>('add-bot-btn');
const nameForm = byId<HTMLFormElement>('name-form');
const usernameInput = byId<HTMLInputElement>('username-input');
const towerSlotsEl = byId<HTMLElement>('tower-slots');
const inviteBar = byId<HTMLElement>('invite-bar');
const inviteInput = byId<HTMLInputElement>('invite');
const copyLinkBtn = byId<HTMLButtonElement>('copy-link');
const startGameBtn = byId<HTMLButtonElement>('start-game-btn');
const lobbyWaitText = byId<HTMLElement>('lobby-wait-text');

const logChatPanel = byId<HTMLElement>('log-chat-panel');
const logChatToggle = byId<HTMLButtonElement>('log-chat-toggle');
const tabLogBtn = byId<HTMLButtonElement>('tab-log');
const tabChatBtn = byId<HTMLButtonElement>('tab-chat');
const chatTabBadge = byId<HTMLElement>('chat-tab-badge');
const chatBtnBadge = byId<HTMLElement>('chat-btn-badge');
const logChatBody = byId<HTMLElement>('log-chat-body');
const chatForm = byId<HTMLFormElement>('chat-form');
const chatInput = byId<HTMLInputElement>('chat-input');

const rulesBtn = byId<HTMLButtonElement>('rules-btn');
const muteBtn = byId<HTMLButtonElement>('mute-btn');

const diceOverlay = new DiceOverlayController(byId<HTMLElement>('dice-overlay'));

function setError(message: string | null): void {
    if (!message) {
        errorBanner.hidden = true;
        return;
    }
    errorBannerText.textContent = message;
    errorBanner.hidden = false;
}

function pushToast(text: string, tone: 'neutral' | 'gold' | 'crimson' | 'emerald' = 'neutral'): void {
    const item = document.createElement('div');
    item.className = `toast toast--${tone} animate-toast-in`;
    item.textContent = text;
    toastStack.prepend(item);
    while (toastStack.children.length > CONFIG.UI.MAX_TOASTS)
        toastStack.lastElementChild?.remove();
    setTimeout(() => item.remove(), CONFIG.UI.TOAST_DURATION_MS);
}

function positionHoverPreview(anchorEl?: HTMLElement): void {
    const margin = 10;
    const gap = 12;
    const previewRect = hoverPreview.getBoundingClientRect();
    const pw = previewRect.width || 210;
    const ph = previewRect.height || 294;
    const vw = window.innerWidth;
    const vh = window.innerHeight;

    if (!anchorEl || !anchorEl.isConnected) {
        hoverPreview.style.left = `${Math.max(margin, Math.round((vw - pw) / 2))}px`;
        hoverPreview.style.top = `${Math.max(margin, Math.round((vh - ph) / 2))}px`;
        return;
    }

    const r = anchorEl.getBoundingClientRect();
    let left = r.left + r.width / 2 - pw / 2;
    let top = r.top - ph - gap;

    if (top < margin)
        if (r.bottom + gap + ph <= vh - margin)
            top = r.bottom + gap;
        else if (r.right + gap + pw <= vw - margin) {
            left = r.right + gap;
            top = r.top + r.height / 2 - ph / 2;
        } else if (r.left - gap - pw >= margin) {
            left = r.left - gap - pw;
            top = r.top + r.height / 2 - ph / 2;
        } else
            top = margin;


    left = Math.max(margin, Math.min(vw - pw - margin, left));
    top = Math.max(margin, Math.min(vh - ph - margin, top));
    hoverPreview.style.left = `${Math.round(left)}px`;
    hoverPreview.style.top = `${Math.round(top)}px`;
}

function setHoverCard(card: CardInstance | null, anchorEl?: HTMLElement): void {
    hoverPreview.innerHTML = '';
    if (!card) {
        activeHoverAnchor = null;
        hoverPreview.hidden = true;
        return;
    }
    activeHoverAnchor = anchorEl ?? null;
    hoverPreview.appendChild(createCardElement({ card, heightPx: 290 }));
    hoverPreview.hidden = false;
    positionHoverPreview(anchorEl);
}

function applyCameraTransform(mode: 'smooth' | 'wheel' | 'none'): void {
    if (mode === 'smooth')
        worldEl.style.transition = 'transform 420ms cubic-bezier(0.22, 1, 0.36, 1)';
    else if (mode === 'wheel')
        worldEl.style.transition = 'transform 120ms ease-out';
    else
        worldEl.style.transition = 'none';
    worldEl.style.transform = `translate3d(${camera.x}px, ${camera.y}px, 0) scale(${camera.zoom})`;
}

function fitBoard(animate = true): void {
    const rect = viewportEl.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;
    const fitZoom = Math.min((rect.width - 120) / 3650, (rect.height - 230) / 3020);
    const clampedZoom = Math.max(CONFIG.BOARD.MIN_ZOOM, Math.min(0.4, fitZoom));
    camera.zoom = clampedZoom;
    camera.x = rect.width / 2 - 890 * clampedZoom;
    camera.y = (rect.height - 150) / 2 - 920 * clampedZoom;
    applyCameraTransform(animate ? 'smooth' : 'none');
}

function focusOnNode(nodeId: number, targetZoom?: number): void {
    const rect = viewportEl.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;
    const node = getNode(nodeId);
    const nextZoom = targetZoom ?? Math.max(camera.zoom, CONFIG.BOARD.CAMERA_FOLLOW_ZOOM);
    camera.zoom = nextZoom;
    camera.x = rect.width / 2 - node.x * nextZoom;
    camera.y = (rect.height - 90) / 2 - node.y * nextZoom;
    applyCameraTransform('smooth');
}

function zoomStep(multiplier: number): void {
    const rect = viewportEl.getBoundingClientRect();
    const cx = rect.width / 2;
    const cy = rect.height / 2;
    const nextZoom = Math.max(CONFIG.BOARD.MIN_ZOOM, Math.min(CONFIG.BOARD.MAX_ZOOM, camera.zoom * multiplier));
    const wx = (cx - camera.x) / camera.zoom;
    const wy = (cy - camera.y) / camera.zoom;
    camera.zoom = nextZoom;
    camera.x = cx - wx * nextZoom;
    camera.y = cy - wy * nextZoom;
    applyCameraTransform('smooth');
}

function sampleBlueNoisePoints(count: number, radius: number): Array<{ dx: number; dy: number }> {
    const pts: Array<{ dx: number; dy: number }> = [{ dx: 0, dy: 0 }];
    for (let i = 1; i < count; i++) {
        let bestX = 0;
        let bestY = 0;
        let bestMinDistSq = -1;
        for (let k = 0; k < 20; k++) {
            const angle = Math.random() * Math.PI * 2;
            const r = Math.sqrt(Math.random()) * radius;
            const cx = Math.cos(angle) * r;
            const cy = Math.sin(angle) * r;
            let minDistSq = Infinity;
            for (const p of pts) {
                const d2 = (cx - p.dx) * (cx - p.dx) + (cy - p.dy) * (cy - p.dy);
                if (d2 < minDistSq) minDistSq = d2;
            }
            if (minDistSq > bestMinDistSq) {
                bestMinDistSq = minDistSq;
                bestX = cx;
                bestY = cy;
            }
        }
        pts.push({ dx: bestX, dy: bestY });
    }
    return pts;
}

function sampleBlueNoiseTimings(count: number, durationMs: number): Array<number> {
    const times: Array<number> = [0];
    for (let i = 1; i < count; i++) {
        let bestT = 0;
        let bestMinDt = -1;
        for (let k = 0; k < 20; k++) {
            const t = 80 + Math.random() * Math.max(100, durationMs - 80);
            let minDt = Infinity;
            for (const prev of times) {
                const dt = Math.abs(t - prev);
                if (dt < minDt) minDt = dt;
            }
            if (minDt > bestMinDt) {
                bestMinDt = minDt;
                bestT = t;
            }
        }
        times.push(bestT);
    }
    return times.sort((a, b) => a - b);
}

function spawnExplosionBurst(x: number, y: number, scale: number): void {
    const wrap = document.createElement('div');
    wrap.className = 'explosion-wrap';
    wrap.style.left = `${Math.round(x)}px`;
    wrap.style.top = `${Math.round(y)}px`;
    wrap.style.setProperty('--exp-scale', scale.toFixed(2));

    const core = document.createElement('div');
    core.className = 'explosion-core animate-explosion-core';
    const ring = document.createElement('div');
    ring.className = 'explosion-ring animate-explosion-ring';

    wrap.appendChild(core);
    wrap.appendChild(ring);
    explosionLayer.appendChild(wrap);
    setTimeout(() => wrap.remove(), 750);
}

function spawnExplosion(nodeId: number, slot?: number): void {
    const castlePos = slot !== undefined ? TOWER_CASTLE_POS[slot] : undefined;
    const node = getNode(nodeId);
    const cx = castlePos ? castlePos.x : node.x;
    const cy = castlePos ? castlePos.y : node.y;

    const count = 12;
    const points = sampleBlueNoisePoints(count, 130);
    const timings = sampleBlueNoiseTimings(count, Math.max(200, CONFIG.UI.EXPLOSION_MS - 520));

    timings.forEach((delay, idx) => {
        const pt = points[idx];
        const scale = idx === 0 ? 2.1 : 1.15 + Math.random() * 0.9;
        setTimeout(() => {
            if (idx > 0 && idx % 4 === 0) playExplosion();
            spawnExplosionBurst(cx + pt.dx, cy + pt.dy, scale);
        }, delay);
    });

    if (slot !== undefined) {
        explodingTowerSlots.add(slot);
        setTimeout(() => {
            explodingTowerSlots.delete(slot);
            renderBoardOverlays();
        }, CONFIG.UI.EXPLOSION_MS);
    }
}

function getMoveDurationMs(path: Array<number>, isTeleport: boolean): number {
    if (path.length === 0) return 0;
    if (isTeleport || path.length === 1) return 240;
    return path.length * CONFIG.UI.PIECE_HOP_STEP_MS;
}

function animatePieceHopPath(pid: string, path: Array<number>, isTeleport: boolean): void {
    if (path.length === 0) return;
    if (isTeleport || path.length === 1) {
        focusOnNode(path[path.length - 1]);
        playHop();
        return;
    }

    animatedNodeOverrides[pid] = path[0];
    focusOnNode(path[0]);
    renderPieces();
    path.slice(1).forEach((nodeId, stepIdx) => {
        const idx = stepIdx + 1;
        const timer = setTimeout(() => {
            animatedNodeOverrides[pid] = nodeId;
            focusOnNode(nodeId);
            playHop();
            hoppingPlayerIds.add(pid);
            setTimeout(() => {
                hoppingPlayerIds.delete(pid);
                renderPieces();
            }, CONFIG.UI.PIECE_HOP_STEP_MS - 20);
            renderPieces();
            if (idx === path.length - 1)
                setTimeout(() => {
                    delete animatedNodeOverrides[pid];
                    renderPieces();
                }, CONFIG.UI.PIECE_HOP_STEP_MS);
        }, idx * CONFIG.UI.PIECE_HOP_STEP_MS);
        hopTimers.push(timer);
    });
}

function dispatchVisualEvent(ev: GameEvent, playersSnapshot: Array<PlayerState>): void {
    if (ev.type === 'player_joined')
        playJoinBeep();
    else if (ev.type === 'toast')
        pushToast(ev.text, ev.tone);
    else if (ev.type === 'dice_roll') {
        playDiceRoll();
        diceOverlay.showSingleRoll(ev.playerName, ev.roll);
    } else if (ev.type === 'clash_roll') {
        playClashClang();
        const winnerName = ev.winnerId === ev.attackerId ? ev.attackerName : ev.defenderName;
        diceOverlay.showClash({
            attackerName: ev.attackerName,
            defenderName: ev.defenderName,
            attackerRolls: ev.attackerRolls,
            attackerUsed: ev.attackerUsed,
            attackerBonus: ev.attackerBonus,
            attackerTotal: ev.attackerTotal,
            defenderRolls: ev.defenderRolls,
            defenderUsed: ev.defenderUsed,
            defenderBonus: ev.defenderBonus,
            defenderTotal: ev.defenderTotal,
            winnerName,
            reason: ev.reason,
            isRematch: ev.isRematch
        });
    } else if (ev.type === 'piece_move')
        animatePieceHopPath(ev.playerId, ev.path, ev.isTeleport);
    else if (ev.type === 'card_transfer') {
        if (ev.kind === 'sun') playSunChime();
        playCardDeal();
        spawnCardFlight(flightLayer, ev.kind, ev.from, ev.to, playerId);
    } else if (ev.type === 'player_killed') {
        const victim = playersSnapshot.find(p => p.id === ev.victimId);
        playExplosion();
        focusOnNode(ev.nodeId);
        spawnExplosion(ev.nodeId, victim?.slot);
    }
}

function handleEvents(events: Array<GameEvent>, playersSnapshot: Array<PlayerState>): number {
    let postMoveDelayMs = 0;
    for (const ev of events) {
        if (ev.type === 'piece_move') {
            const delay = postMoveDelayMs;
            const moveMs = getMoveDurationMs(ev.path, ev.isTeleport);
            if (delay > 0)
                setTimeout(() => animatePieceHopPath(ev.playerId, ev.path, ev.isTeleport), delay);
            else
                animatePieceHopPath(ev.playerId, ev.path, ev.isTeleport);
            postMoveDelayMs = Math.max(postMoveDelayMs, delay + moveMs);
            continue;
        }
        if (postMoveDelayMs > 0) {
            if (ev.type === 'player_killed') {
                const victim = playersSnapshot.find(p => p.id === ev.victimId);
                if (victim) explodingTowerSlots.add(victim.slot);
            }
            const delay = postMoveDelayMs;
            setTimeout(() => dispatchVisualEvent(ev, playersSnapshot), delay);
        } else
            dispatchVisualEvent(ev, playersSnapshot);
    }
    return postMoveDelayMs;
}

function sendAction(action: GameAction): void {
    setError(null);
    if (isMockMode) {
        if (!state) return;
        const copy: GameState = JSON.parse(JSON.stringify(state));
        const res = applyGameAction(copy, action);
        if (!res.ok) {
            setError(res.error ?? 'Action not allowed');
            return;
        }
        applyIncomingState(copy, Date.now());
        return;
    }

    if (action.type === 'toggle_ready') {
        connection?.send({ type: 'READY' });
        return;
    }
    connection?.send({ type: 'MOVE', action });
}

function mutateMockState(updater: (draft: GameState) => void): void {
    if (!isMockMode || !state) return;
    const copy: GameState = JSON.parse(JSON.stringify(state));
    updater(copy);
    applyIncomingState(copy, Date.now());
}

function applyIncomingState(nextState: GameState, serverTime: number): void {
    const prevState = state;
    const prevStatus = prevState?.status;
    serverTimeOffset = serverTime - Date.now();
    state = nextState;

    const freshEvents = nextState.recentEvents.filter(ev => ev.seq > lastEventSeq);
    let moveWaitMs = 0;
    if (freshEvents.length > 0) {
        lastEventSeq = freshEvents[freshEvents.length - 1].seq;
        moveWaitMs = handleEvents(freshEvents, nextState.players);
    } else if (lastEventSeq === 0 && nextState.recentEvents.length > 0)
        lastEventSeq = nextState.recentEvents[nextState.recentEvents.length - 1].seq;

    if (moveWaitMs > 0) {
        if (prevState?.status === 'playing') {
            heldHandPlayers = prevState.players;
            heldDecks = prevState.decks;
            if (heldHandTimer) clearTimeout(heldHandTimer);
            heldHandTimer = setTimeout(() => {
                heldHandPlayers = null;
                heldDecks = null;
                heldHandTimer = null;
                renderDecks();
                renderOpponents();
                renderHud();
            }, moveWaitMs);
        }
        modalDelayUntil = Date.now() + moveWaitMs;
        if (modalDelayTimer) clearTimeout(modalDelayTimer);
        modalDelayTimer = setTimeout(() => {
            modalDelayTimer = null;
            modalDelayUntil = 0;
            renderHud();
            renderModals();
            if (state && prevStatus !== 'gameover' && state.status === 'gameover')
                playVictoryFanfare();
        }, moveWaitMs);
    } else {
        if (!nextState.pendingPrompt && nextState.status !== 'gameover')
            modalDelayUntil = 0;
        if (prevStatus !== 'gameover' && nextState.status === 'gameover' && Date.now() >= modalDelayUntil)
            playVictoryFanfare();
    }

    if (autoStartRequested && !autoStartTriggered && nextState.status === 'lobby') {
        const me = getPlayer(nextState, playerId);
        if (me?.isHost) {
            autoStartTriggered = true;
            if (nextState.players.length < CONFIG.MIN_PLAYERS)
                sendAction({ type: 'add_bot', playerId });
            setTimeout(() => sendAction({ type: 'start_game', playerId }), 180);
        }
    }

    renderAll();
}

function getSpotTooltip(type: SpaceType): string {
    switch (type) {
        case 'blue': return 'Blue space — Draw dream card';
        case 'red': return 'Red space — Draw top card';
        case 'green': return 'Green space — Draw bottom card';
        case 'gray': return 'Gray space — No effect';
        case 'sun': return 'Sun Token space — Buy the Sun Token with 5 Dream cards';
        case 'shop_top': return 'Top Card Shop — Buy top cards';
        case 'shop_bottom': return 'Bottom Card Shop — Buy bottom cards';
        case 'base': return 'Castle base — Player home';
        default: return 'Space';
    }
}

function buildSpots(): void {
    spotsLayer.innerHTML = '';
    for (const node of BOARD_NODES) {
        const size = node.type === 'base' || node.type === 'sun' ? 72 : 44;
        const spot = document.createElement('div');
        spot.className = 'spot';
        spot.style.left = `${node.x}px`;
        spot.style.top = `${node.y}px`;
        spot.style.width = `${size}px`;
        spot.style.height = `${size}px`;
        spot.title = getSpotTooltip(node.type);
        spotsLayer.appendChild(spot);
    }
}

function buildDebugGraph(): void {
    const ns = 'http://www.w3.org/2000/svg';
    debugGraphSvg.innerHTML = '';

    for (const [a, b] of BOARD_EDGES) {
        const na = getNode(a);
        const nb = getNode(b);
        const line = document.createElementNS(ns, 'line');
        line.setAttribute('x1', String(na.x));
        line.setAttribute('y1', String(na.y));
        line.setAttribute('x2', String(nb.x));
        line.setAttribute('y2', String(nb.y));
        line.setAttribute('stroke', '#ffe169');
        line.setAttribute('stroke-width', '4');
        line.setAttribute('stroke-opacity', '0.82');
        debugGraphSvg.appendChild(line);
    }

    for (const node of BOARD_NODES) {
        const g = document.createElementNS(ns, 'g');
        g.setAttribute('transform', `translate(${node.x}, ${node.y})`);
        const circle = document.createElementNS(ns, 'circle');
        circle.setAttribute('r', node.type === 'base' || node.type === 'sun' ? '20' : '13');
        circle.setAttribute('fill', getDebugNodeColor(node.type));
        circle.setAttribute('stroke', '#000000');
        circle.setAttribute('stroke-width', '3');
        const label = document.createElementNS(ns, 'text');
        label.setAttribute('text-anchor', 'middle');
        label.setAttribute('dy', '4');
        label.setAttribute('font-size', '12');
        label.setAttribute('font-weight', '700');
        label.setAttribute('fill', '#000000');
        label.textContent = String(node.id);
        g.appendChild(circle);
        g.appendChild(label);
        debugGraphSvg.appendChild(g);
    }
}

function renderLobby(): void {
    if (!state) return;
    const me = getPlayer(state, playerId);
    const isHost = Boolean(me?.isHost);
    const canStart = isHost && state.players.length >= CONFIG.MIN_PLAYERS;

    const savedUsername = localStorage.getItem('username');
    if (!savedUsernameApplied && savedUsername && me && savedUsername !== me.name) {
        savedUsernameApplied = true;
        if (isMockMode)
            mutateMockState(draft => {
                const p = getPlayer(draft, playerId);
                if (p) p.name = savedUsername;
            });
        else
            connection?.send({ type: 'USERNAME', username: savedUsername });
    }

    lobbyPlayersHeading.textContent = `Players (${state.players.length}/${CONFIG.MAX_PLAYERS})`;
    addBotBtn.hidden = !(isHost && state.players.length < CONFIG.MAX_PLAYERS);

    if (document.activeElement !== usernameInput && me)
        usernameInput.value = localStorage.getItem('username') ?? me.name;

    lobbyPlayersList.innerHTML = '';
    for (const p of state.players) {
        const isYou = p.id === playerId;
        const tower = getTowerBySlot(p.slot);
        const li = document.createElement('li');
        li.className = 'player-row';

        const left = document.createElement('div');
        left.className = 'player-row__left';

        const swatch = document.createElement('span');
        swatch.className = 'swatch';
        swatch.style.backgroundColor = tower.color;
        swatch.title = tower.shortLabel;

        const info = document.createElement('div');
        info.className = 'player-row__info';
        const nameLine = document.createElement('div');
        nameLine.className = 'player-row__name';
        const nameSpan = document.createElement('span');
        nameSpan.textContent = p.name;
        nameLine.appendChild(nameSpan);

        if (isYou) {
            const tag = document.createElement('span');
            tag.className = 'tag tag--accent';
            tag.textContent = '(you)';
            nameLine.appendChild(tag);
        }
        if (p.isHost) {
            const tag = document.createElement('span');
            tag.className = 'tag tag--host';
            tag.textContent = 'Host';
            nameLine.appendChild(tag);
        }
        if (p.isBot) {
            const tag = document.createElement('span');
            tag.className = 'tag tag--muted';
            tag.textContent = 'Bot';
            nameLine.appendChild(tag);
        }

        const sub = document.createElement('div');
        sub.className = 'player-row__sub';
        sub.textContent = tower.shortLabel;

        info.appendChild(nameLine);
        info.appendChild(sub);
        left.appendChild(swatch);
        left.appendChild(info);

        const right = document.createElement('div');
        right.className = 'player-row__right';

        if (p.isBot && isHost) {
            const removeBtn = document.createElement('button');
            removeBtn.type = 'button';
            removeBtn.className = 'icon-btn';
            removeBtn.setAttribute('aria-label', `Remove ${p.name}`);
            removeBtn.textContent = 'X';
            removeBtn.addEventListener('click', () => sendAction({ type: 'remove_bot', playerId, botId: p.id }));
            right.appendChild(removeBtn);
        }

        const readyBtn = document.createElement('button');
        readyBtn.type = 'button';
        readyBtn.disabled = !isYou;
        readyBtn.className = `ready-btn${p.ready ? ' is-ready' : ''}`;
        readyBtn.setAttribute('aria-pressed', String(p.ready));
        readyBtn.setAttribute('aria-label', p.ready ? `${p.name} is ready` : `Mark ${p.name} ready`);
        readyBtn.textContent = p.ready ? '✓' : '✓';
        if (isYou)
            readyBtn.addEventListener('click', () => sendAction({ type: 'toggle_ready', playerId }));
        right.appendChild(readyBtn);

        li.appendChild(left);
        li.appendChild(right);
        lobbyPlayersList.appendChild(li);
    }

    towerSlotsEl.innerHTML = '';
    for (const tower of CONFIG.TOWER_SLOTS) {
        const occupant = state.players.find(p => p.slot === tower.slot);
        const isMine = occupant?.id === playerId;
        const isOccupiedByOther = Boolean(occupant && !isMine);
        const pos = TOWER_MINIMAP_POS[tower.slot];

        const btn = document.createElement('button');
        btn.type = 'button';
        btn.disabled = isOccupiedByOther;
        btn.style.left = pos.left;
        btn.style.top = pos.top;
        btn.className = `tower-slot${isOccupiedByOther ? ' is-taken' : isMine ? ' is-mine' : ' is-open animate-tower-pulse'}`;
        btn.setAttribute('aria-label', occupant ? `${tower.shortLabel} occupied by ${occupant.name}` : `Claim ${tower.shortLabel}`);

        const swatch = document.createElement('span');
        swatch.className = 'tower-slot__swatch';
        swatch.style.backgroundColor = tower.color;

        const name = document.createElement('span');
        name.className = 'tower-slot__name';
        name.textContent = occupant ? occupant.name : 'Claim';

        const sub = document.createElement('span');
        sub.className = 'tower-slot__sub';
        sub.textContent = tower.shortLabel;

        btn.appendChild(swatch);
        btn.appendChild(name);
        btn.appendChild(sub);

        if (!occupant)
            btn.addEventListener('click', () => sendAction({ type: 'claim_slot', playerId, slot: tower.slot }));

        towerSlotsEl.appendChild(btn);
    }

    inviteInput.value = window.location.href;
    startGameBtn.disabled = !canStart;
    lobbyWaitText.hidden = isHost;
}

function renderDecks(): void {
    if (!state) return;
    decksLayer.innerHTML = '';
    const deckHeight = CONFIG.UI.TABLE_OPPONENT_CARD_HEIGHT_PX;
    const deckWidth = Math.round(deckHeight * CONFIG.UI.CARD_ASPECT_RATIO);
    const deckSource = heldDecks ?? state.decks;
    const decks: Array<{ label: string; kind: 'top' | 'bottom' | 'dream'; count: number; top: number }> = [
        { label: 'Top Deck', kind: 'top', count: deckSource.topDeck.length, top: 380 },
        { label: 'Bottom Deck', kind: 'bottom', count: deckSource.bottomDeck.length, top: 960 },
        { label: 'Dream Deck', kind: 'dream', count: deckSource.dreamDeck.length, top: 1540 }
    ];

    for (const d of decks) {
        const wrap = document.createElement('div');
        wrap.className = 'deck-stack';
        wrap.style.left = '-720px';
        wrap.style.top = `${d.top}px`;

        const cardsBox = document.createElement('div');
        cardsBox.className = 'deck-stack__cards';
        cardsBox.style.width = `${deckWidth}px`;
        cardsBox.style.height = `${deckHeight}px`;
        const layers = Math.min(4, Math.max(1, Math.ceil(d.count / 6)));
        for (let i = 0; i < layers; i++) {
            const layer = document.createElement('div');
            layer.className = 'deck-stack__layer';
            layer.style.transform = `translate(${-i * 4}px, ${-i * 4}px)`;
            layer.appendChild(createCardBackElement(d.kind, deckHeight));
            cardsBox.appendChild(layer);
        }
        if (d.count === 0) {
            const empty = document.createElement('div');
            empty.className = 'deck-stack__empty';
            empty.textContent = 'Empty';
            cardsBox.appendChild(empty);
        }

        const plate = document.createElement('div');
        plate.className = 'deck-stack__plate';
        const title = document.createElement('div');
        title.className = 'deck-stack__label';
        title.textContent = d.label;
        const count = document.createElement('div');
        count.className = 'deck-stack__count tabular';
        count.textContent = `${d.count} left`;
        plate.appendChild(title);
        plate.appendChild(count);

        wrap.appendChild(cardsBox);
        wrap.appendChild(plate);
        decksLayer.appendChild(wrap);
    }
}

function renderOpponents(): void {
    if (!state) return;
    opponentsLayer.innerHTML = '';
    const current = getCurrentPlayer(state);
    const order = state.turnOrder.length > 0 ? state.turnOrder : state.players.map(p => p.id);
    const myIdx = order.indexOf(playerId);
    const rotated = myIdx >= 0
        ? [...order.slice(myIdx + 1), ...order.slice(0, myIdx)]
        : order.filter(id => id !== playerId);

    const others = rotated
        .map(id => (state ? getPlayer(state, id) : undefined))
        .filter((p): p is PlayerState => Boolean(p))
        .slice(0, 3);

    const slots: Array<'right' | 'top' | 'left'> = others.length === 1
        ? ['top']
        : others.length === 2
            ? ['right', 'top']
            : ['right', 'top', 'left'];

    const cardHeight = CONFIG.UI.TABLE_OPPONENT_CARD_HEIGHT_PX;
    const cardWidth = Math.round(cardHeight * CONFIG.UI.CARD_ASPECT_RATIO);

    others.forEach((player, idx) => {
        if (!state) return;
        const orientation = slots[idx];
        const tower = getTowerBySlot(player.slot);
        const isCurrent = current?.id === player.id;
        const hasSun = state.sunHolderId === player.id;

        const tray = document.createElement('div');
        tray.className = `opp-hand opp-hand--${orientation}${!player.alive ? ' is-dead' : isCurrent ? ' is-active' : ''}`;

        const row = document.createElement('div');
        row.className = 'opp-hand__cards';

        const sunSlot = document.createElement('div');
        sunSlot.className = 'opp-hand__sun';
        if (hasSun) sunSlot.appendChild(createSunTokenElement(132));
        else {
            const label = document.createElement('span');
            label.textContent = 'Sun';
            sunSlot.appendChild(label);
        }
        row.appendChild(sunSlot);

        const cardSource = heldHandPlayers?.find(hp => hp.id === player.id) ?? player;
        const dreams = document.createElement('div');
        dreams.className = 'opp-hand__group';
        if (cardSource.dreamCards.length === 0) {
            const empty = document.createElement('div');
            empty.className = 'card-placeholder card-placeholder--dream card-placeholder--lg';
            empty.style.width = `${cardWidth}px`;
            empty.style.height = `${cardHeight}px`;
            empty.textContent = 'No Dreams';
            dreams.appendChild(empty);
        } else
            for (const dc of cardSource.dreamCards)
                dreams.appendChild(createCardElement({ card: dc, heightPx: cardHeight, onHover: setHoverCard }));
        stackDreamCards(dreams, cardWidth);
        row.appendChild(dreams);

        const abilities = document.createElement('div');
        abilities.className = 'opp-hand__group';
        const abilityCard = cardSource.topCard ?? cardSource.bottomCard;
        if (abilityCard)
            abilities.appendChild(createCardElement({
                card: abilityCard, heightPx: cardHeight, onHover: setHoverCard
            }));
        else {
            const empty = document.createElement('div');
            empty.className = 'card-placeholder card-placeholder--ability card-placeholder--lg';
            empty.style.width = `${cardWidth}px`;
            empty.style.height = `${cardHeight}px`;
            empty.textContent = 'Top / Bottom';
            abilities.appendChild(empty);
        }
        row.appendChild(abilities);

        const nameplate = document.createElement('div');
        nameplate.className = 'opp-hand__nameplate';
        const swatch = document.createElement('span');
        swatch.className = 'opp-hand__swatch';
        swatch.style.backgroundColor = tower.color;
        const nameText = document.createElement('span');
        nameText.className = 'opp-hand__name';
        nameText.textContent = player.name;
        nameplate.appendChild(swatch);
        nameplate.appendChild(nameText);

        if (!player.alive) {
            const tag = document.createElement('span');
            tag.className = 'opp-hand__status opp-hand__status--dead';
            tag.textContent = '(Eliminated)';
            nameplate.appendChild(tag);
        } else if (!player.connected) {
            const tag = document.createElement('span');
            tag.className = 'opp-hand__status';
            tag.textContent = '(Offline)';
            nameplate.appendChild(tag);
        }

        tray.appendChild(row);
        tray.appendChild(nameplate);
        opponentsLayer.appendChild(tray);
    });
}

function renderPieces(): void {
    if (!state) return;
    piecesLayer.innerHTML = '';
    const current = getCurrentPlayer(state);
    const byNode = new Map<number, Array<PlayerState>>();
    for (const p of state.players) {
        if (!p.alive) continue;
        const nid = animatedNodeOverrides[p.id] ?? p.nodeId;
        const list = byNode.get(nid) ?? [];
        list.push(p);
        byNode.set(nid, list);
    }

    for (const [nodeId, group] of byNode.entries()) {
        const node = getNode(nodeId);
        group.forEach((p, idx) => {
            if (!state) return;
            const { dx, dy } = getMultiPieceOffset(idx, group.length);
            const holder = document.createElement('div');
            holder.className = 'piece-holder';
            holder.style.left = `${node.x + dx}px`;
            holder.style.top = `${node.y + dy - 16}px`;
            holder.appendChild(createCastlePieceElement({
                slot: p.slot,
                playerName: p.name,
                isCurrentTurn: current?.id === p.id,
                isHopping: hoppingPlayerIds.has(p.id),
                hasSun: state.sunHolderId === p.id,
                size: 74
            }));
            piecesLayer.appendChild(holder);
        });
    }
}

function renderBoardOverlays(): void {
    if (!state) return;

    sunCenterLayer.innerHTML = '';
    if (state.phase === 'A' && !state.sunHolderId) {
        const sunNode = getNode(SUN_NODE_ID);
        const holder = document.createElement('div');
        holder.className = 'sun-center';
        holder.style.left = `${sunNode.x}px`;
        holder.style.top = `${sunNode.y}px`;
        holder.appendChild(createSunTokenElement(126, true));
        sunCenterLayer.appendChild(holder);
    }

    targetsLayer.innerHTML = '';
    const current = getCurrentPlayer(state);
    const isMyMove = state.status === 'playing' &&
        current?.id === playerId &&
        state.turnStage === 'AWAITING_MOVE' &&
        !state.pendingPrompt;

    if (isMyMove)
        for (const opt of Object.values(state.reachableOptions)) {
            const node = getNode(opt.targetNodeId);
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'target-btn';
            btn.style.left = `${node.x}px`;
            btn.style.top = `${node.y}px`;
            btn.setAttribute(
                'aria-label',
                opt.isEnemyBaseKill
                    ? `Eliminate opponent at space ${opt.targetNodeId}`
                    : `Move to space ${opt.targetNodeId}`
            );
            const ring = document.createElement('span');
            ring.className = `target-ring animate-pulse-ring${opt.isEnemyBaseKill ? ' target-ring--kill' : ''}`;
            btn.appendChild(ring);
            btn.addEventListener('click', ev => {
                ev.stopPropagation();
                sendAction({ type: 'select_move', playerId, targetNodeId: opt.targetNodeId });
            });
            targetsLayer.appendChild(btn);
        }

    if (state.pendingPrompt?.type === 'swap_target' && state.pendingPrompt.playerId === playerId)
        for (const cid of state.pendingPrompt.candidatePlayerIds) {
            const target = getPlayer(state, cid);
            if (!target) continue;
            const node = getNode(target.nodeId);
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'target-btn';
            btn.style.left = `${node.x}px`;
            btn.style.top = `${node.y}px`;
            btn.setAttribute('aria-label', `Swap positions with ${target.name}`);
            const ring = document.createElement('span');
            ring.className = 'target-ring target-ring--swap animate-pulse-ring';
            btn.appendChild(ring);
            btn.addEventListener('click', ev => {
                ev.stopPropagation();
                sendAction({ type: 'swap_target_decision', playerId, targetPlayerId: cid });
            });
            targetsLayer.appendChild(btn);
        }

    towersStatusLayer.innerHTML = '';
    for (const tower of CONFIG.TOWER_SLOTS) {
        const owner = state.players.find(p => p.slot === tower.slot);
        let statusText: string | null = null;
        if (!owner) statusText = 'VACANT';
        else if (!owner.alive && !explodingTowerSlots.has(tower.slot)) statusText = 'DESTROYED';
        if (!statusText) continue;

        const pos = TOWER_CASTLE_POS[tower.slot];
        const stamp = document.createElement('div');
        stamp.className = 'tower-status-stamp';
        stamp.style.left = `${pos.x}px`;
        stamp.style.top = `${pos.y}px`;
        stamp.textContent = statusText;
        towersStatusLayer.appendChild(stamp);
    }

    debugGraphSvg.toggleAttribute('hidden', !showDebugGraph);
    debugGraphSvg.style.display = showDebugGraph ? 'block' : 'none';
}

function updateTurnTimer(): void {
    if (!state || state.status !== 'playing') return;
    const now = Date.now() + serverTimeOffset;
    const msLeft = Math.max(0, state.turnDeadline - now);
    const secondsLeft = Math.max(0, Math.ceil(msLeft / 1000));
    const pct = Math.min(100, Math.max(0, (msLeft / (CONFIG.RULES.TURN_TIMER_SECONDS * 1000)) * 100));
    const isUrgent = secondsLeft <= 10;

    turnTimerLabel.textContent = `${secondsLeft}s`;
    turnTimerLabel.classList.toggle('is-urgent', isUrgent);
    turnTimerBar.style.width = `${pct.toFixed(3)}%`;
    turnTimerBar.classList.toggle('is-urgent', isUrgent);

    hudTurnTimerLabel.textContent = `${secondsLeft}s`;
    hudTurnTimerLabel.classList.toggle('is-urgent', isUrgent);
    hudTurnTimerBar.style.width = `${pct.toFixed(3)}%`;
    hudTurnTimerBar.classList.toggle('is-urgent', isUrgent);
}

function startTimerLoop(): void {
    if (timerRafId) return;
    const tick = () => {
        updateTurnTimer();
        timerRafId = requestAnimationFrame(tick);
    };
    timerRafId = requestAnimationFrame(tick);
}

function renderHud(): void {
    if (!state) return;
    const current = getCurrentPlayer(state);
    const me = getPlayer(state, playerId);

    const phaseTurnText = `Phase ${state.phase}, Turn ${state.turnNumber}`;
    phaseTurnLabel.textContent = phaseTurnText;
    hudPhaseTurnLabel.textContent = phaseTurnText;
    updateTurnTimer();

    const ordered = (state.turnOrder.length > 0 ? state.turnOrder : state.players.map(p => p.id))
        .map(id => (state ? getPlayer(state, id) : undefined))
        .filter((p): p is PlayerState => Boolean(p));

    leaderboardList.innerHTML = '';
    for (const p of ordered) {
        const isActive = current?.id === p.id && state.status === 'playing';
        const tower = getTowerBySlot(p.slot);
        const li = document.createElement('li');
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `lb-row${!p.alive ? ' is-dead' : isActive ? ' is-active' : ''}`;
        btn.setAttribute('aria-label', `Pan camera to ${p.name}`);
        btn.addEventListener('click', () => focusOnNode(p.nodeId, 0.78));

        const left = document.createElement('div');
        left.className = 'lb-row__left';
        const swatch = document.createElement('span');
        swatch.className = 'swatch swatch--sm';
        swatch.style.backgroundColor = tower.color;
        const name = document.createElement('span');
        name.className = 'lb-row__name';
        name.textContent = `${p.name}${p.id === playerId ? ' (you)' : ''}`;
        left.appendChild(swatch);
        left.appendChild(name);

        const right = document.createElement('div');
        right.className = 'lb-row__right';
        if (state.sunHolderId === p.id) {
            const sun = document.createElement('span');
            sun.className = 'lb-badge lb-badge--sun';
            sun.textContent = 'Sun';
            right.appendChild(sun);
        }
        if (!p.connected && p.alive) {
            const off = document.createElement('span');
            off.className = 'lb-badge lb-badge--off';
            off.textContent = 'Off';
            right.appendChild(off);
        }

        btn.appendChild(left);
        btn.appendChild(right);
        li.appendChild(btn);
        leaderboardList.appendChild(li);
    }

    hudActions.innerHTML = '';
    if (!me) return;

    const landingWait = Date.now() < modalDelayUntil;
    const isMyTurn = state.status === 'playing' && current?.id === playerId;
    const canRoll = isMyTurn && state.turnStage === 'AWAITING_ROLL' && !state.pendingPrompt && !landingWait;
    const canBuySun = canAffordSunNow(state, playerId) && !state.pendingPrompt && !landingWait;
    const canUseBottom = canUseActiveBottomAbility(state, playerId) && !landingWait;
    const canEndTurn = isMyTurn && state.turnStage === 'POST_ACTION' && !state.pendingPrompt && !landingWait;
    const isSelectingMove = isMyTurn && state.turnStage === 'AWAITING_MOVE' && !state.pendingPrompt;

    if (canRoll) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'btn-primary hud__btn is-pulsing';
        btn.textContent = 'Roll Dice';
        btn.addEventListener('click', () => sendAction({ type: 'roll_dice', playerId }));
        hudActions.appendChild(btn);
    }

    if (isSelectingMove) {
        const note = document.createElement('div');
        note.className = 'hud__note';
        note.textContent = `Rolled ${state.lastRoll}. Select a highlighted space.`;
        hudActions.appendChild(note);
    }

    if (canBuySun) {
        const cost = getEffectiveCost(CONFIG.RULES.SUN_TOKEN_COST, me.bottomCard);
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'btn-primary hud__btn is-pulsing';
        btn.textContent = `Buy Sun Token (${cost} Dreams)`;
        btn.addEventListener('click', () => sendAction({ type: 'buy_sun_decision', playerId, buy: true }));
        hudActions.appendChild(btn);
    }

    if (canUseBottom && me.bottomCard) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'btn-secondary btn-secondary--green hud__btn is-pulsing';
        btn.textContent = me.bottomCard.effect.type === 'active_teleport_base'
            ? 'Teleport to Base'
            : 'Swap with Closest Player';
        btn.addEventListener('click', () => sendAction({ type: 'use_bottom_ability', playerId }));
        hudActions.appendChild(btn);
    }

    if (canEndTurn) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'btn-primary hud__btn is-pulsing';
        btn.textContent = 'End Turn';
        btn.addEventListener('click', () => sendAction({ type: 'end_turn', playerId }));
        hudActions.appendChild(btn);
    }

    const hasSun = state.sunHolderId === playerId;
    hudSunSlot.innerHTML = '';
    const sunCircle = document.createElement('div');
    sunCircle.className = `sun-slot${hasSun ? ' has-sun' : ''}`;
    sunCircle.style.width = `${CONFIG.UI.SUN_TOKEN_SIZE_PX}px`;
    sunCircle.style.height = `${CONFIG.UI.SUN_TOKEN_SIZE_PX}px`;
    sunCircle.title = hasSun ? 'Sun Token' : 'Sun Token Slot';
    if (hasSun) sunCircle.appendChild(createSunTokenElement(CONFIG.UI.SUN_TOKEN_SIZE_PX - 10));
    else {
        const txt = document.createElement('span');
        txt.textContent = 'Sun Token';
        sunCircle.appendChild(txt);
    }
    hudSunSlot.appendChild(sunCircle);

    const handMe = heldHandPlayers?.find(hp => hp.id === playerId) ?? me;
    const cardH = CONFIG.UI.CARD_HEIGHT_PX;
    const cardW = Math.round(cardH * CONFIG.UI.CARD_ASPECT_RATIO);

    hudDreams.innerHTML = '';
    if (handMe.dreamCards.length === 0) {
        const empty = document.createElement('div');
        empty.className = 'card-placeholder card-placeholder--dream';
        empty.style.width = `${cardW}px`;
        empty.style.height = `${cardH}px`;
        empty.textContent = 'No Dreams';
        hudDreams.appendChild(empty);
    } else
        for (const card of handMe.dreamCards)
            hudDreams.appendChild(createCardElement({ card, heightPx: cardH, onHover: setHoverCard }));
    stackDreamCards(hudDreams, cardW, 8);

    hudAbilities.innerHTML = '';
    const abilityCard = handMe.topCard ?? handMe.bottomCard;
    if (abilityCard)
        hudAbilities.appendChild(createCardElement({ card: abilityCard, heightPx: cardH, onHover: setHoverCard }));
    else {
        const empty = document.createElement('div');
        empty.className = 'card-placeholder card-placeholder--ability';
        empty.style.width = `${cardW}px`;
        empty.style.height = `${cardH}px`;
        empty.textContent = 'Top / Bottom';
        hudAbilities.appendChild(empty);
    }
}

function renderLogAndChat(): void {
    const logCount = state?.log.length ?? 0;
    tabLogBtn.textContent = `Log (${logCount})`;
    tabLogBtn.classList.toggle('is-active', logTab === 'log');
    tabChatBtn.classList.toggle('is-active', logTab === 'chat');
    chatForm.hidden = logTab !== 'chat';
    logChatPanel.hidden = !logOpen;

    if (logOpen && logTab === 'chat')
        lastSeenChatCount = chatMessages.length;

    const unread = Math.max(0, chatMessages.length - lastSeenChatCount);
    chatTabBadge.hidden = unread === 0;
    chatTabBadge.textContent = String(unread);
    chatBtnBadge.hidden = unread === 0;
    chatBtnBadge.textContent = String(unread);

    if (!logOpen) return;
    logChatBody.innerHTML = '';

    if (logTab === 'log') {
        const entries = state?.log ?? [];
        if (entries.length === 0) {
            const empty = document.createElement('p');
            empty.className = 'log-empty';
            empty.textContent = 'No events yet.';
            logChatBody.appendChild(empty);
        } else
            for (const entry of entries) {
                const div = document.createElement('div');
                div.className = `log-entry log-entry--${entry.kind}`;
                div.textContent = entry.text;
                logChatBody.appendChild(div);
            }
    } else if (chatMessages.length === 0) {
        const empty = document.createElement('p');
        empty.className = 'log-empty';
        empty.textContent = 'No messages yet.';
        logChatBody.appendChild(empty);
    } else
        for (const msg of chatMessages) {
            const div = document.createElement('div');
            div.className = 'chat-entry';
            const author = document.createElement('span');
            author.className = `chat-entry__author${msg.isSelf ? ' is-self' : ''}`;
            author.textContent = `${msg.senderName}: `;
            const body = document.createElement('span');
            body.textContent = msg.text;
            div.appendChild(author);
            div.appendChild(body);
            logChatBody.appendChild(div);
        }

    logChatBody.scrollTop = logChatBody.scrollHeight;
}

function createModalShell(modalParams: {
    title: string;
    subtitle?: string;
    accentColor?: string;
    rightBadge?: HTMLElement;
    onClose?: () => void;
    body: HTMLElement;
}): HTMLElement {
    const { title, subtitle, accentColor = '#a32222', rightBadge, onClose, body } = modalParams;
    const backdrop = document.createElement('div');
    backdrop.className = 'modal-backdrop';
    backdrop.setAttribute('role', 'dialog');
    backdrop.setAttribute('aria-modal', 'true');
    backdrop.setAttribute('aria-label', title);

    const dialog = document.createElement('div');
    dialog.className = 'modal-box';
    dialog.style.borderColor = accentColor;

    const head = document.createElement('div');
    head.className = 'modal-box__head';
    head.style.borderBottomColor = accentColor;

    const titles = document.createElement('div');
    const h2 = document.createElement('h2');
    h2.textContent = title;
    titles.appendChild(h2);
    if (subtitle) {
        const sub = document.createElement('p');
        sub.textContent = subtitle;
        titles.appendChild(sub);
    }

    const headRight = document.createElement('div');
    headRight.className = 'modal-box__head-right';
    if (rightBadge) headRight.appendChild(rightBadge);
    if (onClose) {
        const closeBtn = document.createElement('button');
        closeBtn.type = 'button';
        closeBtn.className = 'modal-box__close';
        closeBtn.setAttribute('aria-label', 'Close modal');
        closeBtn.textContent = 'X';
        closeBtn.addEventListener('click', onClose);
        headRight.appendChild(closeBtn);
    }

    head.appendChild(titles);
    head.appendChild(headRight);

    const content = document.createElement('div');
    content.className = 'modal-box__body';
    content.appendChild(body);

    dialog.appendChild(head);
    dialog.appendChild(content);
    backdrop.appendChild(dialog);
    return backdrop;
}

function renderModals(): void {
    setHoverCard(null);
    modalRoot.innerHTML = '';
    statusPill.hidden = true;

    if (showRules) {
        const body = document.createElement('div');
        body.className = 'rules-body';
        body.innerHTML = `
            <section>
                <h3>Objective</h3>
                <p>Outlast every other player. Collect Dream cards to buy the Sun Token in the center, then reach an opponent's tower to knock them out of the match.</p>
            </section>
            <section>
                <h3>Movement and Spaces</h3>
                <p>Roll one die at the start of your turn and pick a highlighted space. You cannot visit the same space twice in one turn.</p>
                <div class="rules-grid">
                    <div class="rules-box rules-box--blue">
                        <div class="rules-box__head">Blue spaces</div>
                        <p>Draw one Dream card to spend on shops and the Sun Token.</p>
                    </div>
                    <div class="rules-box rules-box--red">
                        <div class="rules-box__head">Red spaces and Top shop</div>
                        <p>Draw one Top card for combat effects. Pass the red cart to buy exclusive Top cards for 4 Dreams.</p>
                    </div>
                    <div class="rules-box rules-box--green">
                        <div class="rules-box__head">Green spaces and Bottom shop</div>
                        <p>Draw one Bottom card for movement and utility effects. Pass the green cart to buy exclusive Bottom cards for 4 Dreams.</p>
                    </div>
                    <div class="rules-box rules-box--slate">
                        <div class="rules-box__head">Card limit</div>
                        <p>You can only hold one ability card at a time (either a Top card or a Bottom card). Whenever you gain a new Top or Bottom card while holding one, choose which card to keep and discard the other.</p>
                    </div>
                </div>
            </section>
            <section>
                <h3>Clashes</h3>
                <p>Landing on another player starts a clash. Both players roll a die and reroll ties until someone wins. The winner takes a Top card, a Bottom card, up to three Dream cards, or the Sun Token from the loser.</p>
            </section>
            <section>
                <h3>Sun Token and Phase B</h3>
                <p>Crossing the center space with 5 Dream cards lets you buy the Sun Token. Buying it starts Phase B, teleports you to the center, and returns all other players to their home tower. Reach any enemy tower with your roll (extra movement is allowed) to eliminate that player, take their cards, and send the Sun Token back to the center.</p>
            </section>
            <p class="rules-credit">Board game by pancakecamilo</p>
        `;
        const footer = document.createElement('div');
        footer.className = 'modal-footer';
        const closeBtn = document.createElement('button');
        closeBtn.type = 'button';
        closeBtn.className = 'btn-primary';
        closeBtn.textContent = 'Close';
        closeBtn.addEventListener('click', () => {
            showRules = false;
            renderModals();
        });
        footer.appendChild(closeBtn);
        body.appendChild(footer);

        modalRoot.appendChild(createModalShell({
            title: 'Rules',
            onClose: () => {
                showRules = false;
                renderModals();
            },
            body
        }));
        return;
    }

    if (!state || state.status === 'lobby') return;
    if (Date.now() < modalDelayUntil) return;

    if (state.status === 'gameover') {
        const winner = state.winnerId ? getPlayer(state, state.winnerId) : null;
        const me = getPlayer(state, playerId);
        const tower = winner ? getTowerBySlot(winner.slot) : null;

        const body = document.createElement('div');
        body.className = 'modal-center';
        const name = document.createElement('div');
        name.className = 'victory-name';
        name.textContent = winner?.name ?? 'Winner';
        body.appendChild(name);

        if (tower) {
            const detail = document.createElement('p');
            detail.className = 'modal-copy';
            detail.textContent = `${tower.shortLabel}, ${winner?.dreamCards.length ?? 0} Dream Cards`;
            body.appendChild(detail);
        }

        if (me?.isHost) {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'btn-primary';
            btn.dataset.start = 'true';
            btn.textContent = 'Return to Lobby';
            btn.addEventListener('click', () => sendAction({ type: 'restart_lobby', playerId }));
            body.appendChild(btn);
        } else {
            const wait = document.createElement('p');
            wait.className = 'modal-copy';
            wait.textContent = 'Waiting for host to return to lobby.';
            body.appendChild(wait);
        }

        modalRoot.appendChild(createModalShell({
            title: winner?.id === playerId
                ? `Victory - turn ${state.turnNumber}`
                : `${winner?.name ?? 'Player'} Wins - turn ${state.turnNumber}`,
            body
        }));
        return;
    }

    const prompt = state.pendingPrompt;
    if (!prompt) return;

    if (prompt.type === 'card_picker' && prompt.playerId === playerId) {
        const body = document.createElement('div');
        body.className = 'modal-cards-row';
        const kindLabel = (k: 'top' | 'bottom' | 'dream') => k === 'top' ? 'Top' : 'Bottom';
        const options = [
            ...(prompt.existingCard ? [{ card: prompt.existingCard, tag: `Current ${kindLabel(prompt.existingCard.kind)} Card`, btn: 'Keep Current' }] : []),
            ...prompt.incomingCards.map(c => ({ card: c, tag: `New ${kindLabel(c.kind)} Card`, btn: 'Keep New' }))
        ];

        for (const opt of options) {
            const col = document.createElement('div');
            col.className = 'modal-card-col';
            const tag = document.createElement('span');
            tag.className = 'modal-card-tag';
            tag.textContent = opt.tag;
            const pick = () => sendAction({ type: 'card_picker_decision', playerId, keepCardUid: opt.card.uid });
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'btn-primary';
            btn.textContent = opt.btn;
            btn.addEventListener('click', pick);

            col.appendChild(tag);
            col.appendChild(createCardElement({ card: opt.card, heightPx: 240, onClick: pick }));
            col.appendChild(btn);
            body.appendChild(col);
        }

        modalRoot.appendChild(createModalShell({
            title: 'Choose card to keep',
            accentColor: prompt.cardKind === 'top' ? '#a32222' : '#1f6e43',
            body
        }));
        return;
    }

    if (prompt.type === 'shop' && prompt.playerId === playerId) {
        const me = getPlayer(state, playerId);
        const dreams = me?.dreamCards.length ?? 0;
        const pool = prompt.shopKind === 'top' ? state.decks.topShop : state.decks.bottomShop;
        const isTopShop = prompt.shopKind === 'top';
        const canAfford = dreams >= prompt.cost;

        const badge = document.createElement('div');
        badge.className = 'modal-badge tabular';
        badge.textContent = `Balance: ${dreams} Dreams`;

        const body = document.createElement('div');
        const row = document.createElement('div');
        row.className = 'modal-cards-row';

        for (const card of pool) {
            const col = document.createElement('div');
            col.className = 'modal-card-col';
            const buy = () => {
                if (canAfford) sendAction({ type: 'shop_decision', playerId, cardUid: card.uid });
            };
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'btn-primary';
            btn.disabled = !canAfford;
            btn.textContent = `Buy (${prompt.cost} Dreams)`;
            btn.addEventListener('click', buy);

            col.appendChild(createCardElement({
                card, heightPx: 235, disabled: !canAfford, onClick: buy
            }));
            col.appendChild(btn);
            row.appendChild(col);
        }

        const footer = document.createElement('div');
        footer.className = 'modal-footer';
        const leaveBtn = document.createElement('button');
        leaveBtn.type = 'button';
        leaveBtn.className = 'btn-light';
        leaveBtn.textContent = 'Leave Shop';
        leaveBtn.addEventListener('click', () => sendAction({ type: 'shop_decision', playerId, cardUid: null }));
        footer.appendChild(leaveBtn);

        body.appendChild(row);
        body.appendChild(footer);

        modalRoot.appendChild(createModalShell({
            title: isTopShop ? 'Top Card Shop' : 'Bottom Card Shop',
            accentColor: isTopShop ? '#a32222' : '#1f6e43',
            rightBadge: badge,
            onClose: () => sendAction({ type: 'shop_decision', playerId, cardUid: null }),
            body
        }));
        return;
    }

    if (prompt.type === 'buy_sun' && prompt.playerId === playerId) {
        const me = getPlayer(state, playerId);
        const badge = document.createElement('div');
        badge.className = 'modal-badge tabular';
        badge.textContent = `Balance: ${me?.dreamCards.length ?? 0} Dreams`;

        const body = document.createElement('div');
        body.className = 'modal-center';
        body.appendChild(createSunTokenElement(112));

        const copy = document.createElement('p');
        copy.className = 'modal-copy';
        copy.textContent = 'On buying, you will be teleported to the center and all other players to their towers. Reach an enemy tower while holding the token to eliminate that player.';
        body.appendChild(copy);

        const actions = document.createElement('div');
        actions.className = 'modal-actions';
        const skip = document.createElement('button');
        skip.type = 'button';
        skip.className = 'btn-light';
        skip.textContent = 'Skip';
        skip.addEventListener('click', () => sendAction({ type: 'buy_sun_decision', playerId, buy: false }));
        const buy = document.createElement('button');
        buy.type = 'button';
        buy.className = 'btn-primary';
        buy.textContent = `Buy (${prompt.cost} Dreams)`;
        buy.addEventListener('click', () => sendAction({ type: 'buy_sun_decision', playerId, buy: true }));
        actions.appendChild(skip);
        actions.appendChild(buy);
        body.appendChild(actions);

        modalRoot.appendChild(createModalShell({
            title: 'Buy Sun Token?',
            rightBadge: badge,
            body
        }));
        return;
    }

    if (prompt.type === 'clash_steal' && prompt.winnerId === playerId) {
        const loser = getPlayer(state, prompt.loserId);
        const body = document.createElement('div');
        body.className = 'steal-grid';

        const addStealTile = (cls: string, mediaEl: HTMLElement, labelText: string, choice: 'sun' | 'dreams' | 'top' | 'bottom') => {
            const tile = document.createElement('button');
            tile.type = 'button';
            tile.className = `steal-tile ${cls}`;
            const media = document.createElement('div');
            media.className = 'steal-tile__media';
            media.appendChild(mediaEl);
            const label = document.createElement('div');
            label.className = 'steal-tile__label';
            label.textContent = labelText;
            tile.appendChild(media);
            tile.appendChild(label);
            tile.addEventListener('click', () => sendAction({ type: 'clash_steal_decision', playerId, choice }));
            body.appendChild(tile);
        };

        if (prompt.canStealSun)
            addStealTile('steal-tile--sun', createSunTokenElement(96), 'Sun Token', 'sun');

        if (prompt.dreamCount > 0)
            addStealTile(
                'steal-tile--dream',
                createFannedDreamBacks(prompt.dreamCount),
                `${prompt.dreamCount} Dream Card${prompt.dreamCount > 1 ? 's' : ''}`,
                'dreams'
            );

        if (prompt.canStealTop && loser?.topCard)
            addStealTile(
                'steal-tile--top',
                createCardElement({ card: loser.topCard, heightPx: 172 }),
                'Top Card',
                'top'
            );

        if (prompt.canStealBottom && loser?.bottomCard)
            addStealTile(
                'steal-tile--bottom',
                createCardElement({ card: loser.bottomCard, heightPx: 172 }),
                'Bottom Card',
                'bottom'
            );

        modalRoot.appendChild(createModalShell({
            title: `Steal from ${loser?.name ?? 'opponent'}`,
            body
        }));
        return;
    }

    if (prompt.type === 'avoid_combat' && prompt.defenderId === playerId) {
        const attacker = getPlayer(state, prompt.attackerId);
        const body = document.createElement('div');
        body.className = 'modal-center';
        const copy = document.createElement('p');
        copy.className = 'modal-copy';
        copy.textContent = 'Use your one-time Bottom Card to avoid this clash, or fight.';
        body.appendChild(copy);
        const actions = document.createElement('div');
        actions.className = 'modal-actions';
        const fight = document.createElement('button');
        fight.type = 'button';
        fight.className = 'btn-light';
        fight.textContent = 'Fight';
        fight.addEventListener('click', () => sendAction({ type: 'avoid_combat_decision', playerId, avoid: false }));
        const avoid = document.createElement('button');
        avoid.type = 'button';
        avoid.className = 'btn-primary';
        avoid.textContent = 'Avoid Combat';
        avoid.addEventListener('click', () => sendAction({ type: 'avoid_combat_decision', playerId, avoid: true }));
        actions.appendChild(fight);
        actions.appendChild(avoid);
        body.appendChild(actions);

        modalRoot.appendChild(createModalShell({
            title: `Avoid combat with ${attacker?.name ?? 'opponent'}?`,
            accentColor: '#1f6e43',
            body
        }));
        return;
    }

    if (prompt.type === 'force_clash' && prompt.holderId === playerId) {
        const passer = getPlayer(state, prompt.passerId);
        const body = document.createElement('div');
        body.className = 'modal-center';
        const copy = document.createElement('p');
        copy.className = 'modal-copy';
        copy.textContent = `Use your one-time Bottom Card to force ${passer?.name ?? 'opponent'} into a clash?`;
        body.appendChild(copy);
        const actions = document.createElement('div');
        actions.className = 'modal-actions';
        const pass = document.createElement('button');
        pass.type = 'button';
        pass.className = 'btn-light';
        pass.textContent = 'Let Pass';
        pass.addEventListener('click', () => sendAction({ type: 'force_clash_decision', playerId, engage: false }));
        const force = document.createElement('button');
        force.type = 'button';
        force.className = 'btn-primary';
        force.textContent = 'Force Clash';
        force.addEventListener('click', () => sendAction({ type: 'force_clash_decision', playerId, engage: true }));
        actions.appendChild(pass);
        actions.appendChild(force);
        body.appendChild(actions);

        modalRoot.appendChild(createModalShell({
            title: `Force combat with ${passer?.name ?? 'opponent'}?`,
            accentColor: '#a32222',
            body
        }));
        return;
    }

    if (prompt.type === 'swap_target' && prompt.playerId === playerId) {
        statusPill.hidden = false;
        statusPill.textContent = 'Click a highlighted player on the board to swap positions.';
        return;
    }

    const waitingName = prompt.type === 'avoid_combat'
        ? getPlayer(state, prompt.defenderId)?.name
        : prompt.type === 'force_clash'
            ? getPlayer(state, prompt.holderId)?.name
            : prompt.type === 'clash_steal'
                ? getPlayer(state, prompt.winnerId)?.name
                : getPlayer(state, prompt.playerId)?.name;

    statusPill.hidden = false;
    statusPill.textContent = `Waiting for ${waitingName ?? 'player'}...`;
}

function renderMockToolbar(): void {
    if (!isMockMode || !state) {
        mockToolbar.hidden = true;
        return;
    }
    mockToolbar.hidden = false;
    mockToolbar.innerHTML = '';

    const head = document.createElement('div');
    head.className = 'mock-toolbar__head';
    head.textContent = 'Mock Controls';
    mockToolbar.appendChild(head);

    const addBtn = (label: string, onClick: () => void, active = false): void => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = `btn-secondary mock-toolbar__btn${active ? ' is-active' : ''}`;
        b.textContent = label;
        b.addEventListener('click', onClick);
        mockToolbar.appendChild(b);
    };

    addBtn(showDebugGraph ? 'Hide Debug Graph' : 'Show Debug Graph', () => {
        showDebugGraph = !showDebugGraph;
        renderBoardOverlays();
        renderMockToolbar();
    }, showDebugGraph);

    const sec1 = document.createElement('div');
    sec1.className = 'mock-toolbar__section';
    sec1.textContent = 'Modals';
    mockToolbar.appendChild(sec1);

    addBtn('Card Swap Picker', () => mutateMockState(draft => {
        const incoming = draft.decks.topDeck[0] ?? {
            uid: 'mock_inc_top',
            defId: TOP_CARD_DEFS[0].defId,
            kind: 'top' as const,
            name: TOP_CARD_DEFS[0].name,
            description: TOP_CARD_DEFS[0].description,
            shopExclusive: false,
            oneTimeUse: false,
            optional: false,
            effect: TOP_CARD_DEFS[0].effect
        };
        const me = draft.players[0];
        draft.pendingPrompt = {
            type: 'card_picker',
            playerId: me.id,
            cardKind: 'top',
            incomingCards: [incoming],
            existingCard: me.topCard ?? me.bottomCard,
            reason: 'Drew a new Top Card'
        };
    }));

    addBtn('Top Card Shop', () => mutateMockState(draft => {
        draft.pendingPrompt = { type: 'shop', playerId: draft.players[0].id, shopKind: 'top', cost: 4 };
    }));

    addBtn('Bottom Card Shop', () => mutateMockState(draft => {
        draft.pendingPrompt = { type: 'shop', playerId: draft.players[0].id, shopKind: 'bottom', cost: 4 };
    }));

    addBtn('Buy Sun Token', () => mutateMockState(draft => {
        draft.pendingPrompt = { type: 'buy_sun', playerId: draft.players[0].id, cost: 5 };
    }));

    addBtn('Steal from Opponent', () => mutateMockState(draft => {
        const loser = draft.players[1];
        draft.sunHolderId = loser.id;
        draft.pendingPrompt = {
            type: 'clash_steal',
            winnerId: draft.players[0].id,
            loserId: loser.id,
            canStealTop: Boolean(loser.topCard),
            canStealBottom: Boolean(loser.bottomCard),
            dreamCount: Math.min(3, Math.max(2, loser.dreamCards.length)),
            canStealSun: true
        };
    }));

    addBtn('Avoid Combat', () => mutateMockState(draft => {
        const def = BOTTOM_CARD_DEFS.find(c => c.defId === 'bot_avoid_combat');
        if (!def) return;
        draft.players[0].topCard = null;
        draft.players[0].bottomCard = {
            uid: 'mock_avoid',
            defId: def.defId,
            kind: 'bottom',
            name: def.name,
            description: def.description,
            shopExclusive: true,
            oneTimeUse: true,
            optional: true,
            effect: def.effect
        };
        draft.pendingPrompt = {
            type: 'avoid_combat',
            defenderId: draft.players[0].id,
            attackerId: draft.players[1].id,
            nodeId: draft.players[0].nodeId
        };
    }));

    addBtn('Force Combat', () => mutateMockState(draft => {
        const def = BOTTOM_CARD_DEFS.find(c => c.defId === 'bot_force_clash');
        if (!def) return;
        draft.players[0].topCard = null;
        draft.players[0].bottomCard = {
            uid: 'mock_force',
            defId: def.defId,
            kind: 'bottom',
            name: def.name,
            description: def.description,
            shopExclusive: true,
            oneTimeUse: true,
            optional: false,
            effect: def.effect
        };
        draft.pendingPrompt = {
            type: 'force_clash',
            holderId: draft.players[0].id,
            passerId: draft.players[1].id,
            nodeId: draft.players[0].nodeId
        };
    }));

    addBtn('Toggle Victory', () => mutateMockState(draft => {
        draft.status = draft.status === 'gameover' ? 'playing' : 'gameover';
        draft.winnerId = draft.players[0].id;
    }));

    const sec2 = document.createElement('div');
    sec2.className = 'mock-toolbar__section';
    sec2.textContent = 'Animations';
    mockToolbar.appendChild(sec2);

    addBtn('3D Dice Roll', () => {
        playDiceRoll();
        diceOverlay.showSingleRoll('Sir_Rowan', Math.floor(Math.random() * 6) + 1);
    });
    addBtn('Clash Dice Duel', () => {
        playClashClang();
        diceOverlay.showClash({
            attackerName: 'Sir_Rowan',
            defenderName: 'Lady_Isolde',
            attackerRolls: [5],
            attackerUsed: 5,
            attackerBonus: 2,
            attackerTotal: 7,
            defenderRolls: [4],
            defenderUsed: 4,
            defenderBonus: 1,
            defenderTotal: 5,
            winnerName: 'Sir_Rowan',
            reason: 'Higher roll wins',
            isRematch: false
        });
    });
    addBtn('Roll-Twice Clash', () => {
        playClashClang();
        diceOverlay.showClash({
            attackerName: 'Sir_Rowan',
            defenderName: 'Lady_Isolde',
            attackerRolls: [2, 6],
            attackerUsed: 6,
            attackerBonus: 2,
            attackerTotal: 8,
            defenderRolls: [4],
            defenderUsed: 4,
            defenderBonus: 1,
            defenderTotal: 5,
            winnerName: 'Sir_Rowan',
            reason: 'Kept higher die',
            isRematch: false
        });
    });
    addBtn('Card Transfer', () => {
        playCardDeal();
        spawnCardFlight(flightLayer, 'dream', 'deck_dream', playerId, playerId);
        pushToast('Sir_Rowan obtained a Dream Card', 'gold');
    });
    addBtn('Piece Hop + Follow', () => animatePieceHopPath(playerId, [58, 62, 57, 51, 50], false));
    addBtn('Kill Explosion', () => {
        explodingTowerSlots.add(1);
        mutateMockState(draft => {
            const target = draft.players[1];
            if (target) target.alive = false;
        });
        playExplosion();
        focusOnNode(15);
        spawnExplosion(15, 1);
        pushToast('Sir_Rowan killed Lady_Isolde', 'crimson');
    });
    addBtn('Stack Toasts', () => {
        pushToast('Sir_Rowan bought the sun token!', 'gold');
        setTimeout(() => pushToast('Sir_Rowan teleported to NW Tower', 'emerald'), 220);
    });
    addBtn(`Switch Phase (${state.phase})`, () => mutateMockState(draft => {
        if (draft.phase === 'A') {
            draft.phase = 'B';
            draft.sunHolderId = draft.players[0].id;
        } else {
            draft.phase = 'A';
            draft.sunHolderId = null;
        }
    }));
}

function renderAll(): void {
    if (!state) {
        loadingEl.hidden = false;
        lobbyEl.hidden = true;
        gameEl.hidden = true;
        document.body.dataset.state = 'loading';
        return;
    }

    loadingEl.hidden = true;
    const inLobby = state.status === 'lobby';
    lobbyEl.hidden = !inLobby;
    gameEl.hidden = inLobby;
    document.body.dataset.state = inLobby ? 'title' : state.status;

    if (inLobby)
        renderLobby();
    else {
        if (!cameraInitialized) {
            cameraInitialized = true;
            requestAnimationFrame(() => fitBoard(false));
        }
        renderDecks();
        renderOpponents();
        renderBoardOverlays();
        renderPieces();
        renderHud();
        renderLogAndChat();
        renderMockToolbar();
        if (activeHoverAnchor && !activeHoverAnchor.isConnected)
            setHoverCard(null);
    }

    renderModals();
}

function bindStaticListeners(): void {
    rulesBtn.addEventListener('click', () => {
        showRules = !showRules;
        renderModals();
    });

    muteBtn.addEventListener('click', () => {
        const next = !isSoundMuted();
        setSoundMuted(next);
        muteBtn.textContent = next ? 'Sound Off' : 'Sound On';
        muteBtn.setAttribute('aria-label', next ? 'Unmute audio' : 'Mute audio');
    });

    byId('error-banner-close').addEventListener('click', () => setError(null));

    addBotBtn.addEventListener('click', () => sendAction({ type: 'add_bot', playerId }));

    nameForm.addEventListener('submit', ev => {
        ev.preventDefault();
        const cleaned = usernameInput.value.trim().replace(/[^A-Za-z0-9_]/g, '').slice(0, 16);
        if (cleaned)
            if (isMockMode) {
                localStorage.setItem('username', cleaned);
                mutateMockState(draft => {
                    const p = getPlayer(draft, playerId);
                    if (p) p.name = cleaned;
                });
            } else {
                localStorage.setItem('username', cleaned);
                connection?.send({ type: 'USERNAME', username: cleaned });
            }
    });

    inviteInput.addEventListener('click', () => inviteInput.select());
    copyLinkBtn.addEventListener('click', () => {
        void copyInviteLink(inviteBar, inviteInput.value);
        copyLinkBtn.textContent = 'Copied';
        setTimeout(() => {
            copyLinkBtn.textContent = 'Copy Link';
        }, 1600);
    });

    startGameBtn.addEventListener('click', () => sendAction({ type: 'start_game', playerId }));

    window.addEventListener('keydown', ev => {
        if (ev.key === 'Enter' && state?.status === 'lobby' && !startGameBtn.disabled && document.activeElement?.tagName !== 'INPUT')
            sendAction({ type: 'start_game', playerId });
        else if (ev.key === 'Escape')
            if (showRules) {
                showRules = false;
                setHoverCard(null);
                renderModals();
            } else if (state?.status === 'playing' && state.pendingPrompt?.type === 'shop' && state.pendingPrompt.playerId === playerId) {
                setHoverCard(null);
                sendAction({ type: 'shop_decision', playerId, cardUid: null });
            }
    });
    window.addEventListener('blur', () => setHoverCard(null));

    viewportEl.addEventListener('wheel', ev => {
        ev.preventDefault();
        const rect = viewportEl.getBoundingClientRect();
        const pointerX = ev.clientX - rect.left;
        const pointerY = ev.clientY - rect.top;
        const factor = ev.deltaY < 0 ? 1.14 : 0.88;
        const nextZoom = Math.max(CONFIG.BOARD.MIN_ZOOM, Math.min(CONFIG.BOARD.MAX_ZOOM, camera.zoom * factor));
        const wx = (pointerX - camera.x) / camera.zoom;
        const wy = (pointerY - camera.y) / camera.zoom;
        camera.zoom = nextZoom;
        camera.x = pointerX - wx * nextZoom;
        camera.y = pointerY - wy * nextZoom;
        applyCameraTransform('wheel');
    }, { passive: false });

    viewportEl.addEventListener('mousedown', ev => {
        if (ev.button !== 0) return;
        if ((ev.target as HTMLElement).closest('button')) return;
        dragging = true;
        viewportEl.classList.add('is-dragging');
        dragStart = { x: ev.clientX, y: ev.clientY, camX: camera.x, camY: camera.y };
    });

    window.addEventListener('mousemove', ev => {
        if (!dragging) return;
        camera.x = dragStart.camX + (ev.clientX - dragStart.x);
        camera.y = dragStart.camY + (ev.clientY - dragStart.y);
        applyCameraTransform('none');
    });

    const stopDrag = () => {
        dragging = false;
        viewportEl.classList.remove('is-dragging');
    };
    window.addEventListener('mouseup', stopDrag);
    viewportEl.addEventListener('mouseleave', stopDrag);

    byId('cam-zoom-in').addEventListener('click', () => zoomStep(1.22));
    byId('cam-zoom-out').addEventListener('click', () => zoomStep(0.82));
    byId('cam-fit').addEventListener('click', () => fitBoard(true));
    byId('cam-me').addEventListener('click', () => {
        if (!state) return;
        const me = getPlayer(state, playerId);
        if (me?.alive) focusOnNode(me.nodeId, 0.78);
    });

    window.addEventListener('resize', () => {
        if (state && state.status !== 'lobby') fitBoard(true);
    });

    logChatToggle.addEventListener('click', () => {
        logOpen = !logOpen;
        renderLogAndChat();
    });

    tabLogBtn.addEventListener('click', () => {
        logTab = 'log';
        renderLogAndChat();
    });

    tabChatBtn.addEventListener('click', () => {
        logTab = 'chat';
        renderLogAndChat();
    });

    chatForm.addEventListener('submit', ev => {
        ev.preventDefault();
        const text = chatInput.value.trim();
        if (!text) return;
        if (isMockMode) {
            const me = state ? getPlayer(state, playerId) : undefined;
            chatMessages.push({ id: chatSeq++, senderName: me?.name ?? 'You', isSelf: true, text });
            renderLogAndChat();
        } else
            connection?.send({ type: 'CHAT', message: text });
        chatInput.value = '';
    });

    startTimerLoop();
}

function boot(): void {
    buildDebugGraph();
    buildSpots();
    bindStaticListeners();

    if (isMockMode) {
        const mockState = createMockGameState();
        playerId = mockState.players[0].id;
        applyIncomingState(mockState, Date.now());
        return;
    }

    if (autoStartRequested && window.location.search.includes('autostart'))
        history.replaceState(null, '', window.location.pathname);

    connection = connectToGame({
        gameType: 'dreambreakers',
        pingIntervalInMilliseconds: 15000,
        disconnectBanner,
        onOpen: () => {
            disconnectBanner.hidden = true;
        },
        onMessage: message => {
            if (message.type === 'UUID') {
                inviteInput.value = window.location.href;
                return;
            }
            if (message.type === 'SYNC' && message.state) {
                if (typeof message.playerId === 'string') playerId = message.playerId;
                const serverTime = typeof message.serverTime === 'number' ? message.serverTime : Date.now();
                applyIncomingState(message.state as GameState, serverTime);
                return;
            }
            if (message.type === 'CHAT' && typeof message.message === 'string') {
                const senderName = typeof message.username === 'string' ? message.username : 'Player';
                const me = state ? getPlayer(state, playerId) : undefined;
                chatMessages.push({
                    id: chatSeq++,
                    senderName,
                    isSelf: Boolean(me && me.name === senderName),
                    text: message.message
                });
                renderLogAndChat();
                return;
            }
            if (message.type === 'ERROR' && typeof message.error === 'string')
                setError(message.error);
        }
    });
}

boot();
