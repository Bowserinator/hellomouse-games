/** Lobby rendering and user interaction handlers for The Dark Forest. */

import { copyInviteLink } from '../../shared/ts/copy-invite-link.js';
import { CONFIG, getPlayerColor, PLAYER_COLORS, RACIAL_TRAITS, type RacialTraitId } from './config.js';
import type { GameAction, PlayerViewState } from './types.js';

export interface LobbyCallbacks {
    sendAction: (action: GameAction) => void;
    sendRaw: (msg: Record<string, unknown>) => void;
}

export function applyThemeColor(colorId: number): void {
    const c = getPlayerColor(colorId);
    const root = document.documentElement.style;
    root.setProperty('--accent', c.hex);
    root.setProperty('--accent-dim', c.dim);
    root.setProperty('--accent-bg', c.bg);
    root.setProperty('--accent-border', c.border);
}

export function renderLobby(view: PlayerViewState, cb: LobbyCallbacks): void {
    const me = view.players.find(p => p.id === view.myPlayerId);
    const isHost = Boolean(me?.isHost);

    const heading = document.getElementById('lobby-players-heading');
    if (heading) heading.textContent = `Players (${view.players.length}/${CONFIG.MAX_PLAYERS})`;

    const addBotBtn = document.getElementById('add-bot-btn') as HTMLButtonElement | null;
    if (addBotBtn) {
        addBotBtn.hidden = !isHost;
        addBotBtn.disabled = view.players.length >= CONFIG.MAX_PLAYERS;
    }

    const list = document.getElementById('lobby-players')!;
    const activeEl = document.activeElement;
    const keepNameFocus = activeEl instanceof HTMLInputElement && activeEl.dataset.role === 'self-name';
    if (!keepNameFocus) {
        list.replaceChildren();
        const usedColors = new Set(view.players.map(p => p.colorId));

        for (const p of view.players) {
            const isSelf = p.id === view.myPlayerId;
            const li = document.createElement('li');
            li.className = 'player-row';

            // Color dropdown
            const colorSelect = document.createElement('select');
            colorSelect.setAttribute('aria-label', `${p.name} color`);
            colorSelect.disabled = !isSelf;
            colorSelect.style.color = getPlayerColor(p.colorId).hex;
            for (const c of PLAYER_COLORS) {
                const opt = document.createElement('option');
                opt.value = String(c.id);
                opt.textContent = c.name;
                opt.style.color = c.hex;
                opt.disabled = usedColors.has(c.id) && c.id !== p.colorId;
                colorSelect.append(opt);
            }
            colorSelect.value = String(p.colorId);
            colorSelect.onchange = () => {
                const cid = Number(colorSelect.value);
                applyThemeColor(cid);
                cb.sendAction({ type: 'set_color', playerId: view.myPlayerId, colorId: cid });
            };

            // Name + (you) + [Host]
            const nameWrap = document.createElement('div');
            nameWrap.className = 'player-row__name';
            if (isSelf) {
                const input = document.createElement('input');
                input.type = 'text';
                input.maxLength = 16;
                input.value = p.name;
                input.dataset.role = 'self-name';
                input.setAttribute('aria-label', 'Your username');
                input.onchange = () => {
                    const clean = input.value.trim().replace(/[^A-Za-z0-9_]/g, '').slice(0, 16);
                    if (clean) {
                        localStorage.setItem('dark_forest_username', clean);
                        cb.sendRaw({ type: 'USERNAME', username: clean });
                    }
                };
                nameWrap.append(input);
                const youTag = document.createElement('span');
                youTag.className = 'player-row__tag';
                youTag.textContent = '(you)';
                nameWrap.append(youTag);
            } else {
                const span = document.createElement('span');
                span.textContent = p.name;
                span.style.color = getPlayerColor(p.colorId).hex;
                nameWrap.append(span);
            }
            if (p.isHost) {
                const hostTag = document.createElement('span');
                hostTag.className = 'player-row__tag player-row__tag--host';
                hostTag.textContent = '[Host]';
                nameWrap.append(hostTag);
            } else if (p.isBot) {
                const botTag = document.createElement('span');
                botTag.className = 'player-row__tag';
                botTag.textContent = '[AI]';
                nameWrap.append(botTag);
            }

            // Racial trait picker
            const traitSelect = document.createElement('select');
            traitSelect.className = 'player-row__trait';
            traitSelect.setAttribute('aria-label', `${p.name} trait`);
            traitSelect.disabled = !isSelf;
            for (const tr of RACIAL_TRAITS) {
                const opt = document.createElement('option');
                opt.value = tr.id;
                opt.textContent = tr.name;
                opt.title = tr.summary;
                traitSelect.append(opt);
            }
            traitSelect.value = p.traitId;
            traitSelect.onchange = () => {
                cb.sendAction({ type: 'set_trait', playerId: view.myPlayerId, traitId: traitSelect.value as RacialTraitId });
            };

            // Ready check button or remove bot button
            const readyWrap = document.createElement('div');
            readyWrap.className = 'player-row__ready';
            if (p.isBot && isHost) {
                const rm = document.createElement('button');
                rm.type = 'button';
                rm.className = 'btn-danger';
                rm.textContent = 'Remove';
                rm.onclick = () => cb.sendAction({ type: 'remove_bot', playerId: view.myPlayerId, botId: p.id });
                readyWrap.append(rm);
            } else {
                const readyBtn = document.createElement('button');
                readyBtn.type = 'button';
                readyBtn.className = `ready-btn${p.ready ? ' btn-active' : ''}`;
                readyBtn.textContent = p.ready ? '[✓] Ready' : '[ ] Ready';
                readyBtn.disabled = !isSelf || p.isHost || p.isBot;
                readyBtn.onclick = () => cb.sendRaw({ type: 'READY' });
                readyWrap.append(readyBtn);
            }

            li.append(colorSelect, nameWrap, traitSelect, readyWrap);
            list.append(li);
        }
    }

    // Settings
    const coreSel = document.getElementById('setting-coreworld') as HTMLSelectElement;
    const turnInput = document.getElementById('setting-turn-sec') as HTMLInputElement;
    const rtInput = document.getElementById('setting-rt-sec') as HTMLInputElement;
    coreSel.value = view.settings.coreworldMode;
    coreSel.disabled = !isHost;
    if (document.activeElement !== turnInput) turnInput.value = String(view.settings.turnDurationSec);
    turnInput.disabled = !isHost;
    if (document.activeElement !== rtInput) rtInput.value = String(view.settings.realtimeDurationSec);
    rtInput.disabled = !isHost;

    // Invite link
    const inviteInput = document.getElementById('invite') as HTMLInputElement;
    const inviteUrl = `${window.location.origin}${window.location.pathname}?${view.uuid}`;
    if (inviteInput.value !== inviteUrl) inviteInput.value = inviteUrl;

    // Start button (host only, everyone ready, >= MIN_PLAYERS_TO_START)
    const startBtn = document.getElementById('start-game-btn') as HTMLButtonElement;
    const everyoneReady = view.players.every(p => p.isHost || p.isBot || p.ready);
    startBtn.disabled = !isHost || !everyoneReady || view.players.length < CONFIG.MIN_PLAYERS_TO_START;
}

