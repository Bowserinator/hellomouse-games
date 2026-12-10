/** Central configuration for The Dark Forest rules, units, buildings, tech tree, and visuals. */

export interface PlayerColorOption {
    id: number;
    name: string;
    hex: string;
    dim: string;
    bg: string;
    border: string;
}

export type RacialTraitId = 'baseline' | 'tech_explosion' | 'deep_listeners' | 'void_forgers';
export type LoyaltyDoctrineId = 'none' | 'radicalization' | 'honor' | 'mind_control';
export type CoreworldMode = 'self_destruct' | 'debuff';
export type TechCategory = 'intelligence' | 'communication' | 'propulsion' | 'weapons' | 'production';
export type BroadcastMedium = 'radio_targeted' | 'radio_solar' | 'grav_wave' | 'pulse_laser' | 'neutrino';

export interface RacialTraitDef {
    id: RacialTraitId;
    name: string;
    summary: string;
    apMult: number;
    explosionCycle: number;
    explosionBonusMult: number;
    sensorMult: number;
    buildCostMult: number;
    massMult: number;
}

export interface LoyaltyDef {
    id: LoyaltyDoctrineId;
    name: string;
    apCost: number;
    summary: string;
    damageMult: number;
    incomeMult: number;
    energyUpkeepMult: number;
    chaosDrift: number;
    rebellionChance: number;
}

export interface TechDef {
    id: string;
    name: string;
    category: TechCategory;
    tier: 1 | 2 | 3 | 4;
    apCost: number;
    prereqs: ReadonlyArray<string>;
    effect: string;
}

export interface BuildingDef {
    id: string;
    name: string;
    shortName: string;
    apCost: number;
    hp: number;
    reqTech?: string;
    isSuperweapon?: boolean;
    massPerSec?: number;
    energyPerSec?: number;
    apBonus?: number;
    researchDiscount?: number;
    sensorRange?: number;
    gravRange?: number;
    isActiveRadar?: boolean;
    canBuildShips?: boolean;
    attackDamage?: number;
    attackRange?: number;
    antiPhotoid?: boolean;
    superweaponType?: 'rkv' | 'photoid' | 'supernova' | 'dual_vector_foil' | 'warp_cannon';
}

export interface ShipDef {
    id: string;
    name: string;
    shortName: string;
    massCost: number;
    energyCost: number;
    buildTimeSec: number;
    hp: number;
    shield: number;
    speed: number;
    vision: number;
    attackDamage: number;
    attackRange: number;
    attackCooldown: number;
    fireEnergyCost: number;
    reqTech?: string;
    role: 'scout' | 'combat' | 'carrier' | 'ecm' | 'silo' | 'colony' | 'factory' | 'shield' | 'camera';
    reclaimRate?: number;
    shieldAura?: number;
    ecmJamRange?: number;
}

export interface BroadcastMediumDef {
    id: BroadcastMedium;
    name: string;
    shortName: string;
    omni: boolean;
    blockedByTerrain: boolean;
    reqTech?: string;
    reqReceiver: 'radio' | 'grav' | 'any';
    energyCost: number;
    travelSpeed: number;
    maxCharsBonus: number;
}

export const PLAYER_COLORS: ReadonlyArray<PlayerColorOption> = [
    { id: 0, name: 'Phosphor', hex: '#39ff88', dim: '#1f8a4c', bg: '#151c17', border: '#2a593c' },
    { id: 1, name: 'Amber', hex: '#ffb020', dim: '#a36e12', bg: '#1c1914', border: '#664918' },
    { id: 2, name: 'Cyan', hex: '#2ee8ff', dim: '#198899', bg: '#141b1c', border: '#215961' },
    { id: 3, name: 'Crimson', hex: '#ff4d5e', dim: '#9e2834', bg: '#1c1415', border: '#66242a' },
    { id: 4, name: 'Magenta', hex: '#f25ce6', dim: '#8c3185', bg: '#1b141b', border: '#5c2659' },
    { id: 5, name: 'Cobalt', hex: '#63a4ff', dim: '#3662a1', bg: '#15171c', border: '#2b456b' },
    { id: 6, name: 'Lime', hex: '#b8ff38', dim: '#66941a', bg: '#181c14', border: '#46611c' },
    { id: 7, name: 'Ivory', hex: '#e0e0e0', dim: '#858585', bg: '#181818', border: '#4f4f4f' }
];

