/** Lobby rendering, custom color picker, bot species editing, and settings sync for The Dark Forest. */

import { copyInviteLink } from '../../shared/ts/copy-invite-link.js';
import { CONFIG, getPlayerColor, PLAYER_COLORS, RACIAL_TRAITS, type RacialTraitId } from './config.js';
import type { GameAction, PlayerViewState } from './types.js';

export const USERNAME_STORAGE_KEY = 'dark_forest_username';

export interface LobbyCallbacks {
    sendAction: (action: GameAction) => void;
    sendRaw: (msg: Record<string, unknown>) => void;
}

let lastPlayersSig = '';
let openColorDropdownId: string | null = null;

export function applyThemeColor(colorId: number): void {
    const c = getPlayerColor(colorId);
    const root = document.documentElement.style;
    root.setProperty('--accent', c.hex);
    root.setProperty('--accent-dim', c.dim);
    root.setProperty('--accent-bg', c.bg);
    root.setProperty('--accent-border', c.border);
}

export function resetLobbyCache(): void {
    lastPlayersSig = '';
    openColorDropdownId = null;
}

function createColorPicker(
    playerId: string,
    playerName: string,
    currentColorId: number,
    usedColors: Set<number>,
    disabled: boolean,
    onPick: (colorId: number) => void
): HTMLElement {
    const cur = getPlayerColor(currentColorId);
    const wrap = document.createElement('div');
    wrap.className = 'color-select';
    wrap.dataset.playerId = playerId;

    const trigger = document.createElement('button');
    trigger.type = 'button';
    trigger.className = 'color-select__trigger';
    trigger.disabled = disabled;
    trigger.setAttribute('aria-label', `${playerName} color`);
    trigger.setAttribute('aria-haspopup', 'listbox');

    const left = document.createElement('span');
    left.className = 'color-select__trigger-left';
    const swatch = document.createElement('span');
    swatch.className = 'color-swatch';
    swatch.style.backgroundColor = cur.hex;
    const label = document.createElement('span');
    label.textContent = cur.name;
    left.append(swatch, label);

    const caret = document.createElement('span');
    caret.textContent = disabled ? '' : '▾';
    trigger.append(left, caret);

    const menu = document.createElement('div');
    menu.className = 'color-select__menu';
    menu.setAttribute('role', 'listbox');
    menu.hidden = openColorDropdownId !== playerId;

    for (const c of PLAYER_COLORS) {
        const opt = document.createElement('button');
        opt.type = 'button';
        opt.className = `color-select__option${c.id === currentColorId ? ' color-select__option--active' : ''}`;
        opt.disabled = usedColors.has(c.id) && c.id !== currentColorId;

        const sw = document.createElement('span');
        sw.className = 'color-swatch';
        sw.style.backgroundColor = c.hex;

        const txt = document.createElement('span');
        txt.textContent = c.name;
        opt.append(sw, txt);

        opt.onclick = ev => {
            ev.stopPropagation();
            openColorDropdownId = null;
            menu.hidden = true;
            onPick(c.id);
        };
        menu.append(opt);
    }

    trigger.onclick = ev => {
        ev.stopPropagation();
        const willOpen = menu.hidden;
        document.querySelectorAll<HTMLElement>('.color-select__menu').forEach(m => {
            m.hidden = true;
        });
        openColorDropdownId = willOpen ? playerId : null;
        menu.hidden = !willOpen;
    };

    wrap.append(trigger, menu);
    return wrap;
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
    const isEditingInsideList = Boolean(activeEl && list.contains(activeEl) && (activeEl.tagName === 'INPUT' || activeEl.tagName === 'SELECT'));
    const playersSig = `${view.myPlayerId}|${isHost}|` + view.players.map(p => `${p.id}:${p.name}:${p.colorId}:${p.traitId}:${p.ready}:${p.isHost}:${p.isBot}`).join(';');

    if (!isEditingInsideList && !openColorDropdownId && playersSig !== lastPlayersSig) {
        lastPlayersSig = playersSig;
        list.replaceChildren();
        const usedColors = new Set(view.players.map(p => p.colorId));

        for (const p of view.players) {
            const isSelf = p.id === view.myPlayerId;
            const li = document.createElement('li');
            li.className = 'player-row';

            const colorPicker = createColorPicker(p.id, p.name, p.colorId, usedColors, !isSelf, cid => {
                applyThemeColor(cid);
                cb.sendAction({ type: 'set_color', playerId: view.myPlayerId, colorId: cid });
            });

            const nameWrap = document.createElement('div');
            nameWrap.className = 'player-row__name';
            if (isSelf) {
                const input = document.createElement('input');
                input.type = 'text';
                input.maxLength = 16;
                input.value = p.name;
                input.dataset.role = 'self-name';
                input.setAttribute('aria-label', 'Your username');
                const commitName = (): void => {
                    const clean = input.value.trim().replace(/[^A-Za-z0-9_]/g, '').slice(0, 16);
                    if (clean) {
                        localStorage.setItem(USERNAME_STORAGE_KEY, clean);
                        if (clean !== p.name) cb.sendRaw({ type: 'USERNAME', username: clean });
                    }
                };
                input.oninput = () => {
                    const clean = input.value.trim().replace(/[^A-Za-z0-9_]/g, '').slice(0, 16);
                    if (clean) localStorage.setItem(USERNAME_STORAGE_KEY, clean);
                };
                input.onchange = commitName;
                input.onblur = commitName;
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

            // Species / racial trait picker (editable for self AND for AI bots if host)
            const traitSelect = document.createElement('select');
            traitSelect.className = 'player-row__trait';
            traitSelect.setAttribute('aria-label', `${p.name} species`);
            const canEditTrait = isSelf || (p.isBot && isHost);
            traitSelect.disabled = !canEditTrait;
            for (const tr of RACIAL_TRAITS) {
                const opt = document.createElement('option');
                opt.value = tr.id;
                opt.textContent = tr.name;
                opt.title = tr.summary;
                traitSelect.append(opt);
            }
            traitSelect.value = p.traitId;
            traitSelect.onchange = () => {
                cb.sendAction({
                    type: 'set_trait',
                    playerId: view.myPlayerId,
                    traitId: traitSelect.value as RacialTraitId,
                    targetPlayerId: p.isBot ? p.id : undefined
                });
            };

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

            li.append(colorPicker, nameWrap, traitSelect, readyWrap);
            list.append(li);
        }
    }

    // Match settings
    const coreSel = document.getElementById('setting-coreworld') as HTMLSelectElement;
    const turnInput = document.getElementById('setting-turn-sec') as HTMLInputElement;
    const rtInput = document.getElementById('setting-rt-sec') as HTMLInputElement;
    const mapSizeInput = document.getElementById('setting-map-size') as HTMLInputElement;
    const speedInput = document.getElementById('setting-speed-mult') as HTMLInputElement;
    const sparsityInput = document.getElementById('setting-sparsity-mult') as HTMLInputElement;

    if (document.activeElement !== coreSel) coreSel.value = view.settings.coreworldMode;
    coreSel.disabled = !isHost;
    if (document.activeElement !== turnInput) turnInput.value = String(view.settings.turnDurationSec);
    turnInput.disabled = !isHost;
    if (document.activeElement !== rtInput) rtInput.value = String(view.settings.realtimeDurationSec);
    rtInput.disabled = !isHost;
    if (document.activeElement !== mapSizeInput) mapSizeInput.value = String(view.settings.mapSize ?? CONFIG.GALAXY.DEFAULT_MAP_SIZE);
    mapSizeInput.disabled = !isHost;
    if (document.activeElement !== speedInput) speedInput.value = String(view.settings.travelSpeedMult ?? 1);
    speedInput.disabled = !isHost;
    if (document.activeElement !== sparsityInput) sparsityInput.value = String(view.settings.sparsityMult ?? 1);
    sparsityInput.disabled = !isHost;

    // Invite link
    const inviteInput = document.getElementById('invite') as HTMLInputElement;
    const inviteUrl = `${window.location.origin}${window.location.pathname}?${view.uuid}`;
    if (inviteInput.value !== inviteUrl) inviteInput.value = inviteUrl;

    // Start button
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

    // Close open color picker dropdown on outside click
    document.addEventListener('click', () => {
        if (!openColorDropdownId) return;
        openColorDropdownId = null;
        document.querySelectorAll<HTMLElement>('.color-select__menu').forEach(m => {
            m.hidden = true;
        });
    });

    const addBotBtn = document.getElementById('add-bot-btn')!;
    addBotBtn.onclick = () => cb.sendAction({ type: 'add_bot', playerId: getMyId() });

    const startBtn = document.getElementById('start-game-btn')!;
    startBtn.onclick = () => cb.sendAction({ type: 'start_game', playerId: getMyId() });

    const coreSel = document.getElementById('setting-coreworld') as HTMLSelectElement;
    const turnInput = document.getElementById('setting-turn-sec') as HTMLInputElement;
    const rtInput = document.getElementById('setting-rt-sec') as HTMLInputElement;
    const mapSizeInput = document.getElementById('setting-map-size') as HTMLInputElement;
    const speedInput = document.getElementById('setting-speed-mult') as HTMLInputElement;
    const sparsityInput = document.getElementById('setting-sparsity-mult') as HTMLInputElement;

    const pushSettings = (): void => {
        cb.sendAction({
            type: 'update_settings',
            playerId: getMyId(),
            settings: {
                coreworldMode: coreSel.value as 'self_destruct' | 'debuff',
                turnDurationSec: Number(turnInput.value) || CONFIG.TIMING.DEFAULT_TURN_SEC,
                realtimeDurationSec: Number(rtInput.value) || CONFIG.TIMING.DEFAULT_REALTIME_SEC,
                mapSize: Number(mapSizeInput.value) || CONFIG.GALAXY.DEFAULT_MAP_SIZE,
                travelSpeedMult: Number(speedInput.value) || 1,
                sparsityMult: Number(sparsityInput.value) || 1
            }
        });
    };
    coreSel.onchange = pushSettings;
    turnInput.onchange = pushSettings;
    rtInput.onchange = pushSettings;
    mapSizeInput.onchange = pushSettings;
    speedInput.onchange = pushSettings;
    sparsityInput.onchange = pushSettings;
}
