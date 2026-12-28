/** Lobby UI for player roster, character selection, invite sharing, and host settings. */
import { copyInviteLink } from '../../shared/ts/copy-invite-link.js';
import { el } from '../../shared/ts/dom.js';
import { CHARACTERS, createCharacterSvg } from './characters.js';
import { CHARACTER_IDS, GAME_CONFIG, formatWriteTime } from './config.js';
import { playClick } from './sound.js';
import type { CharacterId, Move, Sync } from './types.js';

const COPIED_MS = 2000;
const THEME_DEBOUNCE_MS = 260;

function readSavedUsername(): string {
    try {
        return localStorage.getItem('username') ?? '';
    } catch {
        return '';
    }
}

function saveUsername(value: string): void {
    try {
        localStorage.setItem('username', value);
    } catch {
        // Ignore storage restrictions.
    }
}

function makeRadio(text: string, value: string, onPick: () => void): HTMLButtonElement {
    const button = document.createElement('button');
    button.type = 'button';
    button.setAttribute('role', 'radio');
    button.dataset.value = value;
    button.textContent = text;
    button.onclick = () => {
        playClick();
        onPick();
    };
    return button;
}

function fillGroup<T extends string | number>(
    container: HTMLElement,
    values: ReadonlyArray<T>,
    label: (value: T) => string,
    onPick: (value: T) => void
): Array<HTMLButtonElement> {
    const buttons = values.map(value => makeRadio(label(value), String(value), () => onPick(value)));
    container.append(...buttons);
    return buttons;
}

function syncRadioGroup(
    buttons: Array<HTMLButtonElement>,
    isActive: (value: string) => boolean,
    enabled: boolean
): void {
    for (const button of buttons) {
        button.setAttribute('aria-checked', String(isActive(button.dataset.value as string)));
        button.disabled = !enabled;
    }
}

export class Lobby {
    private writeButtons: Array<HTMLButtonElement>;
    private countButtons: Array<HTMLButtonElement>;
    private guessButtons: Array<HTMLButtonElement>;
    private charButtons: Array<HTMLButtonElement>;
    private themeInput: HTMLInputElement;
    private themeTimer = 0;
    private rosterKey = '';

    constructor(send: (message: Record<string, unknown>) => void) {
        const move = (payload: Move): void => send({ type: 'MOVE', ...payload });

        this.writeButtons = fillGroup(
            el('write-time-options'),
            GAME_CONFIG.writeTimePresets,
            seconds => formatWriteTime(seconds),
            writeTimeSeconds => move({ action: 'SET_OPTIONS', writeTimeSeconds })
        );
        this.countButtons = fillGroup(
            el('question-count-options'),
            GAME_CONFIG.questionsPresets,
            count => String(count),
            questionsPerPlayer => move({ action: 'SET_OPTIONS', questionsPerPlayer })
        );
        this.guessButtons = fillGroup(
            el('guess-time-options'),
            GAME_CONFIG.guessTimePresets,
            seconds => `${seconds}s`,
            guessTimeSeconds => move({ action: 'SET_OPTIONS', guessTimeSeconds })
        );

        const charGrid = el('character-picker');
        this.charButtons = CHARACTER_IDS.map((id: CharacterId) => {
            const button = document.createElement('button');
            button.type = 'button';
            button.className = 'char-option';
            button.setAttribute('role', 'radio');
            button.dataset.character = id;
            button.setAttribute('aria-label', CHARACTERS[id].name);
            button.title = CHARACTERS[id].name;
            button.innerHTML = createCharacterSvg(id, 'idle');
            button.onclick = () => {
                playClick();
                move({ action: 'SET_CHARACTER', character: id });
            };
            charGrid.appendChild(button);
            return button;
        });

        this.themeInput = el<HTMLInputElement>('theme-input');
        this.themeInput.maxLength = GAME_CONFIG.maxThemeLength;
        this.themeInput.addEventListener('input', () => {
            clearTimeout(this.themeTimer);
            this.themeTimer = window.setTimeout(() => {
                move({ action: 'SET_OPTIONS', theme: this.themeInput.value });
            }, THEME_DEBOUNCE_MS);
        });

        el('ready-button').onclick = () => {
            playClick();
            send({ type: 'READY' });
        };
        el('start-button').onclick = () => {
            playClick();
            if (this.themeTimer) {
                clearTimeout(this.themeTimer);
                this.themeTimer = 0;
                move({ action: 'SET_OPTIONS', theme: this.themeInput.value });
            }
            move({ action: 'START_GAME' });
        };
        el('new-room-button').onclick = () => location.assign(location.pathname);

        const copyButton = el('copy-invite');
        copyButton.onclick = async () => {
            playClick();
            await copyInviteLink(el('invite-row'), el<HTMLInputElement>('invite-input').value);
            copyButton.textContent = 'Copied!';
            setTimeout(() => {
                copyButton.textContent = 'Copy';
            }, COPIED_MS);
        };

        const nameInput = el<HTMLInputElement>('username-input');
        nameInput.value = readSavedUsername();
        el('username-form').onsubmit = event => {
            event.preventDefault();
            const value = nameInput.value.trim();
            if (!value) return;
            playClick();
            nameInput.value = value;
            saveUsername(value);
            send({ type: 'USERNAME', username: value });
        };
    }