export const RACIAL_TRAITS: ReadonlyArray<RacialTraitDef> = [
    {
        id: 'baseline',
        name: 'Baseline',
        summary: 'Standard AP, sensors, and industry.',
        apMult: 1,
        explosionCycle: 0,
        explosionBonusMult: 0,
        sensorMult: 1,
        buildCostMult: 1,
        massMult: 1
    },
    {
        id: 'tech_explosion',
        name: 'Tech Explosion',
        summary: '-20% base AP; +115% burst AP every 3rd turn.',
        apMult: 0.8,
        explosionCycle: 3,
        explosionBonusMult: 1.15,
        sensorMult: 1,
        buildCostMult: 1,
        massMult: 1
    },
    {
        id: 'deep_listeners',
        name: 'Deep Listeners',
        summary: '+30% telescope and grav-wave range.',
        apMult: 1,
        explosionCycle: 0,
        explosionBonusMult: 0,
        sensorMult: 1.3,
        buildCostMult: 1,
        massMult: 1
    },
    {
        id: 'void_forgers',
        name: 'Void Forgers',
        summary: '-15% build AP cost, +15% Mass output.',
        apMult: 1,
        explosionCycle: 0,
        explosionBonusMult: 0,
        sensorMult: 1,
        buildCostMult: 0.85,
        massMult: 1.15
    }
];

export const LOYALTY_DOCTRINES: ReadonlyArray<LoyaltyDef> = [
    {
        id: 'radicalization',
        name: 'Radicalization',
        apCost: 14,
        summary: '100% loyal, +15% weapon damage, slight unit drift.',
        damageMult: 1.15,
        incomeMult: 1,
        energyUpkeepMult: 1,
        chaosDrift: 26,
        rebellionChance: 0
    },
    {
        id: 'honor',
        name: 'Honor',
        apCost: 14,
        summary: '+20% AP & resource income, small distant rebellion risk.',
        damageMult: 1,
        incomeMult: 1.2,
        energyUpkeepMult: 1,
        chaosDrift: 0,
        rebellionChance: 0.04
    },
    {
        id: 'mind_control',
        name: 'Pure Loyalty',
        apCost: 18,
        summary: '100% loyal, precise orders, -10% Energy output.',
        damageMult: 1,
        incomeMult: 1,
        energyUpkeepMult: 0.9,
        chaosDrift: 0,
        rebellionChance: 0
    }
];

export const BROADCAST_MEDIUMS: ReadonlyArray<BroadcastMediumDef> = [
    {
        id: 'radio_targeted',
        name: 'Targeted Radio',
        shortName: 'RADIO-P2P',
        omni: false,
        blockedByTerrain: false,
        reqReceiver: 'radio',
        energyCost: 8,
        travelSpeed: 420,
        maxCharsBonus: 0
    },
    {
        id: 'radio_solar',
        name: 'Solar Amplified Radio',
        shortName: 'SOLAR-OMNI',
        omni: true,
        blockedByTerrain: false,
        reqTech: 'stellar_radio',
        reqReceiver: 'radio',
        energyCost: 22,
        travelSpeed: 460,
        maxCharsBonus: 35
    },
    {
        id: 'pulse_laser',
        name: 'Pulse Laser',
        shortName: 'LASER-P2P',
        omni: false,
        blockedByTerrain: true,
        reqTech: 'pulse_laser',
        reqReceiver: 'any',
        energyCost: 12,
        travelSpeed: 680,
        maxCharsBonus: 60
    },
    {
        id: 'grav_wave',
        name: 'Gravitational Wave',
        shortName: 'GRAV-OMNI',
        omni: true,
        blockedByTerrain: false,
        reqTech: 'grav_tx',
        reqReceiver: 'grav',
        energyCost: 35,
        travelSpeed: 760,
        maxCharsBonus: 90
    },
    {
        id: 'neutrino',
        name: 'Neutrino Beam',
        shortName: 'NEUTRINO',
        omni: false,
        blockedByTerrain: false,
        reqTech: 'neutrino_tx',
        reqReceiver: 'any',
        energyCost: 28,
        travelSpeed: 980,
        maxCharsBonus: 140
    }
];

