/** Main client controller for Fact or Fiction?. */
import { connectToGame } from '../../shared/ts/game-connection.js';
import type { GameConnection } from '../../shared/ts/game-connection.js';
import { el, setText } from '../../shared/ts/dom.js';
import { createCharacterSvg } from './characters.js';
import { GAME_CONFIG } from './config.js';
import { Confetti } from './confetti.js';
import { Lobby } from './lobby.js';
import { Results } from './results.js';
import { bindRules } from './rules.js';
import {
    isMuted,
    playClick,
    playCorrect,
    playLockIn,
    playObjection,
    playOverruled,
    playSlam,
    playSoloBonus,
    playTick,
    playUpheld,
    playVictory,
    playWrong,
    toggleMute,
    unlockAudio
} from './sound.js';
import type { FactDraft, Move, Phase, Sync } from './types.js';

const PING_MS = 5000;
const NOTICE_MS = 3200;
const DRAFT_SYNC_MS = 350;
const USERNAME_PATTERN = /^[A-Za-z0-9_]{1,16}$/;

let connection: GameConnection;
let latest: Sync | null = null;
let syncedAt = 0;
let lastPhase: Phase | null = null;
let lastQuestionId = -1;
let lastRevealRevision = -1;
let lastTickSecond = -1;
let lastSubmittedCount = 0;
let noticeTimer = 0;
let draftTimer = 0;
let restoreName = true;

let draft: FactDraft = { text: '', isTrue: null };
let writingInitialized = false;

const confetti = new Confetti(el<HTMLCanvasElement>('confetti-canvas'));

function readSavedUsername(): string {
    try {
        return (localStorage.getItem('username') ?? '').trim();
    } catch {
        return '';
    }
}

function notify(text: string): void {
    const box = el('notice');
    box.textContent = text;
    box.hidden = false;
    box.classList.remove('toast-in');
    void box.offsetWidth;
    box.classList.add('toast-in');
    clearTimeout(noticeTimer);
    noticeTimer = window.setTimeout(() => {
        box.hidden = true;
    }, NOTICE_MS);
}

function send(message: Record<string, unknown>): void {
    if (!connection.send(message)) notify('Connection lost.');
}

function move(payload: Move): void {
    send({ type: 'MOVE', ...payload });
}

const lobby = new Lobby(send);
const results = new Results(move, notify);

function updateMuteButton(): void {
    const button = el('mute-button');
    button.textContent = isMuted() ? '🔇' : '🔊';
    button.setAttribute('aria-pressed', String(isMuted()));
}

function formatClock(ms: number): string {
    const total = Math.max(0, Math.ceil(ms / 1000));
    const minutes = Math.floor(total / 60);
    const seconds = total % 60;
    return minutes > 0 ? `${minutes}:${String(seconds).padStart(2, '0')}` : `${seconds}`;
}

function setScreen(active: Phase): void {
    el('screen-lobby').hidden = active !== 'lobby';
    el('screen-writing').hidden = active !== 'writing';
    el('screen-stage').hidden =
        active !== 'questionIntro' &&
        active !== 'guessing' &&
        active !== 'objection' &&
        active !== 'reveal';
    el('screen-results').hidden = active !== 'results';
    document.body.dataset.phase = active;

    el('stage-intro').hidden = active !== 'questionIntro';
    el('stage-guessing').hidden = active !== 'guessing';
    el('stage-objection').hidden = active !== 'objection';
    el('stage-reveal').hidden = active !== 'reveal';
}

function triggerAnim(node: HTMLElement, className: string): void {
    node.classList.remove(className);
    void node.offsetWidth;
    node.classList.add(className);
}

function scheduleDraftSync(): void {
    clearTimeout(draftTimer);
    draftTimer = window.setTimeout(() => {
        if (latest?.phase === 'writing' && !latest.mySubmitted) {
            move({ action: 'SAVE_DRAFT', text: draft.text, isTrue: draft.isTrue });
        }
    }, DRAFT_SYNC_MS);
}

function updateSubmitState(): void {
    const ready = draft.text.trim().length > 0 && typeof draft.isTrue === 'boolean';
    el<HTMLButtonElement>('submit-facts').disabled = !ready;
}