export function bindLobbyControls(cb: LobbyCallbacks, getMyId: () => string): void {
    const inviteBar = document.getElementById('invite-bar')!;
    const inviteInput = document.getElementById('invite') as HTMLInputElement;
    const copyBtn = document.getElementById('copy-link')!;
    const doCopy = (): void => {
        if (inviteInput.value) void copyInviteLink(inviteBar, inviteInput.value);
    };
    inviteInput.onclick = doCopy;
    copyBtn.onclick = doCopy;

    const addBotBtn = document.getElementById('add-bot-btn')!;
    addBotBtn.onclick = () => cb.sendAction({ type: 'add_bot', playerId: getMyId() });

    const startBtn = document.getElementById('start-game-btn')!;
    startBtn.onclick = () => cb.sendAction({ type: 'start_game', playerId: getMyId() });

    const coreSel = document.getElementById('setting-coreworld') as HTMLSelectElement;
    const turnInput = document.getElementById('setting-turn-sec') as HTMLInputElement;
    const rtInput = document.getElementById('setting-rt-sec') as HTMLInputElement;

    const pushSettings = (): void => {
        cb.sendAction({
            type: 'update_settings',
            playerId: getMyId(),
            settings: {
                coreworldMode: coreSel.value as 'self_destruct' | 'debuff',
                turnDurationSec: Number(turnInput.value) || CONFIG.TIMING.DEFAULT_TURN_SEC,
                realtimeDurationSec: Number(rtInput.value) || CONFIG.TIMING.DEFAULT_REALTIME_SEC
            }
        });
    };
    coreSel.onchange = pushSettings;
    turnInput.onchange = pushSettings;
    rtInput.onchange = pushSettings;
}