export const TECH_TREE: ReadonlyArray<TechDef> = [
    // Intelligence
    { id: 'deep_telescopes', name: 'Deep Space Telescopes', category: 'intelligence', tier: 1, apCost: 12, prereqs: [], effect: '+35% telescope detection range & exoplanet reveal.' },
    { id: 'ulb_radio', name: 'ULB Radio Telescopes', category: 'intelligence', tier: 1, apCost: 14, prereqs: [], effect: 'Tighter radio bearing cones & triangulation.' },
    { id: 'interstellar_probes', name: 'Interstellar Probes', category: 'intelligence', tier: 1, apCost: 10, prereqs: [], effect: '+35% Scout Probe vision & speed.' },
    { id: 'grav_telescopes', name: 'Grav-Wave Telescopes', category: 'intelligence', tier: 2, apCost: 18, prereqs: ['deep_telescopes'], effect: 'Unlocks Grav-Wave Antenna & superweapon detection.' },
    { id: 'wormhole_probing', name: 'Wormhole Probing', category: 'intelligence', tier: 2, apCost: 16, prereqs: ['interstellar_probes'], effect: 'Unlocks Wormhole Cameras & wormhole sabotage.' },
    { id: 'stellar_lensing', name: 'Stellar Grav Lensing', category: 'intelligence', tier: 3, apCost: 26, prereqs: ['grav_telescopes', 'ulb_radio'], effect: 'Unlocks Big Eye array for galaxy-scale anomaly scans.' },
    { id: 'quantum_eye', name: 'Quantum Eye', category: 'intelligence', tier: 4, apCost: 36, prereqs: ['stellar_lensing'], effect: 'Pierces nebula/dust sensor dampening by 60%.' },

    // Communication
    { id: 'stellar_radio', name: 'Stellar Radio Amp', category: 'communication', tier: 1, apCost: 10, prereqs: [], effect: 'Unlocks Solar Amplified Omni Radio (+35 chars).' },
    { id: 'pulse_laser', name: 'Pulsed Laser Comms', category: 'communication', tier: 1, apCost: 12, prereqs: [], effect: 'Unlocks tight-beam Pulse Laser (+60 chars).' },
    { id: 'grav_tx', name: 'Grav-Wave Transmitter', category: 'communication', tier: 2, apCost: 20, prereqs: ['stellar_radio'], effect: 'Unlocks Omni Grav-Wave broadcasts (+90 chars).' },
    { id: 'neutrino_tx', name: 'Neutrino Transmitter', category: 'communication', tier: 3, apCost: 24, prereqs: ['pulse_laser'], effect: 'Terrain-ignoring Neutrino point-to-point (+140 chars).' },
    { id: 'ftl_quantum_comms', name: 'FTL Quantum Sophons', category: 'communication', tier: 4, apCost: 38, prereqs: ['neutrino_tx', 'grav_tx'], effect: 'Instant uninterceptable encrypted messaging.' },

    // Propulsion
    { id: 'solar_sails', name: 'Solar Sails', category: 'propulsion', tier: 1, apCost: 10, prereqs: [], effect: '+20% fleet cruise speed.' },
    { id: 'fusion_propulsion', name: 'Fusion Propulsion', category: 'propulsion', tier: 1, apCost: 14, prereqs: [], effect: '+25% fleet speed & unlocks Frigates/Carriers.' },
    { id: 'antimatter_propulsion', name: 'Antimatter Drives', category: 'propulsion', tier: 2, apCost: 22, prereqs: ['fusion_propulsion'], effect: '+30% speed & unlocks Silo/Shield Ships.' },
    { id: 'curvature_propulsion', name: 'Curvature Propulsion', category: 'propulsion', tier: 3, apCost: 32, prereqs: ['antimatter_propulsion'], effect: '+45% speed & 50% dust damage reduction.' },
    { id: 'black_hole_drives', name: 'Black Hole Drives', category: 'propulsion', tier: 4, apCost: 42, prereqs: ['curvature_propulsion'], effect: '+60% fleet speed & unlocks Planetary Engines.' },

    // Weapons
    { id: 'gamma_lasers', name: 'Gamma Ray Lasers', category: 'weapons', tier: 1, apCost: 14, prereqs: [], effect: '+25% fleet weapon damage.' },
    { id: 'strong_interaction', name: 'Strong Interaction Hull', category: 'weapons', tier: 2, apCost: 20, prereqs: ['gamma_lasers'], effect: '+40% ship HP & Shield capacity.' },
    { id: 'antimatter_bombs', name: 'Antimatter Warheads', category: 'weapons', tier: 2, apCost: 22, prereqs: ['gamma_lasers'], effect: 'Unlocks RKV Silo & Anti-Photoid Array.' },
    { id: 'rkvs', name: 'Relativistic Kill Vehicles', category: 'weapons', tier: 3, apCost: 30, prereqs: ['antimatter_bombs'], effect: 'High-speed planet-killer RKV strikes & Photoids.' },
    { id: 'supernova_bombs', name: 'Supernova Triggers', category: 'weapons', tier: 3, apCost: 34, prereqs: ['rkvs'], effect: 'Destroys entire star system and nearby fleets.' },
    { id: 'warp_cannon', name: 'Warp Cannon', category: 'weapons', tier: 4, apCost: 44, prereqs: ['rkvs'], effect: 'Uninterceptable FTL projectile strike.' },
    { id: 'dual_vector_foil', name: 'Dual Vector Foil', category: 'weapons', tier: 4, apCost: 52, prereqs: ['supernova_bombs'], effect: 'Collapses target sector into 2D space permanently.' },

    // Production
    { id: 'research_stations', name: 'Orbital Research Labs', category: 'production', tier: 1, apCost: 10, prereqs: [], effect: '-12% global research AP cost per Research Station.' },
    { id: 'advanced_fab', name: 'Automated Manufacturing', category: 'production', tier: 1, apCost: 12, prereqs: [], effect: '-15% building AP cost & unlocks Factory Ship.' },
    { id: 'star_lifting', name: 'Star Lifting', category: 'production', tier: 2, apCost: 22, prereqs: ['advanced_fab'], effect: '+40% Energy & Mass extraction from stars.' },
    { id: 'bh_accelerator', name: 'BH Particle Accelerator', category: 'production', tier: 3, apCost: 28, prereqs: ['research_stations'], effect: 'Doubles research bonus at Black Hole systems.' },
    { id: 'dyson_computronium', name: 'Dyson Computronium', category: 'production', tier: 4, apCost: 42, prereqs: ['star_lifting', 'bh_accelerator'], effect: 'Unlocks Dyson Node (+6 AP/turn, +18 Energy/s).' }
];

