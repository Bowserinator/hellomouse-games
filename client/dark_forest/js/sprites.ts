/** Procedural high-resolution pixel-art sprite generator for planets, stars, ships, and stations. */

import type { PlanetType, StarClass } from './types.js';

const BAYER_4X4 = [
    [0, 8, 2, 10],
    [12, 4, 14, 6],
    [3, 11, 1, 9],
    [15, 7, 13, 5]
];

const planetCache = new Map<string, HTMLCanvasElement>();
const shipCache = new Map<string, HTMLCanvasElement>();

function hash2d(x: number, y: number, seed: number): number {
    let n = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1442695041);
    n = (n ^ (n >>> 13)) >>> 0;
    n = Math.imul(n, 1274126177) >>> 0;
    return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

function smoothNoise(x: number, y: number, seed: number): number {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const fx = x - ix;
    const fy = y - iy;
    const ux = fx * fx * (3 - 2 * fx);
    const uy = fy * fy * (3 - 2 * fy);
    const a = hash2d(ix, iy, seed);
    const b = hash2d(ix + 1, iy, seed);
    const c = hash2d(ix, iy + 1, seed);
    const d = hash2d(ix + 1, iy + 1, seed);
    return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

function fbm(x: number, y: number, seed: number): number {
    return smoothNoise(x, y, seed) * 0.6 + smoothNoise(x * 2.1, y * 2.1, seed + 17) * 0.3 + smoothNoise(x * 4.3, y * 4.3, seed + 53) * 0.1;
}

interface Palette {
    shadow: string;
    dark: string;
    mid: string;
    light: string;
    highlight: string;
    accent: string;
}

function getPlanetPalette(planetType: PlanetType, starClass: StarClass): Palette {
    if (starClass === 'black_hole' || planetType === 'black_hole') {
        return { shadow: '#020204', dark: '#1a0b24', mid: '#7d2952', light: '#ff7b38', highlight: '#fff2cc', accent: '#ffae42' };
    }
    if (starClass === 'pulsar') {
        return { shadow: '#091a2e', dark: '#13416e', mid: '#2694d6', light: '#7de8ff', highlight: '#ffffff', accent: '#4af0ff' };
    }
    switch (planetType) {
        case 'terran':
            return { shadow: '#0b1c26', dark: '#164259', mid: '#267a5c', light: '#57bf7c', highlight: '#c9f2d8', accent: '#39ff88' };
        case 'ice':
            return { shadow: '#101d2e', dark: '#294c6e', mid: '#5d95bf', light: '#a9d7f5', highlight: '#eefaff', accent: '#80e5ff' };
        case 'gas_giant':
            return { shadow: '#261710', dark: '#5e351e', mid: '#a86532', light: '#e0a25a', highlight: '#f7dec0', accent: '#ffb020' };
        case 'volcanic':
            return { shadow: '#1c0c0d', dark: '#4d191b', mid: '#992d26', light: '#e65b35', highlight: '#ffd06b', accent: '#ff4d5e' };
        case 'exotic_ore':
            return { shadow: '#180d26', dark: '#422266', mid: '#7d3fb8', light: '#c478ff', highlight: '#f3d9ff', accent: '#f25ce6' };
        case 'megastructure':
            return { shadow: '#0d191d', dark: '#21454d', mid: '#3a7a80', light: '#7ad4cc', highlight: '#e3fffb', accent: '#2ee8ff' };
    }
}

export function getPlanetSprite(planetType: PlanetType, starClass: StarClass, seed: number, destroyed: boolean, flattened2D: boolean): HTMLCanvasElement {
    const key = `${planetType}_${starClass}_${seed % 19}_${destroyed ? 1 : 0}_${flattened2D ? 1 : 0}`;
    const existing = planetCache.get(key);
    if (existing) return existing;

    const size = 48;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;
    ctx.imageSmoothingEnabled = false;

    const cx = size / 2;
    const cy = size / 2;
    const radius = 15;
    const pal = getPlanetPalette(planetType, starClass);

    if (flattened2D) {
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1;
        ctx.strokeRect(8, 12, 32, 24);
        ctx.fillStyle = 'rgba(255,255,255,0.12)';
        ctx.fillRect(9, 13, 30, 22);
        ctx.fillStyle = '#ffffff';
        for (let y = 16; y < 34; y += 4) {
            ctx.fillRect(12, y, 24, 1);
        }
        planetCache.set(key, canvas);
        return canvas;
    }

    if (destroyed) {
        for (let i = 0; i < 34; i++) {
            const a = hash2d(i, 1, seed) * Math.PI * 2;
            const d = 3 + hash2d(i, 2, seed) * 16;
            const px = Math.round(cx + Math.cos(a) * d);
            const py = Math.round(cy + Math.sin(a) * d);
            ctx.fillStyle = i % 3 === 0 ? '#ff6a4d' : i % 2 === 0 ? '#6e524a' : '#3d3330';
            ctx.fillRect(px, py, i % 4 === 0 ? 3 : 2, i % 5 === 0 ? 2 : 1);
        }
        planetCache.set(key, canvas);
        return canvas;
    }

    if (starClass === 'black_hole') {
        // Accretion disk back
        for (let y = 0; y < size; y++) {
            for (let x = 0; x < size; x++) {
                const dx = (x - cx) / 21;
                const dy = (y - cy) / 7;
                const r = Math.hypot(dx, dy);
                if (r > 0.55 && r < 1.0 && y <= cy) {
                    const bayer = BAYER_4X4[y & 3][x & 3] / 16;
                    const glow = 1 - Math.abs(r - 0.76) / 0.24;
                    if (glow > bayer * 0.7) {
                        ctx.fillStyle = glow > 0.7 ? pal.highlight : glow > 0.4 ? pal.light : pal.mid;
                        ctx.fillRect(x, y, 1, 1);
                    }
                }
            }
        }
        // Event horizon core
        for (let y = 0; y < size; y++) {
            for (let x = 0; x < size; x++) {
                const d = Math.hypot(x - cx, y - cy);
                if (d < 10.5) {
                    ctx.fillStyle = '#030306';
                    ctx.fillRect(x, y, 1, 1);
                } else if (d < 12.2) {
                    ctx.fillStyle = pal.light;
                    ctx.fillRect(x, y, 1, 1);
                }
            }
        }
        // Accretion disk front
        for (let y = Math.floor(cy); y < size; y++) {
            for (let x = 0; x < size; x++) {
                const dx = (x - cx) / 21;
                const dy = (y - cy) / 7;
                const r = Math.hypot(dx, dy);
                if (r > 0.52 && r < 1.0) {
                    const glow = 1 - Math.abs(r - 0.74) / 0.24;
                    ctx.fillStyle = glow > 0.65 ? pal.highlight : glow > 0.35 ? pal.light : pal.mid;
                    ctx.fillRect(x, y, 1, 1);
                }
            }
        }
        planetCache.set(key, canvas);
        return canvas;
    }

    // Back ring for gas giants
    if (planetType === 'gas_giant') {
        for (let y = 0; y < cy; y++) {
            for (let x = 0; x < size; x++) {
                const rx = (x - cx) * 0.92 + (y - cy) * 0.38;
                const ry = -(x - cx) * 0.38 + (y - cy) * 0.92;
                const r = Math.hypot(rx / 22, ry / 7);
                if (r > 0.72 && r < 1.0) {
                    ctx.fillStyle = r > 0.86 ? pal.light : pal.dark;
                    ctx.fillRect(x, y, 1, 1);
                }
            }
        }
    }

    // Main shaded pixel sphere with ordered Bayer dithering
    const lx = -0.58;
    const ly = -0.56;
    const lz = 0.59;
    for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
            const nx = (x - cx) / radius;
            const ny = (y - cy) / radius;
            const r2 = nx * nx + ny * ny;
            if (r2 > 1) continue;
            const nz = Math.sqrt(1 - r2);
            const ndl = Math.max(0, nx * lx + ny * ly + nz * lz);
            const bandCoord = planetType === 'gas_giant' ? fbm(nx * 1.1, ny * 6.5, seed) : fbm(nx * 2.8 + 4, ny * 2.8 + 4, seed);
            const dither = (BAYER_4X4[y & 3][x & 3] / 16 - 0.5) * 0.22;
            const shade = ndl * 0.78 + bandCoord * 0.35 + dither;

            let color = pal.shadow;
            if (shade > 0.86) color = pal.highlight;
            else if (shade > 0.64) color = pal.light;
            else if (shade > 0.42) color = pal.mid;
            else if (shade > 0.22) color = pal.dark;

            // Megastructure lattice lines
            if (planetType === 'megastructure' && ((x + y) % 6 === 0 || (x - y + 48) % 8 === 0) && ndl > 0.15) {
                color = pal.accent;
            }
            // Exotic ore crystal glints
            if (planetType === 'exotic_ore' && bandCoord > 0.72 && ndl > 0.25) {
                color = pal.highlight;
            }
            // Crisp dark rim
            if (r2 > 0.88 && ndl < 0.35) color = pal.shadow;

            ctx.fillStyle = color;
            ctx.fillRect(x, y, 1, 1);
        }
    }

    // Front ring for gas giants
    if (planetType === 'gas_giant') {
        for (let y = Math.floor(cy); y < size; y++) {
            for (let x = 0; x < size; x++) {
                const rx = (x - cx) * 0.92 + (y - cy) * 0.38;
                const ry = -(x - cx) * 0.38 + (y - cy) * 0.92;
                const r = Math.hypot(rx / 22, ry / 7);
                if (r > 0.72 && r < 1.0) {
                    ctx.fillStyle = r > 0.86 ? pal.highlight : pal.mid;
                    ctx.fillRect(x, y, 1, 1);
                }
            }
        }
    }

    // Pulsar twin jets
    if (starClass === 'pulsar') {
        ctx.fillStyle = pal.highlight;
        for (let i = 15; i < 23; i++) {
            ctx.fillRect(cx - 1, cy - i, 2, 1);
            ctx.fillRect(cx - 1, cy + i, 2, 1);
        }
    }

    planetCache.set(key, canvas);
    return canvas;
}

