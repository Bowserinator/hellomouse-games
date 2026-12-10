/** Shared serializable state, intel view, and action types for The Dark Forest. */

import type { BroadcastMedium, CoreworldMode, LoyaltyDoctrineId, RacialTraitId } from './config.js';

export type MatchStatus = 'lobby' | 'playing' | 'ended';
export type PhaseType = 'turn' | 'realtime';
export type PlanetType = 'terran' | 'ice' | 'gas_giant' | 'volcanic' | 'exotic_ore' | 'megastructure' | 'black_hole';
export type StarClass = 'yellow' | 'blue' | 'red' | 'pulsar' | 'black_hole';
export type TerrainKind = 'nebula' | 'dust' | 'pulsar_zone';

export interface Vec3 {
    x: number;
    y: number;
    z: number;
}

export interface StarSystem {
    id: string;
    coord: string;
    sectorCol: number;
    sectorRow: number;
    sectorLabel: string;
    name: string;
    x: number;
    y: number;
    z: number;
    starClass: StarClass;
    planetType: PlanetType;
    planetCount: number;
    massRichness: number;
    energyRichness: number;
    researchBonus: number;
    ownerId: string | null;
    isCoreworld: boolean;
    colonyHp: number;
    colonyMaxHp: number;
    destroyed: boolean;
    flattened2D: boolean;
    population: number;
    seed: number;
    defenseCooldown?: number;
}

export interface TerrainFeature {
    id: string;
    kind: TerrainKind;
    x: number;
    y: number;
    radius: number;
    resourceMult: number;
    seed: number;
}

export interface WormholeLink {
    id: string;
    aStarId: string;
    bStarId: string;
    ax: number;
    ay: number;
    bx: number;
    by: number;
    sabotagedBy: string | null;
    collapsed: boolean;
}

export interface BuildingInstance {
    id: string;
    defId: string;
    ownerId: string;
    starId: string;
    x: number;
    y: number;
    hp: number;
    maxHp: number;
    apProgress: number;
    apRequired: number;
    completed: boolean;
    iffOn: boolean;
    rallyX: number;
    rallyY: number;
    prodQueue: Array<{ shipDefId: string; remainingSec: number; totalSec: number }>;
    attackCooldown: number;
    superweaponFired: boolean;
}

export type UnitOrderType = 'idle' | 'move' | 'attack_unit' | 'attack_building' | 'attack_star' | 'colonize' | 'reclaim' | 'sabotage_wormhole';

export interface UnitOrder {
    type: UnitOrderType;
    x: number;
    y: number;
    targetId?: string;
}

export interface ShipInstance {
    id: string;
    defId: string;
    ownerId: string;
    x: number;
    y: number;
    z: number;
    vx: number;
    vy: number;
    angle: number;
    hp: number;
    maxHp: number;
    shield: number;
    maxShield: number;
    iffOn: boolean;
    order: UnitOrder;
    orderQueue: Array<UnitOrder>;
    attackCooldown: number;
    techTier: number;
    cameraDeployed: boolean;
}

export interface WreckInstance {
    id: string;
    x: number;
    y: number;
    massValue: number;
    techId: string | null;
    researchValue: number;
    sourceOwnerId: string;
    ttlSec: number;
}

export interface SuperweaponProjectile {
    id: string;
    kind: 'rkv' | 'photoid' | 'supernova' | 'dual_vector_foil' | 'warp_cannon';
    ownerId: string;
    x: number;
    y: number;
    startX: number;
    startY: number;
    targetX: number;
    targetY: number;
    targetStarId: string;
    speed: number;
    interceptable: boolean;
    hp: number;
    detonated: boolean;
}

export interface LaserVfx {
    id: string;
    x1: number;
    y1: number;
    x2: number;
    y2: number;
    color: string;
    ttl: number;
    kind: 'beam' | 'explosion' | 'collapse';
    radius?: number;
}

export interface StrategyStep {
    kind: 'launch_superweapon' | 'order_fleet';
    sourceId: string;
    targetStarId: string;
}

export interface StrategyPlan {
    id: string;
    name: string;
    deadHand: boolean;
    executed: boolean;
    steps: Array<StrategyStep>;
}

export interface ResearchShareOffer {
    id: string;
    fromPlayerId: string;
    techId: string;
    falsified: boolean;
    accepted: boolean;
    rejected: boolean;
}

