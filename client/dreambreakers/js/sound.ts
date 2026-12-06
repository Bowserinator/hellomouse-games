/** Procedural Web Audio effects for Dreambreakers. */

let audioCtx: AudioContext | null = null;
let muted = false;

function getCtx(): AudioContext | null {
    if (muted || typeof window === 'undefined') return null;
    if (!audioCtx) {
        if (!window.AudioContext) return null;
        audioCtx = new window.AudioContext();
    }
    if (audioCtx.state === 'suspended') void audioCtx.resume();
    return audioCtx;
}

export function isSoundMuted(): boolean {
    return muted;
}

export function setSoundMuted(next: boolean): void {
    muted = next;
}

function playTone(
    freq: number,
    durationSec: number,
    type: OscillatorType = 'triangle',
    gainPeak = 0.08,
    delaySec = 0,
    endFreq?: number
): void {
    const ctx = getCtx();
    if (!ctx) return;
    const now = ctx.currentTime + delaySec;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq !== undefined)
        osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + durationSec);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(gainPeak, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + durationSec + 0.02);
}

export function playJoinBeep(): void {
    playTone(523.25, 0.12, 'triangle', 0.07, 0);
    playTone(659.25, 0.16, 'triangle', 0.07, 0.08);
}

export function playDiceRoll(): void {
    const freqs = [240, 310, 200, 360, 280, 420];
    freqs.forEach((f, idx) => {
        playTone(f, 0.055, 'square', 0.035, idx * 0.075, f * 0.72);
    });
}

export function playHop(): void {
    playTone(260, 0.09, 'sine', 0.06, 0, 440);
}

export function playCardDeal(): void {
    playTone(620, 0.07, 'sine', 0.05, 0, 340);
}

export function playClashClang(): void {
    playTone(190, 0.25, 'sawtooth', 0.08, 0, 110);
    playTone(740, 0.18, 'triangle', 0.06, 0.04, 480);
}

export function playSunChime(): void {
    playTone(523.25, 0.35, 'triangle', 0.09, 0);
    playTone(659.25, 0.35, 'triangle', 0.08, 0.09);
    playTone(783.99, 0.45, 'triangle', 0.09, 0.18);
    playTone(1046.5, 0.55, 'sine', 0.08, 0.27);
}

export function playExplosion(): void {
    const ctx = getCtx();
    if (!ctx) return;
    const bufferSize = Math.floor(ctx.sampleRate * 0.45);
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++)
        data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (ctx.sampleRate * 0.14));

    const noise = ctx.createBufferSource();
    noise.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(480, ctx.currentTime);
    filter.frequency.exponentialRampToValueAtTime(60, ctx.currentTime + 0.42);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.18, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.44);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    noise.start();
}

export function playVictoryFanfare(): void {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, idx) => {
        playTone(n, 0.36, 'triangle', 0.08, idx * 0.12);
    });
}
