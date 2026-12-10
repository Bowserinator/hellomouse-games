/** Authoritative simulation engine, intel filtering, and bot logic for The Dark Forest. */

import {
    BROADCAST_MEDIUMS,
    BUILDING_MAP,
    CONFIG,
    getPlayerColor,
    getWorldHeight,
    getWorldWidth,
    LOYALTY_MAP,
    MEDIUM_MAP,
    PLAYER_COLORS,
    SHIP_MAP,
    TECH_MAP,
    TECH_TREE,
    TRAIT_MAP
} from './config.js';
import { generateGalaxy, pickStartingStars } from './galaxy.js';
import type {
    BroadcastPacket,
    BuildingInstance,
    FullGameState,
    GameAction,
    PlayerState,
    PlayerViewState,
    ReceivedBroadcastView,
    ShipInstance,
    StarSystem,
    StrategyPlan,
    VisibleBuilding,
    VisibleShip,
    VisibleStar
} from './types.js';

export interface ActionResult {
    ok: boolean;
    error?: string;
}

const UNKNOWN_COLOR = '#b4b4b4';
const UNKNOWN_LABEL = 'UNKNOWN';
const OVERKILL_MIN_RECLAIM = 0.2;
const RECLAIM_RESEARCH_PER_TIER = 4;
const WORMHOLE_TRIGGER_RADIUS = 38;
const COLONIZE_RADIUS = 64;
const RECLAIM_RADIUS = 56;
const MAX_EVENT_LOG = 80;
const BASE_STATION_VISION = 180;

function nextId(state: FullGameState, prefix: string): string {
    const id = `${prefix}_${state.nextEntityId}`;
    state.nextEntityId++;
    return id;
}

function logEvent(state: FullGameState, text: string, targetPlayerId?: string): void {
    state.eventLog.push({ id: state.nextEntityId++, turn: state.turn, text, targetPlayerId });
    if (state.eventLog.length > MAX_EVENT_LOG) state.eventLog.shift();
}

export function getPlayer(state: FullGameState, id: string): PlayerState | undefined {
    return state.players.find(p => p.id === id);
}

export function getStar(state: FullGameState, id: string): StarSystem | undefined {
    return state.stars.find(s => s.id === id);
}

export function getMaxBroadcastChars(player: PlayerState): number {
    let best: number = CONFIG.ECONOMY.BASE_CHAT_MAX_CHARS;
    for (const m of BROADCAST_MEDIUMS) {
        if (!m.reqTech || player.completedTechs.includes(m.reqTech)) {
            best = Math.max(best, CONFIG.ECONOMY.BASE_CHAT_MAX_CHARS + m.maxCharsBonus);
        }
    }
    if (player.completedTechs.includes('ftl_quantum_comms')) best = Math.max(best, 260);
    return best;
}

export function getEffectiveTechCost(state: FullGameState, player: PlayerState, techId: string): number {
    const def = TECH_MAP[techId];
    if (!def) return 999;
    const stations = state.buildings.filter(b => b.ownerId === player.id && b.completed && b.defId === 'research_station').length;
    const stationFactor = player.completedTechs.includes('research_stations') ? 0.12 : 0.08;
    let discount = Math.min(0.45, stations * stationFactor);
    const ownedStars = state.stars.filter(s => s.ownerId === player.id && !s.destroyed);
    for (const s of ownedStars) {
        if (s.researchBonus > 0) {
            const mult = s.planetType === 'black_hole' && player.completedTechs.includes('bh_accelerator') ? 2 : 1;
            discount += s.researchBonus * mult;
        }
    }
    if (player.discountedTechs[techId]) discount += player.discountedTechs[techId];
    return Math.max(4, Math.round(def.apCost * Math.max(0.35, 1 - Math.min(0.65, discount))));
}

export function getEffectiveBuildingCost(player: PlayerState, defId: string): number {
    const def = BUILDING_MAP[defId];
    if (!def) return 999;
    let mult = TRAIT_MAP[player.traitId].buildCostMult;
    if (player.completedTechs.includes('advanced_fab')) mult *= 0.85;
    return Math.max(3, Math.round(def.apCost * mult));
}

export function computeTurnAp(state: FullGameState, player: PlayerState): number {
    const trait = TRAIT_MAP[player.traitId];
    const colonies = state.stars.filter(s => s.ownerId === player.id && !s.destroyed);
    let base = CONFIG.ECONOMY.BASE_AP_PER_TURN + colonies.length * CONFIG.ECONOMY.AP_PER_COLONY;
    for (const b of state.buildings) {
        if (b.ownerId === player.id && b.completed) {
            const def = BUILDING_MAP[b.defId];
            if (def?.apBonus) base += def.apBonus;
        }
    }
    base *= trait.apMult;
    if (trait.explosionCycle > 0 && state.turn > 0 && state.turn % trait.explosionCycle === 0) {
        base *= 1 + trait.explosionBonusMult;
    }
    if (player.loyalty === 'honor') base *= LOYALTY_MAP.honor.incomeMult;
    if (player.coreworldDestroyed && state.settings.coreworldMode === 'debuff') {
        base *= CONFIG.ECONOMY.COREWORLD_DEBUFF_MULT;
    }
    return Math.max(4, Math.round(base) + player.pendingApBonus);
}

export function createInitialGameState(uuid: string, seed = Math.floor(Math.random() * 0x7fffffff)): FullGameState {
    return {
        uuid,
        seed,
        status: 'lobby',
        phase: 'turn',
        turn: 0,
        phaseEndsAt: 0,
        simTime: 0,
        winnerId: null,
        settings: {
            coreworldMode: 'self_destruct',
            turnDurationSec: CONFIG.TIMING.DEFAULT_TURN_SEC,
            realtimeDurationSec: CONFIG.TIMING.DEFAULT_REALTIME_SEC,
            mapSize: CONFIG.GALAXY.DEFAULT_MAP_SIZE,
            travelSpeedMult: 1,
            sparsityMult: 1
        },
        players: [],
        stars: [],
        terrain: [],
        wormholes: [],
        buildings: [],
        ships: [],
        wrecks: [],
        projectiles: [],
        vfx: [],
        broadcasts: [],
        waves: [],
        eventLog: [],
        nextEntityId: 1
    };
}

function findUnusedColor(state: FullGameState): number {
    const used = new Set(state.players.map(p => p.colorId));
    for (const c of PLAYER_COLORS) {
        if (!used.has(c.id)) return c.id;
    }
    return state.players.length % PLAYER_COLORS.length;
}

export function addPlayerToLobby(state: FullGameState, id: string, name: string, isBot: boolean): ActionResult {
    if (state.status !== 'lobby') return { ok: false, error: 'Match already in progress' };
    if (state.players.length >= CONFIG.MAX_PLAYERS) return { ok: false, error: 'Lobby is full' };
    if (state.players.some(p => p.id === id)) return { ok: true };

    const isHost = !isBot && !state.players.some(p => !p.isBot && p.isHost);
    const player: PlayerState = {
        id,
        name: name || `Cmdr_${state.players.length + 1}`,
        colorId: findUnusedColor(state),
        traitId: 'baseline',
        loyalty: 'none',
        loyaltyProgress: {},
        ready: isBot || isHost,
        turnReady: false,
        isHost,
        isBot,
        connected: true,
        disconnectedAt: null,
        alive: true,
        coreworldStarId: null,
        coreworldDestroyed: false,
        relocation: null,
        ap: 0,
        apMax: 0,
        pendingApBonus: 0,
        mass: CONFIG.ECONOMY.STARTING_MASS,
        energy: CONFIG.ECONOMY.STARTING_ENERGY,
        techProgress: {},
        completedTechs: [],
        falsifiedTechs: {},
        discountedTechs: {},
        keyExchangedWith: [],
        pendingKeyRequestsFrom: [],
        iffSharedWith: [],
        strategies: [],
        receivedOffers: [],
        knownStarIds: [],
        stats: { shipsBuilt: 0, shipsLost: 0, starsDestroyed: 0 }
    };
    state.players.push(player);
    return { ok: true };
}

export function setPlayerConnection(state: FullGameState, playerId: string, connected: boolean): void {
    const player = getPlayer(state, playerId);
    if (!player) return;
    player.connected = connected;
    player.disconnectedAt = connected ? null : Date.now();
    if (!connected && state.status === 'lobby') {
        state.players = state.players.filter(p => p.id !== playerId);
        if (player.isHost) {
            const nextHost = state.players.find(p => !p.isBot && p.connected);
            if (nextHost) {
                nextHost.isHost = true;
                nextHost.ready = true;
            }
        }
    }
}

function spawnShip(state: FullGameState, ownerId: string, defId: string, x: number, y: number, z = 0): ShipInstance {
    const def = SHIP_MAP[defId] ?? SHIP_MAP.corvette;
    const owner = getPlayer(state, ownerId);
    const hullMult = owner?.completedTechs.includes('strong_interaction') ? 1.4 : 1;
    const ship: ShipInstance = {
        id: nextId(state, 'ship'),
        defId: def.id,
        ownerId,
        x,
        y,
        z,
        vx: 0,
        vy: 0,
        angle: 0,
        hp: Math.round(def.hp * hullMult),
        maxHp: Math.round(def.hp * hullMult),
        shield: Math.round(def.shield * hullMult),
        maxShield: Math.round(def.shield * hullMult),
        iffOn: true,
        order: { type: 'idle', x, y },
        orderQueue: [],
        attackCooldown: 0,
        techTier: owner ? Math.min(4, Math.floor(owner.completedTechs.length / 3) + 1) : 1,
        cameraDeployed: false
    };
    state.ships.push(ship);
    if (owner) owner.stats.shipsBuilt++;
    return ship;
}

function spawnCompletedBuilding(state: FullGameState, ownerId: string, star: StarSystem, defId: string, offsetX: number, offsetY: number): BuildingInstance {
    const def = BUILDING_MAP[defId];
    const b: BuildingInstance = {
        id: nextId(state, 'bld'),
        defId,
        ownerId,
        starId: star.id,
        x: star.x + offsetX,
        y: star.y + offsetY,
        hp: def.hp,
        maxHp: def.hp,
        apProgress: def.apCost,
        apRequired: def.apCost,
        completed: true,
        iffOn: true,
        rallyX: star.x + offsetX + 26,
        rallyY: star.y + offsetY + 26,
        prodQueue: [],
        attackCooldown: 0,
        superweaponFired: false
    };
    state.buildings.push(b);
    return b;
}