function renderWriting(sync: Sync): void {
    const count = sync.settings.questionsPerPlayer;
    const advanced = writingInitialized && sync.mySubmittedCount > lastSubmittedCount;

    if (!writingInitialized || advanced) {
        draft = {
            text: advanced ? '' : (sync.myDraft?.text ?? ''),
            isTrue: advanced ? null : (typeof sync.myDraft?.isTrue === 'boolean' ? sync.myDraft.isTrue : null)
        };
        writingInitialized = true;
        const input = el<HTMLTextAreaElement>('fact-input');
        input.value = draft.text;
        if (advanced && !sync.mySubmitted) {
            triggerAnim(el('writing-editor'), 'card-enter');
            notify(`Fact ${sync.mySubmittedCount} sent!`);
            input.focus();
        }
    }
    lastSubmittedCount = sync.mySubmittedCount;

    const themeEl = el('writing-theme');
    if (sync.settings.theme) {
        themeEl.hidden = false;
        themeEl.textContent = `Host suggests: "${sync.settings.theme}"`;
    } else {
        themeEl.hidden = true;
    }

    const editor = el('writing-editor');
    const waiting = el('writing-waiting');
    editor.hidden = sync.mySubmitted;
    waiting.hidden = !sync.mySubmitted;

    const currentNumber = Math.min(count, sync.mySubmittedCount + 1);
    const pill = el('fact-progress-pill');
    pill.hidden = count <= 1;
    pill.textContent = `${currentNumber} / ${count}`;

    const input = el<HTMLTextAreaElement>('fact-input');
    if (document.activeElement !== input && input.value !== draft.text) {
        input.value = draft.text;
    }
    el('fact-char-count').textContent = `${draft.text.length}/${GAME_CONFIG.maxFactLength}`;

    el('mark-true').setAttribute('aria-pressed', String(draft.isTrue === true));
    el('mark-false').setAttribute('aria-pressed', String(draft.isTrue === false));
    updateSubmitState();
    el('submit-facts').textContent = currentNumber < count ? 'Next →' : 'Submit!';

    el('writing-roster').replaceChildren(...sync.seats.map(seat => {
        const chip = document.createElement('div');
        chip.className = `mini-player ${seat.submittedFacts ? 'is-done' : ''}`;
        chip.innerHTML = `<span class="mini-avatar">${createCharacterSvg(seat.character, seat.submittedFacts ? 'happy' : 'thinking')}</span>
            <span class="mini-name"></span>
            <span class="mini-dot">${seat.submittedFacts ? '✓' : `${seat.submittedCount}/${count}`}</span>`;
        (chip.querySelector('.mini-name') as HTMLElement).textContent = seat.username;
        return chip;
    }));
}

function renderStageHeader(sync: Sync): void {
    const q = sync.question;
    if (!q) return;
    setText('stage-counter', `${q.index + 1} / ${q.total}`);
    const author = sync.seats[q.authorSeat];
    const authorChip = el('stage-author');
    if (author && (sync.phase === 'reveal' || sync.phase === 'objection')) {
        authorChip.hidden = false;
        authorChip.innerHTML = `<span class="mini-avatar">${createCharacterSvg(author.character, 'idle')}</span><span></span>`;
        (authorChip.querySelector('span:last-child') as HTMLElement).textContent = author.username;
    } else {
        authorChip.hidden = true;
    }
}

function renderIntro(sync: Sync): void {
    const q = sync.question;
    if (!q) return;
    setText('intro-badge', `FACT ${q.index + 1} OF ${q.total}`);
    setText('intro-sub', q.isAuthor ? 'Your fact is up!' : 'Get ready...');
    el('intro-skip').hidden = !sync.isHost;
}

function renderGuessing(sync: Sync): void {
    const q = sync.question;
    if (!q) return;

    setText('guess-fact-text', q.text);

    const choices = el('guess-choices');
    const waiting = el('guess-waiting');
    const locked = el('guess-locked');
    const authorBox = el('guess-author-wait');

    if (q.isAuthor) {
        choices.hidden = true;
        locked.hidden = true;
        waiting.hidden = true;
        authorBox.hidden = false;
        setText('author-wait-count', `${q.guessedSeats.length} / ${q.eligibleCount}`);
    } else if (q.myGuess !== null) {
        choices.hidden = true;
        authorBox.hidden = true;
        locked.hidden = false;
        waiting.hidden = false;
        const badge = el('guess-locked-choice');
        badge.textContent = q.myGuess ? 'TRUE' : 'FALSE';
        badge.className = `locked-pill ${q.myGuess ? 'is-true' : 'is-false'}`;
        setText('guess-wait-count', `${q.guessedSeats.length} / ${q.eligibleCount}`);
    } else {
        choices.hidden = false;
        locked.hidden = true;
        waiting.hidden = true;
        authorBox.hidden = true;
    }

    el('guess-roster').replaceChildren(...sync.seats.map((seat, idx) => {
        if (idx === q.authorSeat) return null;
        const chip = document.createElement('div');
        chip.className = `mini-player ${seat.hasGuessed ? 'is-done' : ''}`;
        chip.innerHTML = `<span class="mini-avatar">${createCharacterSvg(seat.character, seat.hasGuessed ? 'happy' : 'thinking')}</span>
            <span class="mini-name"></span>
            <span class="mini-dot">${seat.hasGuessed ? '✓' : '…'}</span>`;
        (chip.querySelector('.mini-name') as HTMLElement).textContent = seat.username;
        return chip;
    }).filter((node): node is HTMLDivElement => node !== null));
}