    render(sync: Sync): void {
        const { settings, seats, youAre, isHost } = sync;

        const rosterKey = seats.map((s, i) => `${i}:${s.username}:${s.character}:${s.ready}:${s.connected}`).join('|') + `@${youAre}`;
        if (rosterKey !== this.rosterKey) {
            this.rosterKey = rosterKey;
            el('lobby-players').replaceChildren(...seats.map((seat, index) => {
                const item = document.createElement('li');
                item.className = 'player-card';
                if (index === youAre) item.classList.add('is-you');
                if (index === 0) item.classList.add('is-host');
                if (seat.ready && index !== 0) item.classList.add('is-ready');

                const avatar = document.createElement('span');
                avatar.className = 'player-avatar';
                avatar.innerHTML = createCharacterSvg(seat.character, index === 0 ? 'winner' : (seat.ready ? 'happy' : 'idle'));

                const name = document.createElement('span');
                name.className = 'player-name';
                name.textContent = seat.username;

                const status = document.createElement('span');
                status.className = 'player-badge';
                if (index === 0) {
                    status.textContent = 'HOST';
                    status.classList.add('badge-host');
                } else if (seat.ready) {
                    status.textContent = 'READY';
                    status.classList.add('badge-ready');
                } else {
                    status.textContent = '...';
                    status.classList.add('badge-wait');
                }

                item.append(avatar, name, status);
                return item;
            }));
        }

        el('username-form').hidden = youAre < 0;
        const readyButton = el('ready-button');
        readyButton.hidden = youAre < 0 || isHost;
        const amReady = Boolean(seats[youAre]?.ready);
        readyButton.textContent = amReady ? 'Unready' : 'Ready!';
        readyButton.classList.toggle('is-active', amReady);

        const startButton = el<HTMLButtonElement>('start-button');
        startButton.hidden = !isHost;
        const missing = Math.max(0, GAME_CONFIG.minimumPlayers - seats.length);
        const notReady = seats.filter((seat, index) => index !== 0 && !seat.ready).length;
        startButton.disabled = missing > 0 || notReady > 0;
        el('start-status').textContent = missing > 0
            ? `Need ${missing} more`
            : notReady > 0
                ? `${notReady} not ready`
                : 'Ready to play!';

        syncRadioGroup(this.writeButtons, v => Number(v) === settings.writeTimeSeconds, isHost);
        syncRadioGroup(this.countButtons, v => Number(v) === settings.questionsPerPlayer, isHost);
        syncRadioGroup(this.guessButtons, v => Number(v) === settings.guessTimeSeconds, isHost);

        if (document.activeElement !== this.themeInput || !isHost) {
            this.themeInput.value = settings.theme;
        }
        this.themeInput.disabled = !isHost;

        const mine = seats[youAre]?.character;
        for (const button of this.charButtons) {
            const id = button.dataset.character as CharacterId;
            const owner = seats.findIndex(seat => seat.character === id);
            const selected = mine === id;
            const taken = owner !== -1 && owner !== youAre;
            button.setAttribute('aria-checked', String(selected));
            button.classList.toggle('is-taken', taken);
            button.disabled = youAre < 0 || taken;
        }
    }
}