function startMatch(state: FullGameState, now: number): ActionResult {
    if (state.status !== 'lobby') return { ok: false, error: 'Already started' };
    if (state.players.length < CONFIG.MIN_PLAYERS_TO_START) {
        return { ok: false, error: `Need at least ${CONFIG.MIN_PLAYERS_TO_START} civilizations (add a bot or invite a player)` };
    }
    const unready = state.players.some(p => !p.isHost && !p.isBot && !p.ready);
    if (unready) return { ok: false, error: 'All players must be ready' };

    state.seed = (Date.now() ^ Math.floor(Math.random() * 0x7fffffff)) >>> 0;
    const galaxy = generateGalaxy(state.seed, state.settings.mapSize, state.settings.sparsityMult);
    state.stars = galaxy.stars;
    state.terrain = galaxy.terrain;
    state.wormholes = galaxy.wormholes;
    state.buildings = [];
    state.ships = [];
    state.wrecks = [];
    state.projectiles = [];
    state.vfx = [];
    state.broadcasts = [];
    state.waves = [];
    state.eventLog = [];
    state.winnerId = null;
    state.status = 'playing';
    state.turn = 1;
    state.phase = 'turn';
    state.simTime = 0;
    state.phaseEndsAt = now + state.settings.turnDurationSec * 1000;

    const starts = pickStartingStars(state.stars, state.players.length, state.settings.mapSize);
    state.players.forEach((player, idx) => {
        const home = starts[idx];
        player.alive = true;
        player.turnReady = player.isBot;
        player.coreworldStarId = home?.id ?? null;
        player.coreworldDestroyed = false;
        player.relocation = null;
        player.mass = CONFIG.ECONOMY.STARTING_MASS;
        player.energy = CONFIG.ECONOMY.STARTING_ENERGY;
        player.techProgress = {};
        player.completedTechs = [];
        player.falsifiedTechs = {};
        player.discountedTechs = {};
        player.loyalty = 'none';
        player.loyaltyProgress = {};
        player.keyExchangedWith = [];
        player.pendingKeyRequestsFrom = [];
        player.iffSharedWith = [];
        player.strategies = [];
        player.receivedOffers = [];
        player.knownStarIds = [];
        player.pendingApBonus = 0;

        if (home) {
            home.ownerId = player.id;
            home.isCoreworld = true;
            home.colonyMaxHp = CONFIG.COMBAT.COLONY_BASE_HP * CONFIG.COMBAT.COREWORLD_HP_MULT;
            home.colonyHp = home.colonyMaxHp;
            home.defenseCooldown = 0;
            player.knownStarIds.push(home.id);
            spawnCompletedBuilding(state, player.id, home, 'shipyard', 38, 16);
            spawnCompletedBuilding(state, player.id, home, 'telescope', -36, -18);
            spawnCompletedBuilding(state, player.id, home, 'antimatter_factory', 14, -36);
            spawnShip(state, player.id, 'scout', home.x + 56, home.y - 12, home.z);
            spawnShip(state, player.id, 'corvette', home.x + 54, home.y + 28, home.z);
            spawnShip(state, player.id, 'colony_ship', home.x - 46, home.y + 32, home.z);
        }

        const ap = computeTurnAp(state, player);
        player.ap = ap;
        player.apMax = ap;
    });

    logEvent(state, 'Turn 1 initiated. Expand silently or strike first.');
    runBotsTurnPhase(state);
    return { ok: true };
}

export function advancePhase(state: FullGameState, now: number): void {
    if (state.status !== 'playing') return;

    if (state.phase === 'turn') {
        state.phase = 'realtime';
        state.phaseEndsAt = now + state.settings.realtimeDurationSec * 1000;
        for (const p of state.players) {
            p.ap = 0;
            p.turnReady = false;
        }
        logEvent(state, `Turn ${state.turn} real-time execution started.`);
        runBotsRealtimePhase(state);
        return;
    }

    state.turn++;
    state.phase = 'turn';
    state.phaseEndsAt = now + state.settings.turnDurationSec * 1000;

    for (const p of state.players) {
        if (!p.alive) continue;
        p.turnReady = p.isBot;

        if (p.relocation && p.relocation.apProgress >= p.relocation.apRequired) {
            p.relocation.turnsRemaining--;
            if (p.relocation.turnsRemaining <= 0) {
                const oldCore = p.coreworldStarId ? getStar(state, p.coreworldStarId) : undefined;
                const newCore = getStar(state, p.relocation.targetStarId);
                if (oldCore) {
                    oldCore.isCoreworld = false;
                    oldCore.colonyMaxHp = CONFIG.COMBAT.COLONY_BASE_HP;
                    oldCore.colonyHp = Math.min(oldCore.colonyHp, oldCore.colonyMaxHp);
                }
                if (newCore && newCore.ownerId === p.id && !newCore.destroyed) {
                    newCore.isCoreworld = true;
                    newCore.colonyMaxHp = CONFIG.COMBAT.COLONY_BASE_HP * CONFIG.COMBAT.COREWORLD_HP_MULT;
                    newCore.colonyHp = newCore.colonyMaxHp;
                    newCore.defenseCooldown = 0;
                    p.coreworldStarId = newCore.id;
                    p.coreworldDestroyed = false;
                    logEvent(state, `Coreworld relocated to ${newCore.coord}.`, p.id);
                }
                p.relocation = null;
            }
        }

        if (p.loyalty === 'honor') {
            const distant = state.stars.filter(s => s.ownerId === p.id && !s.isCoreworld && !s.destroyed);
            for (const s of distant) {
                const guard = state.ships.some(u => u.ownerId === p.id && Math.hypot(u.x - s.x, u.y - s.y) < 120);
                if (!guard && Math.random() < LOYALTY_MAP.honor.rebellionChance) {
                    s.ownerId = null;
                    s.colonyHp = 0;
                    logEvent(state, `Colony ${s.coord} declared independence.`, p.id);
                }
            }
        }

        const ap = computeTurnAp(state, p);
        p.ap = ap;
        p.apMax = ap;
        p.pendingApBonus = 0;
    }

    logEvent(state, `Turn ${state.turn} planning phase.`);
    runBotsTurnPhase(state);
}

function isPointBlockedByTerrain(state: FullGameState, x1: number, y1: number, x2: number, y2: number): boolean {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const lenSq = dx * dx + dy * dy;
    if (lenSq < 1) return false;
    for (const t of state.terrain) {
        if (t.kind !== 'dust' && t.kind !== 'nebula') continue;
        const proj = Math.max(0, Math.min(1, ((t.x - x1) * dx + (t.y - y1) * dy) / lenSq));
        const cx = x1 + proj * dx;
        const cy = y1 + proj * dy;
        if (Math.hypot(cx - t.x, cy - t.y) < t.radius * 0.9) return true;
    }
    return false;
}

function executeStrategyPlan(state: FullGameState, player: PlayerState, plan: StrategyPlan): void {
    if (plan.executed) return;
    plan.executed = true;
    for (const step of plan.steps) {
        const target = getStar(state, step.targetStarId);
        if (!target) continue;
        if (step.kind === 'launch_superweapon') {
            const silo = state.buildings.find(b => b.id === step.sourceId && b.ownerId === player.id && b.completed && !b.superweaponFired);
            if (silo) launchSuperweaponInternal(state, player, silo, target);
        } else {
            const ship = state.ships.find(u => u.id === step.sourceId && u.ownerId === player.id);
            if (ship) {
                ship.order = { type: 'attack_star', x: target.x, y: target.y, targetId: target.id };
                ship.orderQueue = [];
            }
        }
    }
    logEvent(state, `Strategy executed: ${plan.name}`, player.id);
}

function handleCoreworldDestroyed(state: FullGameState, victim: PlayerState): void {
    victim.coreworldDestroyed = true;
    for (const plan of victim.strategies) {
        if (plan.deadHand && !plan.executed) {
            executeStrategyPlan(state, victim, plan);
        }
    }

    if (state.settings.coreworldMode === 'self_destruct') {
        victim.alive = false;
        for (const s of state.stars) {
            if (s.ownerId === victim.id) {
                s.ownerId = null;
                s.isCoreworld = false;
                s.colonyHp = 0;
            }
        }
        state.buildings = state.buildings.filter(b => b.ownerId !== victim.id);
        state.ships = state.ships.filter(u => u.ownerId !== victim.id);
        logEvent(state, `A civilization's Coreworld was annihilated. Signal terminated.`);
        checkVictory(state);
    } else {
        logEvent(state, `Coreworld lost! Resource output halved until relocated.`, victim.id);
    }
}

function checkVictory(state: FullGameState): void {
    if (state.status !== 'playing') return;
    const alive = state.players.filter(p => p.alive);
    if (alive.length <= 1) {
        state.status = 'ended';
        state.winnerId = alive[0]?.id ?? null;
        logEvent(state, alive[0] ? `${alive[0].name} is the last civilization standing.` : 'Mutual annihilation.');
    }
}

function launchSuperweaponInternal(state: FullGameState, player: PlayerState, silo: BuildingInstance, target: StarSystem): ActionResult {
    const def = BUILDING_MAP[silo.defId];
    if (!def?.isSuperweapon || !def.superweaponType) return { ok: false, error: 'Not a superweapon silo' };
    if (!silo.completed) return { ok: false, error: 'Superweapon still under construction' };
    if (silo.superweaponFired) return { ok: false, error: 'Already launched' };
    const energyNeed = 45;
    if (player.energy < energyNeed) return { ok: false, error: `Requires ${energyNeed} Energy` };

    player.energy -= energyNeed;
    silo.superweaponFired = true;
    const kind = def.superweaponType;
    state.projectiles.push({
        id: nextId(state, 'sw'),
        kind,
        ownerId: player.id,
        x: silo.x,
        y: silo.y,
        startX: silo.x,
        startY: silo.y,
        targetX: target.x,
        targetY: target.y,
        targetStarId: target.id,
        speed: CONFIG.COMBAT.SUPERWEAPON_SPEED[kind],
        interceptable: kind !== 'warp_cannon' && kind !== 'dual_vector_foil',
        hp: kind === 'photoid' ? 120 : 180,
        detonated: false
    });
    logEvent(state, `Launched ${def.shortName} toward ${target.coord}.`, player.id);
    return { ok: true };
}

