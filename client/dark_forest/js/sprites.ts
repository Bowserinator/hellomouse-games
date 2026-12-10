/** Procedural pixel-art sprite generator for stars, orbiting planets, ships, and tech icons. */

import type { PlanetType, StarClass } from './types.js';

const BAYER_4X4 = [
    [0, 8, 2, 10],
    [12, 4, 14, 6],
    [3, 11, 1, 9],
    [15, 7, 13, 5]
];

const starCache = new Map<string, HTMLCanvasElement>();
const miniPlanetCache = new Map<string, HTMLCanvasElement>();
const shipCache = new Map<string, HTMLCanvasElement>();
const techIconCache = new Map<string, string>();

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

interface StarPalette {
    core: string;
    inner: string;
    mid: string;
    outer: string;
    ray: string;
}

function getStarPalette(starClass: StarClass): StarPalette {
    switch (starClass) {
        case 'yellow':
            return { core: '#ffffff', inner: '#fff3a8', mid: '#ffba38', outer: '#c96b16', ray: '#ffd86b' };
        case 'blue':
            return { core: '#ffffff', inner: '#d9f6ff', mid: '#63c5ff', outer: '#2d6ea8', ray: '#9ce0ff' };
        case 'red':
            return { core: '#fff0d6', inner: '#ff9654', mid: '#e0422b', outer: '#7a1c19', ray: '#ff6e42' };
        case 'pulsar':
            return { core: '#ffffff', inner: '#b8f7ff', mid: '#3cd4f2', outer: '#1d6f8a', ray: '#88f2ff' };
        case 'black_hole':
            return { core: '#050505', inner: '#fff2cc', mid: '#ff8a38', outer: '#8c2d52', ray: '#ffb84d' };
    }
}

