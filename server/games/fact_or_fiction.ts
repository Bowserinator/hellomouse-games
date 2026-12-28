import Game from '../game.js';
import Client from '../client.js';
import { CHARACTER_IDS, GAME_CONFIG } from '../../client/fact_or_fiction/js/config.js';
import {
    applyScoreDeltas,
    buildLeaderboard,
    collectQuestions,
    computeQuestionReveal,
    createMatch,
    emptyDraft,
    isObjectionMajority,
    sanitizeFactText,
    sanitizeTheme
} from '../../client/fact_or_fiction/js/engine.js';
import type { MatchState } from '../../client/fact_or_fiction/js/engine.js';
import type {
    CharacterId,
    FactQuestion,
    LobbySettings,
    Move,
    ObjectionView,
    Phase,
    QuestionView,
    SeatInfo,
    Sync
} from '../../client/fact_or_fiction/js/types.js';

const HOST_ONLY = 'Only the host can do that';
const MS_PER_SECOND = 1000;

export default class FactOrFictionGame extends Game {
    settings: LobbySettings = {
        writeTimeSeconds: GAME_CONFIG.defaultWriteTimeSeconds,
        questionsPerPlayer: GAME_CONFIG.defaultQuestionsPerPlayer,
        guessTimeSeconds: GAME_CONFIG.defaultGuessTimeSeconds,
        theme: ''
    };
    phase: Phase = 'lobby';
    state: MatchState | null = null;
    private characters = new Map<Client, CharacterId>();
    private phaseTimer: ReturnType<typeof setTimeout> | null = null;
    private beatTimer: ReturnType<typeof setTimeout> | null = null;
    private phaseEndsAt = 0;
    private phaseDurationMs = 0;

    constructor() {
        super({ syncAfterMove: false, allowChat: false });
    }

    onRoomCreate(): void {
        // State initializes when players join or the host starts.
    }

    onJoin(client: Client): boolean {
        if (this.players.includes(client)) return false;
        if (this.state) return this.rejoin(client);
        if (this.playerCount >= GAME_CONFIG.maximumPlayers || !super.onJoin(client)) return false;
        const taken = new Set(this.characters.values());
        const assigned = CHARACTER_IDS.find(id => !taken.has(id)) ?? CHARACTER_IDS[0];
        this.characters.set(client, assigned);
        return true;
    }

    private rejoin(client: Client): boolean {
        const seat = this.players.indexOf(null);
        if (seat === -1 || !this.state) return false;
        const stat = this.state.stats[seat];
        client.gameID = this.uuid;
        client.username = stat?.username ?? client.username;
        this.characters.set(client, stat?.character ?? CHARACTER_IDS[0]);
        this.players[seat] = client;
        this.playerCount++;
        this.broadcastWhoYouAre();
        return true;
    }

    onDisconnect(client: Client): void {
        const seat = this.players.indexOf(client);
        if (this.state && seat !== -1 && this.state.stats[seat]) {
            this.state.stats[seat].username = client.username;
        }
        super.onDisconnect(client);
        this.characters.delete(client);
        if (!this.state) {
            this.removeEmptySeats();
            this.broadcastWhoYouAre();
            this.syncAll();
            return;
        }
        this.checkPhaseAdvance();
        this.syncAll();
    }

    onUsernameChange(client: Client): void {
        const seat = this.players.indexOf(client);
        if (this.state && seat !== -1 && this.state.stats[seat]) {
            this.state.stats[seat].username = client.username;
        }
        this.syncAll();
    }

    onReady(): void {
        this.syncAll();
    }

    onRemove(): void {
        this.clearTimers();
        this.state = null;
        this.characters.clear();
    }

    private clearTimers(): void {
        if (this.phaseTimer) {
            clearTimeout(this.phaseTimer);
            this.phaseTimer = null;
        }
        if (this.beatTimer) {
            clearTimeout(this.beatTimer);
            this.beatTimer = null;
        }
    }

    private setPhaseTimer(durationMs: number, onExpire: () => void): void {
        this.clearTimers();
        this.phaseDurationMs = durationMs;
        this.phaseEndsAt = Date.now() + durationMs;
        this.phaseTimer = setTimeout(() => {
            this.phaseTimer = null;
            onExpire();
        }, durationMs);
    }

