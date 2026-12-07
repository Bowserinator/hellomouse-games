/**
  * Pure, server-authoritative game engine for Dreambreakers.
  * Manages lobby state, turn flow, movement, Card DSL effects,
  * clashes, shops, Phase A/B transitions, bot AI, and animation events.
  */

import {
    BOARD_NODE_MAP,
    findReachableOptions,
    getNode,
    ReachableOption,
    shortestDistance
} from './boardGraph.js';
import {
    CardInstance,
    CardKind,
    computeAllowedSteps,
    createInitialDecks,
    getEffectiveCost,
    shuffleCards
} from './cards.js';
import {
    BOTTOM_SHOP_NODE_ID,
    CONFIG,
    getTowerBySlot,
    SUN_NODE_ID,
    TOP_SHOP_NODE_ID
} from './config.js';

export type GameStatus = 'lobby' | 'playing' | 'gameover';
export type GamePhase = 'A' | 'B';
export type TurnStage = 'AWAITING_ROLL' | 'AWAITING_MOVE' | 'RESOLVING' | 'POST_ACTION';

export interface VengeanceMark {
    targetId: string;
    turnsRemaining: number;
}

export interface PlayerState {
    id: string;
    name: string;
    isHost: boolean;
    isBot: boolean;
    ready: boolean;
    connected: boolean;
    disconnectedAt: number | null;
    slot: 0 | 1 | 2 | 3;
    nodeId: number;
    alive: boolean;
    topCard: CardInstance | null;
    bottomCard: CardInstance | null;
    dreamCards: Array<CardInstance>;
    skipNextMove: boolean;
    nextMoveBonus: number;
    nextCombatBonus: number;
    vengeanceTargets: Array<VengeanceMark>;
}

export type PendingPrompt =
    | {
        type: 'buy_sun';
        playerId: string;
        cost: number;
    }
    | {
        type: 'shop';
        playerId: string;
        shopKind: 'top' | 'bottom';
        cost: number;
    }
    | {
        type: 'card_picker';
        playerId: string;
        cardKind: 'top' | 'bottom';
        incomingCards: Array<CardInstance>;
        existingCard: CardInstance | null;
        reason: string;
    }
    | {
        type: 'avoid_combat';
        defenderId: string;
        attackerId: string;
        nodeId: number;
    }
    | {
        type: 'force_clash';
        holderId: string;
        passerId: string;
        nodeId: number;
    }
    | {
        type: 'clash_steal';
        winnerId: string;
        loserId: string;
        canStealTop: boolean;
        canStealBottom: boolean;
        dreamCount: number;
        canStealSun: boolean;
    }
    | {
        type: 'swap_target';
        playerId: string;
        candidatePlayerIds: Array<string>;
        candidateNodeIds: Array<number>;
    };

type QueuedStep =
    | { type: 'prompt_buy_sun'; playerId: string }
    | { type: 'prompt_shop'; playerId: string; shopKind: 'top' | 'bottom' }
    | { type: 'resolve_landing'; playerId: string; nodeId: number; steps: number }
    | { type: 'resolve_clash'; attackerId: string; defenderId: string; nodeId: number }
    | { type: 'check_force_clash'; holderId: string; passerId: string; nodeId: number }
    | {
        type: 'prompt_card_picker';
        playerId: string;
        cardKind: 'top' | 'bottom';
        incomingCards: Array<CardInstance>;
        reason: string;
    }
    | { type: 'prompt_clash_steal'; winnerId: string; loserId: string };

export interface LogEntry {
    id: number;
    timestamp: number;
    text: string;
    kind: 'action' | 'clash' | 'phase' | 'system';
}

export interface ChatMessage {
    id: number;
    senderId: string;
    senderName: string;
    text: string;
    timestamp: number;
}

export type TransferEndpoint =
    | 'deck_top'
    | 'deck_bottom'
    | 'deck_dream'
    | 'shop_top'
    | 'shop_bottom'
    | 'sun_center'
    | string;

export type GameEvent =
    | { seq: number; type: 'toast'; text: string; tone: 'neutral' | 'gold' | 'crimson' | 'emerald' }
    | { seq: number; type: 'dice_roll'; playerId: string; playerName: string; roll: number; allowedSteps: Array<number> }
    | { seq: number; type: 'piece_move'; playerId: string; path: Array<number>; isTeleport: boolean }
    | {
        seq: number;
        type: 'clash_roll';
        attackerId: string;
        attackerName: string;
        defenderId: string;
        defenderName: string;
        attackerRolls: Array<number>;
        attackerUsed: number;
        attackerBonus: number;
        attackerTotal: number;
        defenderRolls: Array<number>;
        defenderUsed: number;
        defenderBonus: number;
        defenderTotal: number;
        winnerId: string;
        reason: string;
        isRematch: boolean;
    }
    | {
        seq: number;
        type: 'card_transfer';
        kind: CardKind | 'sun';
        cardName?: string;
        count?: number;
        from: TransferEndpoint;
        to: TransferEndpoint;
    }
    | { seq: number; type: 'player_killed'; killerId: string; victimId: string; nodeId: number }
    | { seq: number; type: 'player_joined'; playerId: string; playerName: string };

export interface GameState {
    roomId: string;
    status: GameStatus;
    phase: GamePhase;
    sunHolderId: string | null;
    players: Array<PlayerState>;
    turnOrder: Array<string>;
    currentTurnIndex: number;
    turnNumber: number;
    turnStage: TurnStage;
    turnDeadline: number;
    shopInflation: number;
    lastRoll: number | null;
    reachableOptions: Record<number, ReachableOption>;
    decks: {
        topDeck: Array<CardInstance>;
        bottomDeck: Array<CardInstance>;
        dreamDeck: Array<CardInstance>;
        topShop: Array<CardInstance>;
        bottomShop: Array<CardInstance>;
    };
    pendingPrompt: PendingPrompt | null;
    pendingQueue: Array<QueuedStep>;
    log: Array<LogEntry>;
    chat: Array<ChatMessage>;
    winnerId: string | null;
    eventSeq: number;
    recentEvents: Array<GameEvent>;
}

export type GameAction =
    | { type: 'claim_slot'; playerId: string; slot: 0 | 1 | 2 | 3 }
    | { type: 'toggle_ready'; playerId: string }
    | { type: 'add_bot'; playerId: string }
    | { type: 'remove_bot'; playerId: string; botId: string }
    | { type: 'start_game'; playerId: string }
    | { type: 'roll_dice'; playerId: string }
    | { type: 'select_move'; playerId: string; targetNodeId: number }
    | { type: 'buy_sun_decision'; playerId: string; buy: boolean }
    | { type: 'shop_decision'; playerId: string; cardUid: string | null }
    | { type: 'card_picker_decision'; playerId: string; keepCardUid: string }
    | { type: 'avoid_combat_decision'; playerId: string; avoid: boolean }
    | { type: 'force_clash_decision'; playerId: string; engage: boolean }
    | { type: 'clash_steal_decision'; playerId: string; choice: 'top' | 'bottom' | 'dreams' | 'sun' }
    | { type: 'use_bottom_ability'; playerId: string }
    | { type: 'swap_target_decision'; playerId: string; targetPlayerId: string }
    | { type: 'end_turn'; playerId: string }
    | { type: 'timeout_turn' }
    | { type: 'send_chat'; playerId: string; text: string }
    | { type: 'restart_lobby'; playerId: string };

export interface EngineOptions {
    rng?: () => number;
    now?: () => number;
}

const MAX_RECENT_EVENTS = 28;
const MAX_LOG_ENTRIES = 120;
const MAX_CHAT_ENTRIES = 100;

function rollD6(rng: () => number): number {
    return Math.floor(rng() * 6) + 1;
}

function getNextFreeSlot(players: Array<PlayerState>): (0 | 1 | 2 | 3) | null {
    const occupied = new Set(players.map(p => p.slot));
    for (const s of [0, 1, 2, 3] as const)
        if (!occupied.has(s)) return s;

    return null;
}

type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;
type GameEventInput = DistributiveOmit<GameEvent, 'seq'>;

function pushEvent(state: GameState, event: GameEventInput) {
    state.eventSeq += 1;
    const stamped = { ...event, seq: state.eventSeq } as GameEvent;
    state.recentEvents.push(stamped);
    if (state.recentEvents.length > MAX_RECENT_EVENTS)
        state.recentEvents.splice(0, state.recentEvents.length - MAX_RECENT_EVENTS);
}

function addLog(
    state: GameState,
    text: string,
    kind: LogEntry['kind'],
    now: () => number
) {
    state.log.push({
        id: state.log.length + 1,
        timestamp: now(),
        text,
        kind
    });
    if (state.log.length > MAX_LOG_ENTRIES)
        state.log.splice(0, state.log.length - MAX_LOG_ENTRIES);
}

function toast(
    state: GameState,
    text: string,
    tone: 'neutral' | 'gold' | 'crimson' | 'emerald' = 'neutral'
) {
    pushEvent(state, { type: 'toast', text, tone });
}

export function getPlayer(state: GameState, playerId: string): PlayerState | undefined {
    return state.players.find(p => p.id === playerId);
}

export function getCurrentPlayer(state: GameState): PlayerState | undefined {
    const id = state.turnOrder[state.currentTurnIndex];
    return id ? getPlayer(state, id) : undefined;
}

export function getActivePlayers(state: GameState): Array<PlayerState> {
    return state.players.filter(p => p.alive);
}