export function getStarSprite(starClass: StarClass, seed: number, destroyed: boolean, flattened2D: boolean): HTMLCanvasElement {
    const key = `${starClass}_${seed % 11}_${destroyed ? 1 : 0}_${flattened2D ? 1 : 0}`;
    const existing = starCache.get(key);
    if (existing) return existing;

    const size = 40;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;
    ctx.imageSmoothingEnabled = false;

    const cx = size / 2;
    const cy = size / 2;
    const pal = getStarPalette(starClass);

    if (flattened2D) {
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1;
        ctx.strokeRect(6, 10, 28, 20);
        ctx.fillStyle = 'rgba(255,255,255,0.14)';
        ctx.fillRect(7, 11, 26, 18);
        ctx.fillStyle = '#ffffff';
        for (let y = 14; y < 28; y += 4) ctx.fillRect(10, y, 20, 1);
        starCache.set(key, canvas);
        return canvas;
    }

    if (destroyed) {
        for (let i = 0; i < 28; i++) {
            const a = hash2d(i, 1, seed) * Math.PI * 2;
            const d = 2 + hash2d(i, 2, seed) * 14;
            const px = Math.round(cx + Math.cos(a) * d);
            const py = Math.round(cy + Math.sin(a) * d);
            ctx.fillStyle = i % 3 === 0 ? '#ff6a4d' : i % 2 === 0 ? '#6e5e58' : '#3a3a3a';
            ctx.fillRect(px, py, i % 4 === 0 ? 3 : 2, 2);
        }
        starCache.set(key, canvas);
        return canvas;
    }

    if (starClass === 'black_hole') {
        for (let y = 0; y < size; y++) {
            for (let x = 0; x < size; x++) {
                const dx = (x - cx) / 17;
                const dy = (y - cy) / 5.5;
                const r = Math.hypot(dx, dy);
                if (r > 0.52 && r < 1.0 && y <= cy) {
                    const bayer = BAYER_4X4[y & 3][x & 3] / 16;
                    const glow = 1 - Math.abs(r - 0.76) / 0.24;
                    if (glow > bayer * 0.65) {
                        ctx.fillStyle = glow > 0.7 ? pal.inner : glow > 0.4 ? pal.mid : pal.outer;
                        ctx.fillRect(x, y, 1, 1);
                    }
                }
            }
        }
        for (let y = 0; y < size; y++) {
            for (let x = 0; x < size; x++) {
                const d = Math.hypot(x - cx, y - cy);
                if (d < 7.8) {
                    ctx.fillStyle = '#060606';
                    ctx.fillRect(x, y, 1, 1);
                } else if (d < 9.4) {
                    ctx.fillStyle = pal.mid;
                    ctx.fillRect(x, y, 1, 1);
                }
            }
        }
        for (let y = Math.floor(cy); y < size; y++) {
            for (let x = 0; x < size; x++) {
                const dx = (x - cx) / 17;
                const dy = (y - cy) / 5.5;
                const r = Math.hypot(dx, dy);
                if (r > 0.5 && r < 1.0) {
                    const glow = 1 - Math.abs(r - 0.74) / 0.24;
                    ctx.fillStyle = glow > 0.65 ? pal.inner : glow > 0.35 ? pal.mid : pal.outer;
                    ctx.fillRect(x, y, 1, 1);
                }
            }
        }
        starCache.set(key, canvas);
        return canvas;
    }

    const coreR = starClass === 'blue' ? 9.5 : starClass === 'red' ? 7.8 : starClass === 'pulsar' ? 6.5 : 8.5;
    const haloR = coreR + 6.5;

    // Dithered corona halo and boiling photosphere
    for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
            const dx = x - cx + 0.5;
            const dy = y - cy + 0.5;
            const d = Math.hypot(dx, dy);
            if (d > haloR) continue;
            const bayer = BAYER_4X4[y & 3][x & 3] / 16;
            const n = smoothNoise(x * 0.28, y * 0.28, seed);

            if (d <= coreR) {
                const t = d / coreR + (n - 0.5) * 0.22 + (bayer - 0.5) * 0.14;
                ctx.fillStyle = t < 0.36 ? pal.core : t < 0.68 ? pal.inner : t < 0.92 ? pal.mid : pal.outer;
                ctx.fillRect(x, y, 1, 1);
            } else {
                const falloff = 1 - (d - coreR) / (haloR - coreR);
                if (falloff * 0.85 > bayer) {
                    ctx.fillStyle = falloff > 0.55 ? pal.mid : pal.outer;
                    ctx.fillRect(x, y, 1, 1);
                }
            }
        }
    }

    // Crisp 4-point pixel star flares
    const rayLen = starClass === 'blue' ? 17 : starClass === 'pulsar' ? 18 : 15;
    for (let i = Math.ceil(coreR - 1); i <= rayLen; i++) {
        const fade = (i - coreR) / Math.max(1, rayLen - coreR);
        ctx.fillStyle = fade < 0.45 ? pal.inner : fade < 0.78 ? pal.ray : pal.outer;
        ctx.fillRect(cx - i, cy - (fade < 0.35 ? 1 : 0), 1, fade < 0.35 ? 2 : 1);
        ctx.fillRect(cx + i - 1, cy - (fade < 0.35 ? 1 : 0), 1, fade < 0.35 ? 2 : 1);
        ctx.fillRect(cx - (fade < 0.35 ? 1 : 0), cy - i, fade < 0.35 ? 2 : 1, 1);
        ctx.fillRect(cx - (fade < 0.35 ? 1 : 0), cy + i - 1, fade < 0.35 ? 2 : 1, 1);
    }

    if (starClass === 'pulsar') {
        ctx.fillStyle = '#ffffff';
        for (let i = 7; i < 19; i++) {
            ctx.fillRect(cx - 1, cy - i, 2, 1);
            ctx.fillRect(cx - 1, cy + i, 2, 1);
        }
    }

    starCache.set(key, canvas);
    return canvas;
}

interface PlanetPalette {
    shadow: string;
    dark: string;
    mid: string;
    light: string;
    highlight: string;
    accent: string;
}

function getPlanetPalette(planetType: PlanetType): PlanetPalette {
    switch (planetType) {
        case 'terran':
            return { shadow: '#161b18', dark: '#214f3d', mid: '#348a62', light: '#64c485', highlight: '#d4f5df', accent: '#39ff88' };
        case 'ice':
            return { shadow: '#1b1f22', dark: '#3d5a6e', mid: '#72a3bf', light: '#b8dff5', highlight: '#f2fbff', accent: '#80e5ff' };
        case 'gas_giant':
            return { shadow: '#241914', dark: '#633c24', mid: '#b06f3b', light: '#e3aa66', highlight: '#f7e1c6', accent: '#ffb020' };
        case 'volcanic':
            return { shadow: '#1f1212', dark: '#54201e', mid: '#a33529', light: '#eb653b', highlight: '#ffd473', accent: '#ff4d5e' };
        case 'exotic_ore':
            return { shadow: '#1b1421', dark: '#4c2c6b', mid: '#864ac2', light: '#c985ff', highlight: '#f5deff', accent: '#f25ce6' };
        case 'megastructure':
            return { shadow: '#161b1b', dark: '#294c4f', mid: '#448285', light: '#82d6cf', highlight: '#e6fffc', accent: '#2ee8ff' };
        case 'black_hole':
            return { shadow: '#141414', dark: '#383838', mid: '#6e6e6e', light: '#a8a8a8', highlight: '#e0e0e0', accent: '#ffb020' };
    }
}