    private removeEmptySeats(): void {
        this.players = this.players.filter(player => player !== null);
        this.playerCount = this.players.length;
    }

    private isHost(client: Client): boolean {
        return this.players.find(player => player !== null) === client;
    }

    private fail(client: Client, error: string): void {
        client.connection.sendUTF(JSON.stringify({ type: 'ERROR', code: 'MOVE', error }));
    }

    private currentQuestion(): FactQuestion | null {
        if (!this.state) return null;
        return this.state.questions[this.state.questionIndex] ?? null;
    }

    private connectedNonAuthorSeats(authorSeat: number): Array<number> {
        const seats: Array<number> = [];
        for (let i = 0; i < this.players.length; i++) {
            if (i !== authorSeat && this.players[i] !== null) seats.push(i);
        }
        return seats;
    }

    private connectedSeats(): Array<number> {
        const seats: Array<number> = [];
        for (let i = 0; i < this.players.length; i++) {
            if (this.players[i] !== null) seats.push(i);
        }
        return seats;
    }

    private setOptions(client: Client, move: Move): string {
        if (this.phase !== 'lobby') return 'Settings are locked';
        if (!this.isHost(client)) return HOST_ONLY;
        if (move.writeTimeSeconds !== undefined) {
            if (!GAME_CONFIG.writeTimePresets.includes(move.writeTimeSeconds)) return 'Invalid writing time';
            this.settings.writeTimeSeconds = move.writeTimeSeconds;
        }
        if (move.questionsPerPlayer !== undefined) {
            if (!GAME_CONFIG.questionsPresets.includes(move.questionsPerPlayer)) return 'Invalid question count';
            this.settings.questionsPerPlayer = move.questionsPerPlayer;
        }
        if (move.guessTimeSeconds !== undefined) {
            if (!GAME_CONFIG.guessTimePresets.includes(move.guessTimeSeconds)) return 'Invalid guess time';
            this.settings.guessTimeSeconds = move.guessTimeSeconds;
        }
        if (move.theme !== undefined) {
            if (typeof move.theme !== 'string') return 'Invalid theme';
            this.settings.theme = sanitizeTheme(move.theme);
        }
        return '';
    }

    private setCharacter(client: Client, character: CharacterId | undefined): string {
        if (this.phase !== 'lobby') return 'Characters are locked';
        if (!character || !CHARACTER_IDS.includes(character)) return 'Unknown character';
        for (const [other, taken] of this.characters) {
            if (other !== client && taken === character) return 'That character is taken';
        }
        this.characters.set(client, character);
        return '';
    }

    private startGame(client: Client): string {
        if (this.phase !== 'lobby') return 'Game already started';
        if (!this.isHost(client)) return HOST_ONLY;
        if (this.playerCount < GAME_CONFIG.minimumPlayers) return 'Need at least 2 players';
        if (!this.players.every(player => player === client || player?.ready)) return 'Everyone must be ready';

        const players = this.players.map(player => ({
            username: (player as Client).username,
            character: this.characters.get(player as Client) ?? CHARACTER_IDS[0]
        }));
        this.state = createMatch(this.settings, players);
        this.config.holdEmptySeats = true;
        this.enterWriting();
        return '';
    }

    private enterWriting(): void {
        this.phase = 'writing';
        this.setPhaseTimer(this.settings.writeTimeSeconds * MS_PER_SECOND, () => {
            this.finishWriting();
        });
    }

    private saveDraft(seat: number, move: Move): string {
        if (this.phase !== 'writing' || !this.state) return 'Not writing facts';
        if (this.state.submitted[seat]) return '';
        this.state.currentDraft[seat] = {
            text: typeof move.text === 'string' ? move.text.slice(0, GAME_CONFIG.maxFactLength) : '',
            isTrue: typeof move.isTrue === 'boolean' ? move.isTrue : null
        };
        return '';
    }

    private submitFact(seat: number, move: Move): string {
        if (this.phase !== 'writing' || !this.state) return 'Not writing facts';
        if (this.state.submitted[seat]) return 'All facts submitted';
        const text = typeof move.text === 'string' ? sanitizeFactText(move.text) : '';
        if (!text) return 'Write a fact first';
        if (typeof move.isTrue !== 'boolean') return 'Mark True or False';

        this.state.submittedFacts[seat].push({ text, isTrue: move.isTrue });
        this.state.currentDraft[seat] = emptyDraft();
        if (this.state.submittedFacts[seat].length >= this.state.settings.questionsPerPlayer) {
            this.state.submitted[seat] = true;
            this.checkPhaseAdvance();
        }
        return '';
    }