export function applyGameAction(state: FullGameState, action: GameAction, now = Date.now()): ActionResult {
    const player = getPlayer(state, action.playerId);
    if (!player) return { ok: false, error: 'Unknown player' };

    switch (action.type) {
        case 'set_color': {
            if (state.status !== 'lobby') return { ok: false, error: 'Cannot change color in match' };
            if (!PLAYER_COLORS.some(c => c.id === action.colorId)) return { ok: false, error: 'Invalid color' };
            if (state.players.some(p => p.id !== player.id && p.colorId === action.colorId)) {
                return { ok: false, error: 'Color already taken' };
            }
            player.colorId = action.colorId;
            return { ok: true };
        }
        case 'set_trait': {
            if (state.status !== 'lobby') return { ok: false, error: 'Cannot change trait in match' };
            if (!TRAIT_MAP[action.traitId]) return { ok: false, error: 'Invalid trait' };
            if (action.targetPlayerId && action.targetPlayerId !== player.id) {
                if (!player.isHost) return { ok: false, error: 'Host only' };
                const target = getPlayer(state, action.targetPlayerId);
                if (!target || !target.isBot) return { ok: false, error: 'Can only adjust AI bot species' };
                target.traitId = action.traitId;
                return { ok: true };
            }
            player.traitId = action.traitId;
            return { ok: true };
        }
        case 'update_settings': {
            if (state.status !== 'lobby' || !player.isHost) return { ok: false, error: 'Host only' };
            if (action.settings.coreworldMode) state.settings.coreworldMode = action.settings.coreworldMode;
            if (typeof action.settings.turnDurationSec === 'number' && Number.isFinite(action.settings.turnDurationSec)) {
                state.settings.turnDurationSec = Math.max(15, Math.min(600, Math.round(action.settings.turnDurationSec)));
            }
            if (typeof action.settings.realtimeDurationSec === 'number' && Number.isFinite(action.settings.realtimeDurationSec)) {
                state.settings.realtimeDurationSec = Math.max(15, Math.min(300, Math.round(action.settings.realtimeDurationSec)));
            }
            if (typeof action.settings.mapSize === 'number' && Number.isFinite(action.settings.mapSize)) {
                state.settings.mapSize = Math.max(CONFIG.GALAXY.MIN_MAP_SIZE, Math.min(CONFIG.GALAXY.MAX_MAP_SIZE, Math.round(action.settings.mapSize)));
            }
            if (typeof action.settings.travelSpeedMult === 'number' && Number.isFinite(action.settings.travelSpeedMult)) {
                state.settings.travelSpeedMult = Math.round(Math.max(0.25, Math.min(4, action.settings.travelSpeedMult)) * 100) / 100;
            }
            if (typeof action.settings.sparsityMult === 'number' && Number.isFinite(action.settings.sparsityMult)) {
                state.settings.sparsityMult = Math.round(Math.max(0.25, Math.min(4, action.settings.sparsityMult)) * 100) / 100;
            }
            return { ok: true };
        }
        case 'add_bot': {
            if (state.status !== 'lobby' || !player.isHost) return { ok: false, error: 'Host only' };
            if (state.players.length >= CONFIG.MAX_PLAYERS) return { ok: false, error: 'Lobby full' };
            const usedNames = new Set(state.players.map(p => p.name));
            const botName = CONFIG.BOT_NAMES.find(n => !usedNames.has(n)) ?? `Bot_${state.players.length + 1}`;
            const botId = nextId(state, 'bot');
            const res = addPlayerToLobby(state, botId, botName, true);
            const bot = getPlayer(state, botId);
            if (bot) {
                const traits = Object.keys(TRAIT_MAP) as Array<PlayerState['traitId']>;
                bot.traitId = traits[state.players.length % traits.length];
            }
            return res;
        }
        case 'remove_bot': {
            if (state.status !== 'lobby' || !player.isHost) return { ok: false, error: 'Host only' };
            const bot = getPlayer(state, action.botId);
            if (!bot || !bot.isBot) return { ok: false, error: 'Not a bot' };
            state.players = state.players.filter(p => p.id !== action.botId);
            return { ok: true };
        }
        case 'start_game': {
            if (!player.isHost) return { ok: false, error: 'Host only' };
            return startMatch(state, now);
        }
        case 'restart_lobby': {
            if (!player.isHost) return { ok: false, error: 'Host only' };
            state.status = 'lobby';
            state.winnerId = null;
            for (const p of state.players) {
                p.ready = p.isHost || p.isBot;
                p.alive = true;
            }
            return { ok: true };
        }
        case 'end_turn_ready': {
            if (state.status !== 'playing' || state.phase !== 'turn' || !player.alive) {
                return { ok: false, error: 'Not in turn phase' };
            }
            player.turnReady = !player.turnReady;
            const humansAlive = state.players.filter(p => p.alive && !p.isBot && p.connected);
            if (humansAlive.length > 0 && humansAlive.every(p => p.turnReady)) {
                advancePhase(state, now);
            }
            return { ok: true };
        }
        case 'spend_ap_research': {
            if (state.status !== 'playing' || state.phase !== 'turn' || !player.alive) {
                return { ok: false, error: 'Research requires Turn Phase' };
            }
            const def = TECH_MAP[action.techId];
            if (!def) return { ok: false, error: 'Invalid tech' };
            if (player.completedTechs.includes(def.id)) return { ok: false, error: 'Already researched' };
            if (!def.prereqs.every(req => player.completedTechs.includes(req))) {
                return { ok: false, error: 'Missing prerequisites' };
            }
            const total = getEffectiveTechCost(state, player, def.id);
            const cur = player.techProgress[def.id] ?? 0;
            const spend = Math.max(1, Math.min(Math.floor(action.amount), player.ap, total - cur));
            if (spend <= 0) return { ok: false, error: 'No AP available' };

            player.ap -= spend;
            player.techProgress[def.id] = cur + spend;
            if (player.techProgress[def.id] >= total) {
                if (player.falsifiedTechs[def.id]) {
                    delete player.falsifiedTechs[def.id];
                    delete player.discountedTechs[def.id];
                    player.techProgress[def.id] = 0;
                    logEvent(state, `ALERT: Shared data for ${def.name} was falsified! Progress reset.`, player.id);
                } else {
                    player.completedTechs.push(def.id);
                    logEvent(state, `Research completed: ${def.name}.`, player.id);
                }
            }
            return { ok: true };
        }
        case 'spend_ap_loyalty': {
            if (state.status !== 'playing' || state.phase !== 'turn' || !player.alive) {
                return { ok: false, error: 'Turn Phase only' };
            }
            const def = LOYALTY_MAP[action.doctrineId];
            if (!def) return { ok: false, error: 'Invalid doctrine' };
            if (player.loyalty !== 'none') return { ok: false, error: 'Doctrine already adopted' };
            const cur = player.loyaltyProgress[def.id] ?? 0;
            const spend = Math.max(1, Math.min(Math.floor(action.amount), player.ap, def.apCost - cur));
            if (spend <= 0) return { ok: false, error: 'No AP available' };
            player.ap -= spend;
            player.loyaltyProgress[def.id] = cur + spend;
            if (player.loyaltyProgress[def.id] >= def.apCost) {
                player.loyalty = def.id;
                logEvent(state, `Loyalty doctrine enacted: ${def.name}.`, player.id);
            }
            return { ok: true };
        }
        case 'place_building': {
            if (state.status !== 'playing' || state.phase !== 'turn' || !player.alive) {
                return { ok: false, error: 'Buildings are placed during Turn Phase' };
            }
            const def = BUILDING_MAP[action.defId];
            const star = getStar(state, action.starId);
            if (!def || !star) return { ok: false, error: 'Invalid building or star' };
            if (star.ownerId !== player.id || star.destroyed) return { ok: false, error: 'Must own star system' };
            if (def.reqTech && !player.completedTechs.includes(def.reqTech)) {
                return { ok: false, error: `Requires ${TECH_MAP[def.reqTech]?.name ?? def.reqTech}` };
            }
            const cost = getEffectiveBuildingCost(player, def.id);
            if (player.ap < 1) return { ok: false, error: 'Need at least 1 AP to begin construction' };

            const dx = action.x - star.x;
            const dy = action.y - star.y;
            const dist = Math.hypot(dx, dy);
            const clampDist = Math.max(26, Math.min(68, dist || 40));
            const angle = dist > 0.1 ? Math.atan2(dy, dx) : Math.random() * Math.PI * 2;
            const bx = Math.round(star.x + Math.cos(angle) * clampDist);
            const by = Math.round(star.y + Math.sin(angle) * clampDist);

            const initialAp = Math.min(player.ap, cost);
            player.ap -= initialAp;
            const completed = initialAp >= cost;
            const bld: BuildingInstance = {
                id: nextId(state, 'bld'),
                defId: def.id,
                ownerId: player.id,
                starId: star.id,
                x: bx,
                y: by,
                hp: Math.max(25, Math.round(def.hp * (initialAp / cost))),
                maxHp: def.hp,
                apProgress: initialAp,
                apRequired: cost,
                completed,
                iffOn: true,
                rallyX: bx + 28,
                rallyY: by + 24,
                prodQueue: [],
                attackCooldown: 0,
                superweaponFired: false
            };
            state.buildings.push(bld);
            logEvent(state, `${completed ? 'Completed' : 'Placed'} ${def.name} at ${star.coord}.`, player.id);
            return { ok: true };
        }
        case 'spend_ap_building': {
            if (state.status !== 'playing' || state.phase !== 'turn' || !player.alive) {
                return { ok: false, error: 'Turn Phase only' };
            }
            const bld = state.buildings.find(b => b.id === action.buildingId && b.ownerId === player.id);
            if (!bld || bld.completed) return { ok: false, error: 'Building already complete' };
            const spend = Math.max(1, Math.min(Math.floor(action.amount), player.ap, bld.apRequired - bld.apProgress));
            if (spend <= 0) return { ok: false, error: 'No AP available' };
            player.ap -= spend;
            bld.apProgress += spend;
            bld.hp = Math.min(bld.maxHp, Math.max(bld.hp, Math.round(bld.maxHp * (bld.apProgress / bld.apRequired))));
            if (bld.apProgress >= bld.apRequired) {
                bld.completed = true;
                bld.hp = bld.maxHp;
                logEvent(state, `Completed ${BUILDING_MAP[bld.defId]?.name ?? bld.defId}.`, player.id);
            }
            return { ok: true };
        }
        case 'queue_ship': {
            if (state.status !== 'playing' || !player.alive) return { ok: false, error: 'Cannot build now' };
            const bld = state.buildings.find(b => b.id === action.buildingId && b.ownerId === player.id && b.completed);
            const shipDef = SHIP_MAP[action.shipDefId];
            if (!bld || !shipDef) return { ok: false, error: 'Invalid shipyard or hull' };
            if (!BUILDING_MAP[bld.defId]?.canBuildShips) return { ok: false, error: 'Structure cannot build ships' };
            if (shipDef.reqTech && !player.completedTechs.includes(shipDef.reqTech)) {
                return { ok: false, error: `Requires ${TECH_MAP[shipDef.reqTech]?.name ?? shipDef.reqTech}` };
            }
            if (player.mass < shipDef.massCost || player.energy < shipDef.energyCost) {
                return { ok: false, error: `Need ${shipDef.massCost}M / ${shipDef.energyCost}E` };
            }
            player.mass -= shipDef.massCost;
            player.energy -= shipDef.energyCost;
            if (state.phase === 'turn') {
                const star = getStar(state, bld.starId);
                spawnShip(state, player.id, shipDef.id, bld.rallyX + (Math.random() - 0.5) * 18, bld.rallyY + (Math.random() - 0.5) * 18, star?.z ?? 0);
            } else {
                bld.prodQueue.push({ shipDefId: shipDef.id, remainingSec: shipDef.buildTimeSec, totalSec: shipDef.buildTimeSec });
            }
            return { ok: true };
        }
        case 'convert_energy_mass': {
            if (state.status !== 'playing' || !player.alive) return { ok: false, error: 'Not active' };
            if (player.energy < CONFIG.ECONOMY.ENERGY_TO_MASS_COST) {
                return { ok: false, error: `Need ${CONFIG.ECONOMY.ENERGY_TO_MASS_COST} Energy` };
            }
            player.energy -= CONFIG.ECONOMY.ENERGY_TO_MASS_COST;
            player.mass += CONFIG.ECONOMY.ENERGY_TO_MASS_GAIN;
            return { ok: true };
        }
        case 'start_relocate_coreworld': {
            if (state.status !== 'playing' || state.phase !== 'turn' || !player.alive) {
                return { ok: false, error: 'Turn Phase only' };
            }
            const star = getStar(state, action.targetStarId);
            if (!star || star.ownerId !== player.id || star.destroyed || star.isCoreworld) {
                return { ok: false, error: 'Select another owned colony' };
            }
            player.relocation = {
                targetStarId: star.id,
                apProgress: 0,
                apRequired: CONFIG.ECONOMY.COREWORLD_RELOCATE_AP,
                turnsRemaining: CONFIG.ECONOMY.COREWORLD_RELOCATE_TURNS
            };
            logEvent(state, `Coreworld relocation to ${star.coord} initiated.`, player.id);
            return { ok: true };
        }
        case 'spend_ap_relocate': {
            if (state.status !== 'playing' || state.phase !== 'turn' || !player.alive || !player.relocation) {
                return { ok: false, error: 'No active relocation' };
            }
            const spend = Math.max(1, Math.min(Math.floor(action.amount), player.ap, player.relocation.apRequired - player.relocation.apProgress));
            if (spend <= 0) return { ok: false, error: 'No AP available' };
            player.ap -= spend;
            player.relocation.apProgress += spend;
            return { ok: true };
        }
        case 'donate_ap': {
            if (state.status !== 'playing' || state.phase !== 'turn' || !player.alive) {
                return { ok: false, error: 'Turn Phase only' };
            }
            const target = getPlayer(state, action.targetPlayerId);
            if (!target || !target.alive || target.id === player.id) return { ok: false, error: 'Invalid recipient' };
            const amt = Math.max(1, Math.min(Math.floor(action.amount), player.ap));
            if (amt <= 0) return { ok: false, error: 'No AP available' };
            player.ap -= amt;
            const granted = Math.round(amt * CONFIG.ECONOMY.AP_DONATION_BONUS_MULT);
            target.pendingApBonus += granted;
            logEvent(state, `Donated ${amt} AP (+${granted} next turn to recipient).`, player.id);
            logEvent(state, `Received +${granted} AP transfer for next turn.`, target.id);
            return { ok: true };
        }
        case 'send_broadcast': {
            if (state.status !== 'playing' || !player.alive) return { ok: false, error: 'Not active' };
            const medium = MEDIUM_MAP[action.medium];
            if (!medium) return { ok: false, error: 'Invalid medium' };
            if (medium.reqTech && !player.completedTechs.includes(medium.reqTech)) {
                return { ok: false, error: `Requires ${TECH_MAP[medium.reqTech]?.name ?? medium.reqTech}` };
            }
            if (player.energy < medium.energyCost) {
                return { ok: false, error: `Need ${medium.energyCost} Energy` };
            }
            const maxChars = getMaxBroadcastChars(player);
            const cleanText = String(action.text ?? '').trim().slice(0, maxChars);
            if (!cleanText && !action.shareTechId && !action.keyExchange && !action.iffOffer) {
                return { ok: false, error: 'Empty broadcast' };
            }
            if (action.encrypted && (!action.recipientId || !player.keyExchangedWith.includes(action.recipientId))) {
                return { ok: false, error: 'Complete key exchange first for encryption' };
            }

            const origin = (player.coreworldStarId ? getStar(state, player.coreworldStarId) : undefined)
                ?? state.stars.find(s => s.ownerId === player.id);
            if (!origin) return { ok: false, error: 'No transmitter star' };

            player.energy -= medium.energyCost;

            let researchOffer: BroadcastPacket['researchOffer'];
            if (action.shareTechId && TECH_MAP[action.shareTechId]) {
                const canShare = action.falsifyShare || player.completedTechs.includes(action.shareTechId);
                if (!canShare) return { ok: false, error: 'Research not completed (enable Falsify to bluff)' };
                const offerId = nextId(state, 'offer');
                researchOffer = { offerId, techId: action.shareTechId, falsified: Boolean(action.falsifyShare) };
                for (const p of state.players) {
                    if (p.id === player.id || !p.alive) continue;
                    if (!action.recipientId || action.recipientId === p.id) {
                        p.receivedOffers.push({
                            id: offerId,
                            fromPlayerId: player.id,
                            techId: action.shareTechId,
                            falsified: Boolean(action.falsifyShare),
                            accepted: false,
                            rejected: false
                        });
                    }
                }
            }

            if (action.keyExchange === 'request' && action.recipientId) {
                const rec = getPlayer(state, action.recipientId);
                if (rec && !rec.pendingKeyRequestsFrom.includes(player.id) && !rec.keyExchangedWith.includes(player.id)) {
                    rec.pendingKeyRequestsFrom.push(player.id);
                }
            } else if (action.keyExchange === 'accept' && action.recipientId) {
                acceptKeyExchangeInternal(player, getPlayer(state, action.recipientId));
            }

            if (action.iffOffer && action.recipientId) {
                if (!player.iffSharedWith.includes(action.recipientId)) player.iffSharedWith.push(action.recipientId);
            }

            const pkt: BroadcastPacket = {
                id: nextId(state, 'msg'),
                turn: state.turn,
                senderId: player.id,
                senderAlias: player.name,
                medium: medium.id,
                originX: origin.x,
                originY: origin.y,
                targetStarIds: action.targetStarIds.slice(0, 6),
                recipientId: action.recipientId,
                encrypted: action.encrypted,
                text: cleanText,
                attachedCoords: action.attachedCoords.slice(0, 4),
                researchOffer,
                keyExchange: action.keyExchange,
                iffOffer: action.iffOffer,
                createdAtSimTime: state.simTime
            };
            state.broadcasts.push(pkt);
            if (state.broadcasts.length > 60) state.broadcasts.shift();

            const firstTarget = pkt.targetStarIds[0] ? getStar(state, pkt.targetStarIds[0]) : undefined;
            state.waves.push({
                id: nextId(state, 'wave'),
                x: origin.x,
                y: origin.y,
                targetX: firstTarget?.x,
                targetY: firstTarget?.y,
                radius: 12,
                maxRadius: medium.omni ? 1600 : 720,
                medium: medium.id,
                omni: medium.omni,
                color: getPlayerColor(player.colorId).hex
            });
            return { ok: true };
        }
        case 'respond_research_offer': {
            const offer = player.receivedOffers.find(o => o.id === action.offerId);
            if (!offer || offer.accepted || offer.rejected) return { ok: false, error: 'Offer unavailable' };
            if (action.accept) {
                offer.accepted = true;
                player.discountedTechs[offer.techId] = CONFIG.ECONOMY.SHARED_RESEARCH_DISCOUNT;
                if (offer.falsified) player.falsifiedTechs[offer.techId] = true;
                logEvent(state, `Accepted research discount for ${TECH_MAP[offer.techId]?.name ?? offer.techId}.`, player.id);
            } else {
                offer.rejected = true;
            }
            return { ok: true };
        }
        case 'accept_key_exchange': {
            const other = getPlayer(state, action.otherPlayerId);
            if (!other) return { ok: false, error: 'Unknown player' };
            acceptKeyExchangeInternal(player, other);
            logEvent(state, `Encrypted channel established with ${other.name}.`, player.id);
            logEvent(state, `Encrypted channel established with ${player.name}.`, other.id);
            return { ok: true };
        }
        case 'toggle_iff_share': {
            const other = getPlayer(state, action.otherPlayerId);
            if (!other || other.id === player.id) return { ok: false, error: 'Invalid player' };
            if (player.iffSharedWith.includes(other.id)) {
                player.iffSharedWith = player.iffSharedWith.filter(id => id !== other.id);
            } else {
                player.iffSharedWith.push(other.id);
            }
            return { ok: true };
        }
        case 'issue_unit_order': {
            if (state.status !== 'playing' || !player.alive) return { ok: false, error: 'Not active' };
            const drift = player.loyalty === 'radicalization' ? LOYALTY_MAP.radicalization.chaosDrift : 0;
            const maxW = getWorldWidth(state.settings.mapSize) - 20;
            const maxH = getWorldHeight(state.settings.mapSize) - 20;
            for (const sid of action.shipIds) {
                const ship = state.ships.find(u => u.id === sid && u.ownerId === player.id);
                if (!ship) continue;
                const ox = drift > 0 && action.order.type === 'move' ? (Math.random() - 0.5) * drift : 0;
                const oy = drift > 0 && action.order.type === 'move' ? (Math.random() - 0.5) * drift : 0;
                const nextOrder = {
                    ...action.order,
                    x: Math.max(20, Math.min(maxW, action.order.x + ox)),
                    y: Math.max(20, Math.min(maxH, action.order.y + oy))
                };
                if (action.append && ship.order.type !== 'idle') {
                    if (ship.orderQueue.length < 24) ship.orderQueue.push(nextOrder);
                } else {
                    ship.order = nextOrder;
                    ship.orderQueue = [];
                }
            }
            return { ok: true };
        }
        case 'spread_move_units': {
            if (state.status !== 'playing' || !player.alive) return { ok: false, error: 'Not active' };
            const ships = action.shipIds
                .map(sid => state.ships.find(u => u.id === sid && u.ownerId === player.id))
                .filter((u): u is ShipInstance => Boolean(u));
            if (ships.length < 2) return { ok: false, error: 'Select at least 2 ships to spread move' };

            const templateShip = ships.find(s => s.order.type !== 'idle' && s.orderQueue.length > 0);
            const rawTargets = templateShip
                ? [templateShip.order, ...templateShip.orderQueue]
                : ships.filter(s => s.order.type !== 'idle').map(s => s.order);

            const targets: Array<ShipInstance['order']> = [];
            for (const t of rawTargets) {
                const dup = targets.some(x =>
                    x.type === t.type &&
                    x.targetId === t.targetId &&
                    Math.hypot(x.x - t.x, x.y - t.y) < 12
                );
                if (!dup) targets.push({ ...t });
            }
            if (targets.length < 2) {
                return { ok: false, error: 'Shift+Right-Click 2+ destinations before pressing Shift+G' };
            }

            ships.forEach((ship, idx) => {
                ship.order = { ...targets[idx % targets.length] };
                ship.orderQueue = [];
            });
            return { ok: true };
        }
        case 'toggle_unit_iff': {
            for (const sid of action.shipIds) {
                const ship = state.ships.find(u => u.id === sid && u.ownerId === player.id);
                if (ship) ship.iffOn = !ship.iffOn;
            }
            return { ok: true };
        }
        case 'launch_superweapon': {
            if (state.status !== 'playing' || !player.alive) return { ok: false, error: 'Not active' };
            const silo = state.buildings.find(b => b.id === action.buildingId && b.ownerId === player.id);
            const target = getStar(state, action.targetStarId);
            if (!silo || !target) return { ok: false, error: 'Invalid silo or target' };
            return launchSuperweaponInternal(state, player, silo, target);
        }
        case 'save_strategy': {
            const idx = player.strategies.findIndex(s => s.id === action.strategy.id);
            const item: StrategyPlan = { ...action.strategy, executed: false };
            if (idx >= 0) player.strategies[idx] = item;
            else player.strategies.push(item);
            return { ok: true };
        }
        case 'delete_strategy': {
            player.strategies = player.strategies.filter(s => s.id !== action.strategyId);
            return { ok: true };
        }
        case 'execute_strategy': {
            const plan = player.strategies.find(s => s.id === action.strategyId);
            if (!plan) return { ok: false, error: 'Strategy not found' };
            executeStrategyPlan(state, player, plan);
            return { ok: true };
        }
    }
}

