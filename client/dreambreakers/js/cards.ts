/**
  * Declarative Card DSL for Dreambreakers: Top Cards, Bottom Cards,
  * Shop Exclusives, and Dream Cards.
  */

export type CardKind = 'top' | 'bottom' | 'dream';

export type CardEffect =
    | { type: 'combat_bonus'; delta: number }
    | { type: 'win_on_tie' }
    | { type: 'lower_wins' }
    | { type: 'roll_twice_higher' }
    | { type: 'win_freeze_opponent' }
    | { type: 'win_steal_top_free' }
    | { type: 'win_steal_bottom_free' }
    | { type: 'win_take_each_resource' }
    | { type: 'win_next_move_bonus'; delta: number }
    | { type: 'lose_restart_once' }
    | { type: 'lose_swap_top' }
    | { type: 'lose_next_combat_bonus'; delta: number }
    | { type: 'lose_vengeance_instant_win'; turns: number }
    | { type: 'move_modifier'; delta: number; optional: boolean }
    | { type: 'double_dreams_move_penalty'; penalty: number }
    | { type: 'discount_percent'; percent: number }
    | { type: 'gray_space_dream'; amount: number }
    | { type: 'active_teleport_base'; oneTime: true }
    | { type: 'active_swap_closest'; maxDistance: number; oneTime: true }
    | { type: 'force_clash_passby'; oneTime: true }
    | { type: 'avoid_combat'; oneTime: true }
    | { type: 'dream_currency' };

export interface CardDef {
    defId: string;
    kind: CardKind;
    name: string;
    description: string;
    shopExclusive: boolean;
    oneTimeUse: boolean;
    optional: boolean;
    copies: number;
    effect: CardEffect;
}

export interface CardInstance {
    uid: string;
    defId: string;
    kind: CardKind;
    name: string;
    description: string;
    shopExclusive: boolean;
    oneTimeUse: boolean;
    optional: boolean;
    effect: CardEffect;
}

