/**
  * Central configuration for Dreambreakers rules, timings, visual sizing,
  * tower slots, and replaceable artwork paths.
  */

export interface TowerSlotConfig {
    slot: 0 | 1 | 2 | 3;
    name: string;
    shortLabel: string;
    baseNodeId: number;
    color: string;
    darkColor: string;
    lightColor: string;
    textColor: string;
}

export const CONFIG = {
    GAME_NAME: 'Dreambreakers',
    MIN_PLAYERS: 2,
    MAX_PLAYERS: 4,

    BOARD: {
        SIZE: 2000,
        IMAGE_URL: 'img/board.jpg',
        MIN_ZOOM: 0.24,
        MAX_ZOOM: 1.65,
        DEFAULT_ZOOM: 0.36,
        CAMERA_FOLLOW_ZOOM: 0.68,
        DECK_OFFSET_X: -275,
        DECK_GAP_Y: 220
    },

    RULES: {
        SUN_TOKEN_COST: 5,
        SHOP_CARD_COST: 4,
        SHOP_INFLATION_INCREASE: 3,
        CLASH_WHEN_PASSING: false,
        CLASH_MAX_DREAM_STEAL: 3,
        TELEPORT_ALL_TO_BASE_ON_PHASE_A_RESET: true,
        SWAP_CLOSEST_MAX_DISTANCE: 6,
        VENGEANCE_TURNS: 3,
        STARTING_DREAM_CARDS: 0,
        TURN_TIMER_SECONDS: 45,
        DISCONNECT_GRACE_SECONDS: 25,
        BOT_ACTION_DELAY_MS: 750
    },

    UI: {
        CARD_HEIGHT_PX: 140,
        CARD_ASPECT_RATIO: 0.71,
        TABLE_OPPONENT_CARD_HEIGHT_PX: 345,
        SUN_TOKEN_SIZE_PX: 88,
        DICE_ROLL_ANIM_MS: 850,
        CLASH_ROLL_ANIM_MS: 1100,
        PIECE_HOP_STEP_MS: 220,
        CARD_FLIGHT_MS: 560,
        EXPLOSION_MS: 1500,
        TOAST_DURATION_MS: 3800,
        MAX_TOASTS: 5
    },

    ASSETS: {
        TOP_CARD_ART: 'img/card_top_art.jpg',
        BOTTOM_CARD_ART: 'img/card_bottom_art.jpg',
        DREAM_CARD_BG: 'img/card_dream_bg.jpg',
        TOP_CARD_BACK: 'img/card_back_top.jpg',
        BOTTOM_CARD_BACK: 'img/card_back_bottom.jpg',
        DREAM_CARD_BACK: 'img/card_back_dream.jpg'
    },

    TOWER_SLOTS: [
        {
            slot: 0,
            name: 'NW Tower',
            shortLabel: 'NW Tower',
            baseNodeId: 16,
            color: '#C89B3C',
            darkColor: '#765514',
            lightColor: '#EBD08A',
            textColor: '#1E1406'
        },
        {
            slot: 1,
            name: 'NE Tower',
            shortLabel: 'NE Tower',
            baseNodeId: 15,
            color: '#9362A8',
            darkColor: '#4E2A61',
            lightColor: '#CAA4DC',
            textColor: '#FAF5FF'
        },
        {
            slot: 2,
            name: 'SW Tower',
            shortLabel: 'SW Tower',
            baseNodeId: 125,
            color: '#C4744A',
            darkColor: '#70391D',
            lightColor: '#E8A885',
            textColor: '#1F0D05'
        },
        {
            slot: 3,
            name: 'SE Tower',
            shortLabel: 'SE Tower',
            baseNodeId: 122,
            color: '#D9CEB8',
            darkColor: '#7C7260',
            lightColor: '#F5EFE2',
            textColor: '#211C15'
        }
    ] as ReadonlyArray<TowerSlotConfig>,

    BOT_NAMES: ['Bot_1', 'Bot_2', 'Bot_3', 'Bot_4'] as ReadonlyArray<string>,

    MORE_GAMES: [
        { name: 'Bowowopoly', url: 'https://github.com/Bowserinator/hellomouse-games' },
        { name: 'Unstable Unicorns', url: 'https://github.com/Bowserinator/hellomouse-games' },
        { name: 'Dreambreakers', url: '#' }
    ] as ReadonlyArray<{ name: string; url: string }>
} as const;

export const SUN_NODE_ID = 62;
export const TOP_SHOP_NODE_ID = 61;
export const BOTTOM_SHOP_NODE_ID = 63;

export function getTowerBySlot(slot: number): TowerSlotConfig {
    return CONFIG.TOWER_SLOTS[slot] ?? CONFIG.TOWER_SLOTS[0];
}