export function getMiniPlanetSprite(planetType: PlanetType, seed: number): HTMLCanvasElement {
    const key = `${planetType}_${seed % 7}`;
    const existing = miniPlanetCache.get(key);
    if (existing) return existing;

    const size = 16;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;
    ctx.imageSmoothingEnabled = false;

    const cx = size / 2;
    const cy = size / 2;
    const r = planetType === 'gas_giant' ? 4.8 : 4.2;
    const pal = getPlanetPalette(planetType);

    if (planetType === 'gas_giant') {
        ctx.fillStyle = pal.dark;
        ctx.fillRect(1, cy - 1, 14, 1);
    }

    for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
            const nx = (x - cx + 0.5) / r;
            const ny = (y - cy + 0.5) / r;
            const r2 = nx * nx + ny * ny;
            if (r2 > 1) continue;
            const nz = Math.sqrt(1 - r2);
            const ndl = Math.max(0, -nx * 0.58 - ny * 0.55 + nz * 0.6);
            const band = smoothNoise(nx * 2.2 + seed, ny * (planetType === 'gas_giant' ? 5 : 2.2), seed);
            const shade = ndl * 0.78 + band * 0.32;
            let color = pal.shadow;
            if (shade > 0.85) color = pal.highlight;
            else if (shade > 0.62) color = pal.light;
            else if (shade > 0.4) color = pal.mid;
            else if (shade > 0.2) color = pal.dark;
            if (planetType === 'megastructure' && (x + y) % 3 === 0 && ndl > 0.2) color = pal.accent;
            ctx.fillStyle = color;
            ctx.fillRect(x, y, 1, 1);
        }
    }

    if (planetType === 'gas_giant') {
        ctx.fillStyle = pal.light;
        ctx.fillRect(1, cy + 1, 14, 1);
    }

    miniPlanetCache.set(key, canvas);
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
    canvas.width = h * scale + 4;
    canvas.height = w * scale + 4;
    const ctx = canvas.getContext('2d')!;
    ctx.imageSmoothingEnabled = false;

    for (let row = 0; row < h; row++) {
        for (let col = 0; col < w; col++) {
            const ch = pattern[row][col];
            if (ch === '.') continue;
            ctx.fillStyle = ch === '1' ? '#121212' : ch === '2' ? colorHex : '#ffffff';
            const rx = (h - 1 - row) * scale + 2;
            const ry = col * scale + 2;
            ctx.fillRect(rx, ry, scale, scale);
        }
    }

    shipCache.set(key, canvas);
    return canvas;
}

interface TechIconSpec {
    primary: string;
    accent: string;
    grid: ReadonlyArray<string>;
}