export const BUILDINGS: ReadonlyArray<BuildingDef> = [
    { id: 'research_station', name: 'Research Station', shortName: 'RES-LAB', apCost: 8, hp: 160, apBonus: 1, researchDiscount: 0.1 },
    { id: 'habitation', name: 'Habitation Cylinder', shortName: 'HABITAT', apCost: 10, hp: 200, apBonus: 3, massPerSec: 1.2 },
    { id: 'antimatter_factory', name: 'Antimatter Factory', shortName: 'AM-FACT', apCost: 9, hp: 180, energyPerSec: 6, massPerSec: 3.5 },
    { id: 'shipyard', name: 'Orbital Shipyard', shortName: 'SHIPYRD', apCost: 11, hp: 260, canBuildShips: true },
    { id: 'telescope', name: 'Deep Space Telescope', shortName: 'SCOPE', apCost: 7, hp: 120, sensorRange: 420 },
    { id: 'active_radar', name: 'Active Deep Radar', shortName: 'RADAR', apCost: 9, hp: 140, sensorRange: 640, isActiveRadar: true },
    { id: 'grav_antenna', name: 'Grav-Wave Antenna', shortName: 'GRAV-RX', apCost: 12, hp: 150, reqTech: 'grav_telescopes', gravRange: 760 },
    { id: 'orbital_defense', name: 'Orbital Defense Grid', shortName: 'ORB-DEF', apCost: 10, hp: 320, attackDamage: 24, attackRange: 140 },
    { id: 'anti_photoid', name: 'Anti-Photoid Shield', shortName: 'A-PHOTO', apCost: 16, hp: 340, reqTech: 'antimatter_bombs', antiPhotoid: true },
    { id: 'big_eye', name: 'Big Eye Interferometer', shortName: 'BIG-EYE', apCost: 22, hp: 220, reqTech: 'stellar_lensing', sensorRange: 1050, gravRange: 1050 },
    { id: 'dyson_node', name: 'Dyson Computronium', shortName: 'DYSON', apCost: 30, hp: 500, reqTech: 'dyson_computronium', apBonus: 6, energyPerSec: 18 },
    { id: 'rkv_silo', name: 'RKV Launch Silo', shortName: 'RKV-SIL', apCost: 18, hp: 220, reqTech: 'antimatter_bombs', isSuperweapon: true, superweaponType: 'rkv' },
    { id: 'photoid_silo', name: 'Photoid Accelerator', shortName: 'PHOTOID', apCost: 26, hp: 240, reqTech: 'rkvs', isSuperweapon: true, superweaponType: 'photoid' },
    { id: 'supernova_silo', name: 'Supernova Bomb', shortName: 'SUPRNVA', apCost: 34, hp: 240, reqTech: 'supernova_bombs', isSuperweapon: true, superweaponType: 'supernova' },
    { id: 'warp_cannon_silo', name: 'Warp Cannon', shortName: 'WRP-CAN', apCost: 40, hp: 260, reqTech: 'warp_cannon', isSuperweapon: true, superweaponType: 'warp_cannon' },
    { id: 'dvf_silo', name: 'Dual Vector Foil', shortName: 'DV-FOIL', apCost: 48, hp: 260, reqTech: 'dual_vector_foil', isSuperweapon: true, superweaponType: 'dual_vector_foil' }
];