function acceptKeyExchangeInternal(a: PlayerState, b: PlayerState | undefined): void {
    if (!b) return;
    if (!a.keyExchangedWith.includes(b.id)) a.keyExchangedWith.push(b.id);
    if (!b.keyExchangedWith.includes(a.id)) b.keyExchangedWith.push(a.id);
    a.pendingKeyRequestsFrom = a.pendingKeyRequestsFrom.filter(id => id !== b.id);
    b.pendingKeyRequestsFrom = b.pendingKeyRequestsFrom.filter(id => id !== a.id);
}

function getPropulsionSpeedMult(player: PlayerState | undefined, defId: string): number {
    if (!player) return 1;
    let mult = 1;
    if (player.completedTechs.includes('solar_sails')) mult *= 1.2;
    if (player.completedTechs.includes('fusion_propulsion')) mult *= 1.25;
    if (player.completedTechs.includes('antimatter_propulsion')) mult *= 1.3;
    if (player.completedTechs.includes('curvature_propulsion')) mult *= 1.45;
    if (player.completedTechs.includes('black_hole_drives')) mult *= 1.6;
    if (defId === 'scout' && player.completedTechs.includes('interstellar_probes')) mult *= 1.35;
    return mult;
}

function getWeaponDamageMult(player: PlayerState | undefined): number {
    if (!player) return 1;
    let mult = 1;
    if (player.completedTechs.includes('gamma_lasers')) mult *= 1.25;
    if (player.loyalty === 'radicalization') mult *= LOYALTY_MAP.radicalization.damageMult;
    return mult;
}