const TECH_ICONS: Record<string, TechIconSpec> = {
    solar_sails: {
        primary: '#ffcf54', accent: '#ffffff',
        grid: ['....22....', '...2112...', '..211112..', '.21122112.', '.21122112.', '..211112..', '...2..2...', '..2....2..', '.2......2.', '..........']
    },
    fusion_propulsion: {
        primary: '#52d6ff', accent: '#ffb020',
        grid: ['...1111...', '..112211..', '.11222211.', '.11222211.', '..111111..', '...1..1...', '..2.22.2..', '.2..22..2.', '....22....', '..........']
    },
    antimatter_propulsion: {
        primary: '#d875ff', accent: '#ffffff',
        grid: ['..11..11..', '.1..22..1.', '1..2112..1', '1.212212.1', '1.212212.1', '1..2112..1', '.1..22..1.', '..11..11..', '....22....', '..........']
    },
    curvature_propulsion: {
        primary: '#4dffb8', accent: '#ffffff',
        grid: ['..111111..', '.1......1.', '1..2222..1', '1.211112.1', '1.212212.1', '1.211112.1', '1..2222..1', '.1......1.', '..111111..', '..........']
    },
    black_hole_drives: {
        primary: '#ff8a38', accent: '#fff2cc',
        grid: ['..111111..', '.12222221.', '121....121', '12......21', '12..22..21', '12......21', '121....121', '.12222221.', '..111111..', '..........']
    },
    interstellar_probes: {
        primary: '#80e5ff', accent: '#ffffff',
        grid: ['....22....', '...2112...', '..212212..', '....11....', '..111111..', '.1..11..1.', '....11....', '...1..1...', '..1....1..', '..........']
    },
    gamma_lasers: {
        primary: '#39ff88', accent: '#ffffff',
        grid: ['11........', '111.......', '..122.....', '...222....', '....212...', '.....212..', '......212.', '.......211', '........11', '..........']
    },
    antimatter_bombs: {
        primary: '#ff6e42', accent: '#ffd473',
        grid: ['...1111...', '..122221..', '.12111121.', '.12122121.', '.12122121.', '.12111121.', '..122221..', '...1111...', '..1....1..', '..........']
    },
    rkvs: {
        primary: '#ff4d5e', accent: '#ffffff',
        grid: ['........22', '.......212', '......211.', '.....211..', '....211...', '...211....', '..111.....', '.11.......', '11........', '..........']
    },
    photon_weapons: {
        primary: '#ffe066', accent: '#ffffff',
        grid: ['....22....', '....11....', '..2.11.2..', '...2222...', '2212222122', '...2222...', '..2.11.2..', '....11....', '....22....', '..........']
    },
    photoid_weapons: {
        primary: '#ff4d5e', accent: '#ffe066',
        grid: ['....11....', '...1221...', '..122221..', '.12222221.', '1222112221', '.12222221.', '..122221..', '...1221...', '....11....', '..........']
    },
    supernova_bombs: {
        primary: '#ff9642', accent: '#ffffff',
        grid: ['1...22...1', '.1..22..1.', '..122221..', '..222222..', '2222112222', '..222222..', '..122221..', '.1..22..1.', '1...22...1', '..........']
    },
    warp_cannon: {
        primary: '#c478ff', accent: '#ffffff',
        grid: ['..111111..', '.12....21.', '12.1111.21', '1..1221..1', '1221221221', '1..1221..1', '12.1111.21', '.12....21.', '..111111..', '..........']
    },
    dual_vector_foil: {
        primary: '#ffffff', accent: '#a8a8a8',
        grid: ['..........', '.11111111.', '.12222221.', '.12111121.', '.12222221.', '.12111121.', '.12222221.', '.11111111.', '..........', '..........']
    },
    strong_interaction: {
        primary: '#e0e0e0', accent: '#2ee8ff',
        grid: ['....11....', '...1221...', '..122221..', '.12222221.', '.12211221.', '..122221..', '...1221...', '....11....', '..........', '..........']
    },
    star_lifting: {
        primary: '#ffb020', accent: '#ffffff',
        grid: ['...1111...', '..122221..', '.12222221.', '..122221..', '...1111...', '....22....', '...2112...', '..2.11.2..', '....11....', '..........']
    },
    research_stations: {
        primary: '#4dffb8', accent: '#ffffff',
        grid: ['....11....', '...1221...', '.11122111.', '.12222221.', '.11122111.', '...1221...', '....11....', '..11..11..', '.1......1.', '..........']
    },
    dyson_computronium: {
        primary: '#2ee8ff', accent: '#ffcf54',
        grid: ['..111111..', '.12222221.', '1211221121', '1212222121', '1222112221', '1212222121', '1211221121', '.12222221.', '..111111..', '..........']
    },
    advanced_fab: {
        primary: '#ffb020', accent: '#d8d8d8',
        grid: ['.11111111.', '.12....21.', '.12.11.21.', '.12.11.21.', '.11122111.', '..2....2..', '.22222222.', '.21111112.', '..........', '..........']
    },
    bh_accelerator: {
        primary: '#f25ce6', accent: '#ffffff',
        grid: ['...1111...', '.11....11.', '1..2222..1', '1.2....2.1', '1.2.11.2.1', '1.2....2.1', '1..2222..1', '.11....11.', '...1111...', '..........']
    },
    deep_telescopes: {
        primary: '#7de8ff', accent: '#ffffff',
        grid: ['......111.', '.....1221.', '....1221..', '...1221...', '..1221....', '.1221.....', '.111..1...', '.....1.1..', '....1...1.', '..........']
    },
    grav_telescopes: {
        primary: '#c478ff', accent: '#7de8ff',
        grid: ['..111111..', '.1......1.', '1..1111..1', '1.1..2.1.1', '1.1.22.1.1', '1.1....1.1', '1..1111..1', '.1......1.', '..111111..', '..........']
    },
    wormhole_probing: {
        primary: '#b68cff', accent: '#ffffff',
        grid: ['.111..111.', '12.1..1.21', '1..1221..1', '12.1221.21', '.111..111.', '..........', '..222222..', '...2..2...', '..........', '..........']
    },
    stellar_lensing: {
        primary: '#ffd86b', accent: '#2ee8ff',
        grid: ['....22....', '..112211..', '.1..22..1.', '1...22...1', '1111221111', '1...22...1', '.1..22..1.', '..112211..', '....22....', '..........']
    },
    quantum_eye: {
        primary: '#ffffff', accent: '#2ee8ff',
        grid: ['..........', '..111111..', '.12222221.', '1221111221', '1211221121', '1221111221', '.12222221.', '..111111..', '..........', '..........']
    },
    ulb_radio: {
        primary: '#39ff88', accent: '#ffffff',
        grid: ['.1......1.', '1.1....1.1', '1..1221..1', '1.1.22.1.1', '.1..22..1.', '....11....', '...1111...', '..111111..', '..........', '..........']
    },
    stellar_radio: {
        primary: '#ffcf54', accent: '#39ff88',
        grid: ['...1111...', '..122221..', '.12111121.', '2..1221..2', '22.1221.22', '2..1111..2', '...2..2...', '..2....2..', '..........', '..........']
    },
    pulse_laser: {
        primary: '#ff4d5e', accent: '#ffffff',
        grid: ['..........', '11........', '121.......', '1222222222', '1222222222', '121.......', '11........', '..........', '..........', '..........']
    },
    grav_tx: {
        primary: '#c478ff', accent: '#ffffff',
        grid: ['...1111...', '.11....11.', '1..1111..1', '1.1....1.1', '1.1.22.1.1', '1.1....1.1', '1..1111..1', '.11....11.', '...1111...', '..........']
    },
    neutrino_tx: {
        primary: '#52d6ff', accent: '#ffffff',
        grid: ['1..2..1..2', '.1.2..1.2.', '..12..12..', '...2222...', '2222112222', '...2222...', '..12..12..', '.1.2..1.2.', '1..2..1..2', '..........']
    },
    ftl_quantum_comms: {
        primary: '#2ee8ff', accent: '#ffffff',
        grid: ['.11....11.', '1221..1221', '1221221221', '.11222211.', '...2112...', '.11222211.', '1221221221', '1221..1221', '.11....11.', '..........']
    },
    honor: {
        primary: '#ffcf54', accent: '#ffffff',
        grid: ['..111111..', '.12222221.', '.12111121.', '.12122121.', '.12122121.', '..121121..', '...1221...', '....11....', '..........', '..........']
    },
    radicalization: {
        primary: '#ff4d5e', accent: '#ffd473',
        grid: ['....11....', '...1221...', '..122221..', '.12122121.', '121.22.121', '.12222221.', '..122221..', '...1..1...', '..1....1..', '..........']
    },
    mind_control: {
        primary: '#c478ff', accent: '#ffffff',
        grid: ['..111111..', '.12....21.', '12.1111.21', '12.1221.21', '12.1221.21', '12.1111.21', '.12....21.', '..111111..', '....22....', '..........']
    },
    exodus: {
        primary: '#39ff88', accent: '#ffffff',
        grid: ['....22....', '...2112...', '..211112..', '.21122112.', '....11....', '....11....', '...1111...', '..11..11..', '.11....11.', '..........']
    }
};