export const SHIPS: ReadonlyArray<ShipDef> = [
    { id: 'scout', name: 'Scout Probe', shortName: 'SCOUT', massCost: 22, energyCost: 16, buildTimeSec: 4, hp: 45, shield: 10, speed: 48, vision: 240, attackDamage: 4, attackRange: 55, attackCooldown: 1.2, fireEnergyCost: 0.5, role: 'scout' },
    { id: 'corvette', name: 'Corvette', shortName: 'CORV', massCost: 45, energyCost: 30, buildTimeSec: 6, hp: 110, shield: 30, speed: 39, vision: 150, attackDamage: 14, attackRange: 80, attackCooldown: 0.9, fireEnergyCost: 1.5, role: 'combat' },
    { id: 'frigate', name: 'Frigate', shortName: 'FRIG', massCost: 85, energyCost: 60, buildTimeSec: 9, hp: 230, shield: 70, speed: 31, vision: 165, attackDamage: 28, attackRange: 115, attackCooldown: 1.25, fireEnergyCost: 3, reqTech: 'fusion_propulsion', role: 'combat' },
    { id: 'carrier', name: 'Carrier', shortName: 'CARR', massCost: 155, energyCost: 110, buildTimeSec: 13, hp: 420, shield: 130, speed: 24, vision: 195, attackDamage: 42, attackRange: 145, attackCooldown: 1.6, fireEnergyCost: 4.5, reqTech: 'fusion_propulsion', role: 'carrier' },
    { id: 'ecm', name: 'ECM Cruiser', shortName: 'ECM', massCost: 75, energyCost: 80, buildTimeSec: 8, hp: 160, shield: 90, speed: 33, vision: 185, attackDamage: 10, attackRange: 95, attackCooldown: 1.3, fireEnergyCost: 2, reqTech: 'ulb_radio', role: 'ecm', ecmJamRange: 150 },
    { id: 'silo_ship', name: 'Silo Ship', shortName: 'SILO', massCost: 140, energyCost: 120, buildTimeSec: 12, hp: 210, shield: 60, speed: 23, vision: 155, attackDamage: 56, attackRange: 185, attackCooldown: 2.4, fireEnergyCost: 7, reqTech: 'antimatter_propulsion', role: 'silo' },
    { id: 'shield_ship', name: 'Shield Cruiser', shortName: 'SHLD', massCost: 110, energyCost: 105, buildTimeSec: 10, hp: 240, shield: 200, speed: 28, vision: 150, attackDamage: 8, attackRange: 80, attackCooldown: 1.5, fireEnergyCost: 1.5, reqTech: 'antimatter_propulsion', role: 'shield', shieldAura: 130 },
    { id: 'colony_ship', name: 'Colony Ship', shortName: 'COLONY', massCost: 100, energyCost: 75, buildTimeSec: 10, hp: 180, shield: 40, speed: 26, vision: 160, attackDamage: 0, attackRange: 0, attackCooldown: 2, fireEnergyCost: 0, role: 'colony' },
    { id: 'factory_ship', name: 'Factory Ship', shortName: 'FACT', massCost: 125, energyCost: 90, buildTimeSec: 11, hp: 250, shield: 50, speed: 22, vision: 155, attackDamage: 6, attackRange: 70, attackCooldown: 1.5, fireEnergyCost: 1, reqTech: 'advanced_fab', role: 'factory', reclaimRate: 18 },
    { id: 'wormhole_cam', name: 'Wormhole Camera', shortName: 'W-CAM', massCost: 40, energyCost: 55, buildTimeSec: 6, hp: 60, shield: 20, speed: 44, vision: 270, attackDamage: 0, attackRange: 0, attackCooldown: 2, fireEnergyCost: 0, reqTech: 'wormhole_probing', role: 'camera' }
];