function getCoreworldDefenseDamage(player: PlayerState | undefined): number {
    let dmg = SHIP_MAP.corvette.attackDamage * CONFIG.COMBAT.COREWORLD_DEFENSE_CORVETTE_MULT * getWeaponDamageMult(player);
    if (player) {
        if (player.completedTechs.includes('antimatter_bombs')) dmg *= 1.3;
        if (player.completedTechs.includes('rkvs')) dmg *= 1.35;
        if (player.completedTechs.includes('supernova_bombs')) dmg *= 1.4;
        if (player.completedTechs.includes('warp_cannon')) dmg *= 1.5;
    }
    return Math.round(dmg);
}

function advanceShipOrder(ship: ShipInstance): void {
    if (ship.orderQueue.length > 0) {
        ship.order = ship.orderQueue.shift()!;
    } else {
        ship.order = { type: 'idle', x: ship.x, y: ship.y };
    }
}

function applyDamageToShip(state: FullGameState, target: ShipInstance, damage: number, attackerId: string): void {
    let rem = damage;
    if (target.shield > 0) {
        const absorbed = Math.min(target.shield, rem);
        target.shield -= absorbed;
        rem -= absorbed;
    }
    target.hp -= rem;
    if (target.hp <= 0) {
        const overkill = Math.abs(target.hp);
        const overkillRatio = Math.max(OVERKILL_MIN_RECLAIM, 1 - overkill / Math.max(1, target.maxHp));
        const def = SHIP_MAP[target.defId];
        const owner = getPlayer(state, target.ownerId);
        if (owner) owner.stats.shipsLost++;
        const bestTech = owner?.completedTechs[owner.completedTechs.length - 1] ?? null;
        state.wrecks.push({
            id: nextId(state, 'wrk'),
            x: target.x,
            y: target.y,
            massValue: Math.max(6, Math.round((def?.massCost ?? 40) * 0.45 * overkillRatio)),
            techId: bestTech,
            researchValue: Math.max(1, Math.round(target.techTier * RECLAIM_RESEARCH_PER_TIER * overkillRatio)),
            sourceOwnerId: target.ownerId,
            ttlSec: 160
        });
        state.vfx.push({
            id: nextId(state, 'vfx'),
            x1: target.x,
            y1: target.y,
            x2: target.x,
            y2: target.y,
            color: '#ffb020',
            ttl: 0.45,
            kind: 'explosion',
            radius: 18
        });
        const attacker = getPlayer(state, attackerId);
        if (attacker && owner && attacker.id !== owner.id) {
            target.hp = -9999;
        }
    }
}