export function getHeldCard(player: PlayerState, kind: 'top' | 'bottom'): CardInstance | null {
    return kind === 'top' ? player.topCard : player.bottomCard;
}

function setHeldCard(player: PlayerState, card: CardInstance) {
    if (card.kind === 'top')
        player.topCard = card;
    else
        player.bottomCard = card;
}

export function createInitialGameState(
    roomId: string,
    opts: EngineOptions = {}
): GameState {
    const rng = opts.rng ?? Math.random;
    const now = opts.now ?? Date.now;
    return {
        roomId,
        status: 'lobby',
        phase: 'A',
        sunHolderId: null,
        players: [],
        turnOrder: [],
        currentTurnIndex: 0,
        turnNumber: 1,
        turnStage: 'AWAITING_ROLL',
        turnDeadline: now() + CONFIG.RULES.TURN_TIMER_SECONDS * 1000,
        shopInflation: 0,
        lastRoll: null,
        reachableOptions: {},
        decks: createInitialDecks(rng),
        pendingPrompt: null,
        pendingQueue: [],
        log: [],
        chat: [],
        winnerId: null,
        eventSeq: 0,
        recentEvents: []
    };
}

export function addPlayerToLobby(
    state: GameState,
    playerId: string,
    name: string,
    isBot = false,
    opts: EngineOptions = {}
): { ok: boolean; error?: string } {
    const now = opts.now ?? Date.now;
    const existing = getPlayer(state, playerId);
    if (existing) {
        existing.connected = true;
        existing.disconnectedAt = null;
        if (name.trim()) existing.name = name.trim().slice(0, 20);
        return { ok: true };
    }

    if (state.status !== 'lobby')
        return { ok: false, error: 'Game has already started.' };


    let assignedSlot: (0 | 1 | 2 | 3) | null = null;
    let replacedBotName: string | null = null;

    if (!isBot)
        // Human players replace bots on join, inheriting the bot's tower slot
        for (let i = state.players.length - 1; i >= 0; i--)
            if (state.players[i].isBot) {
                const [removedBot] = state.players.splice(i, 1);
                assignedSlot = removedBot.slot;
                replacedBotName = removedBot.name;
                break;
            }


    if (assignedSlot === null) {
        if (state.players.length >= CONFIG.MAX_PLAYERS)
            return { ok: false, error: 'Room is full.' };

        assignedSlot = getNextFreeSlot(state.players);
    }

    if (assignedSlot === null)
        return { ok: false, error: 'No tower slots available.' };


    const isHost = !isBot && !state.players.some(p => p.isHost);
    const cleanName = (name.trim() || `Player ${state.players.length + 1}`).slice(0, 20);
    const tower = getTowerBySlot(assignedSlot);

    state.players.push({
        id: playerId,
        name: cleanName,
        isHost,
        isBot,
        ready: isBot,
        connected: true,
        disconnectedAt: null,
        slot: assignedSlot,
        nodeId: tower.baseNodeId,
        alive: true,
        topCard: null,
        bottomCard: null,
        dreamCards: [],
        skipNextMove: false,
        nextMoveBonus: 0,
        nextCombatBonus: 0,
        vengeanceTargets: []
    });

    pushEvent(state, { type: 'player_joined', playerId, playerName: cleanName });
    addLog(
        state,
        replacedBotName
            ? `${cleanName} joined and replaced ${replacedBotName} (${tower.shortLabel}).`
            : `${cleanName} joined (${tower.shortLabel}).`,
        'system',
        now
    );
    return { ok: true };
}

export function setPlayerConnection(
    state: GameState,
    playerId: string,
    connected: boolean,
    opts: EngineOptions = {}
) {
    const now = opts.now ?? Date.now;
    const player = getPlayer(state, playerId);
    if (!player) return;

    player.connected = connected;
    player.disconnectedAt = connected ? null : now();

    if (!connected && state.status === 'lobby') {
        state.players = state.players.filter(p => p.id !== playerId);
        if (player.isHost) {
            const nextHuman = state.players.find(p => !p.isBot);
            if (nextHuman) nextHuman.isHost = true;
        }
        addLog(state, `${player.name} left the lobby.`, 'system', now);
    } else if (!connected && state.status === 'playing')
        addLog(state, `${player.name} disconnected.`, 'system', now);
    else if (connected && state.status === 'playing')
        addLog(state, `${player.name} reconnected.`, 'system', now);
}

function discardCard(state: GameState, card: CardInstance) {
    if (card.kind === 'top')
        if (card.shopExclusive)
            state.decks.topShop.push(card);
        else
            state.decks.topDeck.push(card);

    else if (card.kind === 'bottom')
        if (card.shopExclusive)
            state.decks.bottomShop.push(card);
        else
            state.decks.bottomDeck.push(card);

    else
        state.decks.dreamDeck.push(card);
}

function drawFromDeck(state: GameState, kind: CardKind): CardInstance | null {
    if (kind === 'top') return state.decks.topDeck.shift() ?? null;
    if (kind === 'bottom') return state.decks.bottomDeck.shift() ?? null;
    return state.decks.dreamDeck.shift() ?? null;
}

function grantDreamCards(
    state: GameState,
    player: PlayerState,
    baseAmount: number,
    now: () => number,
    applyDoubleEffect = true
) {
    const multiplier =
        applyDoubleEffect && player.bottomCard?.effect.type === 'double_dreams_move_penalty' ? 2 : 1;
    const total = baseAmount * multiplier;
    let granted = 0;

    for (let i = 0; i < total; i++) {
        const card = drawFromDeck(state, 'dream');
        if (!card) break;
        player.dreamCards.push(card);
        granted += 1;
        pushEvent(state, {
            type: 'card_transfer',
            kind: 'dream',
            cardName: card.description,
            count: 1,
            from: 'deck_dream',
            to: player.id
        });
    }

    if (granted > 0) {
        const label = granted === 1 ? 'a Dream Card' : `${granted} Dream Cards`;
        toast(state, `${player.name} obtained ${label}`, 'neutral');
        addLog(state, `${player.name} obtained ${label}.`, 'action', now);
    }
}

function spendDreamCards(state: GameState, player: PlayerState, cost: number): boolean {
    if (player.dreamCards.length < cost) return false;
    for (let i = 0; i < cost; i++) {
        const spent = player.dreamCards.pop();
        if (spent)
            state.decks.dreamDeck.push(spent);
    }
    return true;
}

function teleportAllToBases(state: GameState, now: () => number, announce = true) {
    for (const p of state.players) {
        if (!p.alive) continue;
        const baseId = getTowerBySlot(p.slot).baseNodeId;
        if (p.nodeId !== baseId) {
            p.nodeId = baseId;
            pushEvent(state, {
                type: 'piece_move',
                playerId: p.id,
                path: [baseId],
                isTeleport: true
            });
        }
    }
    if (announce)
        addLog(state, 'All surviving players were teleported back to their bases.', 'phase', now);
}

function triggerPhaseB(state: GameState, buyer: PlayerState, now: () => number) {
    state.phase = 'B';
    state.sunHolderId = buyer.id;
    pushEvent(state, {
        type: 'card_transfer',
        kind: 'sun',
        from: 'sun_center',
        to: buyer.id
    });
    toast(state, `${buyer.name} bought the sun token!`, 'gold');
    addLog(state, `${buyer.name} claimed the Sun Token! Phase B begins.`, 'phase', now);
    if (buyer.nodeId !== SUN_NODE_ID) {
        buyer.nodeId = SUN_NODE_ID;
        pushEvent(state, {
            type: 'piece_move',
            playerId: buyer.id,
            path: [SUN_NODE_ID],
            isTeleport: true
        });
    }
    for (const p of state.players) {
        if (!p.alive || p.id === buyer.id) continue;
        const baseId = getTowerBySlot(p.slot).baseNodeId;
        if (p.nodeId !== baseId) {
            p.nodeId = baseId;
            pushEvent(state, {
                type: 'piece_move',
                playerId: p.id,
                path: [baseId],
                isTeleport: true
            });
        }
    }
    addLog(state, `${buyer.name} was teleported to the center and all other players to their towers.`, 'phase', now);
    toast(state, `${buyer.name} teleported to the center`, 'gold');
}