export const TOP_CARD_DEFS: ReadonlyArray<CardDef> = [
    {
        defId: 'top_tie_wins',
        kind: 'top',
        name: 'Top Card',
        description: 'If you tie during a clash, then you win that clash.',
        shopExclusive: false,
        oneTimeUse: false,
        optional: false,
        copies: 1,
        effect: { type: 'win_on_tie' }
    },
    {
        defId: 'top_lower_wins',
        kind: 'top',
        name: 'Top Card',
        description: 'The lower number in this clash wins.',
        shopExclusive: false,
        oneTimeUse: false,
        optional: false,
        copies: 1,
        effect: { type: 'lower_wins' }
    },
    {
        defId: 'top_roll_twice',
        kind: 'top',
        name: 'Top Card',
        description: 'You can roll twice, with the higher number being your clash power.',
        shopExclusive: true,
        oneTimeUse: false,
        optional: false,
        copies: 1,
        effect: { type: 'roll_twice_higher' }
    },
    {
        defId: 'top_combat_1',
        kind: 'top',
        name: 'Top Card',
        description: 'Add +1 to your dice roll for combat.',
        shopExclusive: false,
        oneTimeUse: false,
        optional: false,
        copies: 1,
        effect: { type: 'combat_bonus', delta: 1 }
    },
    {
        defId: 'top_combat_2',
        kind: 'top',
        name: 'Top Card',
        description: 'Add +2 to your dice roll for combat.',
        shopExclusive: false,
        oneTimeUse: false,
        optional: false,
        copies: 1,
        effect: { type: 'combat_bonus', delta: 2 }
    },
    {
        defId: 'top_combat_3',
        kind: 'top',
        name: 'Top Card',
        description: 'Add +3 to your dice roll for combat.',
        shopExclusive: true,
        oneTimeUse: false,
        optional: false,
        copies: 1,
        effect: { type: 'combat_bonus', delta: 3 }
    },
    {
        defId: 'top_win_freeze',
        kind: 'top',
        name: 'Top Card',
        description: 'If you win a clash, then your opponent cannot move for their next turn.',
        shopExclusive: false,
        oneTimeUse: false,
        optional: false,
        copies: 1,
        effect: { type: 'win_freeze_opponent' }
    },
    {
        defId: 'top_win_steal_top',
        kind: 'top',
        name: 'Top Card',
        description: 'If you win a clash, then you can take the opponent\'s top card for free.',
        shopExclusive: false,
        oneTimeUse: false,
        optional: false,
        copies: 1,
        effect: { type: 'win_steal_top_free' }
    },
    {
        defId: 'top_win_steal_bottom',
        kind: 'top',
        name: 'Top Card',
        description: 'If you win a clash, then you can take the opponent\'s bottom card for free.',
        shopExclusive: false,
        oneTimeUse: false,
        optional: false,
        copies: 1,
        effect: { type: 'win_steal_bottom_free' }
    },
    {
        defId: 'top_win_plunder_all',
        kind: 'top',
        name: 'Top Card',
        description: 'If you win a clash, then you may take one of each resource from your opponent.',
        shopExclusive: true,
        oneTimeUse: false,
        optional: false,
        copies: 1,
        effect: { type: 'win_take_each_resource' }
    },
    {
        defId: 'top_win_stride',
        kind: 'top',
        name: 'Top Card',
        description: 'If you win a clash, add +2 to your dice roll outside of combat only for your next turn.',
        shopExclusive: false,
        oneTimeUse: false,
        optional: false,
        copies: 1,
        effect: { type: 'win_next_move_bonus', delta: 2 }
    },
    {
        defId: 'top_lose_rematch',
        kind: 'top',
        name: 'Top Card',
        description: 'If you lose a clash, then restart the battle only once.',
        shopExclusive: false,
        oneTimeUse: false,
        optional: false,
        copies: 1,
        effect: { type: 'lose_restart_once' }
    },
    {
        defId: 'top_lose_swap_top',
        kind: 'top',
        name: 'Top Card',
        description: 'If you lose a clash, then your opponent must swap their top card with this one.',
        shopExclusive: false,
        oneTimeUse: false,
        optional: false,
        copies: 1,
        effect: { type: 'lose_swap_top' }
    },
    {
        defId: 'top_lose_rally',
        kind: 'top',
        name: 'Top Card',
        description: 'If you lose a clash, add +2 to your dice roll next time you enter combat.',
        shopExclusive: false,
        oneTimeUse: false,
        optional: false,
        copies: 1,
        effect: { type: 'lose_next_combat_bonus', delta: 2 }
    },
    {
        defId: 'top_lose_vengeance',
        kind: 'top',
        name: 'Top Card',
        description: 'If you lose a clash, engaging in combat with that same opponent within 3 turns allows you to instantly win.',
        shopExclusive: false,
        oneTimeUse: false,
        optional: false,
        copies: 1,
        effect: { type: 'lose_vengeance_instant_win', turns: 3 }
    }
];

