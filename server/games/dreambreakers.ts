/** Authoritative multiplayer room controller for Dreambreakers. */

import Client from '../client.js';
import Game from '../game.js';
import { CONFIG } from '../../client/dreambreakers/js/config.js';
import {
    addPlayerToLobby,
    applyGameAction,
    createInitialGameState,
    decideBotAction,
    GameAction,
    GameState,
    getCurrentPlayer,
    getPlayer,
    setPlayerConnection
} from '../../client/dreambreakers/js/engine.js';

interface MoveEnvelope {
    action?: GameAction;
}

export default class DreambreakersGame extends Game {
    state: GameState;
    botTimer: ReturnType<typeof setTimeout> | null = null;
    tickTimer: ReturnType<typeof setInterval> | null = null;
    idleTimer: ReturnType<typeof setTimeout> | null = null;

    constructor() {
        super({
            allowChat: true,
            syncAfterMove: false,
            maxLobbies: 100,
            holdEmptySeats: true
        });
        this.state = createInitialGameState('');
    }

    onRoomCreate(): void {
        this.state = createInitialGameState(this.uuid);
        this.tickTimer = setInterval(() => this.onTick(), 1000);
        this.tickTimer.unref();
    }

    onJoin(client: Client, message?: MessageData): boolean {
        if (this.idleTimer) {
            clearTimeout(this.idleTimer);
            this.idleTimer = null;
        }

        if (message?.resumeToken && this.state.status !== 'lobby') {
            const existing = getPlayer(this.state, message.resumeToken);
            if (existing && !existing.isBot && !existing.connected) {
                client.id = existing.id;
                client.username = existing.name;
                if (!super.onJoin(client)) return false;
                setPlayerConnection(this.state, client.id, true);
                this.syncAll();
                return true;
            }
        }

        const res = addPlayerToLobby(this.state, client.id, client.username, false);
        if (!res.ok) return false;

        if (!super.onJoin(client)) {
            this.state.players = this.state.players.filter(p => p.id !== client.id);
            return false;
        }

        const player = getPlayer(this.state, client.id);
        if (player) client.ready = player.ready;
        this.syncAll();
        this.scheduleBotIfNeeded();
        return true;
    }

    onUsernameChange(client: Client): void {
        const player = getPlayer(this.state, client.id);
        if (!player) return;
        player.name = client.username;
        this.syncAll();
    }

    onReady(client: Client): void {
        const player = getPlayer(this.state, client.id);
        if (!player || this.state.status !== 'lobby') return;
        player.ready = client.ready;
        this.syncAll();
    }

    onMove(client: Client, raw: object): void {
        const envelope = raw as MoveEnvelope;
        if (!envelope || typeof envelope.action !== 'object' || !envelope.action) return;

        const action = { ...envelope.action } as GameAction;
        if ('playerId' in action) action.playerId = client.id;

        const res = applyGameAction(this.state, action);
        if (!res.ok) {
            client.connection.sendUTF(JSON.stringify({
                type: 'ERROR',
                error: res.error ?? 'Invalid action',
                code: 'INVALID_MOVE'
            }));
            return;
        }

        const player = getPlayer(this.state, client.id);
        if (player && this.state.status === 'lobby') client.ready = player.ready;

        this.syncAll();
        this.scheduleBotIfNeeded();
    }

    onDisconnect(client: Client): void {
        super.onDisconnect(client);
        setPlayerConnection(this.state, client.id, false);
        this.syncAll();

        if (this.playerCount === 0 && !this.idleTimer) {
            this.idleTimer = setTimeout(() => {
                if (this.playerCount === 0)
                    void import('../games.js').then(({ removeGame }) => removeGame(this.uuid));
            }, 15 * 60_000);
            this.idleTimer.unref();
        }
    }

    globalStateSync(client: Client): MessageData {
        return {
            type: 'SYNC',
            state: this.state,
            playerId: client.id,
            serverTime: Date.now()
        } as unknown as MessageData;
    }

    private syncAll(): void {
        const serverTime = Date.now();
        for (const client of this.players) {
            if (!client) continue;
            client.connection.sendUTF(JSON.stringify({
                type: 'SYNC',
                state: this.state,
                playerId: client.id,
                serverTime
            }));
        }
    }

    private scheduleBotIfNeeded(): void {
        if (this.botTimer) {
            clearTimeout(this.botTimer);
            this.botTimer = null;
        }
        if (this.state.status !== 'playing' || this.playerCount === 0) return;

        const botAction = decideBotAction(this.state);
        if (!botAction) return;

        this.botTimer = setTimeout(() => {
            this.botTimer = null;
            if (this.state.status !== 'playing' || this.playerCount === 0) return;
            const nextAction = decideBotAction(this.state);
            if (!nextAction) return;
            const res = applyGameAction(this.state, nextAction);
            if (res.ok) {
                this.syncAll();
                this.scheduleBotIfNeeded();
            }
        }, CONFIG.RULES.BOT_ACTION_DELAY_MS);
        this.botTimer.unref();
    }

    private onTick(): void {
        if (this.state.status !== 'playing' || this.playerCount === 0) return;
        const now = Date.now();
        const current = getCurrentPlayer(this.state);
        const disconnectedExpired = Boolean(
            current &&
            !current.isBot &&
            !current.connected &&
            current.disconnectedAt !== null &&
            now - current.disconnectedAt >= CONFIG.RULES.DISCONNECT_GRACE_SECONDS * 1000
        );

        if (now >= this.state.turnDeadline || disconnectedExpired) {
            const res = applyGameAction(this.state, { type: 'timeout_turn' });
            if (res.ok) {
                this.syncAll();
                this.scheduleBotIfNeeded();
            }
        }
    }

    onRemove(): void {
        if (this.botTimer) clearTimeout(this.botTimer);
        if (this.tickTimer) clearInterval(this.tickTimer);
        if (this.idleTimer) clearTimeout(this.idleTimer);
        this.botTimer = null;
        this.tickTimer = null;
        this.idleTimer = null;
    }
}
