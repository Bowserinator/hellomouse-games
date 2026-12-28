/** Pure-browser GIF89a encoder and animated replay card renderer. */
import { drawCharacterOnCanvas, roundedRectPath } from './characters.js';
import type { LeaderboardEntry, QuestionReveal, SeatInfo } from './types.js';

const WIDTH = 640;
const HEIGHT = 360;

const BRAND_COLORS: ReadonlyArray<[number, number, number]> = [
    [31, 16, 64],
    [44, 20, 96],
    [24, 16, 43],
    [255, 248, 235],
    [255, 209, 102],
    [224, 169, 40],
    [255, 77, 109],
    [207, 36, 71],
    [0, 212, 170],
    [0, 163, 131],
    [46, 196, 255],
    [15, 146, 201],
    [255, 159, 28],
    [124, 92, 255],
    [255, 93, 143],
    [168, 224, 95],
    [255, 120, 79],
    [45, 212, 191],
    [255, 102, 196],
    [244, 240, 255],
    [255, 235, 170],
    [255, 158, 187],
    [127, 243, 219],
    [180, 163, 255],
    [150, 226, 255],
    [92, 225, 255],
    [255, 59, 92],
    [255, 255, 255],
    [70, 42, 138],
    [92, 54, 168],
    [235, 222, 198],
    [54, 34, 96],
    [199, 184, 240],
    [255, 177, 150],
    [255, 179, 226],
    [214, 245, 163],
    [153, 246, 228],
    [217, 56, 107],
    [217, 122, 0],
    [86, 56, 212]
];

function buildPalette(): Uint8Array {
    const table = new Uint8Array(256 * 3);
    let idx = 0;
    for (const [r, g, b] of BRAND_COLORS) {
        table[idx++] = r;
        table[idx++] = g;
        table[idx++] = b;
    }
    const levels = [0, 51, 102, 153, 204, 255];
    for (const r of levels) {
        for (const g of levels) {
            for (const b of levels) {
                table[idx++] = r;
                table[idx++] = g;
                table[idx++] = b;
            }
        }
    }
    return table;
}

class GifWriter {
    private bytes: Array<number> = [];
    private palette: Uint8Array;
    private colorCache = new Map<number, number>();

    constructor(private width: number, private height: number) {
        this.palette = buildPalette();
        this.writeAscii('GIF89a');
        this.writeU16(width);
        this.writeU16(height);
        this.bytes.push(0xf7, 0, 0);
        for (let i = 0; i < this.palette.length; i++) this.bytes.push(this.palette[i]);
        // Loop indefinitely
        this.bytes.push(0x21, 0xff, 0x0b);
        this.writeAscii('NETSCAPE2.0');
        this.bytes.push(0x03, 0x01, 0x00, 0x00, 0x00);
    }

    private writeAscii(text: string): void {
        for (let i = 0; i < text.length; i++) this.bytes.push(text.charCodeAt(i));
    }

    private writeU16(value: number): void {
        this.bytes.push(value & 0xff, (value >> 8) & 0xff);
    }

    private nearestColor(r: number, g: number, b: number): number {
        const key = ((r >> 2) << 12) | ((g >> 2) << 6) | (b >> 2);
        const cached = this.colorCache.get(key);
        if (cached !== undefined) return cached;

        let best = 0;
        let bestDist = Infinity;
        for (let i = 0; i < 256; i++) {
            const dr = r - this.palette[i * 3];
            const dg = g - this.palette[i * 3 + 1];
            const db = b - this.palette[i * 3 + 2];
            const dist = dr * dr + dg * dg + db * db;
            if (dist < bestDist) {
                bestDist = dist;
                best = i;
                if (dist === 0) break;
            }
        }
        this.colorCache.set(key, best);
        return best;
    }