function handlePlayerElimination(
    state: GameState,
    killer: PlayerState,
    victim: PlayerState,
    now: () => number
) {
    victim.alive = false;
    const victimBaseId = getTowerBySlot(victim.slot).baseNodeId;

    pushEvent(state, {
        type: 'player_killed',
        killerId: killer.id,
        victimId: victim.id,
        nodeId: victimBaseId
    });
    toast(state, `${killer.name} killed ${victim.name}`, 'crimson');
    addLog(state, `${killer.name} besieged ${victim.name}'s tower and eliminated them!`, 'phase', now);

    // Steal all dream cards
    if (victim.dreamCards.length > 0) {
        const count = victim.dreamCards.length;
        killer.dreamCards.push(...victim.dreamCards);
        victim.dreamCards = [];
        pushEvent(state, {
            type: 'card_transfer',
            kind: 'dream',
            count,
            from: victim.id,
            to: killer.id
        });
        toast(state, `${killer.name} stole ${count} Dream Card${count > 1 ? 's' : ''} from ${victim.name}`, 'gold');
    }

    // Steal top card (if killer already holds one, queue picker)
    const queuedPickers: Array<QueuedStep> = [];
    const stolenTop = victim.topCard;
    victim.topCard = null;
    if (stolenTop) {
        pushEvent(state, {
            type: 'card_transfer',
            kind: 'top',
            from: victim.id,
            to: killer.id
        });
        if (!getHeldCard(killer, 'top'))
            setHeldCard(killer, stolenTop);
        else
            queuedPickers.push({
                type: 'prompt_card_picker',
                playerId: killer.id,
                cardKind: 'top',
                incomingCards: [stolenTop],
                reason: `Stolen Top Card from ${victim.name}`
            });
    }

    // Steal bottom card (if killer already holds one, queue picker sequentially)
    const stolenBottom = victim.bottomCard;
    victim.bottomCard = null;
    if (stolenBottom) {
        pushEvent(state, {
            type: 'card_transfer',
            kind: 'bottom',
            from: victim.id,
            to: killer.id
        });
        if (!getHeldCard(killer, 'bottom'))
            setHeldCard(killer, stolenBottom);
        else
            queuedPickers.push({
                type: 'prompt_card_picker',
                playerId: killer.id,
                cardKind: 'bottom',
                incomingCards: [stolenBottom],
                reason: `Stolen Bottom Card from ${victim.name}`
            });
    }

    // Check victory
    const survivors = getActivePlayers(state);
    if (survivors.length <= 1) {
        state.status = 'gameover';
        state.winnerId = survivors[0]?.id ?? killer.id;
        state.pendingPrompt = null;
        state.pendingQueue = [];
        addLog(state, `${killer.name} is the last player standing and wins the game.`, 'phase', now);
        return;
    }

    // Reset to Phase A
    state.phase = 'A';
    state.sunHolderId = null;
    pushEvent(state, {
        type: 'card_transfer',
        kind: 'sun',
        from: killer.id,
        to: 'sun_center'
    });
    addLog(state, 'The Sun Token returns to the center. Phase A begins.', 'phase', now);

    if (CONFIG.RULES.TELEPORT_ALL_TO_BASE_ON_PHASE_A_RESET)
        teleportAllToBases(state, now, true);


    // Replace remaining movement steps with only the queued stolen card pickers
    state.pendingQueue = queuedPickers;
}

function advanceQueue(state: GameState, opts: EngineOptions) {
    const rng = opts.rng ?? Math.random;
    const now = opts.now ?? Date.now;

    if (state.status !== 'playing' || state.pendingPrompt)
        return;


    while (state.pendingQueue.length > 0) {
        const step = state.pendingQueue.shift()!;

        if (step.type === 'check_force_clash') {
            const holder = getPlayer(state, step.holderId);
            const passer = getPlayer(state, step.passerId);
            if (
                holder?.alive &&
                passer?.alive &&
                holder.bottomCard?.effect.type === 'force_clash_passby'
            ) {
                state.pendingPrompt = {
                    type: 'force_clash',
                    holderId: holder.id,
                    passerId: passer.id,
                    nodeId: step.nodeId
                };
                return;
            }
            continue;
        }

        if (step.type === 'prompt_buy_sun') {
            const player = getPlayer(state, step.playerId);
            if (state.phase === 'A' && player?.alive) {
                const cost = getEffectiveCost(CONFIG.RULES.SUN_TOKEN_COST, player.bottomCard);
                if (player.dreamCards.length >= cost) {
                    state.pendingPrompt = {
                        type: 'buy_sun',
                        playerId: player.id,
                        cost
                    };
                    return;
                }
            }
            continue;
        }

        if (step.type === 'prompt_shop') {
            const player = getPlayer(state, step.playerId);
            const pool = step.shopKind === 'top' ? state.decks.topShop : state.decks.bottomShop;
            if (player?.alive && pool.length > 0) {
                const cost = getEffectiveCost(CONFIG.RULES.SHOP_CARD_COST + state.shopInflation, player.bottomCard);
                state.pendingPrompt = {
                    type: 'shop',
                    playerId: player.id,
                    shopKind: step.shopKind,
                    cost
                };
                return;
            }
            continue;
        }

        if (step.type === 'prompt_card_picker') {
            const player = getPlayer(state, step.playerId);
            if (!player?.alive) continue;
            const existing = getHeldCard(player, step.cardKind);
            if (!existing && step.incomingCards.length === 1) {
                setHeldCard(player, step.incomingCards[0]);
                continue;
            }
            state.pendingPrompt = {
                type: 'card_picker',
                playerId: player.id,
                cardKind: step.cardKind,
                incomingCards: step.incomingCards,
                existingCard: existing,
                reason: step.reason
            };
            return;
        }

        if (step.type === 'prompt_clash_steal') {
            const winner = getPlayer(state, step.winnerId);
            const loser = getPlayer(state, step.loserId);
            if (!winner?.alive || !loser?.alive) continue;
            const canStealTop = Boolean(loser.topCard);
            const canStealBottom = Boolean(loser.bottomCard);
            const dreamCount = Math.min(CONFIG.RULES.CLASH_MAX_DREAM_STEAL, loser.dreamCards.length);
            const canStealSun = state.sunHolderId === loser.id;

            if (!canStealTop && !canStealBottom && dreamCount === 0 && !canStealSun)
                continue;


            state.pendingPrompt = {
                type: 'clash_steal',
                winnerId: winner.id,
                loserId: loser.id,
                canStealTop,
                canStealBottom,
                dreamCount,
                canStealSun
            };
            return;
        }

        if (step.type === 'resolve_landing') {
            const player = getPlayer(state, step.playerId);
            if (!player?.alive) continue;

            // 0-step movement (e.g. -2 penalty rolling 1 or 2) stays put without re-triggering the same space
            if (step.steps === 0)
                continue;


            const node = getNode(step.nodeId);

            // Phase B enemy base siege
            if (
                state.phase === 'B' &&
                state.sunHolderId === player.id &&
                node.type === 'base' &&
                node.baseSlot !== undefined &&
                node.baseSlot !== player.slot
            ) {
                const victim = state.players.find(p => p.alive && p.slot === node.baseSlot);
                if (victim) {
                    handlePlayerElimination(state, player, victim, now);
                    if ((state.status as GameStatus) === 'gameover') return;
                    continue;
                }
            }

            // Colored space card draws
            if (node.type === 'blue')
                grantDreamCards(state, player, 1, now);
            else if (node.type === 'gray' && player.bottomCard?.effect.type === 'gray_space_dream')
                grantDreamCards(state, player, player.bottomCard.effect.amount, now);
            else if (node.type === 'red') {
                const drawn = drawFromDeck(state, 'top');
                if (drawn) {
                    pushEvent(state, {
                        type: 'card_transfer',
                        kind: 'top',
                        from: 'deck_top',
                        to: player.id
                    });
                    const existingTop = getHeldCard(player, 'top');
                    if (!existingTop) {
                        setHeldCard(player, drawn);
                        toast(state, `${player.name} obtained a Top Card`, 'crimson');
                        addLog(state, `${player.name} drew a Top Card.`, 'action', now);
                    } else {
                        state.pendingPrompt = {
                            type: 'card_picker',
                            playerId: player.id,
                            cardKind: 'top',
                            incomingCards: [drawn],
                            existingCard: existingTop,
                            reason: 'Drew a new Top Card'
                        };
                        // Still queue clashes on this space after picker resolves
                        const opponentsHere = state.players.filter(
                            p => p.alive && p.id !== player.id && p.nodeId === step.nodeId
                        );
                        for (const opp of opponentsHere)
                            state.pendingQueue.push({
                                type: 'resolve_clash',
                                attackerId: player.id,
                                defenderId: opp.id,
                                nodeId: step.nodeId
                            });

                        return;
                    }
                }
            } else if (node.type === 'green') {
                const drawn = drawFromDeck(state, 'bottom');
                if (drawn) {
                    pushEvent(state, {
                        type: 'card_transfer',
                        kind: 'bottom',
                        from: 'deck_bottom',
                        to: player.id
                    });
                    const existingBottom = getHeldCard(player, 'bottom');
                    if (!existingBottom) {
                        setHeldCard(player, drawn);
                        toast(state, `${player.name} obtained a Bottom Card`, 'emerald');
                        addLog(state, `${player.name} drew a Bottom Card.`, 'action', now);
                    } else {
                        state.pendingPrompt = {
                            type: 'card_picker',
                            playerId: player.id,
                            cardKind: 'bottom',
                            incomingCards: [drawn],
                            existingCard: existingBottom,
                            reason: 'Drew a new Bottom Card'
                        };
                        const opponentsHere = state.players.filter(
                            p => p.alive && p.id !== player.id && p.nodeId === step.nodeId
                        );
                        for (const opp of opponentsHere)
                            state.pendingQueue.push({
                                type: 'resolve_clash',
                                attackerId: player.id,
                                defenderId: opp.id,
                                nodeId: step.nodeId
                            });

                        return;
                    }
                }
            }

            // Check for clash with any other alive player on this node
            const opponentsHere = state.players.filter(
                p => p.alive && p.id !== player.id && p.nodeId === step.nodeId
            );
            for (const opp of opponentsHere)
                state.pendingQueue.push({
                    type: 'resolve_clash',
                    attackerId: player.id,
                    defenderId: opp.id,
                    nodeId: step.nodeId
                });

            continue;
        }

        if (step.type === 'resolve_clash') {
            const attacker = getPlayer(state, step.attackerId);
            const defender = getPlayer(state, step.defenderId);
            if (!attacker?.alive || !defender?.alive) continue;

            if (defender.bottomCard?.effect.type === 'avoid_combat') {
                state.pendingPrompt = {
                    type: 'avoid_combat',
                    defenderId: defender.id,
                    attackerId: attacker.id,
                    nodeId: step.nodeId
                };
                return;
            }

            executeClash(state, attacker, defender, false, { rng, now });
            if (state.pendingPrompt || (state.status as GameStatus) === 'gameover') return;
        }
    }

    state.turnStage = 'POST_ACTION';
}

