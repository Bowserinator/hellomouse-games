/** Deterministic 2.5D galaxy generator producing sectors, stars, topography, and wormholes. */

import { Rng } from '../../shared/ts/seeded-random.js';
import { CONFIG, getWorldHeight, getWorldWidth } from './config.js';
import type { PlanetType, StarClass, StarSystem, TerrainFeature, WormholeLink } from './types.js';

const SECTOR_LETTERS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];
const STAR_PREFIXES = [
    'Sol', 'Vega', 'Rigel', 'Altair', 'Deneb', 'Procyon', 'Capella', 'Antares',
    'Spica', 'Pollux', 'Castor', 'Regulus', 'Bellatrix', 'Fomal', 'Canopus', 'Arctur',
    'Acher', 'Hadar', 'Mimosa', 'Shaula', 'Gacrux', 'Alnilam', 'Miapla', 'Alnair',
    'Alioth', 'Dubhe', 'Mirfak', 'Wezen', 'Sargas', 'Kaus', 'Avior', 'Alkaid',
    'Menkal', 'Atria', 'Alhena', 'Peacock', 'Polaris', 'Mirzam', 'Alphard', 'Hamal',
    'Diphda', 'Nunki', 'Alpher', 'Sadr', 'Eltan', 'Schedar', 'Naos', 'Almach',
    'Caph', 'Izar', 'Dschub', 'Rasal', 'Kochab', 'Saiph', 'Enif', 'Ankaa',
    'Sabik', 'Markab', 'Gienah', 'Zuben', 'Kocab', 'Pherkad', 'Rastab', 'Thuban'
];

export interface GeneratedGalaxy {
    stars: Array<StarSystem>;
    terrain: Array<TerrainFeature>;
    wormholes: Array<WormholeLink>;
}