    addFrame(imageData: ImageData, delayMs: number): void {
        const delayCs = Math.max(2, Math.round(delayMs / 10));
        this.bytes.push(0x21, 0xf9, 0x04, 0x04);
        this.writeU16(delayCs);
        this.bytes.push(0x00, 0x00);

        this.bytes.push(0x2c);
        this.writeU16(0);
        this.writeU16(0);
        this.writeU16(this.width);
        this.writeU16(this.height);
        this.bytes.push(0x00);

        const data = imageData.data;
        const pixels = new Uint8Array(this.width * this.height);
        for (let i = 0, p = 0; i < pixels.length; i++, p += 4) {
            pixels[i] = this.nearestColor(data[p], data[p + 1], data[p + 2]);
        }
        this.writeLzw(pixels);
    }

    private writeLzw(pixels: Uint8Array): void {
        const minCodeSize = 8;
        const clearCode = 1 << minCodeSize;
        const eoiCode = clearCode + 1;
        this.bytes.push(minCodeSize);

        let codeSize = minCodeSize + 1;
        let nextCode = eoiCode + 1;
        let table = new Map<number, number>();
        let bitBuffer = 0;
        let bitCount = 0;
        const block: Array<number> = [];

        const flushBlock = (): void => {
            if (block.length === 0) return;
            this.bytes.push(block.length);
            for (const value of block) this.bytes.push(value);
            block.length = 0;
        };

        const emit = (code: number): void => {
            bitBuffer |= code << bitCount;
            bitCount += codeSize;
            while (bitCount >= 8) {
                block.push(bitBuffer & 0xff);
                bitBuffer >>= 8;
                bitCount -= 8;
                if (block.length === 255) flushBlock();
            }
        };

        emit(clearCode);
        let prefix = pixels[0];
        for (let i = 1; i < pixels.length; i++) {
            const k = pixels[i];
            const key = (prefix << 8) | k;
            const hit = table.get(key);
            if (hit !== undefined) {
                prefix = hit;
                continue;
            }
            emit(prefix);
            if (nextCode < 4096) {
                table.set(key, nextCode++);
                if (nextCode > (1 << codeSize) && codeSize < 12) codeSize++;
            } else {
                emit(clearCode);
                table = new Map<number, number>();
                codeSize = minCodeSize + 1;
                nextCode = eoiCode + 1;
            }
            prefix = k;
        }
        emit(prefix);
        emit(eoiCode);
        if (bitCount > 0) block.push(bitBuffer & 0xff);
        flushBlock();
        this.bytes.push(0x00);
    }

    finish(): Blob {
        this.bytes.push(0x3b);
        return new Blob([new Uint8Array(this.bytes)], { type: 'image/gif' });
    }
}

function drawBackdrop(ctx: CanvasRenderingContext2D, phaseOffset: number): void {
    ctx.fillStyle = '#1f1040';
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    // Subtle radial sunburst
    ctx.save();
    ctx.translate(WIDTH / 2, HEIGHT / 2);
    ctx.rotate(phaseOffset * 0.14);
    ctx.fillStyle = '#2c1460';
    for (let i = 0; i < 12; i++) {
        ctx.beginPath();
        ctx.moveTo(0, 0);
        const a0 = (i * Math.PI) / 6;
        const a1 = a0 + Math.PI / 12;
        ctx.arc(0, 0, 480, a0, a1);
        ctx.closePath();
        ctx.fill();
    }
    ctx.restore();

    const dots: ReadonlyArray<[number, number, number, string]> = [
        [52, 54, 10, '#ffd166'],
        [590, 62, 12, '#ff4d6d'],
        [72, 312, 9, '#00d4aa'],
        [572, 304, 11, '#2ec4ff'],
        [320, 28, 6, '#ff9f1c']
    ];
    for (const [x, y, r, color] of dots) {
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(x, y + Math.sin(phaseOffset + x) * 5, r, 0, Math.PI * 2);
        ctx.fill();
    }
}

function wrapLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number, maxLines: number): Array<string> {
    const words = text.split(/\s+/);
    const lines: Array<string> = [];
    let current = '';
    for (const word of words) {
        const candidate = current ? `${current} ${word}` : word;
        if (ctx.measureText(candidate).width <= maxWidth) {
            current = candidate;
        } else {
            if (current) lines.push(current);
            current = word;
            if (lines.length === maxLines - 1) break;
        }
    }
    if (current) lines.push(current);
    if (lines.length > maxLines) lines.length = maxLines;
    return lines;
}

function drawCard(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    fill: string,
    radius = 11
): void {
    ctx.fillStyle = '#18102b';
    roundedRectPath(ctx, x + 7, y + 7, w, h, radius);
    ctx.fill();

    ctx.fillStyle = fill;
    ctx.strokeStyle = '#18102b';
    ctx.lineWidth = 4;
    roundedRectPath(ctx, x, y, w, h, radius);
    ctx.fill();
    ctx.stroke();
}

function drawTitleFrame(ctx: CanvasRenderingContext2D, seats: Array<SeatInfo>, step: number): void {
    drawBackdrop(ctx, step * 0.5);
    ctx.save();
    ctx.translate(WIDTH / 2, 132);
    ctx.rotate(-0.04);
    ctx.textAlign = 'center';
    ctx.font = '900 54px "Bungee", "Fredoka", sans-serif';
    ctx.lineWidth = 10;
    ctx.strokeStyle = '#18102b';
    ctx.strokeText('FACT OR FICTION?', 0, 0);
    ctx.fillStyle = '#ffd166';
    ctx.fillText('FACT OR FICTION?', 0, 0);
    ctx.restore();

    ctx.textAlign = 'center';
    ctx.font = '700 20px "Fredoka", sans-serif';
    ctx.fillStyle = '#fff8eb';
    ctx.fillText('GAME REPLAY', WIDTH / 2, 174);

    const shown = seats.slice(0, 8);
    const gap = Math.min(68, 520 / Math.max(1, shown.length));
    const startX = WIDTH / 2 - ((shown.length - 1) * gap) / 2;
    shown.forEach((seat, idx) => {
        const bounce = Math.sin(step * 1.4 + idx * 0.7) * 8;
        drawCharacterOnCanvas(ctx, seat.character, startX + idx * gap, 260 + bounce, 24, 'happy');
    });
}