function renderObjection(sync: Sync): void {
    const q = sync.question;
    const obj = sync.objection;
    if (!q || !obj) return;

    const raiser = sync.seats[obj.raisedBy];
    el('objection-raiser').innerHTML = raiser
        ? `<span class="obj-avatar">${createCharacterSvg(raiser.character, 'objection')}</span><span></span>`
        : '';
    if (raiser) (el('objection-raiser').querySelector('span:last-child') as HTMLElement).textContent = raiser.username;

    setText('objection-fact-text', q.text);

    const claim = el('objection-claim');
    claim.hidden = false;
    claim.textContent = `Marked: ${obj.authorClaim ? 'TRUE' : 'FALSE'}`;
    claim.className = `claim-pill ${obj.authorClaim ? 'is-true' : 'is-false'}`;

    const voteRow = el('objection-votes-buttons');
    const voteWait = el('objection-wait');
    voteRow.hidden = !obj.canVote;
    voteWait.hidden = obj.canVote;

    el('vote-keep-button').setAttribute('aria-pressed', String(obj.myVote === false));
    el('vote-flip-button').setAttribute('aria-pressed', String(obj.myVote === true));

    const flips = obj.votes.filter(v => v.flip).length;
    const keeps = obj.votes.filter(v => !v.flip).length;
    setText('objection-tally', `Keep ${keeps} · Flip ${flips} (${obj.votes.length}/${obj.eligibleCount})`);
}

function renderReveal(sync: Sync): void {
    const reveal = sync.reveal;
    const q = sync.question;
    if (!reveal || !q) return;

    setText('reveal-fact-text', reveal.text);

    const stamp = el('reveal-stamp');
    stamp.textContent = reveal.effectiveIsTrue ? 'TRUE!' : 'FALSE!';
    stamp.className = `verdict-stamp slam-in ${reveal.effectiveIsTrue ? 'is-true' : 'is-false'}`;

    const overruled = el('reveal-overruled');
    overruled.hidden = !reveal.overruled;
    if (reveal.overruled) {
        overruled.textContent = `OVERRULED! (${reveal.originalIsTrue ? 'TRUE' : 'FALSE'} → ${reveal.effectiveIsTrue ? 'TRUE' : 'FALSE'})`;
    }

    const upheld = el('reveal-upheld');
    upheld.hidden = !(reveal.objectionBy !== null && !reveal.overruled);

    const authorDelta = reveal.deltas.find(d => d.seat === reveal.authorSeat);
    const fooled = el('reveal-fooled');
    if (authorDelta && authorDelta.fooled > 0) {
        fooled.hidden = false;
        const authorName = sync.seats[reveal.authorSeat]?.username ?? '';
        fooled.textContent = `${authorName} fooled ${reveal.fooledCount} (+${authorDelta.fooled})`;
    } else {
        fooled.hidden = true;
    }

    const grid = el('reveal-grid');
    grid.replaceChildren(...reveal.guesses.map((outcome, idx) => {
        const seat = sync.seats[outcome.seat];
        const delta = reveal.deltas.find(d => d.seat === outcome.seat);
        const card = document.createElement('div');
        card.className = `reveal-card ${outcome.correct ? 'is-right' : 'is-wrong'}`;
        if (outcome.solo) card.classList.add('is-solo');
        card.style.setProperty('--pop-delay', `${idx * 95}ms`);

        const avatar = document.createElement('div');
        avatar.className = 'reveal-avatar';
        avatar.innerHTML = createCharacterSvg(seat?.character ?? 'blob', outcome.correct ? 'happy' : 'sad');

        const name = document.createElement('div');
        name.className = 'reveal-name';
        name.textContent = seat?.username ?? '?';

        const guess = document.createElement('div');
        guess.className = 'reveal-pick';
        guess.textContent = outcome.guess === null ? 'NO GUESS' : (outcome.guess ? 'TRUE' : 'FALSE');

        const scoreWrap = document.createElement('div');
        scoreWrap.className = 'reveal-points';
        if (outcome.correct) {
            scoreWrap.textContent = `+${delta?.total ?? 10}`;
            if (outcome.solo) {
                const bonus = document.createElement('span');
                bonus.className = 'solo-tag';
                bonus.textContent = 'SOLO +10!';
                card.appendChild(bonus);
            }
        } else {
            scoreWrap.textContent = '+0';
        }

        const total = document.createElement('div');
        total.className = 'reveal-total';
        total.textContent = `${seat?.score ?? 0} pts`;

        card.append(avatar, name, guess, scoreWrap, total);
        return card;
    }));

    el<HTMLButtonElement>('objection-reveal-button').hidden = q.isAuthor || q.objectionUsed;
    el('next-question-button').hidden = !sync.isHost;
}