    private finishWriting(): void {
        if (!this.state || this.phase !== 'writing') return;
        this.state.questions = collectQuestions(this.state);
        this.state.questionIndex = 0;
        if (this.state.questions.length === 0) {
            this.enterResults();
            this.syncAll();
            return;
        }
        this.enterQuestionIntro();
        this.syncAll();
    }

    private enterQuestionIntro(): void {
        if (!this.state) return;
        if (this.state.questionIndex >= this.state.questions.length) {
            this.enterResults();
            return;
        }
        this.phase = 'questionIntro';
        this.state.guesses.clear();
        this.state.objectionBy = null;
        this.state.objectionVotes.clear();
        this.state.reveal = null;
        this.setPhaseTimer(GAME_CONFIG.introMs, () => {
            this.enterGuessing(this.state ? this.state.settings.guessTimeSeconds * MS_PER_SECOND : 15000);
            this.syncAll();
        });
    }

    private enterGuessing(durationMs: number): void {
        this.phase = 'guessing';
        this.setPhaseTimer(durationMs, () => {
            this.enterReveal();
            this.syncAll();
        });
    }

    private submitGuess(seat: number, move: Move): string {
        if (this.phase !== 'guessing' || !this.state) return 'Not accepting guesses';
        const question = this.currentQuestion();
        if (!question) return 'No active question';
        if (seat === question.authorSeat) return 'You wrote this fact';
        if (typeof move.isTrue !== 'boolean') return 'Choose True or False';
        if (this.state.guesses.has(seat)) return 'Guess already locked in';

        this.state.guesses.set(seat, move.isTrue);
        this.checkPhaseAdvance();
        return '';
    }

    private raiseObjection(seat: number): string {
        if (!this.state) return 'No active game';
        const question = this.currentQuestion();
        if (!question) return 'No active question';
        if (this.phase !== 'reveal') return 'Wait for the answer reveal to object';
        if (question.objectionUsed) return 'Objection already used on this fact';
        if (seat === question.authorSeat && this.connectedNonAuthorSeats(question.authorSeat).length > 0) {
            return 'You cannot object to your own fact';
        }
        const eligible = this.connectedNonAuthorSeats(question.authorSeat);
        if (eligible.length === 0) return 'No voters available';

        question.objectionUsed = true;
        this.state.objectionBy = seat;
        this.state.objectionVotes.clear();
        this.phase = 'objection';
        this.setPhaseTimer(GAME_CONFIG.objectionMs, () => {
            this.resolveObjection();
            this.syncAll();
        });
        return '';
    }

    private voteObjection(seat: number, move: Move): string {
        if (this.phase !== 'objection' || !this.state) return 'No active objection';
        const question = this.currentQuestion();
        if (!question) return 'No active question';
        if (seat === question.authorSeat) return 'Author cannot vote';
        if (typeof move.flip !== 'boolean') return 'Invalid vote';

        this.state.objectionVotes.set(seat, move.flip);
        this.checkPhaseAdvance();
        return '';
    }

    private resolveObjection(): void {
        if (!this.state || this.phase !== 'objection') return;
        const question = this.currentQuestion();
        if (!question) return;

        const eligible = this.connectedNonAuthorSeats(question.authorSeat);
        const votesList = Array.from(this.state.objectionVotes.entries()).map(([seat, flip]) => ({ seat, flip }));
        const flip = isObjectionMajority(this.state.objectionVotes, eligible.length);

        if (flip) {
            if (this.state.reveal) {
                applyScoreDeltas(this.state, this.state.reveal, -1);
            }
            question.effectiveIsTrue = !question.effectiveIsTrue;
            question.overruled = true;
        }

        if (this.state.reveal) {
            const updated = computeQuestionReveal(
                question,
                this.state.stats.length,
                this.state.guesses,
                this.state.objectionBy,
                votesList
            );
            if (flip) {
                applyScoreDeltas(this.state, updated, 1);
            }
            this.state.reveal = updated;
            const historyIdx = this.state.history.findIndex(item => item.questionId === question.id);
            if (historyIdx !== -1) this.state.history[historyIdx] = updated;
            this.state.revealRevision++;
        }

        this.phase = 'reveal';
        this.setPhaseTimer(flip ? GAME_CONFIG.revealMs : 8000, () => {
            this.advanceQuestion();
            this.syncAll();
        });
    }

