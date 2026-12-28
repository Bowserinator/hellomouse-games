/** Shared protocol and game state types for Fact or Fiction?. */

export type Phase =
    | 'lobby'
    | 'writing'
    | 'questionIntro'
    | 'guessing'
    | 'objection'
    | 'reveal'
    | 'results';

export type CharacterId =
    | 'blob'
    | 'bot'
    | 'imp'
    | 'star'
    | 'hex'
    | 'diamond'
    | 'cloud'
    | 'heart'
    | 'moon'
    | 'dino'
    | 'clover'
    | 'octo';

export type CharacterMood = 'idle' | 'happy' | 'sad' | 'thinking' | 'objection' | 'winner';

export interface LobbySettings {
    writeTimeSeconds: number;
    questionsPerPlayer: number;
    guessTimeSeconds: number;
    theme: string;
}

export interface FactDraft {
    text: string;
    isTrue: boolean | null;
}

export interface SubmittedFact {
    text: string;
    isTrue: boolean;
}

export interface FactQuestion {
    id: number;
    authorSeat: number;
    text: string;
    originalIsTrue: boolean;
    effectiveIsTrue: boolean;
    overruled: boolean;
    objectionUsed: boolean;
}

export interface ScoreDelta {
    seat: number;
    correct: number;
    solo: number;
    fooled: number;
    total: number;
}

export interface GuessOutcome {
    seat: number;
    guess: boolean | null;
    correct: boolean;
    solo: boolean;
}

export interface ObjectionVote {
    seat: number;
    flip: boolean;
}

export interface QuestionReveal {
    questionId: number;
    authorSeat: number;
    text: string;
    originalIsTrue: boolean;
    effectiveIsTrue: boolean;
    overruled: boolean;
    guesses: Array<GuessOutcome>;
    fooledCount: number;
    deltas: Array<ScoreDelta>;
    objectionBy: number | null;
    objectionVotes: Array<ObjectionVote> | null;
}

export interface ObjectionView {
    raisedBy: number;
    authorClaim: boolean;
    votes: Array<ObjectionVote>;
    eligibleCount: number;
    myVote: boolean | null;
    canVote: boolean;
}

export interface QuestionView {
    id: number;
    index: number;
    total: number;
    text: string;
    authorSeat: number;
    isAuthor: boolean;
    myGuess: boolean | null;
    guessedSeats: Array<number>;
    eligibleCount: number;
    objectionUsed: boolean;
}

export interface SeatInfo {
    username: string;
    ready: boolean;
    connected: boolean;
    character: CharacterId;
    score: number;
    correctCount: number;
    soloCount: number;
    fooledCount: number;
    submittedFacts: boolean;
    submittedCount: number;
    hasGuessed: boolean;
    hasVotedObjection: boolean;
}

export interface LeaderboardEntry {
    seat: number;
    username: string;
    character: CharacterId;
    score: number;
    correctCount: number;
    soloCount: number;
    fooledCount: number;
    rank: number;
}

export interface Sync {
    type: 'SYNC';
    phase: Phase;
    settings: LobbySettings;
    seats: Array<SeatInfo>;
    youAre: number;
    isHost: boolean;
    remainingMs: number;
    phaseDurationMs: number;
    myDraft: FactDraft;
    mySubmittedCount: number;
    mySubmitted: boolean;
    question: QuestionView | null;
    objection: ObjectionView | null;
    reveal: QuestionReveal | null;
    history: Array<QuestionReveal>;
    leaderboard: Array<LeaderboardEntry>;
    revealRevision: number;
}

export interface Move {
    action: string;
    writeTimeSeconds?: number;
    questionsPerPlayer?: number;
    guessTimeSeconds?: number;
    theme?: string;
    character?: CharacterId;
    text?: string;
    isTrue?: boolean | null;
    flip?: boolean;
}
