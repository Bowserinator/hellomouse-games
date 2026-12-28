/** End-screen animated leaderboard, fact replay viewer, and GIF download controls. */
import { el } from '../../shared/ts/dom.js';
import { createCharacterSvg } from './characters.js';
import { downloadFullReplayGif, downloadSingleFactGif } from './gif.js';
import { playClick } from './sound.js';
import type { Move, Sync } from './types.js';

const AUTO_REPLAY_MS = 3800;

function animateNumber(node: HTMLElement, target: number, durationMs = 900): void {
    const start = performance.now();
    const tick = (now: number): void => {
        const progress = Math.min(1, (now - start) / durationMs);
        const eased = 1 - Math.pow(1 - progress, 3);
        node.textContent = String(Math.round(target * eased));
        if (progress < 1) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
}

export class Results {
    private sync: Sync | null = null;
    private replayIndex = 0;
    private playing = false;
    private playTimer = 0;
    private exporting = false;
    private shown = false;

    constructor(private move: (payload: Move) => void, private notify: (text: string) => void) {
        el('replay-prev').onclick = () => {
            playClick();
            this.stopAuto();
            this.stepReplay(-1);
        };
        el('replay-next').onclick = () => {
            playClick();
            this.stopAuto();
            this.stepReplay(1);
        };
        el('replay-toggle').onclick = () => {
            playClick();
            if (this.playing) this.stopAuto();
            else this.startAuto();
        };
        el('gif-one-button').onclick = () => this.exportCurrentGif();
        el('gif-all-button').onclick = () => this.exportAllGif();
        el('back-lobby-button').onclick = () => {
            playClick();
            this.stopAuto();
            this.move({ action: 'RETURN_TO_LOBBY' });
        };
    }

    reset(): void {
        this.shown = false;
        this.replayIndex = 0;
        this.stopAuto();
    }

    render(sync: Sync): void {
        this.sync = sync;
        el('back-lobby-button').hidden = !sync.isHost;

        if (!this.shown) {
            this.shown = true;
            this.replayIndex = 0;
            this.renderPodium(sync);
            this.renderLeaderboard(sync);
            this.renderReplay();
        }
    }

    private renderPodium(sync: Sync): void {
        const top = sync.leaderboard.slice(0, 3);
        const order = top.length >= 3 ? [top[1], top[0], top[2]] : top.length === 2 ? [top[1], top[0]] : top;
        const container = el('podium');
        container.replaceChildren(...order.map(entry => {
            const slot = document.createElement('div');
            slot.className = `podium-slot rank-${entry.rank}`;

            const avatar = document.createElement('div');
            avatar.className = 'podium-avatar';
            avatar.innerHTML = createCharacterSvg(entry.character, entry.rank === 1 ? 'winner' : 'happy');

            const name = document.createElement('div');
            name.className = 'podium-name';
            name.textContent = entry.username;

            const block = document.createElement('div');
            block.className = 'podium-block';

            const medal = document.createElement('span');
            medal.className = 'podium-rank';
            medal.textContent = `#${entry.rank}`;

            const score = document.createElement('span');
            score.className = 'podium-score';
            score.textContent = '0';
            setTimeout(() => animateNumber(score, entry.score, 1000), 220);

            block.append(medal, score);
            slot.append(avatar, name, block);
            return slot;
        }));
    }

    private renderLeaderboard(sync: Sync): void {
        const list = el('leaderboard-list');
        const maxScore = Math.max(10, ...sync.leaderboard.map(e => e.score));
        list.replaceChildren(...sync.leaderboard.map((entry, idx) => {
            const row = document.createElement('li');
            row.className = `lb-row rank-${entry.rank}`;
            row.style.setProperty('--row-delay', `${idx * 80}ms`);

            const rank = document.createElement('span');
            rank.className = 'lb-rank';
            rank.textContent = `#${entry.rank}`;

            const avatar = document.createElement('span');
            avatar.className = 'lb-avatar';
            avatar.innerHTML = createCharacterSvg(entry.character, entry.rank === 1 ? 'winner' : 'idle');

            const info = document.createElement('div');
            info.className = 'lb-info';

            const nameRow = document.createElement('div');
            nameRow.className = 'lb-name-row';

            const name = document.createElement('span');
            name.className = 'lb-name';
            name.textContent = entry.username;

            const badges = document.createElement('span');
            badges.className = 'lb-badges';
            if (entry.correctCount > 0) {
                const b = document.createElement('span');
                b.className = 'stat-chip chip-correct';
                b.title = 'Correct';
                b.textContent = `✓${entry.correctCount}`;
                badges.appendChild(b);
            }
            if (entry.soloCount > 0) {
                const b = document.createElement('span');
                b.className = 'stat-chip chip-solo';
                b.title = 'Solo bonus';
                b.textContent = `★${entry.soloCount}`;
                badges.appendChild(b);
            }
            if (entry.fooledCount > 0) {
                const b = document.createElement('span');
                b.className = 'stat-chip chip-fooled';
                b.title = 'Fooled';
                b.textContent = `😈${entry.fooledCount}`;
                badges.appendChild(b);
            }
            nameRow.append(name, badges);

            const track = document.createElement('div');
            track.className = 'lb-bar-track';
            const fill = document.createElement('div');
            fill.className = 'lb-bar-fill';
            fill.style.width = `${Math.max(4, (entry.score / maxScore) * 100)}%`;
            track.appendChild(fill);

            info.append(nameRow, track);

            const score = document.createElement('span');
            score.className = 'lb-score';
            score.textContent = '0';
            setTimeout(() => animateNumber(score, entry.score, 900 + idx * 90), 120);

            row.append(rank, avatar, info, score);
            return row;
        }));
    }

    private stepReplay(delta: number): void {
        const count = this.sync?.history.length ?? 0;
        if (count === 0) return;
        this.replayIndex = (this.replayIndex + delta + count) % count;
        this.renderReplay();
    }

    private startAuto(): void {
        if ((this.sync?.history.length ?? 0) <= 1) return;
        this.playing = true;
        el('replay-toggle').textContent = '⏸';
        this.playTimer = window.setInterval(() => this.stepReplay(1), AUTO_REPLAY_MS);
    }

    private stopAuto(): void {
        this.playing = false;
        clearInterval(this.playTimer);
        this.playTimer = 0;
        el('replay-toggle').textContent = '▶';
    }

    private renderReplay(): void {
        const sync = this.sync;
        const section = el('replay-section');
        if (!sync || sync.history.length === 0) {
            section.hidden = true;
            return;
        }
        section.hidden = false;
        const item = sync.history[this.replayIndex];
        const author = sync.seats[item.authorSeat];

        el('replay-counter').textContent = `${this.replayIndex + 1} / ${sync.history.length}`;
        el('replay-author').innerHTML = author
            ? `<span class="mini-avatar">${createCharacterSvg(author.character, 'idle')}</span><span>${this.escape(author.username)}</span>`
            : '';

        const stage = el('replay-card');
        stage.classList.remove('pop-in');
        void stage.offsetWidth;
        stage.classList.add('pop-in');

        el('replay-text').textContent = item.text;

        const stamp = el('replay-stamp');
        stamp.textContent = item.effectiveIsTrue ? 'TRUE' : 'FALSE';
        stamp.className = `verdict-stamp ${item.effectiveIsTrue ? 'is-true' : 'is-false'}`;

        const overruled = el('replay-overruled');
        overruled.hidden = !item.overruled;
        if (item.overruled) {
            overruled.textContent = `OVERRULED (${item.originalIsTrue ? 'TRUE' : 'FALSE'} → ${item.effectiveIsTrue ? 'TRUE' : 'FALSE'})`;
        }

        const authorDelta = item.deltas.find(d => d.seat === item.authorSeat);
        const fooledChip = el('replay-fooled');
        fooledChip.hidden = !authorDelta || authorDelta.fooled <= 0;
        if (authorDelta && authorDelta.fooled > 0) {
            fooledChip.textContent = `Fooled ${item.fooledCount} (+${authorDelta.fooled})`;
        }

        el('replay-guesses').replaceChildren(...item.guesses.map(outcome => {
            const seat = sync.seats[outcome.seat];
            const delta = item.deltas.find(d => d.seat === outcome.seat);
            const card = document.createElement('div');
            card.className = `reaction-chip ${outcome.correct ? 'is-right' : 'is-wrong'}`;
            if (outcome.solo) card.classList.add('is-solo');

            const avatar = document.createElement('span');
            avatar.className = 'reaction-avatar';
            avatar.innerHTML = createCharacterSvg(seat?.character ?? 'blob', outcome.correct ? 'happy' : 'sad');

            const label = document.createElement('span');
            label.className = 'reaction-name';
            label.textContent = seat?.username ?? '?';

            const pick = document.createElement('span');
            pick.className = 'reaction-pick';
            pick.textContent = outcome.guess === null ? '—' : (outcome.guess ? 'TRUE' : 'FALSE');

            const pts = document.createElement('span');
            pts.className = 'reaction-pts';
            pts.textContent = outcome.solo
                ? `+${delta?.total ?? 20} SOLO`
                : outcome.correct
                    ? `+${delta?.total ?? 10}`
                    : '0';

            card.append(avatar, label, pick, pts);
            return card;
        }));

        const dots = el('replay-dots');
        dots.replaceChildren(...sync.history.map((_, idx) => {
            const dot = document.createElement('button');
            dot.type = 'button';
            dot.className = `replay-dot ${idx === this.replayIndex ? 'is-active' : ''}`;
            dot.setAttribute('aria-label', `Fact ${idx + 1}`);
            dot.onclick = () => {
                playClick();
                this.stopAuto();
                this.replayIndex = idx;
                this.renderReplay();
            };
            return dot;
        }));
    }

    private escape(text: string): string {
        const div = document.createElement('div');
        div.textContent = text;
        return div.innerHTML;
    }

    private setExportProgress(pct: number | null, label: string): void {
        const bar = el('gif-progress');
        bar.hidden = pct === null;
        if (pct !== null) {
            el('gif-progress-fill').style.width = `${pct}%`;
            el('gif-progress-label').textContent = `${label} ${pct}%`;
        }
        el<HTMLButtonElement>('gif-one-button').disabled = pct !== null;
        el<HTMLButtonElement>('gif-all-button').disabled = pct !== null;
    }

    private async exportCurrentGif(): Promise<void> {
        if (this.exporting || !this.sync || this.sync.history.length === 0) return;
        this.exporting = true;
        playClick();
        try {
            const item = this.sync.history[this.replayIndex];
            this.setExportProgress(0, 'GIF');
            await downloadSingleFactGif(item, this.replayIndex, this.sync.history.length, this.sync.seats, pct => {
                this.setExportProgress(pct, 'GIF');
            });
            this.notify('GIF downloaded!');
        } catch {
            this.notify('GIF export failed.');
        } finally {
            this.exporting = false;
            this.setExportProgress(null, '');
        }
    }

    private async exportAllGif(): Promise<void> {
        if (this.exporting || !this.sync || this.sync.history.length === 0) return;
        this.exporting = true;
        playClick();
        try {
            this.setExportProgress(0, 'Full GIF');
            await downloadFullReplayGif(this.sync.history, this.sync.leaderboard, this.sync.seats, pct => {
                this.setExportProgress(pct, 'Full GIF');
            });
            this.notify('Replay GIF downloaded!');
        } catch {
            this.notify('GIF export failed.');
        } finally {
            this.exporting = false;
            this.setExportProgress(null, '');
        }
    }
}