export const BOTTOM_CARD_DEFS: ReadonlyArray<CardDef> = [
    {
        defId: 'bot_move_plus_1_perm',
        kind: 'bottom',
        name: 'Bottom Card',
        description: 'Add +1 to your dice roll outside of combat.',
        shopExclusive: false,
        oneTimeUse: false,
        optional: false,
        copies: 2,
        effect: { type: 'move_modifier', delta: 1, optional: false }
    },
    {
        defId: 'bot_move_plus_1_opt',
        kind: 'bottom',
        name: 'Bottom Card',
        description: 'Add +1 to your dice roll outside of combat (Optional).',
        shopExclusive: false,
        oneTimeUse: false,
        optional: true,
        copies: 1,
        effect: { type: 'move_modifier', delta: 1, optional: true }
    },
    {
        defId: 'bot_move_plus_2_perm',
        kind: 'bottom',
        name: 'Bottom Card',
        description: 'Add +2 to your dice roll outside of combat.',
        shopExclusive: false,
        oneTimeUse: false,
        optional: false,
        copies: 1,
        effect: { type: 'move_modifier', delta: 2, optional: false }
    },
    {
        defId: 'bot_move_plus_3_perm',
        kind: 'bottom',
        name: 'Bottom Card',
        description: 'Add +3 to your dice roll outside of combat.',
        shopExclusive: false,
        oneTimeUse: false,
        optional: false,
        copies: 1,
        effect: { type: 'move_modifier', delta: 3, optional: false }
    },
    {
        defId: 'bot_move_plus_2_opt',
        kind: 'bottom',
        name: 'Bottom Card',
        description: 'Add +2 to your dice roll outside of combat (Optional).',
        shopExclusive: false,
        oneTimeUse: false,
        optional: true,
        copies: 1,
        effect: { type: 'move_modifier', delta: 2, optional: true }
    },
    {
        defId: 'bot_move_plus_3_opt',
        kind: 'bottom',
        name: 'Bottom Card',
        description: 'Add +3 to your dice roll outside of combat (Optional).',
        shopExclusive: true,
        oneTimeUse: false,
        optional: true,
        copies: 1,
        effect: { type: 'move_modifier', delta: 3, optional: true }
    },
    {
        defId: 'bot_double_dreams',
        kind: 'bottom',
        name: 'Bottom Card',
        description: 'Double all dreams you collect, but remove 2 from dice rolls outside combat.',
        shopExclusive: false,
        oneTimeUse: false,
        optional: false,
        copies: 1,
        effect: { type: 'double_dreams_move_penalty', penalty: 2 }
    },
    {
        defId: 'bot_half_off',
        kind: 'bottom',
        name: 'Bottom Card',
        description: 'All shops and tokens are 50% off.',
        shopExclusive: false,
        oneTimeUse: false,
        optional: false,
        copies: 1,
        effect: { type: 'discount_percent', percent: 50 }
    },
    {
        defId: 'bot_gray_dream',
        kind: 'bottom',
        name: 'Bottom Card',
        description: 'Landing on gray spaces gives you one dream card.',
        shopExclusive: false,
        oneTimeUse: false,
        optional: false,
        copies: 1,
        effect: { type: 'gray_space_dream', amount: 1 }
    },
    {
        defId: 'bot_move_minus_1_opt',
        kind: 'bottom',
        name: 'Bottom Card',
        description: 'Subtract 1 from your dice roll outside of combat (Optional).',
        shopExclusive: false,
        oneTimeUse: false,
        optional: true,
        copies: 1,
        effect: { type: 'move_modifier', delta: -1, optional: true }
    },
    {
        defId: 'bot_move_minus_2_opt',
        kind: 'bottom',
        name: 'Bottom Card',
        description: 'Subtract 2 from your dice roll outside of combat (Optional).',
        shopExclusive: false,
        oneTimeUse: false,
        optional: true,
        copies: 1,
        effect: { type: 'move_modifier', delta: -2, optional: true }
    },
    {
        defId: 'bot_teleport_base',
        kind: 'bottom',
        name: 'Bottom Card',
        description: 'Teleport to your base (Optional, One-Time Use).',
        shopExclusive: false,
        oneTimeUse: true,
        optional: true,
        copies: 1,
        effect: { type: 'active_teleport_base', oneTime: true }
    },
    {
        defId: 'bot_swap_closest',
        kind: 'bottom',
        name: 'Bottom Card',
        description: 'Swap with the closest player within 6 spaces (One-Time Use).',
        shopExclusive: false,
        oneTimeUse: true,
        optional: true,
        copies: 1,
        effect: { type: 'active_swap_closest', maxDistance: 6, oneTime: true }
    },
    {
        defId: 'bot_force_clash',
        kind: 'bottom',
        name: 'Bottom Card',
        description: 'Forces a player who passes by you to engage in combat (One-Time Use).',
        shopExclusive: true,
        oneTimeUse: true,
        optional: false,
        copies: 1,
        effect: { type: 'force_clash_passby', oneTime: true }
    },
    {
        defId: 'bot_avoid_combat',
        kind: 'bottom',
        name: 'Bottom Card',
        description: 'Avoids combat if another player tries to engage in combat (One-Time Use).',
        shopExclusive: true,
        oneTimeUse: true,
        optional: true,
        copies: 1,
        effect: { type: 'avoid_combat', oneTime: true }
    }
];

export const DREAM_FLAVOR_TEXTS: ReadonlyArray<string> = [
    '10 billion untaxed dollars!',
    'a role as a famous actor!',
    'free food for life!',
    'GTA6 for free!',
    'learned any skill I want easily!',
    'get away with murder!',
    'remove all pain and suffering from this world!',
    'a Lamborghini! With free car insurance!',
    'a library with all the books in the world!',
    'the best luck of all mankind!',
    'explore the vastness of space!',
    'become a famous YouTuber!',
    'have a loving family!',
    'made the best game of all time!',
    'become a famous painter!',
    'all A\'s in all my classes!',
    'taken revenge on those who wronged me!',
    'feel love for the first time!',
    'a hot gamer girlfriend or boyfriend!',
    'become a monarch!',
    'ruled over the world!',
    'leave my mark on history!',
    'erase my mark on history!',
    'changed the past!',
    'see my future!',
    'die peacefully when I get old!',
    'see the sunset one last time!',
    'the courage to do things!',
    'a famous chef!',
    'raise the price of rent for everyone but me!',
    'become a superhero!',
    'affordable gaming!',
    'become a world renowned speed-runner!',
    'a famous athlete!',
    'raise the price of groceries for everyone but me!',
    'them love me back!',
    'seen their face one last time!',
    'own everything in the world!',
    'sleeping for an hour feels like I rested for eight!',
    'become the person I wanted to be!',
    'friends!',
    'never made that one life changing mistake!',
    'become a famous singer!',
    'an extra hour in my day!',
    'a single dollar?',
    'made them proud!',
    'return by death!',
    'fame and wealth!',
    'explore the depths of our ocean!',
    'become fireproof!',
    'be in excellent health!',
    'a really strong liver!',
    'the ability to forget!',
    'speak any language I want fluently!',
    'lived a normal life!',
    'win this game!',
    'have a lovely k-wife!',
    'have a lovely xiaoyu wife!'
];