export interface BroadcastPacket {
    id: string;
    turn: number;
    senderId: string;
    senderAlias: string;
    medium: BroadcastMedium;
    originX: number;
    originY: number;
    targetStarIds: Array<string>;
    recipientId: string | null;
    encrypted: boolean;
    text: string;
    attachedCoords: Array<string>;
    researchOffer?: {
        offerId: string;
        techId: string;
        falsified: boolean;
    };
    keyExchange?: 'request' | 'accept';
    iffOffer?: boolean;
    apGift?: number;
    createdAtSimTime: number;
}

export interface ReceivedBroadcastView {
    id: string;
    turn: number;
    senderId: string | null;
    senderLabel: string;
    medium: BroadcastMedium;
    encrypted: boolean;
    deciphered: boolean;
    text: string;
    attachedCoords: Array<string>;
    bearingRad: number;
    bearingSpreadRad: number;
    triangulatedX?: number;
    triangulatedY?: number;
    receiverX: number;
    receiverY: number;
    researchOffer?: {
        offerId: string;
        techId: string;
        accepted: boolean;
        rejected: boolean;
    };
    keyExchange?: 'request' | 'accept';
    iffOffer?: boolean;
    apGift?: number;
    intercepted: boolean;
}

export interface CoreworldRelocation {
    targetStarId: string;
    apProgress: number;
    apRequired: number;
    turnsRemaining: number;
}

export interface PlayerState {
    id: string;
    name: string;
    colorId: number;
    traitId: RacialTraitId;
    loyalty: LoyaltyDoctrineId;
    loyaltyProgress: Record<string, number>;
    ready: boolean;
    turnReady: boolean;
    isHost: boolean;
    isBot: boolean;
    connected: boolean;
    disconnectedAt: number | null;
    alive: boolean;
    coreworldStarId: string | null;
    coreworldDestroyed: boolean;
    relocation: CoreworldRelocation | null;
    ap: number;
    apMax: number;
    pendingApBonus: number;
    mass: number;
    energy: number;
    techProgress: Record<string, number>;
    completedTechs: Array<string>;
    falsifiedTechs: Record<string, boolean>;
    discountedTechs: Record<string, number>;
    keyExchangedWith: Array<string>;
    pendingKeyRequestsFrom: Array<string>;
    iffSharedWith: Array<string>;
    strategies: Array<StrategyPlan>;
    receivedOffers: Array<ResearchShareOffer>;
    knownStarIds: Array<string>;
    stats: {
        shipsBuilt: number;
        shipsLost: number;
        starsDestroyed: number;
    };
}

export interface GameSettings {
    coreworldMode: CoreworldMode;
    turnDurationSec: number;
    realtimeDurationSec: number;
    mapSize: number;
    travelSpeedMult: number;
    sparsityMult: number;
}

export interface BroadcastWaveVisual {
    id: string;
    x: number;
    y: number;
    targetX?: number;
    targetY?: number;
    radius: number;
    maxRadius: number;
    medium: BroadcastMedium;
    omni: boolean;
    color: string;
}

export interface FullGameState {
    uuid: string;
    seed: number;
    status: MatchStatus;
    phase: PhaseType;
    turn: number;
    phaseEndsAt: number;
    simTime: number;
    winnerId: string | null;
    settings: GameSettings;
    players: Array<PlayerState>;
    stars: Array<StarSystem>;
    terrain: Array<TerrainFeature>;
    wormholes: Array<WormholeLink>;
    buildings: Array<BuildingInstance>;
    ships: Array<ShipInstance>;
    wrecks: Array<WreckInstance>;
    projectiles: Array<SuperweaponProjectile>;
    vfx: Array<LaserVfx>;
    broadcasts: Array<BroadcastPacket>;
    waves: Array<BroadcastWaveVisual>;
    eventLog: Array<{ id: number; turn: number; text: string; targetPlayerId?: string }>;
    nextEntityId: number;
}

export interface VisibleStar extends StarSystem {
    intelLevel: 'none' | 'telescope' | 'direct';
    anomalyDetected: boolean;
    radarExposed: boolean;
    visibleOwnerId: string | null;
    visibleOwnerColor: string | null;
    visibleOwnerLabel: string;
}

export interface VisibleBuilding {
    id: string;
    defId: string;
    starId: string;
    x: number;
    y: number;
    hp: number;
    maxHp: number;
    apProgress: number;
    apRequired: number;
    completed: boolean;
    iffOn: boolean;
    isOwn: boolean;
    visibleOwnerId: string | null;
    visibleColor: string;
    visibleOwnerLabel: string;
    prodQueue: Array<{ shipDefId: string; remainingSec: number; totalSec: number }>;
    superweaponFired: boolean;
}

