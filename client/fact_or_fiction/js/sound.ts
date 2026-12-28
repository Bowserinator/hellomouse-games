/** Procedural Web Audio sound effects with mute persistence. */

const MUTE_KEY = 'fof_muted';

let audioContext: AudioContext | null = null;
let muted = localStorage.getItem(MUTE_KEY) === '1';

function context(): AudioContext | null {
    if (muted) return null;
    if (!audioContext) {
        const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (!Ctor) return null;
        audioContext = new Ctor();
    }
    if (audioContext.state === 'suspended') {
        audioContext.resume().catch(() => undefined);
    }
    return audioContext;
}

export function isMuted(): boolean {
    return muted;
}

export function toggleMute(): boolean {
    muted = !muted;
    localStorage.setItem(MUTE_KEY, muted ? '1' : '0');
    return muted;
}

export function unlockAudio(): void {
    context();
}

function tone(
    frequency: number,
    duration: number,
    type: OscillatorType = 'triangle',
    gainLevel = 0.08,
    delay = 0,
    endFrequency?: number
): void {
    const ctx = context();
    if (!ctx) return;
    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(frequency, now);
    if (endFrequency !== undefined) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFrequency), now + duration);
    }
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(gainLevel, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
}

export function playClick(): void {
    tone(520, 0.06, 'sine', 0.06, 0, 680);
}

export function playLockIn(): void {
    tone(420, 0.08, 'triangle', 0.09, 0, 660);
    tone(660, 0.11, 'sine', 0.07, 0.05, 880);
}

export function playTick(urgent = false): void {
    tone(urgent ? 980 : 620, urgent ? 0.07 : 0.045, urgent ? 'square' : 'sine', urgent ? 0.045 : 0.03);
}

export function playSlam(): void {
    tone(180, 0.18, 'sawtooth', 0.1, 0, 58);
    tone(95, 0.22, 'triangle', 0.12, 0.01, 42);
}

export function playObjection(): void {
    tone(150, 0.26, 'sawtooth', 0.12, 0, 55);
    tone(311, 0.34, 'square', 0.06, 0.03, 293);
    tone(466, 0.34, 'sawtooth', 0.07, 0.03, 440);
    tone(622, 0.38, 'square', 0.05, 0.05, 587);
}

export function playOverruled(): void {
    tone(392, 0.12, 'triangle', 0.1, 0);
    tone(523, 0.12, 'triangle', 0.1, 0.09);
    tone(659, 0.14, 'triangle', 0.1, 0.18);
    tone(784, 0.32, 'sawtooth', 0.06, 0.27);
}

export function playUpheld(): void {
    tone(330, 0.16, 'triangle', 0.09, 0);
    tone(294, 0.24, 'triangle', 0.09, 0.12);
}

export function playCorrect(): void {
    tone(523, 0.11, 'triangle', 0.09, 0);
    tone(659, 0.11, 'triangle', 0.09, 0.07);
    tone(784, 0.22, 'triangle', 0.1, 0.14);
}

export function playSoloBonus(): void {
    tone(587, 0.09, 'sine', 0.09, 0);
    tone(784, 0.09, 'sine', 0.09, 0.07);
    tone(1046, 0.11, 'triangle', 0.1, 0.14);
    tone(1318, 0.28, 'sine', 0.09, 0.21);
}

export function playWrong(): void {
    tone(310, 0.18, 'sawtooth', 0.06, 0, 270);
    tone(240, 0.28, 'sawtooth', 0.06, 0.16, 170);
}

export function playVictory(): void {
    const notes = [523, 659, 784, 659, 1046];
    const delays = [0, 0.11, 0.22, 0.34, 0.45];
    const durations = [0.11, 0.11, 0.11, 0.11, 0.5];
    for (let i = 0; i < notes.length; i++) {
        tone(notes[i], durations[i], 'triangle', 0.1, delays[i]);
    }
    tone(523, 0.48, 'sine', 0.06, 0.45);
    tone(784, 0.48, 'sine', 0.06, 0.45);
}