export const CONFIG = {
    GAME_TYPE: 'dark_forest',
    GAME_NAME: 'The Dark Forest',
    MIN_PLAYERS_TO_START: 2,
    MAX_PLAYERS: 8,

    GALAXY: {
        DEFAULT_MAP_SIZE: 18,
        MIN_MAP_SIZE: 6,
        MAX_MAP_SIZE: 100,
        SECTOR_SIZE: 420,
        BASE_AVG_STARS_PER_SECTOR: 1.25,
        Z_RANGE: 90,
        NEBULA_BASE_COUNT: 7,
        DUST_BASE_COUNT: 9,
        WORMHOLE_BASE_PAIRS: 4
    },

    TIMING: {
        DEFAULT_TURN_SEC: 90,
        DEFAULT_REALTIME_SEC: 45,
        SIM_TICK_HZ: 20,
        SYNC_BROADCAST_HZ: 10,
        PING_INTERVAL_MS: 5000,
        DISCONNECT_GRACE_SEC: 60
    },

    ECONOMY: {
        BASE_AP_PER_TURN: 12,
        AP_PER_COLONY: 4,
        STARTING_MASS: 220,
        STARTING_ENERGY: 180,
        COLONY_MASS_PER_SEC: 3.5,
        COLONY_ENERGY_PER_SEC: 4.5,
        ENERGY_TO_MASS_COST: 40,
        ENERGY_TO_MASS_GAIN: 15,
        AP_DONATION_BONUS_MULT: 1.2,
        COREWORLD_RELOCATE_AP: 26,
        COREWORLD_RELOCATE_TURNS: 2,
        COREWORLD_DEBUFF_MULT: 0.5,
        SHARED_RESEARCH_DISCOUNT: 0.35,
        BASE_CHAT_MAX_CHARS: 64
    },

    COMBAT: {
        COLONY_BASE_HP: 450,
        COREWORLD_HP_MULT: 10,
        COREWORLD_DEFENSE_CORVETTE_MULT: 5,
        COREWORLD_DEFENSE_RANGE: 175,
        COREWORLD_DEFENSE_COOLDOWN: 1.0,
        DUST_SPEED_DAMAGE_FACTOR: 0.08,
        PULSAR_RADIATION_DPS: 4.5,
        NEBULA_SENSOR_DAMPEN: 0.45,
        DUST_SENSOR_DAMPEN: 0.6,
        PULSAR_SENSOR_DAMPEN: 0.5,
        WORMHOLE_SABOTAGE_DAMAGE: 160,
        SUPERWEAPON_SPEED: {
            rkv: 195,
            photoid: 280,
            supernova: 170,
            dual_vector_foil: 140,
            warp_cannon: 950
        },
        SUPERWEAPON_RADIUS: {
            rkv: 95,
            photoid: 140,
            supernova: 240,
            dual_vector_foil: 310,
            warp_cannon: 90
        },
        SUPERWEAPON_DAMAGE: {
            rkv: 750,
            photoid: 1400,
            supernova: 2600,
            dual_vector_foil: 9999,
            warp_cannon: 900
        }
    },

    CAMERA: {
        MIN_ZOOM: 0.06,
        MAX_ZOOM: 2.6,
        DEFAULT_ZOOM: 0.52,
        STRATEGIC_ZOOM_THRESHOLD: 0.46,
        MICRO_ZOOM_THRESHOLD: 1.18,
        PAN_SPEED_PX_SEC: 760
    },

    BOT_NAMES: ['Trisol', 'Singer', 'LuoJi', 'Eridani', 'Kepler', 'Cygnus', 'Vega', 'Altair'] as ReadonlyArray<string>
} as const;