export function getTechIconDataUrl(id: string): string {
    const cached = techIconCache.get(id);
    if (cached) return cached;

    const spec = TECH_ICONS[id] ?? {
        primary: '#a8a8a8',
        accent: '#ffffff',
        grid: ['..111111..', '.12222221.', '.12111121.', '.12122121.', '.12122121.', '.12111121.', '.12222221.', '..111111..', '..........', '..........']
    };

    const canvas = document.createElement('canvas');
    canvas.width = 24;
    canvas.height = 24;
    const ctx = canvas.getContext('2d')!;
    ctx.imageSmoothingEnabled = false;

    ctx.fillStyle = '#151515';
    ctx.fillRect(0, 0, 24, 24);
    ctx.strokeStyle = '#333333';
    ctx.lineWidth = 1;
    ctx.strokeRect(0.5, 0.5, 23, 23);

    for (let r = 0; r < spec.grid.length; r++) {
        const row = spec.grid[r];
        for (let c = 0; c < row.length; c++) {
            const ch = row[c];
            if (ch === '.') continue;
            ctx.fillStyle = ch === '1' ? spec.primary : spec.accent;
            ctx.fillRect(2 + c * 2, 2 + r * 2, 2, 2);
        }
    }

    const url = canvas.toDataURL('image/png');
    techIconCache.set(id, url);
    return url;
}