function getCombatBonus(player: PlayerState): number {
    let bonus = player.nextCombatBonus;
    if (player.topCard?.effect.type === 'combat_bonus')
        bonus += player.topCard.effect.delta;

    return bonus;
}

function executeClash(
    state: GameState,
    attacker: PlayerState,
    defender: PlayerState,
    isRematch: boolean,
    opts: EngineOptions
) {
    const rng = opts.rng ?? Math.random;
    const now = opts.now ?? Date.now;

    // Check instant-win vengeance marks first
    const atkVengeance = attacker.vengeanceTargets.find(v => v.targetId === defender.id);
    const defVengeance = defender.vengeanceTargets.find(v => v.targetId === attacker.id);
    if (atkVengeance && !defVengeance) {
        attacker.vengeanceTargets = attacker.vengeanceTargets.filter(v => v.targetId !== defender.id);
        pushEvent(state, {
            type: 'clash_roll',
            attackerId: attacker.id,
            attackerName: attacker.name,
            defenderId: defender.id,
            defenderName: defender.name,
            attackerRolls: [6],
            attackerUsed: 6,
            attackerBonus: 0,
            attackerTotal: 6,
            defenderRolls: [1],
            defenderUsed: 1,
            defenderBonus: 0,
            defenderTotal: 1,
            winnerId: attacker.id,
            reason: 'Instant win within 3 turns',
            isRematch
        });
        resolveClashOutcome(state, attacker, defender, isRematch, opts);
        return;
    }
    if (defVengeance && !atkVengeance) {
        defender.vengeanceTargets = defender.vengeanceTargets.filter(v => v.targetId !== attacker.id);
        pushEvent(state, {
            type: 'clash_roll',
            attackerId: attacker.id,
            attackerName: attacker.name,
            defenderId: defender.id,
            defenderName: defender.name,
            attackerRolls: [1],
            attackerUsed: 1,
            attackerBonus: 0,
            attackerTotal: 1,
            defenderRolls: [6],
            defenderUsed: 6,
            defenderBonus: 0,
            defenderTotal: 6,
            winnerId: defender.id,
            reason: 'Instant win within 3 turns',
            isRematch
        });
        resolveClashOutcome(state, defender, attacker, isRematch, opts);
        return;
    }

    const lowerWins =
        attacker.topCard?.effect.type === 'lower_wins' ||
        defender.topCard?.effect.type === 'lower_wins';
    const atkTieWin = attacker.topCard?.effect.type === 'win_on_tie';
    const defTieWin = defender.topCard?.effect.type === 'win_on_tie';

    const atkBonus = getCombatBonus(attacker);
    const defBonus = getCombatBonus(defender);

    let winner: PlayerState | null = null;
    let loser: PlayerState | null = null;
    let atkRolls: Array<number> = [];
    let defRolls: Array<number> = [];
    let atkUsed = 0;
    let defUsed = 0;
    let atkTotal = 0;
    let defTotal = 0;
    let reason = lowerWins ? 'Lower roll wins' : 'Higher roll wins';

    for (let attempt = 0; attempt < 25; attempt++) {
        atkRolls =
            attacker.topCard?.effect.type === 'roll_twice_higher'
                ? [rollD6(rng), rollD6(rng)]
                : [rollD6(rng)];
        defRolls =
            defender.topCard?.effect.type === 'roll_twice_higher'
                ? [rollD6(rng), rollD6(rng)]
                : [rollD6(rng)];

        atkUsed = Math.max(...atkRolls);
        defUsed = Math.max(...defRolls);
        atkTotal = atkUsed + atkBonus;
        defTotal = defUsed + defBonus;

        if (atkTotal === defTotal) {
            if (atkTieWin && !defTieWin) {
                winner = attacker;
                loser = defender;
                reason = `${attacker.name} wins ties`;
                break;
            }
            if (defTieWin && !atkTieWin) {
                winner = defender;
                loser = attacker;
                reason = `${defender.name} wins ties`;
                break;
            }
            continue;
        }

        const attackerWins = lowerWins ? atkTotal < defTotal : atkTotal > defTotal;
        winner = attackerWins ? attacker : defender;
        loser = attackerWins ? defender : attacker;
        break;
    }

    if (!winner || !loser) {
        winner = attacker;
        loser = defender;
    }

    // Check loser's one-time restart battle effect BEFORE consuming nextCombatBonus
    if (!isRematch && loser.topCard?.effect.type === 'lose_restart_once') {
        toast(state, `${loser.name} restarted the clash!`, 'crimson');
        addLog(state, `${loser.name} restarted the clash.`, 'clash', now);
        executeClash(state, attacker, defender, true, opts);
        return;
    }

    attacker.nextCombatBonus = 0;
    defender.nextCombatBonus = 0;

    pushEvent(state, {
        type: 'clash_roll',
        attackerId: attacker.id,
        attackerName: attacker.name,
        defenderId: defender.id,
        defenderName: defender.name,
        attackerRolls: atkRolls,
        attackerUsed: atkUsed,
        attackerBonus: atkBonus,
        attackerTotal: atkTotal,
        defenderRolls: defRolls,
        defenderUsed: defUsed,
        defenderBonus: defBonus,
        defenderTotal: defTotal,
        winnerId: winner.id,
        reason,
        isRematch
    });

    resolveClashOutcome(state, winner, loser, isRematch, opts);
}

function resolveClashOutcome(
    state: GameState,
    winner: PlayerState,
    loser: PlayerState,
    _isRematch: boolean,
    opts: EngineOptions
) {
    const now = opts.now ?? Date.now;
    toast(state, `${winner.name} won the clash!`, 'gold');
    addLog(state, `${winner.name} defeated ${loser.name} in a clash.`, 'clash', now);

    // Capture both cards before swap effects mutate them
    const winnerTop = winner.topCard;
    const loserTop = loser.topCard;

    // Loser trigger effects
    if (loserTop?.effect.type === 'lose_next_combat_bonus')
        loser.nextCombatBonus += loserTop.effect.delta;
    else if (loserTop?.effect.type === 'lose_vengeance_instant_win')
        loser.vengeanceTargets.push({
            targetId: winner.id,
            turnsRemaining: loserTop.effect.turns
        });
    else if (loserTop?.effect.type === 'lose_swap_top' && winner.topCard) {
        const temp = winner.topCard;
        winner.topCard = loser.topCard;
        loser.topCard = temp;
        pushEvent(state, { type: 'card_transfer', kind: 'top', from: loser.id, to: winner.id });
        pushEvent(state, { type: 'card_transfer', kind: 'top', from: winner.id, to: loser.id });
        toast(state, `${loser.name} swapped Top Cards with ${winner.name}`, 'crimson');
        addLog(state, `${loser.name} forced a Top Card swap with ${winner.name}.`, 'clash', now);
    }

    // Winner automatic effects
    if (winnerTop?.effect.type === 'win_freeze_opponent') {
        loser.skipNextMove = true;
        addLog(state, `${loser.name} cannot move on their next turn.`, 'clash', now);
    } else if (winnerTop?.effect.type === 'win_next_move_bonus')
        winner.nextMoveBonus += winnerTop.effect.delta;
    else if (winnerTop?.effect.type === 'win_steal_top_free' && loser.topCard) {
        stealTopFromLoser(state, winner, loser, now, false);
        // Queue standard clash steal afterward for any remaining stealable resources
        if (state.pendingPrompt) {
            state.pendingQueue.unshift({
                type: 'prompt_clash_steal',
                winnerId: winner.id,
                loserId: loser.id
            });
            return;
        }
    } else if (winnerTop?.effect.type === 'win_steal_bottom_free' && loser.bottomCard) {
        stealBottomFromLoser(state, winner, loser, now, false);
        if (state.pendingPrompt) {
            state.pendingQueue.unshift({
                type: 'prompt_clash_steal',
                winnerId: winner.id,
                loserId: loser.id
            });
            return;
        }
    } else if (winnerTop?.effect.type === 'win_take_each_resource') {
        let stoleAnything = false;
        if (loser.dreamCards.length > 0) {
            const taken = loser.dreamCards.pop()!;
            winner.dreamCards.push(taken);
            stoleAnything = true;
            pushEvent(state, {
                type: 'card_transfer',
                kind: 'dream',
                count: 1,
                from: loser.id,
                to: winner.id
            });
            toast(state, `${winner.name} stole a Dream Card from ${loser.name}`, 'gold');
        }
        if (state.sunHolderId === loser.id) {
            state.sunHolderId = winner.id;
            stoleAnything = true;
            pushEvent(state, { type: 'card_transfer', kind: 'sun', from: loser.id, to: winner.id });
            toast(state, `${winner.name} stole the Sun Token from ${loser.name}`, 'gold');
        }
        const extraPickers: Array<QueuedStep> = [];
        if (loser.bottomCard) {
            stoleAnything = true;
            const queued = stealBottomFromLoser(state, winner, loser, now, true);
            if (queued) extraPickers.push(queued);
        }
        if (loser.topCard) {
            stoleAnything = true;
            const queued = stealTopFromLoser(state, winner, loser, now, true);
            if (queued) extraPickers.push(queued);
        }
        if (extraPickers.length > 0) {
            state.pendingQueue.unshift(...extraPickers);
            advanceQueue(state, opts);
            return;
        }
        if (!stoleAnything) {
            toast(state, `${loser.name} had nothing to steal...`, 'neutral');
            addLog(state, `${loser.name} had nothing to steal.`, 'clash', now);
        }
        return;
    }

    // Standard steal modal
    const canStealTop = Boolean(loser.topCard);
    const canStealBottom = Boolean(loser.bottomCard);
    const dreamCount = Math.min(CONFIG.RULES.CLASH_MAX_DREAM_STEAL, loser.dreamCards.length);
    const canStealSun = state.sunHolderId === loser.id;

    if (!canStealTop && !canStealBottom && dreamCount === 0 && !canStealSun) {
        toast(state, `${loser.name} had nothing to steal...`, 'neutral');
        addLog(state, `${loser.name} had nothing to steal.`, 'clash', now);
        return;
    }

    state.pendingPrompt = {
        type: 'clash_steal',
        winnerId: winner.id,
        loserId: loser.id,
        canStealTop,
        canStealBottom,
        dreamCount,
        canStealSun
    };
}