function handleTransitions(sync: Sync): void {
    const phaseChanged = sync.phase !== lastPhase;
    const questionChanged = (sync.question?.id ?? -1) !== lastQuestionId;
    const revealChanged = sync.revealRevision !== lastRevealRevision;

    if (sync.phase === 'writing' && phaseChanged) {
        writingInitialized = false;
        lastSubmittedCount = sync.mySubmittedCount;
        triggerAnim(el('screen-writing'), 'screen-enter');
        playSlam();
    } else if (sync.phase === 'questionIntro' && (phaseChanged || questionChanged)) {
        triggerAnim(el('stage-intro'), 'slam-in');
        playSlam();
    } else if (sync.phase === 'guessing' && phaseChanged) {
        triggerAnim(el('stage-guessing'), 'card-enter');
    } else if (sync.phase === 'objection' && phaseChanged) {
        triggerAnim(el('stage-objection'), 'shake-in');
        playObjection();
    } else if (sync.phase === 'reveal' && (phaseChanged || revealChanged)) {
        const reveal = sync.reveal;
        if (reveal) {
            const wasObjected = lastPhase === 'objection';
            if (wasObjected) {
                if (reveal.overruled) {
                    playOverruled();
                    confetti.burst(0.5, 0.32, 70);
                } else {
                    playUpheld();
                }
            } else {
                const mine = reveal.guesses.find(g => g.seat === sync.youAre);
                if (mine?.solo) {
                    playSoloBonus();
                    confetti.celebrate();
                } else if (mine?.correct) {
                    playCorrect();
                    confetti.burst(0.5, 0.42, 42);
                } else if (mine) {
                    playWrong();
                } else {
                    playSlam();
                }
            }
        }
        triggerAnim(el('stage-reveal'), 'card-enter');
    } else if (sync.phase === 'results' && phaseChanged) {
        results.reset();
        triggerAnim(el('screen-results'), 'screen-enter');
        playVictory();
        confetti.celebrate();
    }

    lastPhase = sync.phase;
    lastQuestionId = sync.question?.id ?? -1;
    lastRevealRevision = sync.revealRevision;
    lastTickSecond = -1;
}

function render(sync: Sync): void {
    latest = sync;
    syncedAt = performance.now();

    handleTransitions(sync);
    setScreen(sync.phase);

    if (sync.phase === 'lobby') {
        lobby.render(sync);
    } else if (sync.phase === 'writing') {
        renderWriting(sync);
    } else if (sync.phase === 'results') {
        results.render(sync);
    } else {
        renderStageHeader(sync);
        if (sync.phase === 'questionIntro') renderIntro(sync);
        else if (sync.phase === 'guessing') renderGuessing(sync);
        else if (sync.phase === 'objection') renderObjection(sync);
        else if (sync.phase === 'reveal') renderReveal(sync);
    }

    updateTimers();
}