    private enterReveal(): void {
        if (!this.state) return;
        const question = this.currentQuestion();
        if (!question) {
            this.enterResults();
            return;
        }
        const reveal = computeQuestionReveal(
            question,
            this.state.stats.length,
            this.state.guesses,
            this.state.objectionBy,
            null
        );
        applyScoreDeltas(this.state, reveal, 1);
        this.state.reveal = reveal;
        this.state.history.push(reveal);
        this.state.revealRevision++;
        this.phase = 'reveal';
        this.setPhaseTimer(GAME_CONFIG.revealMs, () => {
            this.advanceQuestion();
            this.syncAll();
        });
    }

    private advanceQuestion(): void {
        if (!this.state) return;
        this.state.questionIndex++;
        this.enterQuestionIntro();
    }

    private enterResults(): void {
        this.clearTimers();
        this.phase = 'results';
        this.phaseEndsAt = 0;
        this.phaseDurationMs = 0;
    }

    private checkPhaseAdvance(): void {
        if (!this.state) return;
        if (this.phase === 'writing') {
            const connected = this.connectedSeats();
            if (connected.length > 0 && connected.every(seat => this.state!.submitted[seat])) {
                this.finishWriting();
            }
        } else if (this.phase === 'guessing') {
            const question = this.currentQuestion();
            if (!question) return;
            const eligible = this.connectedNonAuthorSeats(question.authorSeat);
            if (eligible.length > 0 && eligible.every(seat => this.state!.guesses.has(seat))) {
                if (!this.beatTimer) {
                    this.beatTimer = setTimeout(() => {
                        this.beatTimer = null;
                        if (this.phase === 'guessing') {
                            this.enterReveal();
                            this.syncAll();
                        }
                    }, GAME_CONFIG.guessLockBeatMs);
                }
            }
        } else if (this.phase === 'objection') {
            const question = this.currentQuestion();
            if (!question) return;
            const eligible = this.connectedNonAuthorSeats(question.authorSeat);
            if (eligible.length === 0 || eligible.every(seat => this.state!.objectionVotes.has(seat))) {
                this.resolveObjection();
            }
        }
    }

    private nextQuestion(client: Client): string {
        if (!this.isHost(client)) return HOST_ONLY;
        if (this.phase === 'questionIntro') {
            this.enterGuessing(this.state ? this.state.settings.guessTimeSeconds * MS_PER_SECOND : 15000);
            return '';
        }
        if (this.phase === 'reveal') {
            this.advanceQuestion();
            return '';
        }
        return 'Cannot advance right now';
    }

    private returnToLobby(client: Client): string {
        if (!this.isHost(client)) return HOST_ONLY;
        if (this.phase !== 'results') return 'The match is not over';
        this.clearTimers();
        this.state = null;
        this.phase = 'lobby';
        this.phaseEndsAt = 0;
        this.phaseDurationMs = 0;
        this.config.holdEmptySeats = false;
        this.removeEmptySeats();
        for (const player of this.players) {
            if (player) player.ready = false;
        }
        this.broadcastWhoYouAre();
        return '';
    }

    onMove(client: Client, move: Move): void {
        if (!move || typeof move.action !== 'string') return this.fail(client, 'Invalid move');
        const seat = this.players.indexOf(client);
        if (seat === -1) return this.fail(client, 'Not seated in this room');

        let error = '';
        switch (move.action) {
            case 'SET_OPTIONS':
                error = this.setOptions(client, move);
                break;
            case 'SET_CHARACTER':
                error = this.setCharacter(client, move.character);
                break;
            case 'START_GAME':
                error = this.startGame(client);
                break;
            case 'SAVE_DRAFT':
                error = this.saveDraft(seat, move);
                if (!error) return;
                break;
            case 'SUBMIT_FACT':
                error = this.submitFact(seat, move);
                break;
            case 'GUESS':
                error = this.submitGuess(seat, move);
                break;
            case 'OBJECTION':
                error = this.raiseObjection(seat);
                break;
            case 'VOTE_OBJECTION':
                error = this.voteObjection(seat, move);
                break;
            case 'NEXT_QUESTION':
                error = this.nextQuestion(client);
                break;
            case 'RETURN_TO_LOBBY':
                error = this.returnToLobby(client);
                break;
            default:
                error = 'Unknown action';
        }
        if (error) return this.fail(client, error);
        this.syncAll();
    }