function stealTopFromLoser(
    state: GameState,
    winner: PlayerState,
    loser: PlayerState,
    now: () => number,
    returnAsQueuedStep = false
): QueuedStep | null {
    const stolen = loser.topCard;
    if (!stolen) return null;
    loser.topCard = null;
    pushEvent(state, {
        type: 'card_transfer',
        kind: 'top',
        from: loser.id,
        to: winner.id
    });
    toast(state, `${winner.name} stole a Top Card from ${loser.name}`, 'crimson');
    addLog(state, `${winner.name} stole a Top Card from ${loser.name}.`, 'clash', now);

    const existing = getHeldCard(winner, 'top');
    if (!existing) {
        setHeldCard(winner, stolen);
        return null;
    }
    if (returnAsQueuedStep)
        return {
            type: 'prompt_card_picker',
            playerId: winner.id,
            cardKind: 'top',
            incomingCards: [stolen],
            reason: `Stolen Top Card from ${loser.name}`
        };

    state.pendingPrompt = {
        type: 'card_picker',
        playerId: winner.id,
        cardKind: 'top',
        incomingCards: [stolen],
        existingCard: existing,
        reason: `Stolen Top Card from ${loser.name}`
    };
    return null;
}

function stealBottomFromLoser(
    state: GameState,
    winner: PlayerState,
    loser: PlayerState,
    now: () => number,
    returnAsQueuedStep = false
): QueuedStep | null {
    const stolen = loser.bottomCard;
    if (!stolen) return null;
    loser.bottomCard = null;
    pushEvent(state, {
        type: 'card_transfer',
        kind: 'bottom',
        from: loser.id,
        to: winner.id
    });
    toast(state, `${winner.name} stole a Bottom Card from ${loser.name}`, 'emerald');
    addLog(state, `${winner.name} stole a Bottom Card from ${loser.name}.`, 'clash', now);

    const existing = getHeldCard(winner, 'bottom');
    if (!existing) {
        setHeldCard(winner, stolen);
        return null;
    }
    if (returnAsQueuedStep)
        return {
            type: 'prompt_card_picker',
            playerId: winner.id,
            cardKind: 'bottom',
            incomingCards: [stolen],
            reason: `Stolen Bottom Card from ${loser.name}`
        };

    state.pendingPrompt = {
        type: 'card_picker',
        playerId: winner.id,
        cardKind: 'bottom',
        incomingCards: [stolen],
        existingCard: existing,
        reason: `Stolen Bottom Card from ${loser.name}`
    };
    return null;
}

function beginNextTurn(state: GameState, opts: EngineOptions) {
    const now = opts.now ?? Date.now;
    if (state.status !== 'playing') return;

    const total = state.turnOrder.length;
    for (let step = 1; step <= total; step++) {
        const nextIdx = (state.currentTurnIndex + step) % total;
        const nextId = state.turnOrder[nextIdx];
        const nextPlayer = getPlayer(state, nextId);
        if (nextPlayer?.alive) {
            state.currentTurnIndex = nextIdx;
            state.turnNumber += 1;
            state.lastRoll = null;
            state.reachableOptions = {};
            state.pendingPrompt = null;
            state.pendingQueue = [];
            state.turnDeadline = now() + CONFIG.RULES.TURN_TIMER_SECONDS * 1000;

            // Tick vengeance durations
            nextPlayer.vengeanceTargets = nextPlayer.vengeanceTargets
                .map(v => ({ ...v, turnsRemaining: v.turnsRemaining - 1 }))
                .filter(v => v.turnsRemaining > 0);

            if (nextPlayer.skipNextMove) {
                nextPlayer.skipNextMove = false;
                toast(state, `${nextPlayer.name} cannot move, skipping turn...`, 'crimson');
                addLog(state, `${nextPlayer.name} cannot move and skips their turn.`, 'action', now);
                state.turnStage = 'POST_ACTION';
                return;
            }

            state.turnStage = 'AWAITING_ROLL';
            return;
        }
    }
}

export function canUseActiveBottomAbility(state: GameState, playerId: string): boolean {
    if (state.status !== 'playing' || state.pendingPrompt) return false;
    const current = getCurrentPlayer(state);
    if (!current || current.id !== playerId || state.turnStage !== 'POST_ACTION') return false;
    const eff = current.bottomCard?.effect;
    if (!eff) return false;
    if (eff.type === 'active_teleport_base') return true;
    if (eff.type === 'active_swap_closest')
        return findClosestSwapCandidates(state, current).length > 0;

    return false;
}

export function findClosestSwapCandidates(state: GameState, player: PlayerState): Array<PlayerState> {
    const maxDist = CONFIG.RULES.SWAP_CLOSEST_MAX_DISTANCE;
    let minDist = Infinity;
    const distances: Array<{ p: PlayerState; dist: number }> = [];

    for (const other of state.players) {
        if (!other.alive || other.id === player.id) continue;
        const d = shortestDistance(player.nodeId, other.nodeId);
        if (d > 0 && d <= maxDist) {
            distances.push({ p: other, dist: d });
            if (d < minDist) minDist = d;
        }
    }
    return distances.filter(x => x.dist === minDist).map(x => x.p);
}

function getPassBlockerNodes(state: GameState, player: PlayerState): Set<number> {
    const alwaysClash = CONFIG.RULES.CLASH_WHEN_PASSING || state.sunHolderId === player.id;
    const nodes = new Set<number>();
    for (const other of state.players)
        if (
            other.alive &&
            other.id !== player.id &&
            (alwaysClash || other.id === state.sunHolderId)
        )
            nodes.add(other.nodeId);
    return nodes;
}

function stopAtFirstBlocker(option: ReachableOption, blockerNodes: Set<number>): ReachableOption {
    let idx = -1;
    for (let i = 1; i < option.path.length - 1; i++)
        if (blockerNodes.has(option.path[i])) {
            idx = i;
            break;
        }
    if (idx === -1) return option;

    const path = option.path.slice(0, idx + 1);
    const reached = path.slice(1);
    return {
        targetNodeId: path[idx],
        path,
        steps: path.length - 1,
        passedSun: reached.includes(SUN_NODE_ID),
        passedTopShop: reached.includes(TOP_SHOP_NODE_ID),
        passedBottomShop: reached.includes(BOTTOM_SHOP_NODE_ID),
        isEnemyBaseKill: false
    };
}

function optionScore(opt: ReachableOption): number {
    return (opt.passedSun ? 4 : 0) +
        (opt.passedTopShop ? 2 : 0) +
        (opt.passedBottomShop ? 2 : 0) +
        (opt.isEnemyBaseKill ? 8 : 0);
}

export function canAffordSunNow(state: GameState, playerId: string): boolean {
    if (state.status !== 'playing' || state.phase !== 'A') return false;
    const current = getCurrentPlayer(state);
    if (!current || current.id !== playerId || current.nodeId !== SUN_NODE_ID) return false;
    const cost = getEffectiveCost(CONFIG.RULES.SUN_TOKEN_COST, current.bottomCard);
    return current.dreamCards.length >= cost;
}

function hasPostActionOptions(state: GameState, playerId: string): boolean {
    return canAffordSunNow(state, playerId) || canUseActiveBottomAbility(state, playerId);
}

function autoEndIdleTurns(state: GameState, opts: EngineOptions) {
    const limit = state.turnOrder.length;
    for (let i = 0; i < limit; i++) {
        if (state.status !== 'playing' || state.turnStage !== 'POST_ACTION') return;
        if (state.pendingPrompt || state.pendingQueue.length > 0) return;
        const current = getCurrentPlayer(state);
        if (!current || hasPostActionOptions(state, current.id)) return;
        beginNextTurn(state, opts);
    }
}

/**
  * Applies a validated action to the game state.
  */
export function applyGameAction(
    state: GameState,
    action: GameAction,
    opts: EngineOptions = {}
): { ok: boolean; error?: string } {
    const res = applyGameActionUnchecked(state, action, opts);
    if (res.ok) autoEndIdleTurns(state, opts);
    return res;
}