export function generateGalaxy(seed: number): GeneratedGalaxy {
    const rng = new Rng(seed);
    const cols = CONFIG.GALAXY.SECTOR_COLS;
    const rows = CONFIG.GALAXY.SECTOR_ROWS;
    const size = CONFIG.GALAXY.SECTOR_SIZE;
    const margin = 58;

    const stars: Array<StarSystem> = [];
    const terrain: Array<TerrainFeature> = [];
    let nameIdx = 0;

    for (let row = 0; row < rows; row++) {
        for (let col = 0; col < cols; col++) {
            const sectorLabel = `${SECTOR_LETTERS[col]}${row + 1}`;
            const isCenter = col >= 2 && col <= 3 && row >= 1 && row <= 2;
            const count = rng.int(CONFIG.GALAXY.STARS_PER_SECTOR_MIN, CONFIG.GALAXY.STARS_PER_SECTOR_MAX);
            const sectorStars: Array<StarSystem> = [];

            for (let i = 0; i < count; i++) {
                let x = col * size + rng.range(margin, size - margin);
                let y = row * size + rng.range(margin, size - margin);
                for (let attempt = 0; attempt < 16; attempt++) {
                    const tooClose = sectorStars.some(s => Math.hypot(s.x - x, s.y - y) < 110);
                    if (!tooClose) break;
                    x = col * size + rng.range(margin, size - margin);
                    y = row * size + rng.range(margin, size - margin);
                }

                const z = Math.round(rng.range(-CONFIG.GALAXY.Z_RANGE, CONFIG.GALAXY.Z_RANGE));
                let starClass: StarClass = rng.weighted<StarClass>(
                    ['yellow', 'blue', 'red', 'pulsar', 'black_hole'],
                    c => (c === 'yellow' ? 42 : c === 'red' ? 28 : c === 'blue' ? 16 : c === 'pulsar' ? 8 : isCenter ? 14 : 4)
                );

                let planetType: PlanetType = rng.weighted<PlanetType>(
                    ['terran', 'ice', 'gas_giant', 'volcanic', 'exotic_ore', 'megastructure', 'black_hole'],
                    p => {
                        if (p === 'black_hole') return starClass === 'black_hole' ? 100 : 0;
                        if (p === 'megastructure') return isCenter ? 22 : 4;
                        if (p === 'exotic_ore') return 14;
                        if (p === 'terran') return 26;
                        return 18;
                    }
                );
                if (starClass === 'black_hole') planetType = 'black_hole';
                if (planetType === 'black_hole') starClass = 'black_hole';

                const baseMass = planetType === 'exotic_ore' ? 1.65 : planetType === 'volcanic' ? 1.3 : planetType === 'megastructure' ? 1.45 : 1.0;
                const baseEnergy = starClass === 'blue' ? 1.5 : starClass === 'pulsar' ? 1.65 : planetType === 'megastructure' ? 1.45 : 1.0;
                const researchBonus = planetType === 'black_hole' ? 0.25 : planetType === 'megastructure' ? 0.2 : 0;

                const coord = `${sectorLabel}-${i + 1}`;
                const baseName = STAR_PREFIXES[nameIdx % STAR_PREFIXES.length];
                nameIdx++;
                const star: StarSystem = {
                    id: `star_${coord}`,
                    coord,
                    sectorCol: col,
                    sectorRow: row,
                    sectorLabel,
                    name: `${baseName} ${coord}`,
                    x: Math.round(x),
                    y: Math.round(y),
                    z,
                    starClass,
                    planetType,
                    massRichness: baseMass,
                    energyRichness: baseEnergy,
                    researchBonus,
                    ownerId: null,
                    isCoreworld: false,
                    colonyHp: 0,
                    colonyMaxHp: 450,
                    destroyed: false,
                    flattened2D: false,
                    population: 1,
                    seed: rng.int(1, 999999)
                };
                sectorStars.push(star);
                stars.push(star);

                if (starClass === 'pulsar') {
                    terrain.push({
                        id: `terrain_pulsar_${star.id}`,
                        kind: 'pulsar_zone',
                        x: star.x,
                        y: star.y,
                        radius: 135,
                        resourceMult: 1.2,
                        seed: rng.int(1, 999999)
                    });
                }
            }
        }
    }

    // Guarantee at least one central black hole and megastructure hotspot
    const centerStars = stars.filter(s => s.sectorCol >= 2 && s.sectorCol <= 3 && s.sectorRow >= 1 && s.sectorRow <= 2);
    if (centerStars.length >= 2) {
        if (!centerStars.some(s => s.starClass === 'black_hole')) {
            const s = centerStars[0];
            s.starClass = 'black_hole';
            s.planetType = 'black_hole';
            s.researchBonus = 0.3;
            s.energyRichness = 1.5;
        }
        if (!centerStars.some(s => s.planetType === 'megastructure')) {
            const s = centerStars[centerStars.length - 1];
            s.starClass = 'blue';
            s.planetType = 'megastructure';
            s.researchBonus = 0.22;
            s.massRichness = 1.5;
            s.energyRichness = 1.5;
        }
    }

    const worldW = getWorldWidth();
    const worldH = getWorldHeight();

    for (let i = 0; i < CONFIG.GALAXY.NEBULA_COUNT; i++) {
        terrain.push({
            id: `terrain_nebula_${i}`,
            kind: 'nebula',
            x: Math.round(rng.range(180, worldW - 180)),
            y: Math.round(rng.range(160, worldH - 160)),
            radius: Math.round(rng.range(150, 235)),
            resourceMult: 1.35,
            seed: rng.int(1, 999999)
        });
    }

    for (let i = 0; i < CONFIG.GALAXY.DUST_COUNT; i++) {
        terrain.push({
            id: `terrain_dust_${i}`,
            kind: 'dust',
            x: Math.round(rng.range(140, worldW - 140)),
            y: Math.round(rng.range(140, worldH - 140)),
            radius: Math.round(rng.range(115, 195)),
            resourceMult: 1.0,
            seed: rng.int(1, 999999)
        });
    }

    // Boost richness of stars inside nebulae
    for (const star of stars) {
        for (const t of terrain) {
            if (t.kind === 'nebula' && Math.hypot(star.x - t.x, star.y - t.y) <= t.radius) {
                star.massRichness = Number((star.massRichness * t.resourceMult).toFixed(2));
                star.energyRichness = Number((star.energyRichness * 1.15).toFixed(2));
            }
        }
    }

    // Create naturally occurring wormhole pairs linking outer sectors toward central sectors
    const wormholes: Array<WormholeLink> = [];
    const outerStars = stars.filter(s => s.sectorCol === 0 || s.sectorCol === cols - 1 || s.sectorRow === 0 || s.sectorRow === rows - 1);
    const usedIds = new Set<string>();
    for (let i = 0; i < CONFIG.GALAXY.WORMHOLE_PAIRS; i++) {
        const candidatesA = outerStars.filter(s => !usedIds.has(s.id));
        const candidatesB = centerStars.filter(s => !usedIds.has(s.id));
        if (candidatesA.length === 0 || candidatesB.length === 0) break;
        const a = rng.pick(candidatesA);
        const b = rng.pick(candidatesB);
        usedIds.add(a.id);
        usedIds.add(b.id);
        wormholes.push({
            id: `wh_${i + 1}`,
            aStarId: a.id,
            bStarId: b.id,
            ax: a.x + 28,
            ay: a.y - 20,
            bx: b.x + 28,
            by: b.y - 20,
            sabotagedBy: null,
            collapsed: false
        });
    }

    return { stars, terrain, wormholes };
}

export function pickStartingStars(stars: Array<StarSystem>, count: number): Array<StarSystem> {
    const worldW = getWorldWidth();
    const worldH = getWorldHeight();
    const cx = worldW / 2;
    const cy = worldH / 2;
    const eligible = stars.filter(s => s.starClass !== 'pulsar' && s.starClass !== 'black_hole');
    const chosen: Array<StarSystem> = [];

    for (let i = 0; i < count; i++) {
        const targetAngle = (i / Math.max(1, count)) * Math.PI * 2 + 0.35;
        const tx = cx + Math.cos(targetAngle) * (worldW * 0.38);
        const ty = cy + Math.sin(targetAngle) * (worldH * 0.36);

        let best: StarSystem | null = null;
        let bestScore = Infinity;
        for (const s of eligible) {
            if (chosen.some(c => c.id === s.id)) continue;
            const distToTarget = Math.hypot(s.x - tx, s.y - ty);
            const minPeerDist = chosen.length === 0
                ? 9999
                : Math.min(...chosen.map(c => Math.hypot(c.x - s.x, c.y - s.y)));
            const score = distToTarget - Math.min(minPeerDist, 650) * 0.45;
            if (score < bestScore) {
                bestScore = score;
                best = s;
            }
        }
        if (best) {
            best.planetType = 'terran';
            best.starClass = 'yellow';
            best.massRichness = Math.max(1.1, best.massRichness);
            best.energyRichness = Math.max(1.1, best.energyRichness);
            chosen.push(best);
        }
    }
    return chosen;
}
