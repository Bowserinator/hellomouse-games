/** DOM card rendering, hover previews, and flight animations. */

import { CardInstance, CardKind } from './cards.js';
import { CONFIG } from './config.js';
import { createSunTokenElement } from './pieces.js';

export function createCardElement(params: {
    card: CardInstance;
    heightPx?: number;
    disabled?: boolean;
    onClick?: () => void;
    onHover?: (card: CardInstance | null, anchorEl?: HTMLElement) => void;
}): HTMLElement {
    const {
        card,
        heightPx = CONFIG.UI.CARD_HEIGHT_PX,
        disabled = false,
        onClick,
        onHover
    } = params;

    const widthPx = Math.round(heightPx * CONFIG.UI.CARD_ASPECT_RATIO);
    const isTop = card.kind === 'top';
    const isDream = card.kind === 'dream';

    const bodyFontPx = Math.max(3.8, Number((heightPx * 0.052 * 0.7).toFixed(2)));
    const dreamHeaderPx = Math.max(4.2, Number((heightPx * 0.056 * 0.7).toFixed(2)));

    const el = document.createElement(onClick ? 'button' : 'div');
    if (el instanceof HTMLButtonElement) {
        el.type = 'button';
        el.disabled = disabled;
    }

    el.className = `card card--${card.kind}${disabled ? ' is-disabled' : ''}${onClick && !disabled ? ' is-clickable' : ''}`;
    el.style.width = `${widthPx}px`;
    el.style.height = `${heightPx}px`;

    if (onClick && !disabled)
        el.addEventListener('click', onClick);
    if (onHover) {
        el.addEventListener('mouseenter', () => onHover(card, el));
        el.addEventListener('mouseleave', () => onHover(null, el));
    }

    const art = document.createElement('img');
    art.className = 'card__art';
    art.src = isDream
        ? CONFIG.ASSETS.DREAM_CARD_BG
        : isTop
            ? CONFIG.ASSETS.TOP_CARD_ART
            : CONFIG.ASSETS.BOTTOM_CARD_ART;
    art.alt = card.name;
    art.draggable = false;
    el.appendChild(art);

    if (isDream) {
        const wrap = document.createElement('div');
        wrap.className = 'card__dream-wrap';

        const box = document.createElement('div');
        box.className = 'card__dream-box';

        const head = document.createElement('div');
        head.className = 'card__dream-head';
        head.style.fontSize = `${dreamHeaderPx}px`;
        head.textContent = 'I dream to have...';

        const desc = document.createElement('div');
        desc.className = 'card__dream-desc';
        desc.style.fontSize = `${bodyFontPx}px`;
        desc.textContent = card.description;

        box.appendChild(head);
        box.appendChild(desc);
        wrap.appendChild(box);
        el.appendChild(wrap);
    } else {
        const box = document.createElement('div');
        box.className = `card__text-box card__text-box--${card.kind}`;

        const head = document.createElement('div');
        head.className = `card__ability-head card__ability-head--${card.kind}`;
        head.style.fontSize = `${dreamHeaderPx}px`;
        head.textContent = isTop ? 'Top card' : 'Bottom card';

        const desc = document.createElement('p');
        desc.className = 'card__desc';
        desc.style.fontSize = `${bodyFontPx}px`;
        desc.textContent = card.description;

        box.appendChild(head);
        box.appendChild(desc);
        el.appendChild(box);
    }

    return el;
}

export function stackDreamCards(container: HTMLElement, cardWidth: number, gapPx = 0): void {
    const children = Array.from(container.children) as Array<HTMLElement>;
    if (children.length <= 5) return;
    const offset = Math.round(cardWidth * 0.6) + gapPx;
    for (let i = 1; i < children.length; i++)
        children[i].style.marginLeft = `${-offset}px`;
}

export function createCardBackElement(kind: CardKind, heightPx: number = CONFIG.UI.CARD_HEIGHT_PX): HTMLElement {
    const widthPx = Math.round(heightPx * CONFIG.UI.CARD_ASPECT_RATIO);
    const wrap = document.createElement('div');
    wrap.className = `card-back card-back--${kind}`;
    wrap.style.width = `${widthPx}px`;
    wrap.style.height = `${heightPx}px`;

    const img = document.createElement('img');
    img.src = kind === 'top'
        ? CONFIG.ASSETS.TOP_CARD_BACK
        : kind === 'bottom'
            ? CONFIG.ASSETS.BOTTOM_CARD_BACK
            : CONFIG.ASSETS.DREAM_CARD_BACK;
    img.alt = `${kind} card back`;
    img.draggable = false;
    wrap.appendChild(img);
    return wrap;
}

export function createFannedDreamBacks(count: number): HTMLElement {
    const shown = Math.max(1, Math.min(3, count));
    const rotations = shown === 1 ? [0] : shown === 2 ? [-9, 9] : [-14, 0, 14];
    const offsets = shown === 1 ? [0] : shown === 2 ? [-12, 12] : [-20, 0, 20];

    const wrap = document.createElement('div');
    wrap.className = 'fanned-dreams';
    rotations.forEach((rot, idx) => {
        const item = document.createElement('div');
        item.className = 'fanned-dreams__item';
        item.style.transform = `translateX(${offsets[idx]}px) rotate(${rot}deg)`;
        item.appendChild(createCardBackElement('dream', 96));
        wrap.appendChild(item);
    });
    return wrap;
}

export function spawnCardFlight(
    layer: HTMLElement,
    kind: CardKind | 'sun',
    from: string,
    to: string,
    localPlayerId: string
): void {
    const item = document.createElement('div');
    item.className = 'flight-item animate-card-flight';

    const dx = from.startsWith('deck_') ? -260 : from === 'center_sun' ? 0 : 180;
    const dy = to === localPlayerId ? -200 : 180;
    item.style.setProperty('--fly-dx', `${dx}px`);
    item.style.setProperty('--fly-dy', `${dy}px`);

    if (kind === 'sun') item.appendChild(createSunTokenElement(82));
    else item.appendChild(createCardBackElement(kind, 118));

    layer.appendChild(item);
    setTimeout(() => item.remove(), CONFIG.UI.CARD_FLIGHT_MS + 60);
}