function drawFactFrame(
    ctx: CanvasRenderingContext2D,
    item: QuestionReveal,
    index: number,
    total: number,
    seats: Array<SeatInfo>,
    stage: 'prompt' | 'verdict' | 'reactions',
    step: number
): void {
    drawBackdrop(ctx, step * 0.4 + index);

    ctx.fillStyle = '#ffd166';
    ctx.font = '800 18px "Bungee", "Fredoka", sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(`FACT ${index + 1} / ${total}`, 44, 42);

    const author = seats[item.authorSeat];
    if (author) {
        ctx.textAlign = 'right';
        ctx.fillStyle = '#fff8eb';
        ctx.font = '700 16px "Fredoka", sans-serif';
        ctx.fillText(`by ${author.username}`, WIDTH - 44, 41);
    }

    drawCard(ctx, 42, 60, WIDTH - 84, stage === 'reactions' ? 136 : 196, '#fff8eb');

    ctx.textAlign = 'center';
    ctx.fillStyle = '#18102b';
    ctx.font = '700 24px "Nunito", "Fredoka", sans-serif';
    const lines = wrapLines(ctx, `"${item.text}"`, WIDTH - 140, stage === 'reactions' ? 3 : 4);
    const lineHeight = 31;
    const textTop = (stage === 'reactions' ? 128 : 158) - ((lines.length - 1) * lineHeight) / 2;
    lines.forEach((line, i) => ctx.fillText(line, WIDTH / 2, textTop + i * lineHeight));

    if (stage === 'prompt') {
        drawCard(ctx, 180, 278, 128, 52, '#ff4d6d', 7);
        drawCard(ctx, 332, 278, 128, 52, '#00d4aa', 7);
        ctx.font = '900 22px "Bungee", "Fredoka", sans-serif';
        ctx.fillStyle = '#fff8eb';
        ctx.fillText('FALSE', 244, 312);
        ctx.fillText('TRUE', 396, 312);
        return;
    }

    if (stage === 'verdict') {
        ctx.save();
        ctx.translate(WIDTH / 2, 224);
        ctx.rotate(-0.08);
        const label = item.effectiveIsTrue ? 'TRUE!' : 'FALSE!';
        const fill = item.effectiveIsTrue ? '#00d4aa' : '#ff4d6d';
        drawCard(ctx, -110, -34, 220, 68, fill, 8);
        ctx.font = '900 38px "Bungee", "Fredoka", sans-serif';
        ctx.fillStyle = '#18102b';
        ctx.textAlign = 'center';
        ctx.fillText(label, 0, 14);
        ctx.restore();

        if (item.overruled) {
            drawCard(ctx, WIDTH / 2 - 90, 278, 180, 40, '#ffd166', 6);
            ctx.font = '900 18px "Bungee", "Fredoka", sans-serif';
            ctx.fillStyle = '#18102b';
            ctx.fillText('OVERRULED!', WIDTH / 2, 305);
        }
        return;
    }

    const badgeFill = item.effectiveIsTrue ? '#00d4aa' : '#ff4d6d';
    drawCard(ctx, WIDTH / 2 - 84, 206, 168, 38, badgeFill, 6);
    ctx.font = '900 20px "Bungee", "Fredoka", sans-serif';
    ctx.fillStyle = '#18102b';
    ctx.textAlign = 'center';
    ctx.fillText(item.overruled ? `FLIP: ${item.effectiveIsTrue ? 'TRUE' : 'FALSE'}` : (item.effectiveIsTrue ? 'TRUE' : 'FALSE'), WIDTH / 2, 232);

    const players = item.guesses.slice(0, 7);
    const gap = Math.min(82, 540 / Math.max(1, players.length));
    const startX = WIDTH / 2 - ((players.length - 1) * gap) / 2;
    players.forEach((outcome, i) => {
        const px = startX + i * gap;
        const seat = seats[outcome.seat];
        if (!seat) return;
        const delta = item.deltas.find(d => d.seat === outcome.seat);
        drawCharacterOnCanvas(ctx, seat.character, px, 286, 20, outcome.correct ? 'happy' : 'sad');
        ctx.font = '700 12px "Fredoka", sans-serif';
        ctx.fillStyle = '#fff8eb';
        ctx.fillText(seat.username.slice(0, 8), px, 324);
        ctx.font = '900 13px "Bungee", "Fredoka", sans-serif';
        ctx.fillStyle = outcome.correct ? '#ffd166' : '#ff9ebb';
        const scoreText = outcome.solo ? `+${delta?.total ?? 20}!` : (outcome.correct ? `+${delta?.total ?? 10}` : '0');
        ctx.fillText(scoreText, px, 342);
    });
}

function drawLeaderboardFrame(ctx: CanvasRenderingContext2D, leaderboard: Array<LeaderboardEntry>, step: number): void {
    drawBackdrop(ctx, step * 0.5);
    ctx.textAlign = 'center';
    ctx.font = '900 32px "Bungee", "Fredoka", sans-serif';
    ctx.strokeStyle = '#18102b';
    ctx.lineWidth = 7;
    ctx.strokeText('FINAL SCORES', WIDTH / 2, 48);
    ctx.fillStyle = '#ffd166';
    ctx.fillText('FINAL SCORES', WIDTH / 2, 48);

    const top = leaderboard.slice(0, 5);
    top.forEach((entry, idx) => {
        const y = 78 + idx * 54;
        drawCard(ctx, 90, y, WIDTH - 180, 44, idx === 0 ? '#ffd166' : '#fff8eb', 7);
        drawCharacterOnCanvas(ctx, entry.character, 134, y + 22, 16, idx === 0 ? 'winner' : 'happy');
        ctx.textAlign = 'left';
        ctx.font = '800 20px "Fredoka", sans-serif';
        ctx.fillStyle = '#18102b';
        ctx.fillText(`#${entry.rank}  ${entry.username}`, 166, y + 29);
        ctx.textAlign = 'right';
        ctx.font = '900 22px "Bungee", "Fredoka", sans-serif';
        ctx.fillText(`${entry.score}`, WIDTH - 114, y + 30);
    });
}