    globalStateSync(player: Client): Sync {
        const seat = this.players.indexOf(player);
        const isHost = this.isHost(player);
        const question = this.currentQuestion();

        const seats: Array<SeatInfo> = this.players.map((client, index) => {
            const stat = this.state?.stats[index];
            const submittedCount = this.state?.submittedFacts[index]?.length ?? 0;
            return {
                username: client?.username ?? stat?.username ?? `Player${index + 1}`,
                ready: Boolean(client?.ready),
                connected: client !== null,
                character: (client ? this.characters.get(client) : undefined) ?? stat?.character ?? CHARACTER_IDS[0],
                score: stat?.score ?? 0,
                correctCount: stat?.correctCount ?? 0,
                soloCount: stat?.soloCount ?? 0,
                fooledCount: stat?.fooledCount ?? 0,
                submittedFacts: this.state?.submitted[index] ?? false,
                submittedCount,
                hasGuessed: this.state?.guesses.has(index) ?? false,
                hasVotedObjection: this.state?.objectionVotes.has(index) ?? false
            };
        });

        let questionView: QuestionView | null = null;
        if (
            this.state &&
            question &&
            (this.phase === 'questionIntro' || this.phase === 'guessing' || this.phase === 'objection' || this.phase === 'reveal')
        ) {
            const eligible = this.connectedNonAuthorSeats(question.authorSeat);
            questionView = {
                id: question.id,
                index: this.state.questionIndex,
                total: this.state.questions.length,
                text: question.text,
                authorSeat: question.authorSeat,
                isAuthor: seat === question.authorSeat,
                myGuess: this.state.guesses.has(seat) ? (this.state.guesses.get(seat) as boolean) : null,
                guessedSeats: Array.from(this.state.guesses.keys()),
                eligibleCount: eligible.length,
                objectionUsed: question.objectionUsed
            };
        }

        let objectionView: ObjectionView | null = null;
        if (this.state && question && this.phase === 'objection' && this.state.objectionBy !== null) {
            const eligible = this.connectedNonAuthorSeats(question.authorSeat);
            objectionView = {
                raisedBy: this.state.objectionBy,
                authorClaim: question.originalIsTrue,
                votes: Array.from(this.state.objectionVotes.entries()).map(([voteSeat, flip]) => ({ seat: voteSeat, flip })),
                eligibleCount: eligible.length,
                myVote: this.state.objectionVotes.has(seat) ? (this.state.objectionVotes.get(seat) as boolean) : null,
                canVote: seat !== question.authorSeat
            };
        }

        const reveal = this.phase === 'reveal' || this.phase === 'objection' ? (this.state?.reveal ?? null) : null;

        return {
            type: 'SYNC',
            phase: this.phase,
            settings: { ...this.settings },
            seats,
            youAre: seat,
            isHost,
            remainingMs: this.phaseEndsAt > 0 ? Math.max(0, this.phaseEndsAt - Date.now()) : 0,
            phaseDurationMs: this.phaseDurationMs,
            myDraft: this.state && seat >= 0 ? this.state.currentDraft[seat] : emptyDraft(),
            mySubmittedCount: this.state && seat >= 0 ? this.state.submittedFacts[seat].length : 0,
            mySubmitted: this.state && seat >= 0 ? this.state.submitted[seat] : false,
            question: questionView,
            objection: objectionView,
            reveal,
            history: this.phase === 'results' && this.state ? this.state.history : [],
            leaderboard: this.state ? buildLeaderboard(this.state) : [],
            revealRevision: this.state?.revealRevision ?? 0
        };
    }

    syncAll(): void {
        for (const player of this.players) {
            if (!player) continue;
            player.connection.sendUTF(JSON.stringify(this.globalStateSync(player)));
        }
    }
}
