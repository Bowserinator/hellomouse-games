/** Deterministic scalable 2.5D galaxy generator supporting 6x6 to 100x100 square sectors. */

import { Rng } from '../../shared/ts/seeded-random.js';
import { CONFIG, getWorldHeight, getWorldWidth, sectorColToLabel } from './config.js';
import type { PlanetType, StarClass, StarSystem, TerrainFeature, WormholeLink } from './types.js';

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

export function generateGalaxy(seed: number, mapSize: number = CONFIG.GALAXY.DEFAULT_MAP_SIZE, sparsityMult = 1): GeneratedGalaxy {
    const rng = new Rng(seed);
    const cols = Math.max(CONFIG.GALAXY.MIN_MAP_SIZE, Math.min(CONFIG.GALAXY.MAX_MAP_SIZE, Math.round(mapSize)));
    const rows = cols;
    const size = CONFIG.GALAXY.SECTOR_SIZE;
    const margin = 64;
    const effSparsity = Math.max(0.25, Math.min(4, sparsityMult));
    const avgPerSector = CONFIG.GALAXY.BASE_AVG_STARS_PER_SECTOR / effSparsity;

    const stars: Array<StarSystem> = [];
    const terrain: Array<TerrainFeature> = [];
    let nameIdx = 0;

    const centerMin = Math.floor(cols * 0.35);
    const centerMax = Math.ceil(cols * 0.65);

    for (let row = 0; row < rows; row++) {
        for (let col = 0; col < cols; col++) {
            const sectorLabel = `${sectorColToLabel(col)}${row + 1}`;
            const isCenter = col >= centerMin && col <= centerMax && row >= centerMin && row <= centerMax;

            const whole = Math.floor(avgPerSector);
            const frac = avgPerSector - whole;
            let count = whole + (rng.float() < frac ? 1 : 0);
            if (count > 2 && rng.float() < 0.35) count = 2;

            const sectorStars: Array<StarSystem> = [];
            for (let i = 0; i < count; i++) {
                let x = col * size + rng.range(margin, size - margin);
                let y = row * size + rng.range(margin, size - margin);
                for (let attempt = 0; attempt < 10; attempt++) {
                    if (!sectorStars.some(s => Math.hypot(s.x - x, s.y - y) < 120)) break;
                    x = col * size + rng.range(margin, size - margin);
                    y = row * size + rng.range(margin, size - margin);
                }

                const z = Math.round(rng.range(-CONFIG.GALAXY.Z_RANGE, CONFIG.GALAXY.Z_RANGE));
                let starClass: StarClass = rng.weighted<StarClass>(
                    ['yellow', 'blue', 'red', 'pulsar', 'black_hole'],
                    c => (c === 'yellow' ? 42 : c === 'red' ? 28 : c === 'blue' ? 16 : c === 'pulsar' ? 8 : isCenter ? 12 : 4)
                );

                let planetType: PlanetType = rng.weighted<PlanetType>(
                    ['terran', 'ice', 'gas_giant', 'volcanic', 'exotic_ore', 'megastructure', 'black_hole'],
                    p => {
                        if (p === 'black_hole') return starClass === 'black_hole' ? 100 : 0;
                        if (p === 'megastructure') return isCenter ? 20 : 4;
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
                const planetCount = starClass === 'black_hole' ? 0 : rng.int(1, 3);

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
                    planetCount,
                    massRichness: baseMass,
                    energyRichness: baseEnergy,
                    researchBonus,
                    ownerId: null,
                    isCoreworld: false,
                    colonyHp: 0,
                    colonyMaxHp: CONFIG.COMBAT.COLONY_BASE_HP,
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

    // Ensure minimum viable star count even at extreme sparsity
    const worldW = getWorldWidth(cols);
    const worldH = getWorldHeight(rows);
    while (stars.length < 16) {
        const col = rng.int(0, cols - 1);
        const row = rng.int(0, rows - 1);
        const sectorLabel = `${sectorColToLabel(col)}${row + 1}`;
        const coord = `${sectorLabel}-${stars.length + 1}`;
        stars.push({
            id: `star_${coord}`,
            coord,
            sectorCol: col,
            sectorRow: row,
            sectorLabel,
            name: `${STAR_PREFIXES[nameIdx++ % STAR_PREFIXES.length]} ${coord}`,
            x: Math.round(col * size + rng.range(margin, size - margin)),
            y: Math.round(row * size + rng.range(margin, size - margin)),
            z: Math.round(rng.range(-CONFIG.GALAXY.Z_RANGE, CONFIG.GALAXY.Z_RANGE)),
            starClass: 'yellow',
            planetType: 'terran',
            planetCount: 2,
            massRichness: 1.1,
            energyRichness: 1.1,
            researchBonus: 0,
            ownerId: null,
            isCoreworld: false,
            colonyHp: 0,
            colonyMaxHp: CONFIG.COMBAT.COLONY_BASE_HP,
            destroyed: false,
            flattened2D: false,
            population: 1,
            seed: rng.int(1, 999999)
        });
    }

    const centerStars = stars.filter(s => s.sectorCol >= centerMin && s.sectorCol <= centerMax && s.sectorRow >= centerMin && s.sectorRow <= centerMax);
    if (centerStars.length >= 2) {
        if (!centerStars.some(s => s.starClass === 'black_hole')) {
            const s = centerStars[0];
            s.starClass = 'black_hole';
            s.planetType = 'black_hole';
            s.planetCount = 0;
            s.researchBonus = 0.3;
            s.energyRichness = 1.5;
        }
        if (!centerStars.some(s => s.planetType === 'megastructure')) {
            const s = centerStars[centerStars.length - 1];
            s.starClass = 'blue';
            s.planetType = 'megastructure';
            s.planetCount = 2;
            s.researchBonus = 0.22;
            s.massRichness = 1.5;
            s.energyRichness = 1.5;
        }
    }

    const areaScale = Math.min(8, Math.max(1, (cols * rows) / 64));
    const nebulaCount = Math.round(CONFIG.GALAXY.NEBULA_BASE_COUNT * areaScale);
    const dustCount = Math.round(CONFIG.GALAXY.DUST_BASE_COUNT * areaScale);
    const wormholePairs = Math.min(20, Math.max(4, Math.round(CONFIG.GALAXY.WORMHOLE_BASE_PAIRS * Math.sqrt(areaScale))));

    for (let i = 0; i < nebulaCount; i++) {
        terrain.push({
            id: `terrain_nebula_${i}`,
            kind: 'nebula',
            x: Math.round(rng.range(200, worldW - 200)),
            y: Math.round(rng.range(200, worldH - 200)),
            radius: Math.round(rng.range(200, 340)),
            resourceMult: 1.35,
            seed: rng.int(1, 999999)
        });
    }

    for (let i = 0; i < dustCount; i++) {
        terrain.push({
            id: `terrain_dust_${i}`,
            kind: 'dust',
            x: Math.round(rng.range(160, worldW - 160)),
            y: Math.round(rng.range(160, worldH - 160)),
            radius: Math.round(rng.range(160, 280)),
            resourceMult: 1.0,
            seed: rng.int(1, 999999)
        });
    }

    // Boost richness of stars inside nebulae
    const nebulae = terrain.filter(t => t.kind === 'nebula');
    for (const star of stars) {
        for (const t of nebulae) {
            const dx = star.x - t.x;
            const dy = star.y - t.y;
            if (dx * dx + dy * dy <= t.radius * t.radius) {
                star.massRichness = Number((star.massRichness * t.resourceMult).toFixed(2));
                star.energyRichness = Number((star.energyRichness * 1.15).toFixed(2));
            }
        }
    }

    const wormholes: Array<WormholeLink> = [];
    const outerStars = stars.filter(s => s.sectorCol <= 2 || s.sectorCol >= cols - 3 || s.sectorRow <= 2 || s.sectorRow >= rows - 3);
    const usedIds = new Set<string>();
    for (let i = 0; i < wormholePairs; i++) {
        const candA = outerStars.filter(s => !usedIds.has(s.id));
        const candB = centerStars.filter(s => !usedIds.has(s.id));
        if (candA.length === 0 || candB.length === 0) break;
        const a = rng.pick(candA);
        const b = rng.pick(candB);
        usedIds.add(a.id);
        usedIds.add(b.id);
        wormholes.push({
            id: `wh_${i + 1}`,
            aStarId: a.id,
            bStarId: b.id,
            ax: a.x + 34,
            ay: a.y - 24,
            bx: b.x + 34,
            by: b.y - 24,
            sabotagedBy: null,
            collapsed: false
        });
    }

    return { stars, terrain, wormholes };
}

export function pickStartingStars(stars: Array<StarSystem>, count: number, mapSize: number): Array<StarSystem> {
    const worldW = getWorldWidth(mapSize);
    const worldH = getWorldHeight(mapSize);
    const cx = worldW / 2;
    const cy = worldH / 2;
    const eligible = stars.filter(s => s.starClass !== 'pulsar' && s.starClass !== 'black_hole');
    const chosen: Array<StarSystem> = [];

    for (let i = 0; i < count; i++) {
        const targetAngle = (i / Math.max(1, count)) * Math.PI * 2 + 0.35;
        const tx = cx + Math.cos(targetAngle) * (worldW * 0.36);
        const ty = cy + Math.sin(targetAngle) * (worldH * 0.36);

        let best: StarSystem | null = null;
        let bestScore = Infinity;
        for (const s of eligible) {
            if (chosen.some(c => c.id === s.id)) continue;
            const distToTarget = Math.hypot(s.x - tx, s.y - ty);
            const minPeerDist = chosen.length === 0
                ? worldW
                : Math.min(...chosen.map(c => Math.hypot(c.x - s.x, c.y - s.y)));
            const score = distToTarget - Math.min(minPeerDist, worldW * 0.4) * 0.45;
            if (score < bestScore) {
                bestScore = score;
                best = s;
            }
        }
        if (best) {
            best.planetType = 'terran';
            best.starClass = 'yellow';
            best.planetCount = 3;
            best.massRichness = Math.max(1.1, best.massRichness);
            best.energyRichness = Math.max(1.1, best.energyRichness);
            chosen.push(best);
        }
    }
    return chosen;
}