function updateTimers(): void {
    if (!latest || latest.phaseDurationMs <= 0) return;
    const elapsed = performance.now() - syncedAt;
    const remaining = Math.max(0, latest.remainingMs - elapsed);
    const ratio = Math.max(0, Math.min(1, remaining / latest.phaseDurationMs));
    const urgent = remaining <= 5000 && remaining > 0;
    const sec = Math.ceil(remaining / 1000);

    if (
        (latest.phase === 'guessing' || latest.phase === 'objection' || (latest.phase === 'writing' && remaining <= 10000)) &&
        sec !== lastTickSecond &&
        sec > 0
    ) {
        lastTickSecond = sec;
        if (urgent || sec <= 3) playTick(urgent);
    }

    if (latest.phase === 'writing') {
        setText('writing-timer', formatClock(remaining));
        el('writing-timer').classList.toggle('is-urgent', remaining <= 15000);
        el('writing-progress-fill').style.width = `${ratio * 100}%`;
    } else if (latest.phase === 'guessing' || latest.phase === 'objection' || latest.phase === 'reveal') {
        setText('stage-timer', formatClock(remaining));
        el('stage-timer').classList.toggle('is-urgent', urgent && latest.phase !== 'reveal');
        el('stage-progress-fill').style.width = `${ratio * 100}%`;
        el('stage-progress-fill').classList.toggle('is-urgent', urgent && latest.phase !== 'reveal');
    }
}

function bindControls(): void {
    document.addEventListener('pointerdown', () => unlockAudio(), { once: true });

    el('mute-button').onclick = () => {
        toggleMute();
        updateMuteButton();
    };
    updateMuteButton();

    const factInput = el<HTMLTextAreaElement>('fact-input');
    factInput.maxLength = GAME_CONFIG.maxFactLength;
    factInput.addEventListener('input', () => {
        draft.text = factInput.value;
        el('fact-char-count').textContent = `${factInput.value.length}/${GAME_CONFIG.maxFactLength}`;
        updateSubmitState();
        scheduleDraftSync();
    });

    const markFact = (isTrue: boolean): void => {
        playClick();
        draft.isTrue = isTrue;
        el('mark-true').setAttribute('aria-pressed', String(isTrue));
        el('mark-false').setAttribute('aria-pressed', String(!isTrue));
        updateSubmitState();
        scheduleDraftSync();
    };
    el('mark-true').onclick = () => markFact(true);
    el('mark-false').onclick = () => markFact(false);

    el('submit-facts').onclick = () => {
        if (!draft.text.trim() || typeof draft.isTrue !== 'boolean') return;
        playLockIn();
        clearTimeout(draftTimer);
        move({ action: 'SUBMIT_FACT', text: draft.text, isTrue: draft.isTrue });
    };

    const guess = (isTrue: boolean): void => {
        if (latest?.phase !== 'guessing' || !latest.question || latest.question.isAuthor || latest.question.myGuess !== null) return;
        playLockIn();
        move({ action: 'GUESS', isTrue });
    };
    el('guess-false').onclick = () => guess(false);
    el('guess-true').onclick = () => guess(true);

    el('objection-reveal-button').onclick = () => {
        move({ action: 'OBJECTION' });
    };

    el('vote-keep-button').onclick = () => {
        playLockIn();
        move({ action: 'VOTE_OBJECTION', flip: false });
    };
    el('vote-flip-button').onclick = () => {
        playLockIn();
        move({ action: 'VOTE_OBJECTION', flip: true });
    };

    el('intro-skip').onclick = () => {
        playClick();
        move({ action: 'NEXT_QUESTION' });
    };
    el('next-question-button').onclick = () => {
        playClick();
        move({ action: 'NEXT_QUESTION' });
    };

    document.addEventListener('keydown', event => {
        if (latest?.phase !== 'guessing') return;
        const target = event.target as HTMLElement | null;
        if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;
        const key = event.key.toLowerCase();
        if (key === 'f' || key === 'arrowleft') guess(false);
        else if (key === 't' || key === 'arrowright') guess(true);
    });
}

bindRules();
bindControls();

connection = connectToGame({
    gameType: 'fact_or_fiction',
    pingIntervalInMilliseconds: PING_MS,
    disconnectBanner: el('disconnect-banner'),
    onClose: () => {
        el('new-room-button').hidden = false;
    },
    onMessage: message => {
        if (message.type === 'UUID' && typeof message.uuid === 'string') {
            el<HTMLInputElement>('invite-input').value = `${location.origin}${location.pathname}?${message.uuid}`;
            const saved = readSavedUsername();
            if (restoreName && USERNAME_PATTERN.test(saved)) {
                restoreName = false;
                el<HTMLInputElement>('username-input').value = saved;
                send({ type: 'USERNAME', username: saved });
            }
        } else if (message.type === 'ERROR' && typeof message.error === 'string') {
            notify(message.error);
        } else if (message.type === 'SYNC') {
            render(message as unknown as Sync);
        }
    }
});

setInterval(updateTimers, 120);