function triggerDownload(blob: Blob, filename: string): void {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
}

async function yieldFrame(): Promise<void> {
    await new Promise(resolve => setTimeout(resolve, 0));
}

export async function downloadSingleFactGif(
    item: QuestionReveal,
    index: number,
    total: number,
    seats: Array<SeatInfo>,
    onProgress?: (pct: number) => void
): Promise<void> {
    const canvas = document.createElement('canvas');
    canvas.width = WIDTH;
    canvas.height = HEIGHT;
    const ctx = canvas.getContext('2d') as CanvasRenderingContext2D;
    const writer = new GifWriter(WIDTH, HEIGHT);

    const stages: Array<{ stage: 'prompt' | 'verdict' | 'reactions'; delay: number; step: number }> = [
        { stage: 'prompt', delay: 1700, step: 0 },
        { stage: 'verdict', delay: 1300, step: 1 },
        { stage: 'reactions', delay: 2300, step: 2 }
    ];

    for (let i = 0; i < stages.length; i++) {
        const current = stages[i];
        drawFactFrame(ctx, item, index, total, seats, current.stage, current.step);
        writer.addFrame(ctx.getImageData(0, 0, WIDTH, HEIGHT), current.delay);
        onProgress?.(Math.round(((i + 1) / stages.length) * 100));
        await yieldFrame();
    }

    triggerDownload(writer.finish(), `fact-or-fiction-${index + 1}.gif`);
}

export async function downloadFullReplayGif(
    history: Array<QuestionReveal>,
    leaderboard: Array<LeaderboardEntry>,
    seats: Array<SeatInfo>,
    onProgress?: (pct: number) => void
): Promise<void> {
    const canvas = document.createElement('canvas');
    canvas.width = WIDTH;
    canvas.height = HEIGHT;
    const ctx = canvas.getContext('2d') as CanvasRenderingContext2D;
    const writer = new GifWriter(WIDTH, HEIGHT);

    const totalSteps = 2 + history.length * 3 + 2;
    let done = 0;
    const bump = (): void => {
        done++;
        onProgress?.(Math.round((done / totalSteps) * 100));
    };

    for (let s = 0; s < 2; s++) {
        drawTitleFrame(ctx, seats, s);
        writer.addFrame(ctx.getImageData(0, 0, WIDTH, HEIGHT), 750);
        bump();
        await yieldFrame();
    }

    for (let i = 0; i < history.length; i++) {
        const item = history[i];
        drawFactFrame(ctx, item, i, history.length, seats, 'prompt', i * 3);
        writer.addFrame(ctx.getImageData(0, 0, WIDTH, HEIGHT), 1500);
        bump();
        await yieldFrame();

        drawFactFrame(ctx, item, i, history.length, seats, 'verdict', i * 3 + 1);
        writer.addFrame(ctx.getImageData(0, 0, WIDTH, HEIGHT), 1100);
        bump();
        await yieldFrame();

        drawFactFrame(ctx, item, i, history.length, seats, 'reactions', i * 3 + 2);
        writer.addFrame(ctx.getImageData(0, 0, WIDTH, HEIGHT), 2000);
        bump();
        await yieldFrame();
    }

    for (let s = 0; s < 2; s++) {
        drawLeaderboardFrame(ctx, leaderboard, s);
        writer.addFrame(ctx.getImageData(0, 0, WIDTH, HEIGHT), 1400);
        bump();
        await yieldFrame();
    }

    triggerDownload(writer.finish(), 'fact-or-fiction-replay.gif');
}
