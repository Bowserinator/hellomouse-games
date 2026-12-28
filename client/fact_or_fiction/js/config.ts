/** Game balance constants and lobby presets for Fact or Fiction?. */
import type { CharacterId } from './types.js';

export const GAME_CONFIG = {
    minimumPlayers: 2,
    maximumPlayers: 12,
    writeTimePresets: [60, 120, 180, 300, 600] as ReadonlyArray<number>,
    defaultWriteTimeSeconds: 180,
    questionsPresets: [1, 2, 3, 4, 5] as ReadonlyArray<number>,
    defaultQuestionsPerPlayer: 2,
    guessTimePresets: [10, 15, 20, 30, 45, 60] as ReadonlyArray<number>,
    defaultGuessTimeSeconds: 15,
    maxThemeLength: 80,
    maxFactLength: 240,
    introMs: 2200,
    objectionMs: 20000,
    revealMs: 12000,
    guessLockBeatMs: 500,
    correctPoints: 10,
    soloBonusPoints: 10,
    fooledAuthorPoints: 1
};

export const CHARACTER_IDS: ReadonlyArray<CharacterId> = [
    'blob',
    'bot',
    'imp',
    'star',
    'hex',
    'diamond',
    'cloud',
    'heart',
    'moon',
    'dino',
    'clover',
    'octo'
];

export function formatWriteTime(seconds: number): string {
    return seconds >= 60 ? `${seconds / 60}m` : `${seconds}s`;
}