export interface VisibleShip {
    id: string;
    defId: string;
    x: number;
    y: number;
    z: number;
    vx: number;
    vy: number;
    angle: number;
    hp: number;
    maxHp: number;
    shield: number;
    maxShield: number;
    iffOn: boolean;
    isOwn: boolean;
    visibleOwnerId: string | null;
    visibleColor: string;
    visibleOwnerLabel: string;
    order?: UnitOrder;
    orderQueue?: Array<UnitOrder>;
    cameraDeployed: boolean;
    intelOnly: boolean;
}

export interface PlayerViewState {
    uuid: string;
    status: MatchStatus;
    phase: PhaseType;
    turn: number;
    phaseEndsAt: number;
    simTime: number;
    winnerId: string | null;
    settings: GameSettings;
    myPlayerId: string;
    me: PlayerState | null;
    players: Array<{
        id: string;
        name: string;
        colorId: number;
        traitId: RacialTraitId;
        ready: boolean;
        turnReady: boolean;
        isHost: boolean;
        isBot: boolean;
        connected: boolean;
        alive: boolean;
        iffKnown: boolean;
        keyExchanged: boolean;
    }>;
    stars: Array<VisibleStar>;
    terrain: Array<TerrainFeature>;
    wormholes: Array<WormholeLink>;
    buildings: Array<VisibleBuilding>;
    ships: Array<VisibleShip>;
    wrecks: Array<WreckInstance>;
    projectiles: Array<SuperweaponProjectile>;
    vfx: Array<LaserVfx>;
    waves: Array<BroadcastWaveVisual>;
    inbox: Array<ReceivedBroadcastView>;
    eventLog: Array<{ id: number; turn: number; text: string }>;
}

export type GameAction =
    | { type: 'set_color'; playerId: string; colorId: number }
    | { type: 'set_trait'; playerId: string; traitId: RacialTraitId; targetPlayerId?: string }
    | { type: 'update_settings'; playerId: string; settings: Partial<GameSettings> }
    | { type: 'add_bot'; playerId: string }
    | { type: 'remove_bot'; playerId: string; botId: string }
    | { type: 'start_game'; playerId: string }
    | { type: 'restart_lobby'; playerId: string }
    | { type: 'end_turn_ready'; playerId: string }
    | { type: 'spend_ap_research'; playerId: string; techId: string; amount: number }
    | { type: 'spend_ap_loyalty'; playerId: string; doctrineId: LoyaltyDoctrineId; amount: number }
    | { type: 'place_building'; playerId: string; starId: string; defId: string; x: number; y: number }
    | { type: 'spend_ap_building'; playerId: string; buildingId: string; amount: number }
    | { type: 'queue_ship'; playerId: string; buildingId: string; shipDefId: string }
    | { type: 'convert_energy_mass'; playerId: string }
    | { type: 'start_relocate_coreworld'; playerId: string; targetStarId: string }
    | { type: 'spend_ap_relocate'; playerId: string; amount: number }
    | { type: 'donate_ap'; playerId: string; targetPlayerId: string; amount: number }
    | { type: 'send_broadcast'; playerId: string; medium: BroadcastMedium; targetStarIds: Array<string>; recipientId: string | null; encrypted: boolean; text: string; attachedCoords: Array<string>; shareTechId?: string; falsifyShare?: boolean; keyExchange?: 'request' | 'accept'; iffOffer?: boolean }
    | { type: 'respond_research_offer'; playerId: string; offerId: string; accept: boolean }
    | { type: 'accept_key_exchange'; playerId: string; otherPlayerId: string }
    | { type: 'toggle_iff_share'; playerId: string; otherPlayerId: string }
    | { type: 'issue_unit_order'; playerId: string; shipIds: Array<string>; order: UnitOrder; append?: boolean }
    | { type: 'spread_move_units'; playerId: string; shipIds: Array<string> }
    | { type: 'toggle_unit_iff'; playerId: string; shipIds: Array<string> }
    | { type: 'launch_superweapon'; playerId: string; buildingId: string; targetStarId: string }
    | { type: 'save_strategy'; playerId: string; strategy: Omit<StrategyPlan, 'executed'> }
    | { type: 'delete_strategy'; playerId: string; strategyId: string }
    | { type: 'execute_strategy'; playerId: string; strategyId: string };