export function tickSimulation(state: FullGameState, dt: number, now: number): void {
    if (state.status !== 'playing') return;

    if (now >= state.phaseEndsAt) {
        advancePhase(state, now);
        return;
    }

    // Animate waves and VFX in both phases
    for (const w of state.waves) w.radius += dt * 360;
    state.waves = state.waves.filter(w => w.radius < w.maxRadius);
    for (const fx of state.vfx) fx.ttl -= dt;
    state.vfx = state.vfx.filter(fx => fx.ttl > 0);

    if (state.phase !== 'realtime') return;
    state.simTime += dt;

    // 1. Resource production & shipyard queues
    for (const p of state.players) {
        if (!p.alive) continue;
        const trait = TRAIT_MAP[p.traitId];
        const starLiftMult = p.completedTechs.includes('star_lifting') ? 1.4 : 1;
        const honorMult = p.loyalty === 'honor' ? LOYALTY_MAP.honor.incomeMult : 1;
        const mindEnergyMult = p.loyalty === 'mind_control' ? LOYALTY_MAP.mind_control.energyUpkeepMult : 1;
        const debuffMult = p.coreworldDestroyed && state.settings.coreworldMode === 'debuff' ? CONFIG.ECONOMY.COREWORLD_DEBUFF_MULT : 1;

        let massSec = 0;
        let energySec = 0;
        for (const s of state.stars) {
            if (s.ownerId === p.id && !s.destroyed) {
                massSec += CONFIG.ECONOMY.COLONY_MASS_PER_SEC * s.massRichness;
                energySec += CONFIG.ECONOMY.COLONY_ENERGY_PER_SEC * s.energyRichness;
            }
        }
        for (const b of state.buildings) {
            if (b.ownerId === p.id && b.completed) {
                const def = BUILDING_MAP[b.defId];
                if (def?.massPerSec) massSec += def.massPerSec;
                if (def?.energyPerSec) energySec += def.energyPerSec;
            }
        }
        p.mass += massSec * trait.massMult * starLiftMult * honorMult * debuffMult * dt;
        p.energy += energySec * starLiftMult * honorMult * mindEnergyMult * debuffMult * dt;
    }

    for (const b of state.buildings) {
        if (!b.completed || b.prodQueue.length === 0) continue;
        const item = b.prodQueue[0];
        item.remainingSec -= dt;
        if (item.remainingSec <= 0) {
            b.prodQueue.shift();
            const star = getStar(state, b.starId);
            spawnShip(state, b.ownerId, item.shipDefId, b.rallyX + (Math.random() - 0.5) * 16, b.rallyY + (Math.random() - 0.5) * 16, star?.z ?? 0);
        }
    }

    // 2. Shield cruiser aura regen
    for (const s of state.ships) {
        const def = SHIP_MAP[s.defId];
        if (def?.shieldAura) {
            for (const ally of state.ships) {
                if (ally.ownerId === s.ownerId && ally.shield < ally.maxShield && Math.hypot(ally.x - s.x, ally.y - s.y) <= def.shieldAura) {
                    ally.shield = Math.min(ally.maxShield, ally.shield + 10 * dt);
                }
            }
        }
        if (s.shield < s.maxShield) s.shield = Math.min(s.maxShield, s.shield + 1.5 * dt);
    }

    // 3. Ship movement, cosmic terrain hazards, wormhole transit, orders
    for (const ship of state.ships) {
        if (ship.hp <= 0) continue;
        const def = SHIP_MAP[ship.defId];
        const owner = getPlayer(state, ship.ownerId);
        if (!def || !owner) continue;

        ship.attackCooldown = Math.max(0, ship.attackCooldown - dt);
        const speed = def.speed * getPropulsionSpeedMult(owner, def.id) * (state.settings.travelSpeedMult || 1);
        let moveX: number | null = null;
        let moveY: number | null = null;
        let stopDist = 8;

        if (ship.order.type === 'move') {
            moveX = ship.order.x;
            moveY = ship.order.y;
        } else if (ship.order.type === 'colonize' && ship.order.targetId) {
            const star = getStar(state, ship.order.targetId);
            if (!star || star.ownerId || star.destroyed || def.role !== 'colony') {
                advanceShipOrder(ship);
            } else {
                const d = Math.hypot(star.x - ship.x, star.y - ship.y);
                if (d <= COLONIZE_RADIUS) {
                    star.ownerId = owner.id;
                    star.colonyMaxHp = CONFIG.COMBAT.COLONY_BASE_HP;
                    star.colonyHp = star.colonyMaxHp;
                    if (!owner.knownStarIds.includes(star.id)) owner.knownStarIds.push(star.id);
                    ship.hp = -9999;
                    logEvent(state, `Colonized ${star.name} (${star.coord}).`, owner.id);
                    continue;
                }
                moveX = star.x;
                moveY = star.y;
            }
        } else if (ship.order.type === 'reclaim' && ship.order.targetId) {
            const wreck = state.wrecks.find(w => w.id === ship.order.targetId);
            if (!wreck) {
                advanceShipOrder(ship);
            } else {
                const d = Math.hypot(wreck.x - ship.x, wreck.y - ship.y);
                if (d <= RECLAIM_RADIUS) {
                    owner.mass += wreck.massValue;
                    if (wreck.techId && !owner.completedTechs.includes(wreck.techId)) {
                        owner.techProgress[wreck.techId] = (owner.techProgress[wreck.techId] ?? 0) + wreck.researchValue;
                        logEvent(state, `Reclaimed ${wreck.massValue}M and +${wreck.researchValue} AP toward ${TECH_MAP[wreck.techId]?.name ?? wreck.techId}.`, owner.id);
                    } else {
                        logEvent(state, `Reclaimed ${wreck.massValue}M from wreckage.`, owner.id);
                    }
                    wreck.ttlSec = 0;
                    advanceShipOrder(ship);
                } else {
                    moveX = wreck.x;
                    moveY = wreck.y;
                }
            }
        } else if (ship.order.type === 'sabotage_wormhole' && ship.order.targetId) {
            const wh = state.wormholes.find(w => w.id === ship.order.targetId && !w.collapsed);
            if (!wh || !owner.completedTechs.includes('wormhole_probing')) {
                advanceShipOrder(ship);
            } else {
                const da = Math.hypot(wh.ax - ship.x, wh.ay - ship.y);
                const db = Math.hypot(wh.bx - ship.x, wh.by - ship.y);
                const tx = da < db ? wh.ax : wh.bx;
                const ty = da < db ? wh.ay : wh.by;
                if (Math.min(da, db) <= WORMHOLE_TRIGGER_RADIUS + 16) {
                    wh.sabotagedBy = owner.id;
                    logEvent(state, `Wormhole ${wh.id} rigged with gravitic charges.`, owner.id);
                    advanceShipOrder(ship);
                } else {
                    moveX = tx;
                    moveY = ty;
                }
            }
        } else if (ship.order.type === 'attack_unit' && ship.order.targetId) {
            const tgt = state.ships.find(u => u.id === ship.order.targetId && u.hp > 0);
            if (!tgt) advanceShipOrder(ship);
            else {
                moveX = tgt.x;
                moveY = tgt.y;
                stopDist = Math.max(24, def.attackRange * 0.82);
            }
        } else if (ship.order.type === 'attack_building' && ship.order.targetId) {
            const tgt = state.buildings.find(b => b.id === ship.order.targetId && b.hp > 0);
            if (!tgt) advanceShipOrder(ship);
            else {
                moveX = tgt.x;
                moveY = tgt.y;
                stopDist = Math.max(24, def.attackRange * 0.82);
            }
        } else if (ship.order.type === 'attack_star' && ship.order.targetId) {
            const star = getStar(state, ship.order.targetId);
            if (!star || star.destroyed || !star.ownerId || star.ownerId === owner.id) {
                advanceShipOrder(ship);
            } else {
                moveX = star.x;
                moveY = star.y;
                stopDist = Math.max(30, def.attackRange * 0.82);
            }
        }

        if (moveX !== null && moveY !== null) {
            const dx = moveX - ship.x;
            const dy = moveY - ship.y;
            const dist = Math.hypot(dx, dy);
            if (dist > stopDist) {
                const step = Math.min(dist, speed * dt);
                ship.vx = (dx / dist) * speed;
                ship.vy = (dy / dist) * speed;
                ship.angle = Math.atan2(dy, dx);
                ship.x += (dx / dist) * step;
                ship.y += (dy / dist) * step;

                // Wormhole transit check
                for (const wh of state.wormholes) {
                    if (wh.collapsed) continue;
                    const nearA = Math.hypot(ship.x - wh.ax, ship.y - wh.ay) < WORMHOLE_TRIGGER_RADIUS;
                    const nearB = Math.hypot(ship.x - wh.bx, ship.y - wh.by) < WORMHOLE_TRIGGER_RADIUS;
                    if (nearA && Math.hypot(moveX - wh.bx, moveY - wh.by) < dist) {
                        ship.x = wh.bx + 22;
                        ship.y = wh.by + 16;
                        if (wh.sabotagedBy && wh.sabotagedBy !== ship.ownerId) {
                            applyDamageToShip(state, ship, CONFIG.COMBAT.WORMHOLE_SABOTAGE_DAMAGE, wh.sabotagedBy);
                            wh.collapsed = true;
                            logEvent(state, `Wormhole ${wh.id} collapsed from sabotage!`, ship.ownerId);
                        }
                        break;
                    } else if (nearB && Math.hypot(moveX - wh.ax, moveY - wh.ay) < dist) {
                        ship.x = wh.ax + 22;
                        ship.y = wh.ay + 16;
                        if (wh.sabotagedBy && wh.sabotagedBy !== ship.ownerId) {
                            applyDamageToShip(state, ship, CONFIG.COMBAT.WORMHOLE_SABOTAGE_DAMAGE, wh.sabotagedBy);
                            wh.collapsed = true;
                            logEvent(state, `Wormhole ${wh.id} collapsed from sabotage!`, ship.ownerId);
                        }
                        break;
                    }
                }
            } else {
                ship.vx = 0;
                ship.vy = 0;
                if (ship.order.type === 'move') {
                    if (def.role === 'camera') ship.cameraDeployed = true;
                    advanceShipOrder(ship);
                }
            }
        } else {
            ship.vx = 0;
            ship.vy = 0;
        }

        // Cosmic topography hazards: Dust cloud chip damage proportional to speed & Pulsar radiation
        const curSpeed = Math.hypot(ship.vx, ship.vy);
        for (const t of state.terrain) {
            if (Math.hypot(ship.x - t.x, ship.y - t.y) > t.radius) continue;
            if (t.kind === 'dust' && curSpeed > 5) {
                const curvReduction = owner.completedTechs.includes('curvature_propulsion') ? 0.5 : 1;
                ship.hp -= curSpeed * CONFIG.COMBAT.DUST_SPEED_DAMAGE_FACTOR * curvReduction * dt;
            } else if (t.kind === 'pulsar_zone') {
                ship.hp -= CONFIG.COMBAT.PULSAR_RADIATION_DPS * dt;
            }
        }
        if (ship.hp <= 0) {
            applyDamageToShip(state, ship, 1, ship.ownerId);
            continue;
        }

        // 4. Ship weapon firing
        if (def.attackDamage > 0 && ship.attackCooldown <= 0 && owner.energy >= def.fireEnergyCost) {
            const jammed = state.ships.some(e =>
                e.ownerId !== owner.id &&
                e.hp > 0 &&
                SHIP_MAP[e.defId]?.ecmJamRange &&
                Math.hypot(e.x - ship.x, e.y - ship.y) <= (SHIP_MAP[e.defId].ecmJamRange ?? 0)
            );
            const effRange = jammed ? def.attackRange * 0.72 : def.attackRange;
            const dmg = Math.round(def.attackDamage * getWeaponDamageMult(owner));
            const color = getPlayerColor(owner.colorId).hex;

            let fired = false;
            const enemyShip = state.ships.find(u =>
                u.ownerId !== owner.id && u.hp > 0 && Math.hypot(u.x - ship.x, u.y - ship.y) <= effRange
            );
            if (enemyShip) {
                applyDamageToShip(state, enemyShip, dmg, owner.id);
                state.vfx.push({ id: nextId(state, 'fx'), x1: ship.x, y1: ship.y, x2: enemyShip.x, y2: enemyShip.y, color, ttl: 0.18, kind: 'beam' });
                fired = true;
            } else {
                const enemyBld = state.buildings.find(b =>
                    b.ownerId !== owner.id && b.hp > 0 && Math.hypot(b.x - ship.x, b.y - ship.y) <= effRange
                );
                if (enemyBld) {
                    enemyBld.hp -= dmg;
                    state.vfx.push({ id: nextId(state, 'fx'), x1: ship.x, y1: ship.y, x2: enemyBld.x, y2: enemyBld.y, color, ttl: 0.18, kind: 'beam' });
                    fired = true;
                } else {
                    const enemyStar = state.stars.find(s =>
                        s.ownerId && s.ownerId !== owner.id && !s.destroyed && Math.hypot(s.x - ship.x, s.y - ship.y) <= effRange + 26
                    );
                    if (enemyStar) {
                        enemyStar.colonyHp -= dmg;
                        state.vfx.push({ id: nextId(state, 'fx'), x1: ship.x, y1: ship.y, x2: enemyStar.x, y2: enemyStar.y, color, ttl: 0.2, kind: 'beam' });
                        fired = true;
                        if (enemyStar.colonyHp <= 0) {
                            const victim = enemyStar.ownerId ? getPlayer(state, enemyStar.ownerId) : undefined;
                            const wasCore = enemyStar.isCoreworld;
                            enemyStar.ownerId = null;
                            enemyStar.isCoreworld = false;
                            enemyStar.colonyHp = 0;
                            owner.stats.starsDestroyed++;
                            logEvent(state, `Colony at ${enemyStar.coord} fell to orbital bombardment.`);
                            if (wasCore && victim) handleCoreworldDestroyed(state, victim);
                        }
                    }
                }
            }

            if (fired) {
                owner.energy = Math.max(0, owner.energy - def.fireEnergyCost);
                ship.attackCooldown = def.attackCooldown;
            }
        }
    }

    // 5. Orbital defense & Anti-Photoid interception
    for (const b of state.buildings) {
        if (!b.completed || b.hp <= 0) continue;
        const def = BUILDING_MAP[b.defId];
        b.attackCooldown = Math.max(0, b.attackCooldown - dt);
        if (def?.attackDamage && def.attackRange && b.attackCooldown <= 0) {
            const enemyShip = state.ships.find(u =>
                u.ownerId !== b.ownerId && u.hp > 0 && Math.hypot(u.x - b.x, u.y - b.y) <= def.attackRange!
            );
            if (enemyShip) {
                applyDamageToShip(state, enemyShip, def.attackDamage, b.ownerId);
                const owner = getPlayer(state, b.ownerId);
                state.vfx.push({
                    id: nextId(state, 'fx'),
                    x1: b.x,
                    y1: b.y,
                    x2: enemyShip.x,
                    y2: enemyShip.y,
                    color: getPlayerColor(owner?.colorId ?? 0).hex,
                    ttl: 0.2,
                    kind: 'beam'
                });
                b.attackCooldown = 1.1;
            }
        }
        if (def?.antiPhotoid) {
            for (const p of state.projectiles) {
                if (p.detonated || !p.interceptable || p.ownerId === b.ownerId) continue;
                if (Math.hypot(p.x - b.x, p.y - b.y) <= 170) {
                    p.hp -= 120 * dt;
                    if (p.hp <= 0) {
                        p.detonated = true;
                        logEvent(state, `Anti-Photoid Array intercepted incoming ${p.kind.toUpperCase()}!`, b.ownerId);
                    }
                }
            }
        }
    }

    // 5b. Coreworld planetary defense battery (5x Corvette base damage, upgrades with weapon tech)
    const coreRangeSq = CONFIG.COMBAT.COREWORLD_DEFENSE_RANGE * CONFIG.COMBAT.COREWORLD_DEFENSE_RANGE;
    for (const s of state.stars) {
        if (!s.isCoreworld || !s.ownerId || s.destroyed) continue;
        s.defenseCooldown = Math.max(0, (s.defenseCooldown ?? 0) - dt);
        if (s.defenseCooldown > 0) continue;
        let targetShip: ShipInstance | undefined;
        let bestDistSq = coreRangeSq;
        for (const u of state.ships) {
            if (u.ownerId === s.ownerId || u.hp <= 0) continue;
            const dx = u.x - s.x;
            const dy = u.y - s.y;
            const dSq = dx * dx + dy * dy;
            if (dSq <= bestDistSq) {
                bestDistSq = dSq;
                targetShip = u;
            }
        }
        if (targetShip) {
            const owner = getPlayer(state, s.ownerId);
            const dmg = getCoreworldDefenseDamage(owner);
            applyDamageToShip(state, targetShip, dmg, s.ownerId);
            state.vfx.push({
                id: nextId(state, 'fx'),
                x1: s.x,
                y1: s.y,
                x2: targetShip.x,
                y2: targetShip.y,
                color: getPlayerColor(owner?.colorId ?? 0).hex,
                ttl: 0.28,
                kind: 'beam'
            });
            s.defenseCooldown = CONFIG.COMBAT.COREWORLD_DEFENSE_COOLDOWN;
        }
    }

    // 6. Superweapon projectile flight & detonation
    for (const p of state.projectiles) {
        if (p.detonated) continue;
        const dx = p.targetX - p.x;
        const dy = p.targetY - p.y;
        const dist = Math.hypot(dx, dy);
        const step = p.speed * dt;
        if (dist <= step + 8) {
            p.detonated = true;
            const radius = CONFIG.COMBAT.SUPERWEAPON_RADIUS[p.kind];
            const dmg = CONFIG.COMBAT.SUPERWEAPON_DAMAGE[p.kind];
            const attacker = getPlayer(state, p.ownerId);

            state.vfx.push({
                id: nextId(state, 'fx'),
                x1: p.targetX,
                y1: p.targetY,
                x2: p.targetX,
                y2: p.targetY,
                color: p.kind === 'dual_vector_foil' ? '#ffffff' : '#ff4d5e',
                ttl: p.kind === 'dual_vector_foil' ? 2.4 : 1.1,
                kind: p.kind === 'dual_vector_foil' ? 'collapse' : 'explosion',
                radius
            });

            for (const u of state.ships) {
                if (Math.hypot(u.x - p.targetX, u.y - p.targetY) <= radius) {
                    applyDamageToShip(state, u, dmg, p.ownerId);
                }
            }
            for (const b of state.buildings) {
                if (Math.hypot(b.x - p.targetX, b.y - p.targetY) <= radius) {
                    b.hp -= dmg;
                }
            }
            for (const s of state.stars) {
                if (Math.hypot(s.x - p.targetX, s.y - p.targetY) <= radius) {
                    const victim = s.ownerId ? getPlayer(state, s.ownerId) : undefined;
                    const wasCore = s.isCoreworld;
                    if (p.kind === 'dual_vector_foil') {
                        s.flattened2D = true;
                        s.destroyed = true;
                        s.ownerId = null;
                        s.isCoreworld = false;
                        s.colonyHp = 0;
                    } else if (p.kind === 'supernova' || p.kind === 'photoid') {
                        s.destroyed = true;
                        s.ownerId = null;
                        s.isCoreworld = false;
                        s.colonyHp = 0;
                    } else {
                        s.colonyHp -= dmg;
                        if (s.colonyHp <= 0) {
                            s.ownerId = null;
                            s.isCoreworld = false;
                            s.colonyHp = 0;
                        }
                    }
                    if (attacker) attacker.stats.starsDestroyed++;
                    if (wasCore && victim && !s.isCoreworld) handleCoreworldDestroyed(state, victim);
                }
            }
            logEvent(state, `STRIKE DETECTED: ${p.kind.toUpperCase()} impact at ${getStar(state, p.targetStarId)?.coord ?? 'deep space'}.`);
        } else {
            p.x += (dx / dist) * step;
            p.y += (dy / dist) * step;
        }
    }

    // Cleanup dead entities
    state.ships = state.ships.filter(u => u.hp > 0);
    state.buildings = state.buildings.filter(b => b.hp > 0);
    state.projectiles = state.projectiles.filter(p => !p.detonated);
    for (const w of state.wrecks) w.ttlSec -= dt;
    state.wrecks = state.wrecks.filter(w => w.ttlSec > 0);
}