const SHIP_PATTERNS: Record<string, ReadonlyArray<string>> = {
    scout: [
        '....11....',
        '...1221...',
        '..123321..',
        '.11222211.',
        '...1..1...'
    ],
    corvette: [
        '.....11.....',
        '....1221....',
        '..11233211..',
        '.1222222221.',
        '..11222211..',
        '....1..1....'
    ],
    frigate: [
        '......11......',
        '.....1221.....',
        '...11233211...',
        '..1222332221..',
        '.122122221221.',
        '..11.1221.11..',
        '.....1..1.....'
    ],
    carrier: [
        '....111111....',
        '..1122332211..',
        '.122233332221.',
        '.122122221221.',
        '.122222222221.',
        '..1122222211..',
        '....11..11....'
    ],
    ecm: [
        '.....11.....',
        '..1..22..1..',
        '.1212332121.',
        '..11222211..',
        '....1221....',
        '....1..1....'
    ],
    silo_ship: [
        '....1111....',
        '...123321...',
        '..12322321..',
        '..12222221..',
        '..12322321..',
        '...112211...'
    ],
    shield_ship: [
        '...111111...',
        '..12333321..',
        '.1232222321.',
        '..12222221..',
        '...112211...'
    ],
    colony_ship: [
        '....1111....',
        '...123321...',
        '.1122222211.',
        '.1232222321.',
        '.1122222211.',
        '...11..11...'
    ],
    factory_ship: [
        '..11111111..',
        '.1223223221.',
        '.1222222221.',
        '.1223223221.',
        '..11122111..'
    ],
    wormhole_cam: [
        '....11....',
        '..1.22.1..',
        '.12233221.',
        '..1.22.1..',
        '....11....'
    ]
};

export function getShipSprite(defId: string, colorHex: string): HTMLCanvasElement {
    const key = `${defId}_${colorHex}`;
    const cached = shipCache.get(key);
    if (cached) return cached;

    const pattern = SHIP_PATTERNS[defId] ?? SHIP_PATTERNS.corvette;
    const h = pattern.length;
    const w = pattern[0].length;
    const scale = 2;
    const canvas = document.createElement('canvas');
    // Rotate sprite so nose points right (+X, angle 0)
    canvas.width = h * scale + 4;
    canvas.height = w * scale + 4;
    const ctx = canvas.getContext('2d')!;
    ctx.imageSmoothingEnabled = false;

    for (let row = 0; row < h; row++) {
        for (let col = 0; col < w; col++) {
            const ch = pattern[row][col];
            if (ch === '.') continue;
            ctx.fillStyle = ch === '1' ? '#0b1014' : ch === '2' ? colorHex : '#ffffff';
            const rx = (h - 1 - row) * scale + 2;
            const ry = col * scale + 2;
            ctx.fillRect(rx, ry, scale, scale);
        }
    }

    shipCache.set(key, canvas);
    return canvas;
}