export const TECH_MAP: Readonly<Record<string, TechDef>> = Object.fromEntries(
    TECH_TREE.map(t => [t.id, t])
);

export const BUILDING_MAP: Readonly<Record<string, BuildingDef>> = Object.fromEntries(
    BUILDINGS.map(b => [b.id, b])
);

export const SHIP_MAP: Readonly<Record<string, ShipDef>> = Object.fromEntries(
    SHIPS.map(s => [s.id, s])
);

export const MEDIUM_MAP: Readonly<Record<BroadcastMedium, BroadcastMediumDef>> = Object.fromEntries(
    BROADCAST_MEDIUMS.map(m => [m.id, m])
) as Record<BroadcastMedium, BroadcastMediumDef>;

export const TRAIT_MAP: Readonly<Record<RacialTraitId, RacialTraitDef>> = Object.fromEntries(
    RACIAL_TRAITS.map(t => [t.id, t])
) as Record<RacialTraitId, RacialTraitDef>;

export const LOYALTY_MAP: Readonly<Record<LoyaltyDoctrineId, LoyaltyDef>> = Object.fromEntries(
    LOYALTY_DOCTRINES.map(l => [l.id, l])
) as Record<LoyaltyDoctrineId, LoyaltyDef>;

export function getPlayerColor(colorId: number): PlayerColorOption {
    return PLAYER_COLORS[colorId] ?? PLAYER_COLORS[0];
}

export function sectorColToLabel(col: number): string {
    let n = col;
    let out = '';
    do {
        out = String.fromCharCode(65 + (n % 26)) + out;
        n = Math.floor(n / 26) - 1;
    } while (n >= 0);
    return out;
}

export function getWorldWidth(mapSize: number = CONFIG.GALAXY.DEFAULT_MAP_SIZE): number {
    return mapSize * CONFIG.GALAXY.SECTOR_SIZE;
}

export function getWorldHeight(mapSize: number = CONFIG.GALAXY.DEFAULT_MAP_SIZE): number {
    return mapSize * CONFIG.GALAXY.SECTOR_SIZE;
}