let uidCounter = 1;

function instantiateDef(def: CardDef): CardInstance {
    return {
        uid: `${def.defId}_${uidCounter++}`,
        defId: def.defId,
        kind: def.kind,
        name: def.name,
        description: def.description,
        shopExclusive: def.shopExclusive,
        oneTimeUse: def.oneTimeUse,
        optional: def.optional,
        effect: def.effect
    };
}

export function shuffleCards<T>(items: Array<T>, rng: () => number = Math.random): Array<T> {
    const arr = [...items];
    for (let i = arr.length - 1; i > 0; i--) {
        const j = Math.floor(rng() * (i + 1));
        [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
}

export function createInitialDecks(rng: () => number = Math.random) {
    const topDeck: Array<CardInstance> = [];
    const topShop: Array<CardInstance> = [];

    for (const def of TOP_CARD_DEFS)
        for (let i = 0; i < def.copies; i++) {
            const card = instantiateDef(def);
            if (def.shopExclusive)
                topShop.push(card);
            else
                topDeck.push(card);
        }


    const bottomDeck: Array<CardInstance> = [];
    const bottomShop: Array<CardInstance> = [];

    for (const def of BOTTOM_CARD_DEFS)
        for (let i = 0; i < def.copies; i++) {
            const card = instantiateDef(def);
            if (def.shopExclusive)
                bottomShop.push(card);
            else
                bottomDeck.push(card);
        }


    const dreamDeck: Array<CardInstance> = DREAM_FLAVOR_TEXTS.map((flavor, idx) => ({
        uid: `dream_${idx}_${uidCounter++}`,
        defId: `dream_${idx}`,
        kind: 'dream',
        name: 'I dream to have...',
        description: flavor,
        shopExclusive: false,
        oneTimeUse: false,
        optional: false,
        effect: { type: 'dream_currency' }
    }));

    return {
        topDeck: shuffleCards(topDeck, rng),
        bottomDeck: shuffleCards(bottomDeck, rng),
        dreamDeck: shuffleCards(dreamDeck, rng),
        topShop,
        bottomShop
    };
}

/**
  * Computes allowed movement distances for a given base dice roll based on
  * the player's equipped bottom card and temporary movement buffs.
  */
export function computeAllowedSteps(
    baseRoll: number,
    bottomCard: CardInstance | null,
    tempMoveBonus: number
): Array<number> {
    const baseWithBuff = Math.max(0, baseRoll + tempMoveBonus);

    if (!bottomCard)
        return [baseWithBuff];


    const eff = bottomCard.effect;
    if (eff.type === 'move_modifier') {
        if (!eff.optional)
            return [Math.max(0, baseWithBuff + eff.delta)];

        const alt = baseWithBuff + eff.delta;
        if (eff.delta < 0) {
            if (alt < 1)
                return [baseWithBuff];

            return Array.from(new Set([baseWithBuff, alt])).sort((a, b) => a - b);
        }
        return Array.from(new Set([baseWithBuff, Math.max(0, alt)])).sort((a, b) => a - b);
    }

    if (eff.type === 'double_dreams_move_penalty')
        return [Math.max(0, baseWithBuff - eff.penalty)];


    return [baseWithBuff];
}

export function getEffectiveCost(baseCost: number, bottomCard: CardInstance | null): number {
    if (bottomCard?.effect.type === 'discount_percent')
        return Math.max(1, Math.floor((baseCost * (100 - bottomCard.effect.percent)) / 100));

    return baseCost;
}