function getTerrainSensorFactor(state: FullGameState, x: number, y: number, hasQuantumEye: boolean): number {
    let factor = 1;
    for (const t of state.terrain) {
        if (Math.hypot(x - t.x, y - t.y) <= t.radius) {
            const damp = t.kind === 'nebula' ? CONFIG.COMBAT.NEBULA_SENSOR_DAMPEN
                : t.kind === 'dust' ? CONFIG.COMBAT.DUST_SENSOR_DAMPEN
                : CONFIG.COMBAT.PULSAR_SENSOR_DAMPEN;
            const eff = hasQuantumEye ? 1 - (1 - damp) * 0.4 : damp;
            factor = Math.min(factor, eff);
        }
    }
    return factor;
}

export function buildPlayerView(state: FullGameState, viewerId: string): PlayerViewState {
    const viewer = getPlayer(state, viewerId) ?? null;
    const hasQuantumEye = viewer?.completedTechs.includes('quantum_eye') ?? false;
    const hasDeepScope = viewer?.completedTechs.includes('deep_telescopes') ?? false;
    const hasUlbRadio = viewer?.completedTechs.includes('ulb_radio') ?? false;
    const traitSensorMult = viewer ? TRAIT_MAP[viewer.traitId].sensorMult : 1;

    const directSources: Array<{ x: number; y: number; r: number }> = [];
    const telescopeSources: Array<{ x: number; y: number; r: number; isRadar: boolean }> = [];
    const gravSources: Array<{ x: number; y: number; r: number }> = [];

    if (viewer) {
        for (const s of state.stars) {
            if (s.ownerId === viewer.id && !s.destroyed) {
                directSources.push({ x: s.x, y: s.y, r: BASE_STATION_VISION * traitSensorMult });
            }
        }
        for (const u of state.ships) {
            if (u.ownerId !== viewer.id) continue;
            const def = SHIP_MAP[u.defId];
            let r = (def?.vision ?? 150) * traitSensorMult;
            if (u.defId === 'scout' && viewer.completedTechs.includes('interstellar_probes')) r *= 1.35;
            directSources.push({ x: u.x, y: u.y, r });
            if (u.cameraDeployed) {
                for (const wh of state.wormholes) {
                    if (wh.collapsed) continue;
                    if (Math.hypot(u.x - wh.ax, u.y - wh.ay) < 90) directSources.push({ x: wh.bx, y: wh.by, r: 240 });
                    if (Math.hypot(u.x - wh.bx, u.y - wh.by) < 90) directSources.push({ x: wh.ax, y: wh.ay, r: 240 });
                }
            }
        }
        for (const b of state.buildings) {
            if (b.ownerId !== viewer.id || !b.completed) continue;
            const def = BUILDING_MAP[b.defId];
            if (def?.sensorRange) {
                const mult = (hasDeepScope ? 1.35 : 1) * traitSensorMult;
                telescopeSources.push({ x: b.x, y: b.y, r: def.sensorRange * mult, isRadar: Boolean(def.isActiveRadar) });
            }
            if (def?.gravRange) {
                gravSources.push({ x: b.x, y: b.y, r: def.gravRange * traitSensorMult });
            }
        }
    }

    const canSeeDirect = (x: number, y: number): boolean => {
        if (!viewer || state.status === 'ended') return true;
        let factor = -1;
        for (let i = 0; i < directSources.length; i++) {
            const src = directSources[i];
            const dx = src.x - x;
            const dy = src.y - y;
            if (Math.abs(dx) > src.r || Math.abs(dy) > src.r) continue;
            if (factor < 0) factor = getTerrainSensorFactor(state, x, y, hasQuantumEye);
            const er = src.r * factor;
            if (dx * dx + dy * dy <= er * er) return true;
        }
        return false;
    };
    const canSeeTelescope = (x: number, y: number): boolean => {
        if (!viewer || state.status === 'ended') return true;
        let factor = -1;
        for (let i = 0; i < telescopeSources.length; i++) {
            const src = telescopeSources[i];
            const dx = src.x - x;
            const dy = src.y - y;
            if (Math.abs(dx) > src.r || Math.abs(dy) > src.r) continue;
            if (factor < 0) factor = getTerrainSensorFactor(state, x, y, hasQuantumEye);
            const er = src.r * factor;
            if (dx * dx + dy * dy <= er * er) return true;
        }
        return false;
    };
    const canSeeGrav = (x: number, y: number): boolean => {
        if (!viewer || state.status === 'ended') return true;
        for (let i = 0; i < gravSources.length; i++) {
            const src = gravSources[i];
            const dx = src.x - x;
            const dy = src.y - y;
            if (Math.abs(dx) > src.r || Math.abs(dy) > src.r) continue;
            if (dx * dx + dy * dy <= src.r * src.r) return true;
        }
        return false;
    };

    const resolveIdentity = (ownerId: string | null, unitIffOn: boolean): { id: string | null; color: string; label: string } => {
        if (!ownerId) return { id: null, color: UNKNOWN_COLOR, label: 'UNCLAIMED' };
        const owner = getPlayer(state, ownerId);
        if (!owner) return { id: null, color: UNKNOWN_COLOR, label: UNKNOWN_LABEL };
        if (state.status === 'ended' || (viewer && ownerId === viewer.id)) {
            return { id: ownerId, color: getPlayerColor(owner.colorId).hex, label: owner.name };
        }
        if (viewer && unitIffOn && owner.iffSharedWith.includes(viewer.id)) {
            return { id: ownerId, color: getPlayerColor(owner.colorId).hex, label: owner.name };
        }
        return { id: null, color: UNKNOWN_COLOR, label: UNKNOWN_LABEL };
    };

    const radarStarIds = new Set<string>();
    for (const b of state.buildings) {
        if (b.completed && BUILDING_MAP[b.defId]?.isActiveRadar) radarStarIds.add(b.starId);
    }
    const hasTelescope = telescopeSources.length > 0;

    const stars: Array<VisibleStar> = state.stars.map(s => {
        const direct = s.ownerId === viewer?.id || canSeeDirect(s.x, s.y);
        const scope = !direct && canSeeTelescope(s.x, s.y);
        const grav = s.starClass === 'black_hole' && canSeeGrav(s.x, s.y);
        const intelLevel: VisibleStar['intelLevel'] = direct ? 'direct' : (scope || grav ? 'telescope' : 'none');

        const enemyActiveRadar = radarStarIds.has(s.id);
        const radarExposed = enemyActiveRadar && (direct || hasTelescope);
        const anomalyDetected = (scope || radarExposed) && Boolean(s.ownerId);

        let visibleOwnerId: string | null = null;
        let visibleOwnerColor: string | null = null;
        let visibleOwnerLabel = 'UNEXPLORED';
        if (direct || state.status === 'ended') {
            const idn = resolveIdentity(s.ownerId, true);
            visibleOwnerId = idn.id;
            visibleOwnerColor = s.ownerId ? idn.color : null;
            visibleOwnerLabel = idn.label;
        } else if (anomalyDetected) {
            visibleOwnerLabel = radarExposed ? 'RADAR SIGNATURE' : 'ANOMALY';
            visibleOwnerColor = '#ffb020';
        } else if (scope) {
            visibleOwnerLabel = 'SCANNED';
        }

        return {
            ...s,
            ownerId: direct || state.status === 'ended' ? (s.ownerId === viewer?.id ? s.ownerId : visibleOwnerId) : null,
            isCoreworld: (s.ownerId === viewer?.id || state.status === 'ended') ? s.isCoreworld : false,
            intelLevel,
            anomalyDetected,
            radarExposed,
            visibleOwnerId,
            visibleOwnerColor,
            visibleOwnerLabel
        };
    });

    const buildings: Array<VisibleBuilding> = [];
    for (const b of state.buildings) {
        const isOwn = b.ownerId === viewer?.id;
        const def = BUILDING_MAP[b.defId];
        const gravDetect = Boolean(def?.isSuperweapon && canSeeGrav(b.x, b.y));
        const radarDetect = Boolean(def?.isActiveRadar && hasTelescope);
        if (!isOwn && !canSeeDirect(b.x, b.y) && !gravDetect && !radarDetect && state.status !== 'ended') continue;
        const idn = resolveIdentity(b.ownerId, b.iffOn);
        buildings.push({
            id: b.id,
            defId: b.defId,
            starId: b.starId,
            x: b.x,
            y: b.y,
            hp: b.hp,
            maxHp: b.maxHp,
            apProgress: b.apProgress,
            apRequired: b.apRequired,
            completed: b.completed,
            iffOn: b.iffOn,
            isOwn,
            visibleOwnerId: idn.id,
            visibleColor: idn.color,
            visibleOwnerLabel: idn.label,
            prodQueue: isOwn ? b.prodQueue : [],
            superweaponFired: b.superweaponFired
        });
    }

    const ships: Array<VisibleShip> = [];
    for (const u of state.ships) {
        const isOwn = u.ownerId === viewer?.id;
        const direct = isOwn || canSeeDirect(u.x, u.y) || state.status === 'ended';
        const scope = !direct && canSeeTelescope(u.x, u.y);
        if (!direct && !scope) continue;
        const idn = resolveIdentity(u.ownerId, u.iffOn);
        ships.push({
            id: u.id,
            defId: direct ? u.defId : 'scout',
            x: u.x,
            y: u.y,
            z: u.z,
            vx: u.vx,
            vy: u.vy,
            angle: u.angle,
            hp: u.hp,
            maxHp: u.maxHp,
            shield: u.shield,
            maxShield: u.maxShield,
            iffOn: u.iffOn,
            isOwn,
            visibleOwnerId: idn.id,
            visibleColor: idn.color,
            visibleOwnerLabel: direct ? idn.label : 'CONTACT',
            order: isOwn ? u.order : undefined,
            orderQueue: isOwn ? u.orderQueue : undefined,
            cameraDeployed: u.cameraDeployed,
            intelOnly: !direct
        });
    }

    const wrecks = state.wrecks.filter(w => canSeeDirect(w.x, w.y) || state.status === 'ended');
    const projectiles = state.projectiles.filter(p =>
        p.ownerId === viewer?.id ||
        canSeeDirect(p.x, p.y) ||
        canSeeTelescope(p.x, p.y) ||
        canSeeGrav(p.x, p.y) ||
        state.status === 'ended'
    );

    // Filter broadcasts into viewer's inbox with bearing & triangulation
    const inbox: Array<ReceivedBroadcastView> = [];
    if (viewer) {
        const receiverPoints: Array<{ x: number; y: number; type: 'radio' | 'grav' }> = [];
        for (const s of state.stars) {
            if (s.ownerId === viewer.id && !s.destroyed) receiverPoints.push({ x: s.x, y: s.y, type: 'radio' });
        }
        for (const b of state.buildings) {
            if (b.ownerId === viewer.id && b.completed) {
                const def = BUILDING_MAP[b.defId];
                if (def?.sensorRange) receiverPoints.push({ x: b.x, y: b.y, type: 'radio' });
                if (def?.gravRange) receiverPoints.push({ x: b.x, y: b.y, type: 'grav' });
            }
        }
        const primaryRx = receiverPoints[0] ?? {
            x: getWorldWidth(state.settings.mapSize) / 2,
            y: getWorldHeight(state.settings.mapSize) / 2,
            type: 'radio' as const
        };

        for (const pkt of state.broadcasts) {
            const med = MEDIUM_MAP[pkt.medium];
            const isSender = pkt.senderId === viewer.id;
            const isTargetedRecipient = pkt.recipientId === viewer.id ||
                pkt.targetStarIds.some(sid => getStar(state, sid)?.ownerId === viewer.id);

            if (!isSender) {
                if (med.reqReceiver === 'grav' && gravSources.length === 0) continue;
                if (!med.omni && !isTargetedRecipient) {
                    const nearLine = receiverPoints.some(rx => Math.hypot(rx.x - pkt.originX, rx.y - pkt.originY) < 520);
                    if (!nearLine || med.id === 'neutrino') continue;
                }
                if (med.blockedByTerrain && isPointBlockedByTerrain(state, pkt.originX, pkt.originY, primaryRx.x, primaryRx.y)) {
                    continue;
                }
            }

            const deciphered = !pkt.encrypted || isSender || (pkt.recipientId === viewer.id && viewer.keyExchangedWith.includes(pkt.senderId));
            const senderObj = getPlayer(state, pkt.senderId);
            const knowsSender = isSender || (senderObj && (senderObj.iffSharedWith.includes(viewer.id) || viewer.keyExchangedWith.includes(pkt.senderId)));

            const matchingRx = receiverPoints.filter(rx => med.reqReceiver !== 'grav' || rx.type === 'grav');
            const spreadBase = med.id === 'grav_wave'
                ? (matchingRx.length >= 2 ? 0.14 : 0.45)
                : (hasUlbRadio ? 0.12 : 0.34);
            const bearingRad = Math.atan2(pkt.originY - primaryRx.y, pkt.originX - primaryRx.x);
            const triangulated = !isSender && matchingRx.length >= 2 && (hasUlbRadio || med.id === 'grav_wave');

            const offerRecord = pkt.researchOffer
                ? viewer.receivedOffers.find(o => o.id === pkt.researchOffer!.offerId)
                : undefined;

            inbox.push({
                id: pkt.id,
                turn: pkt.turn,
                senderId: knowsSender ? pkt.senderId : null,
                senderLabel: isSender ? `${viewer.name} (YOU)` : (knowsSender ? pkt.senderAlias : `UNKNOWN SIGNAL`),
                medium: pkt.medium,
                encrypted: pkt.encrypted,
                deciphered,
                text: deciphered ? pkt.text : '[ENCRYPTED CIPHERTEXT - KEY REQUIRED]',
                attachedCoords: deciphered ? pkt.attachedCoords : [],
                bearingRad,
                bearingSpreadRad: isSender ? 0 : spreadBase,
                triangulatedX: triangulated ? Math.round(pkt.originX + (Math.sin(pkt.originX) * 45)) : undefined,
                triangulatedY: triangulated ? Math.round(pkt.originY + (Math.cos(pkt.originY) * 45)) : undefined,
                receiverX: primaryRx.x,
                receiverY: primaryRx.y,
                researchOffer: deciphered && pkt.researchOffer && !isSender ? {
                    offerId: pkt.researchOffer.offerId,
                    techId: pkt.researchOffer.techId,
                    accepted: Boolean(offerRecord?.accepted),
                    rejected: Boolean(offerRecord?.rejected)
                } : undefined,
                keyExchange: deciphered ? pkt.keyExchange : undefined,
                iffOffer: deciphered ? pkt.iffOffer : undefined,
                apGift: deciphered ? pkt.apGift : undefined,
                intercepted: !isSender && !isTargetedRecipient
            });
        }
    }

    const filteredLog = state.eventLog
        .filter(e => !e.targetPlayerId || e.targetPlayerId === viewerId)
        .map(e => ({ id: e.id, turn: e.turn, text: e.text }));

    return {
        uuid: state.uuid,
        status: state.status,
        phase: state.phase,
        turn: state.turn,
        phaseEndsAt: state.phaseEndsAt,
        simTime: state.simTime,
        winnerId: state.winnerId,
        settings: state.settings,
        myPlayerId: viewerId,
        me: viewer,
        players: state.players.map(p => ({
            id: p.id,
            name: p.name,
            colorId: p.colorId,
            traitId: p.traitId,
            ready: p.ready,
            turnReady: p.turnReady,
            isHost: p.isHost,
            isBot: p.isBot,
            connected: p.connected,
            alive: p.alive,
            iffKnown: Boolean(viewer && (p.id === viewer.id || p.iffSharedWith.includes(viewer.id))),
            keyExchanged: Boolean(viewer && viewer.keyExchangedWith.includes(p.id))
        })),
        stars,
        terrain: state.terrain,
        wormholes: state.wormholes,
        buildings,
        ships,
        wrecks,
        projectiles,
        vfx: state.vfx,
        waves: state.waves,
        inbox,
        eventLog: filteredLog
    };
}