function applyGameActionUnchecked(
    state: GameState,
    action: GameAction,
    opts: EngineOptions
): { ok: boolean; error?: string } {
    const rng = opts.rng ?? Math.random;
    const now = opts.now ?? Date.now;

    if (action.type === 'send_chat') {
        const sender = getPlayer(state, action.playerId);
        const trimmed = action.text.trim().slice(0, 240);
        if (!sender || !trimmed) return { ok: false, error: 'Empty message.' };
        state.chat.push({
            id: state.chat.length + 1,
            senderId: sender.id,
            senderName: sender.name,
            text: trimmed,
            timestamp: now()
        });
        if (state.chat.length > MAX_CHAT_ENTRIES)
            state.chat.splice(0, state.chat.length - MAX_CHAT_ENTRIES);

        return { ok: true };
    }

    if (action.type === 'claim_slot') {
        if (state.status !== 'lobby') return { ok: false, error: 'Already started.' };
        const player = getPlayer(state, action.playerId);
        if (!player) return { ok: false, error: 'Unknown player.' };
        const taken = state.players.some(p => p.slot === action.slot && p.id !== player.id);
        if (taken) return { ok: false, error: 'Tower slot is already occupied.' };
        player.slot = action.slot;
        player.nodeId = getTowerBySlot(action.slot).baseNodeId;
        return { ok: true };
    }

    if (action.type === 'toggle_ready') {
        if (state.status !== 'lobby') return { ok: false, error: 'Already started.' };
        const player = getPlayer(state, action.playerId);
        if (!player) return { ok: false, error: 'Unknown player.' };
        player.ready = !player.ready;
        return { ok: true };
    }

    if (action.type === 'add_bot') {
        if (state.status !== 'lobby') return { ok: false, error: 'Already started.' };
        const caller = getPlayer(state, action.playerId);
        if (!caller?.isHost) return { ok: false, error: 'Only host can add bots.' };
        const usedNames = new Set(state.players.map(p => p.name));
        const botName =
            CONFIG.BOT_NAMES.find(n => !usedNames.has(n)) ?? `Golem ${state.players.length + 1}`;
        const botId = `bot_${Date.now()}_${Math.floor(rng() * 10000)}`;
        return addPlayerToLobby(state, botId, botName, true, opts);
    }

    if (action.type === 'remove_bot') {
        if (state.status !== 'lobby') return { ok: false, error: 'Already started.' };
        const caller = getPlayer(state, action.playerId);
        if (!caller?.isHost) return { ok: false, error: 'Only host can remove bots.' };
        const target = getPlayer(state, action.botId);
        if (!target?.isBot) return { ok: false, error: 'Target is not a bot.' };
        state.players = state.players.filter(p => p.id !== action.botId);
        return { ok: true };
    }

    if (action.type === 'start_game') {
        if (state.status !== 'lobby') return { ok: false, error: 'Game already started.' };
        const caller = getPlayer(state, action.playerId);
        if (!caller?.isHost) return { ok: false, error: 'Only the host can start the game.' };
        if (state.players.length < CONFIG.MIN_PLAYERS)
            return { ok: false, error: `Need at least ${CONFIG.MIN_PLAYERS} players to start.` };


        state.status = 'playing';
        state.phase = 'A';
        state.sunHolderId = null;
        state.decks = createInitialDecks(rng);
        state.turnOrder = shuffleCards(
            state.players.map(p => p.id),
            rng
        );
        state.currentTurnIndex = 0;
        state.turnNumber = 1;
        state.turnStage = 'AWAITING_ROLL';
        state.turnDeadline = now() + CONFIG.RULES.TURN_TIMER_SECONDS * 1000;
        state.shopInflation = 0;
        state.lastRoll = null;
        state.reachableOptions = {};
        state.pendingPrompt = null;
        state.pendingQueue = [];
        state.winnerId = null;

        for (const p of state.players) {
            p.alive = true;
            p.nodeId = getTowerBySlot(p.slot).baseNodeId;
            p.topCard = null;
            p.bottomCard = null;
            p.dreamCards = [];
            p.skipNextMove = false;
            p.nextMoveBonus = 0;
            p.nextCombatBonus = 0;
            p.vengeanceTargets = [];
        }

        const first = getCurrentPlayer(state);
        addLog(
            state,
            `Match started! Randomized turn order begins with ${first?.name ?? 'Player 1'}.`,
            'phase',
            now
        );
        return { ok: true };
    }

    if (action.type === 'restart_lobby') {
        const caller = getPlayer(state, action.playerId);
        if (!caller?.isHost) return { ok: false, error: 'Only the host can return to lobby.' };
        state.status = 'lobby';
        state.phase = 'A';
        state.sunHolderId = null;
        state.shopInflation = 0;
        state.winnerId = null;
        state.pendingPrompt = null;
        state.pendingQueue = [];
        state.reachableOptions = {};
        state.lastRoll = null;
        for (const p of state.players) {
            p.alive = true;
            p.ready = p.isBot;
            p.nodeId = getTowerBySlot(p.slot).baseNodeId;
            p.topCard = null;
            p.bottomCard = null;
            p.dreamCards = [];
        }
        return { ok: true };
    }

    if (state.status !== 'playing')
        return { ok: false, error: 'Game is not in progress.' };


    if (action.type === 'timeout_turn') {
        const current = getCurrentPlayer(state);
        if (current) {
            addLog(state, `${current.name}'s turn timed out.`, 'system', now);
            toast(state, `${current.name} timed out, passing turn`, 'neutral');
        }
        state.pendingPrompt = null;
        state.pendingQueue = [];
        beginNextTurn(state, opts);
        return { ok: true };
    }

    // Prompt responses first
    if (state.pendingPrompt) {
        const prompt = state.pendingPrompt;

        if (action.type === 'buy_sun_decision' && prompt.type === 'buy_sun') {
            if (action.playerId !== prompt.playerId) return { ok: false, error: 'Not your prompt.' };
            const player = getPlayer(state, action.playerId)!;
            state.pendingPrompt = null;
            if (action.buy && spendDreamCards(state, player, prompt.cost)) {
                triggerPhaseB(state, player, now);
                // Clear remaining path landing steps after teleporting to Phase B
                state.pendingQueue = [];
                state.turnStage = 'POST_ACTION';
                return { ok: true };
            }
            advanceQueue(state, opts);
            return { ok: true };
        }

        if (action.type === 'shop_decision' && prompt.type === 'shop') {
            if (action.playerId !== prompt.playerId) return { ok: false, error: 'Not your prompt.' };
            const player = getPlayer(state, action.playerId)!;
            state.pendingPrompt = null;

            if (action.cardUid) {
                const pool = prompt.shopKind === 'top' ? state.decks.topShop : state.decks.bottomShop;
                const idx = pool.findIndex(c => c.uid === action.cardUid);
                if (idx === -1) return { ok: false, error: 'Card not in shop.' };
                if (!spendDreamCards(state, player, prompt.cost))
                    return { ok: false, error: 'Not enough Dream Cards.' };

                const [bought] = pool.splice(idx, 1);
                state.shopInflation += CONFIG.RULES.SHOP_INFLATION_INCREASE;
                const cardLabel = bought.kind === 'top' ? 'Top Card' : 'Bottom Card';
                pushEvent(state, {
                    type: 'card_transfer',
                    kind: bought.kind,
                    from: prompt.shopKind === 'top' ? 'shop_top' : 'shop_bottom',
                    to: player.id
                });
                toast(state, `${player.name} obtained a ${cardLabel}`, 'gold');
                addLog(state, `${player.name} bought a ${cardLabel} from the shop.`, 'action', now);

                const existing = getHeldCard(player, bought.kind as 'top' | 'bottom');
                if (!existing)
                    setHeldCard(player, bought);
                else {
                    state.pendingPrompt = {
                        type: 'card_picker',
                        playerId: player.id,
                        cardKind: prompt.shopKind,
                        incomingCards: [bought],
                        existingCard: existing,
                        reason: 'Purchased from Shop'
                    };
                    return { ok: true };
                }
            }
            advanceQueue(state, opts);
            return { ok: true };
        }

        if (action.type === 'card_picker_decision' && prompt.type === 'card_picker') {
            if (action.playerId !== prompt.playerId) return { ok: false, error: 'Not your prompt.' };
            const player = getPlayer(state, action.playerId)!;
            const allOptions = [
                ...(prompt.existingCard ? [prompt.existingCard] : []),
                ...prompt.incomingCards
            ];
            const chosen = allOptions.find(c => c.uid === action.keepCardUid);
            if (!chosen) return { ok: false, error: 'Invalid card selection.' };

            for (const c of allOptions)
                if (c.uid !== chosen.uid)
                    discardCard(state, c);


            setHeldCard(player, chosen);

            state.pendingPrompt = null;
            advanceQueue(state, opts);
            return { ok: true };
        }

        if (action.type === 'avoid_combat_decision' && prompt.type === 'avoid_combat') {
            if (action.playerId !== prompt.defenderId) return { ok: false, error: 'Not your prompt.' };
            const defender = getPlayer(state, prompt.defenderId)!;
            const attacker = getPlayer(state, prompt.attackerId)!;
            state.pendingPrompt = null;

            if (action.avoid && defender.bottomCard?.effect.type === 'avoid_combat') {
                const consumed = defender.bottomCard;
                defender.bottomCard = null;
                discardCard(state, consumed);
                toast(state, `${defender.name} avoided combat!`, 'emerald');
                addLog(state, `${defender.name} avoided clashing with ${attacker.name}.`, 'clash', now);
                advanceQueue(state, opts);
                return { ok: true };
            }

            executeClash(state, attacker, defender, false, opts);
            if (!state.pendingPrompt) advanceQueue(state, opts);
            return { ok: true };
        }

        if (action.type === 'force_clash_decision' && prompt.type === 'force_clash') {
            if (action.playerId !== prompt.holderId) return { ok: false, error: 'Not your prompt.' };
            const holder = getPlayer(state, prompt.holderId)!;
            const passer = getPlayer(state, prompt.passerId)!;
            state.pendingPrompt = null;

            if (action.engage && holder.bottomCard?.effect.type === 'force_clash_passby') {
                const consumed = holder.bottomCard;
                holder.bottomCard = null;
                discardCard(state, consumed);
                addLog(state, `${holder.name} forced a clash with ${passer.name}.`, 'clash', now);
                state.pendingQueue.unshift({
                    type: 'resolve_clash',
                    attackerId: holder.id,
                    defenderId: passer.id,
                    nodeId: prompt.nodeId
                });
            }
            advanceQueue(state, opts);
            return { ok: true };
        }

        if (action.type === 'clash_steal_decision' && prompt.type === 'clash_steal') {
            if (action.playerId !== prompt.winnerId) return { ok: false, error: 'Not your prompt.' };
            const winner = getPlayer(state, prompt.winnerId)!;
            const loser = getPlayer(state, prompt.loserId)!;
            state.pendingPrompt = null;

            if (action.choice === 'top' && prompt.canStealTop)
                stealTopFromLoser(state, winner, loser, now);
            else if (action.choice === 'bottom' && prompt.canStealBottom)
                stealBottomFromLoser(state, winner, loser, now);
            else if (action.choice === 'dreams' && prompt.dreamCount > 0) {
                const taken = loser.dreamCards.splice(0, prompt.dreamCount);
                winner.dreamCards.push(...taken);
                pushEvent(state, {
                    type: 'card_transfer',
                    kind: 'dream',
                    count: taken.length,
                    from: loser.id,
                    to: winner.id
                });
                toast(
                    state,
                    `${winner.name} stole ${taken.length} Dream Card${taken.length > 1 ? 's' : ''} from ${loser.name}`,
                    'gold'
                );
                addLog(
                    state,
                    `${winner.name} stole ${taken.length} Dream Card${taken.length > 1 ? 's' : ''} from ${loser.name}.`,
                    'clash',
                    now
                );
            } else if (action.choice === 'sun' && prompt.canStealSun) {
                state.sunHolderId = winner.id;
                pushEvent(state, {
                    type: 'card_transfer',
                    kind: 'sun',
                    from: loser.id,
                    to: winner.id
                });
                toast(state, `${winner.name} stole the Sun Token from ${loser.name}`, 'gold');
                addLog(state, `${winner.name} seized the Sun Token from ${loser.name}!`, 'phase', now);
            } else
                return { ok: false, error: 'Invalid steal choice.' };


            if (!state.pendingPrompt) advanceQueue(state, opts);
            return { ok: true };
        }

        if (action.type === 'swap_target_decision' && prompt.type === 'swap_target') {
            if (action.playerId !== prompt.playerId) return { ok: false, error: 'Not your prompt.' };
            if (!prompt.candidatePlayerIds.includes(action.targetPlayerId))
                return { ok: false, error: 'Invalid swap target.' };

            const player = getPlayer(state, prompt.playerId)!;
            const target = getPlayer(state, action.targetPlayerId)!;
            state.pendingPrompt = null;

            if (player.bottomCard?.effect.type === 'active_swap_closest') {
                const consumed = player.bottomCard;
                player.bottomCard = null;
                discardCard(state, consumed);
            }

            const oldPlayerNode = player.nodeId;
            player.nodeId = target.nodeId;
            target.nodeId = oldPlayerNode;

            pushEvent(state, { type: 'piece_move', playerId: player.id, path: [player.nodeId], isTeleport: true });
            pushEvent(state, { type: 'piece_move', playerId: target.id, path: [target.nodeId], isTeleport: true });
            toast(state, `${player.name} teleported to swap places with ${target.name}`, 'emerald');
            addLog(state, `${player.name} swapped positions with ${target.name}!`, 'action', now);
            return { ok: true };
        }

        return { ok: false, error: 'Resolve the active prompt first.' };
    }

    // Turn actions
    const current = getCurrentPlayer(state);
    if (!current || current.id !== action.playerId)
        return { ok: false, error: 'It is not your turn.' };


    if (action.type === 'roll_dice') {
        if (state.turnStage !== 'AWAITING_ROLL')
            return { ok: false, error: 'Cannot roll dice right now.' };

        const roll = rollD6(rng);
        const allowedSteps = computeAllowedSteps(roll, current.bottomCard, current.nextMoveBonus);
        current.nextMoveBonus = 0;

        state.lastRoll = roll;
        toast(state, `${current.name} rolled a ${roll}`, 'neutral');
        addLog(state, `${current.name} rolled a ${roll}.`, 'action', now);
        pushEvent(state, {
            type: 'dice_roll',
            playerId: current.id,
            playerName: current.name,
            roll,
            allowedSteps
        });

        const enemyBaseNodeIds = new Set(
            state.players
                .filter(p => p.alive && p.id !== current.id)
                .map(p => getTowerBySlot(p.slot).baseNodeId)
        );
        const allowExcessOnEnemyBase = state.phase === 'B' && state.sunHolderId === current.id;

        const optionsMap = findReachableOptions({
            startNodeId: current.nodeId,
            allowedSteps,
            enemyBaseNodeIds,
            allowExcessOnEnemyBase
        });

        const blockerNodes = getPassBlockerNodes(state, current);
        const obj: Record<number, ReachableOption> = {};
        for (const [, rawOpt] of optionsMap) {
            const opt = stopAtFirstBlocker(rawOpt, blockerNodes);
            const existing = obj[opt.targetNodeId];
            if (!existing || optionScore(opt) > optionScore(existing))
                obj[opt.targetNodeId] = opt;
        }

        state.reachableOptions = obj;
        state.turnStage = 'AWAITING_MOVE';
        return { ok: true };
    }

    if (action.type === 'select_move') {
        if (state.turnStage !== 'AWAITING_MOVE')
            return { ok: false, error: 'Not selecting a move.' };

        const option = state.reachableOptions[action.targetNodeId];
        if (!option)
            return { ok: false, error: 'Selected space is not reachable.' };


        current.nodeId = option.targetNodeId;
        state.reachableOptions = {};
        state.turnStage = 'RESOLVING';

        pushEvent(state, {
            type: 'piece_move',
            playerId: current.id,
            path: option.path,
            isTeleport: false
        });

        // Build sequential resolution queue along the path
        const passedInterior = option.path.slice(1, -1);
        for (const midNode of passedInterior)
            for (const other of state.players)
                if (
                    other.alive &&
                    other.id !== current.id &&
                    other.nodeId === midNode &&
                    other.bottomCard?.effect.type === 'force_clash_passby'
                )
                    state.pendingQueue.push({
                        type: 'check_force_clash',
                        holderId: other.id,
                        passerId: current.id,
                        nodeId: midNode
                    });


        if (option.passedSun && state.phase === 'A')
            state.pendingQueue.push({ type: 'prompt_buy_sun', playerId: current.id });

        if (option.passedTopShop)
            state.pendingQueue.push({ type: 'prompt_shop', playerId: current.id, shopKind: 'top' });

        if (option.passedBottomShop)
            state.pendingQueue.push({ type: 'prompt_shop', playerId: current.id, shopKind: 'bottom' });

        state.pendingQueue.push({
            type: 'resolve_landing',
            playerId: current.id,
            nodeId: option.targetNodeId,
            steps: option.steps
        });

        advanceQueue(state, opts);
        return { ok: true };
    }

    if (action.type === 'buy_sun_decision' && action.buy) {
        if (!canAffordSunNow(state, current.id))
            return { ok: false, error: 'Cannot buy Sun Token right now.' };

        const cost = getEffectiveCost(CONFIG.RULES.SUN_TOKEN_COST, current.bottomCard);
        if (!spendDreamCards(state, current, cost))
            return { ok: false, error: 'Not enough Dream Cards.' };

        triggerPhaseB(state, current, now);
        state.turnStage = 'POST_ACTION';
        return { ok: true };
    }

    if (action.type === 'use_bottom_ability') {
        if (!canUseActiveBottomAbility(state, current.id))
            return { ok: false, error: 'No active bottom card ability available.' };

        const card = current.bottomCard!;
        if (card.effect.type === 'active_teleport_base') {
            const baseId = getTowerBySlot(current.slot).baseNodeId;
            current.bottomCard = null;
            discardCard(state, card);
            current.nodeId = baseId;
            pushEvent(state, { type: 'piece_move', playerId: current.id, path: [baseId], isTeleport: true });
            toast(state, `${current.name} teleported to ${getTowerBySlot(current.slot).shortLabel}`, 'emerald');
            addLog(state, `${current.name} teleported back to base.`, 'action', now);
            return { ok: true };
        }
        if (card.effect.type === 'active_swap_closest') {
            const candidates = findClosestSwapCandidates(state, current);
            if (candidates.length === 1) {
                const target = candidates[0];
                current.bottomCard = null;
                discardCard(state, card);
                const oldNode = current.nodeId;
                current.nodeId = target.nodeId;
                target.nodeId = oldNode;
                pushEvent(state, { type: 'piece_move', playerId: current.id, path: [current.nodeId], isTeleport: true });
                pushEvent(state, { type: 'piece_move', playerId: target.id, path: [target.nodeId], isTeleport: true });
                toast(state, `${current.name} teleported to swap with ${target.name}`, 'emerald');
                addLog(state, `${current.name} swapped positions with ${target.name}.`, 'action', now);
                return { ok: true };
            }
            if (candidates.length > 1) {
                state.pendingPrompt = {
                    type: 'swap_target',
                    playerId: current.id,
                    candidatePlayerIds: candidates.map(c => c.id),
                    candidateNodeIds: candidates.map(c => c.nodeId)
                };
                return { ok: true };
            }
        }
        return { ok: false, error: 'Ability could not be used.' };
    }

    if (action.type === 'end_turn') {
        if (state.turnStage !== 'POST_ACTION')
            return { ok: false, error: 'Finish your movement first.' };

        beginNextTurn(state, opts);
        return { ok: true };
    }

    return { ok: false, error: 'Unsupported action.' };
}

