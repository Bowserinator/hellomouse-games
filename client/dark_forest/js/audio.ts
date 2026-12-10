/** Synthesized 80s terminal audio feedback and global lobby join beep wrapper. */

declare function beep(rate?: number): void;

let muted = false;
let audioCtx: AudioContext | null = null;

function getCtx(): AudioContext | null {
    if (muted) return null;
    if (!audioCtx && typeof AudioContext !== 'undefined') {
        audioCtx = new AudioContext();
    }
    if (audioCtx && audioCtx.state === 'suspended') {
        void audioCtx.resume();
    }
    return audioCtx;
}

export function isMuted(): boolean {
    return muted;
}

export function setMuted(val: boolean): void {
    muted = val;
}

export function playJoinBeep(): void {
    if (muted) return;
    if (typeof beep === 'function') {
        beep(1.0);
    } else {
        playTone(880, 0.09, 'square', 0.08);
    }
}

export function playTone(freq: number, durationSec: number, wave: OscillatorType = 'square', volume = 0.06): void {
    const ctx = getCtx();
    if (!ctx) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = wave;
    osc.frequency.setValueAtTime(freq, ctx.currentTime);
    gain.gain.setValueAtTime(volume, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + durationSec);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + durationSec);
}

export function playOrderAck(): void {
    playTone(620, 0.05, 'square', 0.045);
}

export function playPhaseShift(isRealtime: boolean): void {
    playTone(isRealtime ? 520 : 380, 0.11, 'sawtooth', 0.055);
    setTimeout(() => playTone(isRealtime ? 780 : 520, 0.13, 'square', 0.05), 95);
}

export function playSignalAlert(): void {
    playTone(1040, 0.06, 'sine', 0.06);
    setTimeout(() => playTone(1320, 0.08, 'sine', 0.05), 75);
}

export function playSuperweaponAlarm(): void {
    playTone(220, 0.18, 'sawtooth', 0.08);
    setTimeout(() => playTone(165, 0.24, 'sawtooth', 0.08), 180);
}