function runBotsTurnPhase(state: FullGameState): void {
    for (const bot of state.players) {
        if (!bot.isBot || !bot.alive) continue;
        const home = (bot.coreworldStarId ? getStar(state, bot.coreworldStarId) : undefined)
            ?? state.stars.find(s => s.ownerId === bot.id && !s.destroyed);
        if (!home) continue;

        // Finish unfinished buildings first
        for (const b of state.buildings.filter(x => x.ownerId === bot.id && !x.completed)) {
            if (bot.ap <= 0) break;
            applyGameAction(state, { type: 'spend_ap_building', playerId: bot.id, buildingId: b.id, amount: bot.ap });
        }

        // Build key infrastructure if missing
        const ownBlds = state.buildings.filter(b => b.ownerId === bot.id);
        const wantBlds = ['research_station', 'habitation', 'orbital_defense', 'grav_antenna', 'rkv_silo'];
        for (const defId of wantBlds) {
            if (bot.ap < 4) break;
            const def = BUILDING_MAP[defId];
            if (def.reqTech && !bot.completedTechs.includes(def.reqTech)) continue;
            if (ownBlds.filter(b => b.defId === defId).length < (defId === 'habitation' ? 2 : 1)) {
                const a = Math.random() * Math.PI * 2;
                applyGameAction(state, {
                    type: 'place_building',
                    playerId: bot.id,
                    starId: home.id,
                    defId,
                    x: home.x + Math.cos(a) * 44,
                    y: home.y + Math.sin(a) * 44
                });
                break;
            }
        }

        // Spend remaining AP on available tech
        if (bot.ap > 0) {
            const avail = TECH_TREE.find(t => !bot.completedTechs.includes(t.id) && t.prereqs.every(r => bot.completedTechs.includes(r)));
            if (avail) {
                applyGameAction(state, { type: 'spend_ap_research', playerId: bot.id, techId: avail.id, amount: bot.ap });
            }
        }

        // Queue ships at shipyard
        const yard = state.buildings.find(b => b.ownerId === bot.id && b.completed && BUILDING_MAP[b.defId]?.canBuildShips);
        if (yard) {
            const ownColonies = state.stars.filter(s => s.ownerId === bot.id).length;
            const hasColonyShip = state.ships.some(u => u.ownerId === bot.id && u.defId === 'colony_ship');
            const shipId = ownColonies < 4 && !hasColonyShip ? 'colony_ship'
                : bot.completedTechs.includes('fusion_propulsion') ? 'frigate' : 'corvette';
            applyGameAction(state, { type: 'queue_ship', playerId: bot.id, buildingId: yard.id, shipDefId: shipId });
        }
        bot.turnReady = true;
    }
}

function runBotsRealtimePhase(state: FullGameState): void {
    for (const bot of state.players) {
        if (!bot.isBot || !bot.alive) continue;
        const myShips = state.ships.filter(u => u.ownerId === bot.id);
        for (const ship of myShips) {
            if (ship.order.type !== 'idle') continue;
            if (ship.defId === 'colony_ship') {
                const target = state.stars
                    .filter(s => !s.ownerId && !s.destroyed && s.starClass !== 'pulsar')
                    .sort((a, b) => Math.hypot(a.x - ship.x, a.y - ship.y) - Math.hypot(b.x - ship.x, b.y - ship.y))[0];
                if (target) {
                    ship.order = { type: 'colonize', x: target.x, y: target.y, targetId: target.id };
                }
            } else if (ship.defId === 'scout') {
                const target = state.stars[Math.floor(Math.random() * state.stars.length)];
                if (target) ship.order = { type: 'move', x: target.x, y: target.y };
            } else {
                const enemyStar = state.stars
                    .filter(s => s.ownerId && s.ownerId !== bot.id && !s.destroyed)
                    .sort((a, b) => Math.hypot(a.x - ship.x, a.y - ship.y) - Math.hypot(b.x - ship.x, b.y - ship.y))[0];
                if (enemyStar && state.turn >= 3) {
                    ship.order = { type: 'attack_star', x: enemyStar.x, y: enemyStar.y, targetId: enemyStar.id };
                }
            }
        }
        // Launch ready superweapons if an enemy star is known
        const readySilo = state.buildings.find(b => b.ownerId === bot.id && b.completed && BUILDING_MAP[b.defId]?.isSuperweapon && !b.superweaponFired);
        if (readySilo) {
            const enemyStar = state.stars.find(s => s.ownerId && s.ownerId !== bot.id && !s.destroyed);
            if (enemyStar) launchSuperweaponInternal(state, bot, readySilo, enemyStar);
        }
    }
}