/**
  * Determines the next action for any AI bot whose turn or prompt is active.
  */
export function decideBotAction(state: GameState): GameAction | null {
    if (state.status !== 'playing') return null;

    if (state.pendingPrompt) {
        const p = state.pendingPrompt;
        const responderId =
            p.type === 'avoid_combat'
                ? p.defenderId
                : p.type === 'force_clash'
                    ? p.holderId
                    : p.type === 'clash_steal'
                        ? p.winnerId
                        : p.playerId;

        const bot = getPlayer(state, responderId);
        if (!bot?.isBot) return null;

        switch (p.type) {
            case 'buy_sun':
                return { type: 'buy_sun_decision', playerId: bot.id, buy: true };
            case 'shop': {
                const pool = p.shopKind === 'top' ? state.decks.topShop : state.decks.bottomShop;
                const canAfford = bot.dreamCards.length >= p.cost + 2 && pool.length > 0;
                return {
                    type: 'shop_decision',
                    playerId: bot.id,
                    cardUid: canAfford ? pool[0].uid : null
                };
            }
            case 'card_picker': {
                const incoming = p.incomingCards[0];
                const keep =
                    incoming?.shopExclusive || !p.existingCard ? incoming.uid : p.existingCard.uid;
                return { type: 'card_picker_decision', playerId: bot.id, keepCardUid: keep };
            }
            case 'avoid_combat':
                return {
                    type: 'avoid_combat_decision',
                    playerId: bot.id,
                    avoid: state.sunHolderId === bot.id || bot.dreamCards.length >= 3
                };
            case 'force_clash':
                return { type: 'force_clash_decision', playerId: bot.id, engage: true };
            case 'clash_steal': {
                const choice = p.canStealSun
                    ? 'sun'
                    : p.dreamCount >= 2
                        ? 'dreams'
                        : p.canStealTop && !bot.topCard
                            ? 'top'
                            : p.canStealBottom && !bot.bottomCard
                                ? 'bottom'
                                : p.dreamCount > 0
                                    ? 'dreams'
                                    : p.canStealTop
                                        ? 'top'
                                        : 'bottom';
                return { type: 'clash_steal_decision', playerId: bot.id, choice };
            }
            case 'swap_target':
                return {
                    type: 'swap_target_decision',
                    playerId: bot.id,
                    targetPlayerId: p.candidatePlayerIds[0]
                };
        }
    }

    const current = getCurrentPlayer(state);
    if (!current?.isBot) return null;

    if (state.turnStage === 'AWAITING_ROLL')
        return { type: 'roll_dice', playerId: current.id };


    if (state.turnStage === 'AWAITING_MOVE') {
        const options = Object.values(state.reachableOptions);
        if (options.length === 0)
            return { type: 'end_turn', playerId: current.id };


        const sunCost = getEffectiveCost(CONFIG.RULES.SUN_TOKEN_COST, current.bottomCard);
        const enemyBases = state.players
            .filter(p => p.alive && p.id !== current.id)
            .map(p => getTowerBySlot(p.slot).baseNodeId);

        let bestOpt = options[0];
        let bestScore = -Infinity;

        for (const opt of options) {
            let score = 0;
            const node = BOARD_NODE_MAP.get(opt.targetNodeId)!;

            if (opt.isEnemyBaseKill) score += 1000;
            if (state.phase === 'A' && opt.passedSun && current.dreamCards.length >= sunCost)
                score += 500;


            if (state.phase === 'B' && state.sunHolderId === current.id && enemyBases.length > 0) {
                const minDist = Math.min(...enemyBases.map(b => shortestDistance(opt.targetNodeId, b)));
                score += (40 - minDist) * 8;
            } else if (state.phase === 'A' && current.dreamCards.length >= sunCost)
                score += (30 - shortestDistance(opt.targetNodeId, SUN_NODE_ID)) * 10;
            else if (state.phase === 'B' && state.sunHolderId && state.sunHolderId !== current.id) {
                const holder = getPlayer(state, state.sunHolderId);
                if (holder)
                    score += (30 - shortestDistance(opt.targetNodeId, holder.nodeId)) * 6;
            } else {
                if (node.type === 'blue') score += 35;
                if (node.type === 'red' && !current.topCard) score += 28;
                if (node.type === 'green' && !current.bottomCard) score += 28;
                score += (30 - shortestDistance(opt.targetNodeId, SUN_NODE_ID)) * 2;
            }

            if (score > bestScore) {
                bestScore = score;
                bestOpt = opt;
            }
        }

        return { type: 'select_move', playerId: current.id, targetNodeId: bestOpt.targetNodeId };
    }

    if (state.turnStage === 'POST_ACTION') {
        if (canAffordSunNow(state, current.id))
            return { type: 'buy_sun_decision', playerId: current.id, buy: true };

        return { type: 'end_turn', playerId: current.id };
    }

    return null;
}

