/** Authoritative multiplayer room controller for The Dark Forest. */

import Client from '../client.js';
import Game from '../game.js';
import { CONFIG } from '../../client/dark_forest/js/config.js';
import {
    addPlayerToLobby,
    applyGameAction,
    buildPlayerView,
    createInitialGameState,
    getPlayer,
    setPlayerConnection,
    tickSimulation
} from '../../client/dark_forest/js/engine.js';
import type { FullGameState, GameAction } from '../../client/dark_forest/js/types.js';

interface MoveEnvelope {
    action?: GameAction;
}

const SIM_STEP_MS = Math.round(1000 / CONFIG.TIMING.SIM_TICK_HZ);
const SYNC_EVERY_TICKS = Math.max(1, Math.round(CONFIG.TIMING.SIM_TICK_HZ / CONFIG.TIMING.SYNC_BROADCAST_HZ));
const IDLE_CLEANUP_MS = 15 * 60_000;

export default class DarkForestGame extends Game {
    state: FullGameState;
    simTimer: ReturnType<typeof setInterval> | null = null;
    idleTimer: ReturnType<typeof setTimeout> | null = null;
    private tickCounter = 0;

    constructor() {
        super({
            allowChat: true,
            syncAfterMove: false,
            maxLobbies: 50,
            holdEmptySeats: true
        });
        this.state = createInitialGameState('');
    }

    onRoomCreate(): void {
        this.state = createInitialGameState(this.uuid);
        this.simTimer = setInterval(() => this.onSimTick(), SIM_STEP_MS);
        this.simTimer.unref();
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
        if (!player || this.state.status !== 'lobby' || player.isHost) return;
        player.ready = client.ready;
        this.syncAll();
    }

    onMove(client: Client, raw: object): void {
        const envelope = raw as MoveEnvelope;
        if (!envelope || typeof envelope.action !== 'object' || !envelope.action) return;

        const action = { ...envelope.action, playerId: client.id } as GameAction;
        const res = applyGameAction(this.state, action, Date.now());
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
    }

    onDisconnect(client: Client): void {
        super.onDisconnect(client);
        setPlayerConnection(this.state, client.id, false);
        this.syncAll();

        if (this.playerCount === 0 && !this.idleTimer) {
            this.idleTimer = setTimeout(() => {
                if (this.playerCount === 0) {
                    void import('../games.js').then(({ removeGame }) => removeGame(this.uuid));
                }
            }, IDLE_CLEANUP_MS);
            this.idleTimer.unref();
        }
    }

    globalStateSync(client: Client): MessageData {
        return {
            type: 'SYNC',
            view: buildPlayerView(this.state, client.id),
            serverTime: Date.now()
        } as unknown as MessageData;
    }

    private syncAll(): void {
        const serverTime = Date.now();
        for (const client of this.players) {
            if (!client) continue;
            client.connection.sendUTF(JSON.stringify({
                type: 'SYNC',
                view: buildPlayerView(this.state, client.id),
                serverTime
            }));
        }
    }

    private onSimTick(): void {
        if (this.state.status !== 'playing' || this.playerCount === 0) return;
        const prevPhase = this.state.phase;
        const prevStatus = this.state.status;
        tickSimulation(this.state, SIM_STEP_MS / 1000, Date.now());
        this.tickCounter++;

        const phaseChanged = prevPhase !== this.state.phase || prevStatus !== this.state.status;
        if (phaseChanged) {
            this.syncAll();
        } else if (this.state.phase === 'realtime' && this.tickCounter % SYNC_EVERY_TICKS === 0) {
            this.syncAll();
        } else if (this.state.phase === 'turn' && this.tickCounter % CONFIG.TIMING.SIM_TICK_HZ === 0) {
            this.syncAll();
        }
    }

    onRemove(): void {
        if (this.simTimer) clearInterval(this.simTimer);
        if (this.idleTimer) clearTimeout(this.idleTimer);
        this.simTimer = null;
        this.idleTimer = null;
    }
}
