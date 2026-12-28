/** Core match state, question shuffling, scoring, and objection resolution logic. */
import { GAME_CONFIG } from './config.js';
import type {
    CharacterId,
    FactDraft,
    FactQuestion,
    GuessOutcome,
    LeaderboardEntry,
    LobbySettings,
    ObjectionVote,
    QuestionReveal,
    ScoreDelta,
    SubmittedFact
} from './types.js';

export interface PlayerStats {
    seat: number;
    username: string;
    character: CharacterId;
    score: number;
    correctCount: number;
    soloCount: number;
    fooledCount: number;
}

export interface MatchState {
    settings: LobbySettings;
    stats: Array<PlayerStats>;
    currentDraft: Array<FactDraft>;
    submittedFacts: Array<Array<SubmittedFact>>;
    submitted: Array<boolean>;
    questions: Array<FactQuestion>;
    questionIndex: number;
    guesses: Map<number, boolean>;
    objectionBy: number | null;
    objectionVotes: Map<number, boolean>;
    reveal: QuestionReveal | null;
    revealRevision: number;
    history: Array<QuestionReveal>;
}

export function emptyDraft(): FactDraft {
    return { text: '', isTrue: null };
}

export function sanitizeTheme(raw: string): string {
    return raw.replace(/\s+/g, ' ').trim().slice(0, GAME_CONFIG.maxThemeLength);
}

export function sanitizeFactText(raw: string): string {
    return raw.replace(/\s+/g, ' ').trim().slice(0, GAME_CONFIG.maxFactLength);
}

export function createMatch(
    settings: LobbySettings,
    players: Array<{ username: string; character: CharacterId }>
): MatchState {
    return {
        settings: { ...settings },
        stats: players.map((player, seat) => ({
            seat,
            username: player.username,
            character: player.character,
            score: 0,
            correctCount: 0,
            soloCount: 0,
            fooledCount: 0
        })),
        currentDraft: players.map(() => emptyDraft()),
        submittedFacts: players.map(() => []),
        submitted: players.map(() => false),
        questions: [],
        questionIndex: 0,
        guesses: new Map(),
        objectionBy: null,
        objectionVotes: new Map(),
        reveal: null,
        revealRevision: 0,
        history: []
    };
}

export function shuffleQuestions(questions: Array<FactQuestion>): Array<FactQuestion> {
    const pool = questions.slice();
    for (let i = pool.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    for (let i = 1; i < pool.length; i++) {
        if (pool[i].authorSeat === pool[i - 1].authorSeat) {
            const swap = pool.findIndex((q, idx) => idx > i && q.authorSeat !== pool[i - 1].authorSeat);
            if (swap !== -1) [pool[i], pool[swap]] = [pool[swap], pool[i]];
        }
    }
    return pool;
}

export function collectQuestions(state: MatchState): Array<FactQuestion> {
    const collected: Array<FactQuestion> = [];
    let nextId = 1;
    const maxPerPlayer = state.settings.questionsPerPlayer;
    for (let seat = 0; seat < state.submittedFacts.length; seat++) {
        const facts = state.submittedFacts[seat].slice(0, maxPerPlayer);
        for (const fact of facts) {
            collected.push({
                id: nextId++,
                authorSeat: seat,
                text: fact.text,
                originalIsTrue: fact.isTrue,
                effectiveIsTrue: fact.isTrue,
                overruled: false,
                objectionUsed: false
            });
        }
        if (facts.length < maxPerPlayer) {
            const draft = state.currentDraft[seat];
            const text = draft ? sanitizeFactText(draft.text) : '';
            if (text && typeof draft?.isTrue === 'boolean') {
                collected.push({
                    id: nextId++,
                    authorSeat: seat,
                    text,
                    originalIsTrue: draft.isTrue,
                    effectiveIsTrue: draft.isTrue,
                    overruled: false,
                    objectionUsed: false
                });
            }
        }
    }
    return shuffleQuestions(collected);
}

export function computeQuestionReveal(
    question: FactQuestion,
    totalSeats: number,
    guesses: Map<number, boolean>,
    objectionBy: number | null,
    objectionVotes: Array<ObjectionVote> | null
): QuestionReveal {
    const eligibleSeats: Array<number> = [];
    for (let seat = 0; seat < totalSeats; seat++) {
        if (seat !== question.authorSeat) eligibleSeats.push(seat);
    }

    const correctSeats = eligibleSeats.filter(seat => guesses.get(seat) === question.effectiveIsTrue);
    const awardSolo = eligibleSeats.length >= 2 && correctSeats.length === 1;

    const outcomes: Array<GuessOutcome> = eligibleSeats.map(seat => {
        const guess = guesses.has(seat) ? (guesses.get(seat) as boolean) : null;
        const correct = guess !== null && guess === question.effectiveIsTrue;
        return { seat, guess, correct, solo: correct && awardSolo };
    });

    const fooledCount = outcomes.filter(outcome => outcome.guess !== null && !outcome.correct).length;

    const deltas: Array<ScoreDelta> = [];
    for (let seat = 0; seat < totalSeats; seat++) {
        if (seat === question.authorSeat) {
            const fooled = fooledCount * GAME_CONFIG.fooledAuthorPoints;
            deltas.push({ seat, correct: 0, solo: 0, fooled, total: fooled });
            continue;
        }
        const outcome = outcomes.find(entry => entry.seat === seat);
        const correct = outcome?.correct ? GAME_CONFIG.correctPoints : 0;
        const solo = outcome?.solo ? GAME_CONFIG.soloBonusPoints : 0;
        deltas.push({ seat, correct, solo, fooled: 0, total: correct + solo });
    }

    return {
        questionId: question.id,
        authorSeat: question.authorSeat,
        text: question.text,
        originalIsTrue: question.originalIsTrue,
        effectiveIsTrue: question.effectiveIsTrue,
        overruled: question.overruled,
        guesses: outcomes,
        fooledCount,
        deltas,
        objectionBy,
        objectionVotes
    };
}

export function applyScoreDeltas(state: MatchState, reveal: QuestionReveal, sign: 1 | -1): void {
    for (const delta of reveal.deltas) {
        const stat = state.stats[delta.seat];
        if (!stat) continue;
        stat.score += sign * delta.total;
        if (delta.correct > 0) stat.correctCount += sign;
        if (delta.solo > 0) stat.soloCount += sign;
        if (delta.fooled > 0) stat.fooledCount += sign * reveal.fooledCount;
    }
}

export function isObjectionMajority(votes: Map<number, boolean>, eligibleCount: number): boolean {
    if (eligibleCount <= 0) return false;
    let flipVotes = 0;
    for (const flip of votes.values()) if (flip) flipVotes++;
    return flipVotes > eligibleCount / 2;
}

export function buildLeaderboard(state: MatchState): Array<LeaderboardEntry> {
    const sorted = state.stats.slice().sort((a, b) =>
        b.score - a.score ||
        b.correctCount - a.correctCount ||
        b.soloCount - a.soloCount ||
        b.fooledCount - a.fooledCount ||
        a.seat - b.seat
    );
    let currentRank = 1;
    return sorted.map((stat, index) => {
        if (index > 0 && stat.score !== sorted[index - 1].score) currentRank = index + 1;
        return {
            seat: stat.seat,
            username: stat.username,
            character: stat.character,
            score: stat.score,
            correctCount: stat.correctCount,
            soloCount: stat.soloCount,
            fooledCount: stat.fooledCount,
            rank: currentRank
        };
    });
}