/**
  * Generates a rich in-progress game state for ?mock inspection mode.
  */
export function createMockGameState(): GameState {
    const rng = (() => {
        let s = 42;
        return () => {
            s = (s * 1664525 + 1013904223) % 4294967296;
            return s / 4294967296;
        };
    })();

    const state = createInitialGameState('MOCK-HALL', { rng });
    addPlayerToLobby(state, 'mock_you', 'Sir Rowan', false, { rng });
    addPlayerToLobby(state, 'mock_p2', 'Lady Isolde', true, { rng });
    addPlayerToLobby(state, 'mock_p3', 'Baron Corvus', true, { rng });
    addPlayerToLobby(state, 'mock_p4', 'Dame Elara', true, { rng });

    applyGameAction(state, { type: 'start_game', playerId: 'mock_you' }, { rng });

    // Place players on interesting spots with rich hands
    state.turnOrder = ['mock_you', 'mock_p2', 'mock_p3', 'mock_p4'];
    state.currentTurnIndex = 0;

    const [p1, p2, p3, p4] = state.players;
    p1.nodeId = 58; // Next to the Sun Token!
    p2.nodeId = 61; // At the Red Shop!
    p3.nodeId = 63; // At the Green Shop!
    p4.nodeId = 40; // NW inner junction!

    p1.topCard = null;
    p1.bottomCard =
        state.decks.bottomDeck.find(c => c.effect.type === 'active_teleport_base') ??
        state.decks.bottomDeck.shift() ??
        null;
    p1.dreamCards = state.decks.dreamDeck.splice(0, 5);

    p2.topCard = state.decks.topDeck.shift() ?? null;
    p2.bottomCard = null;
    p2.dreamCards = state.decks.dreamDeck.splice(0, 3);

    p3.topCard = state.decks.topDeck.shift() ?? null;
    p3.dreamCards = state.decks.dreamDeck.splice(0, 2);

    p4.bottomCard = state.decks.bottomDeck.shift() ?? null;
    p4.dreamCards = state.decks.dreamDeck.splice(0, 4);

    state.log = [
        { id: 1, timestamp: Date.now() - 45000, text: 'Match started.', kind: 'phase' },
        { id: 2, timestamp: Date.now() - 32000, text: 'Lady Isolde drew a Top Card.', kind: 'action' },
        { id: 3, timestamp: Date.now() - 18000, text: 'Baron Corvus won a clash against Dame Elara.', kind: 'clash' },
        { id: 4, timestamp: Date.now() - 6000, text: 'Sir Rowan is 1 step from the Sun Token with 5 Dream Cards.', kind: 'phase' }
    ];
    state.chat = [
        { id: 1, senderId: 'mock_p2', senderName: 'Lady Isolde', text: 'Stay away from my tower.', timestamp: Date.now() - 20000 },
        { id: 2, senderId: 'mock_p3', senderName: 'Baron Corvus', text: 'Going for the center next turn.', timestamp: Date.now() - 9000 }
    ];

    // Ensure shops are stocked
    if (state.decks.topShop.length === 0 || state.decks.bottomShop.length === 0) {
        const fresh = createInitialDecks(rng);
        state.decks.topShop = fresh.topShop;
        state.decks.bottomShop = fresh.bottomShop;
    }

    return state;
}

export { TOP_SHOP_NODE_ID, BOTTOM_SHOP_NODE_ID, SUN_NODE_ID };
