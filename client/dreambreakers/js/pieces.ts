/** SVG builders for castle pieces, the Sun Token, and multi-piece offsets. */

import { CONFIG, getTowerBySlot } from './config.js';

export function createCastlePieceElement(params: {
    slot: 0 | 1 | 2 | 3;
    playerName: string;
    isCurrentTurn: boolean;
    isHopping?: boolean;
    hasSun?: boolean;
    size?: number;
}): HTMLElement {
    const { slot, playerName, isCurrentTurn, isHopping = false, hasSun = false, size = 74 } = params;
    const tower = getTowerBySlot(slot);
    const wrap = document.createElement('div');
    wrap.className = `castle-piece${isHopping ? ' animate-piece-hop' : ''}`;
    wrap.style.width = `${size}px`;
    wrap.style.height = `${size}px`;
    wrap.title = playerName;

    const turnRing = isCurrentTurn
        ? '<ellipse cx="40" cy="74" rx="30" ry="12" fill="none" stroke="#ffe184" stroke-width="3.5" opacity="0.92" />'
        : '';
    const sunBadge = hasSun
        ? '<g transform="translate(40, -6)"><circle r="10" fill="#ffd65a" stroke="#7d4f08" stroke-width="2" /><circle r="5" fill="#fff7cc" /></g>'
        : '';

    wrap.innerHTML = `<svg viewBox="0 0 80 86" class="castle-piece__svg" aria-label="${escapeAttr(playerName)} castle piece">
        <defs>
            <linearGradient id="rookBody_${slot}" x1="0" y1="0" x2="1" y2="0.8">
                <stop offset="0%" stop-color="${tower.lightColor}" />
                <stop offset="48%" stop-color="${tower.color}" />
                <stop offset="100%" stop-color="${tower.darkColor}" />
            </linearGradient>
            <linearGradient id="rookTop_${slot}" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stop-color="${tower.lightColor}" />
                <stop offset="100%" stop-color="${tower.color}" />
            </linearGradient>
        </defs>
        <ellipse cx="43" cy="74" rx="27" ry="10" fill="rgba(0,0,0,0.46)" />
        <polygon points="18,68 58,58 134,88 124,102 96,108 38,77" fill="rgba(0,0,0,0.44)" />
        ${turnRing}
        <polygon points="14,68 40,78 66,68 62,58 18,58" fill="${tower.darkColor}" stroke="#1a120a" stroke-width="2.2" stroke-linejoin="round" />
        <polygon points="18,58 40,66 62,58 40,51" fill="${tower.lightColor}" stroke="#1a120a" stroke-width="1.6" />
        <polygon points="21,28 40,34 40,65 21,58" fill="${tower.color}" stroke="#1a120a" stroke-width="2" stroke-linejoin="round" />
        <polygon points="40,34 59,28 59,58 40,65" fill="${tower.darkColor}" stroke="#1a120a" stroke-width="2" stroke-linejoin="round" />
        <path d="M27,59 L27,49 Q31,45 34,49 L34,62 Z" fill="#1b130b" opacity="0.82" />
        <rect x="47" y="40" width="4" height="10" rx="1.5" fill="#1b130b" opacity="0.72" />
        <polygon points="15,24 40,32 65,24 61,16 19,16" fill="url(#rookBody_${slot})" stroke="#1a120a" stroke-width="2" stroke-linejoin="round" />
        <polygon points="15,24 40,14 65,24 40,32" fill="url(#rookTop_${slot})" stroke="#1a120a" stroke-width="1.8" stroke-linejoin="round" />
        <rect x="35" y="7" width="10" height="9" rx="1" fill="${tower.color}" stroke="#1a120a" stroke-width="1.8" />
        <rect x="16" y="13" width="10" height="10" rx="1" fill="${tower.lightColor}" stroke="#1a120a" stroke-width="1.8" />
        <rect x="54" y="13" width="10" height="10" rx="1" fill="${tower.darkColor}" stroke="#1a120a" stroke-width="1.8" />
        <rect x="35" y="21" width="10" height="11" rx="1" fill="url(#rookBody_${slot})" stroke="#1a120a" stroke-width="1.8" />
        ${sunBadge}
    </svg>`;
    return wrap;
}

export function createSunTokenElement(size: number = CONFIG.UI.SUN_TOKEN_SIZE_PX, showCastShadow = false): HTMLElement {
    const wrap = document.createElement('div');
    wrap.className = 'sun-token';
    wrap.style.width = `${size}px`;
    wrap.style.height = `${size}px`;
    wrap.setAttribute('aria-label', 'Sun Token');

    let rays = '';
    for (let i = 0; i < 12; i++)
        rays += `<polygon points="60,4 69,28 51,28" fill="url(#sunRayGrad)" stroke="#6b3d04" stroke-width="2" stroke-linejoin="round" transform="rotate(${i * 30} 60 60)" />`;

    wrap.innerHTML = `<svg viewBox="0 0 120 120" class="sun-token__svg">
        <defs>
            <radialGradient id="sunFaceGrad" cx="35%" cy="30%" r="70%">
                <stop offset="0%" stop-color="#fffce0" />
                <stop offset="32%" stop-color="#ffdc62" />
                <stop offset="72%" stop-color="#d9941a" />
                <stop offset="100%" stop-color="#8a5207" />
            </radialGradient>
            <linearGradient id="sunRayGrad" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stop-color="#fff3a8" />
                <stop offset="50%" stop-color="#e8a524" />
                <stop offset="100%" stop-color="#8c5008" />
            </linearGradient>
            <linearGradient id="sunSpec" x1="0" y1="0" x2="0.8" y2="1">
                <stop offset="0%" stop-color="rgba(255,255,255,0.85)" />
                <stop offset="45%" stop-color="rgba(255,255,255,0.12)" />
                <stop offset="100%" stop-color="rgba(255,255,255,0)" />
            </linearGradient>
        </defs>
${showCastShadow ? '<circle cx="64" cy="64" r="42" fill="rgba(0,0,0,0.42)" /><ellipse cx="98" cy="82" rx="68" ry="40" transform="rotate(20 98 82)" fill="rgba(0,0,0,0.38)" />' : ''}
        <g class="animate-sun-spin" style="transform-origin: 60px 60px;">${rays}</g>
        <circle cx="60" cy="60" r="35" fill="#7c4706" stroke="#422302" stroke-width="2.5" />
        <circle cx="60" cy="60" r="31" fill="url(#sunFaceGrad)" stroke="#ffeb99" stroke-width="2" />
        <circle cx="60" cy="60" r="22" fill="none" stroke="#995b0a" stroke-width="2" opacity="0.65" />
        <path d="M60 40 L65 54 L79 60 L65 66 L60 80 L55 66 L41 60 L55 54 Z" fill="#fff5bf" stroke="#9e5d09" stroke-width="1.6" stroke-linejoin="round" />
        <ellipse cx="50" cy="47" rx="16" ry="9" fill="url(#sunSpec)" transform="rotate(-28 50 47)" />
    </svg>`;
    return wrap;
}

export function getMultiPieceOffset(indexInSpot: number, countInSpot: number): { dx: number; dy: number } {
    if (countInSpot <= 1) return { dx: 0, dy: 0 };
    if (countInSpot === 2)
        return indexInSpot === 0 ? { dx: -26, dy: -6 } : { dx: 26, dy: 8 };
    if (countInSpot === 3) {
        const offsets = [
            { dx: 0, dy: -26 },
            { dx: -28, dy: 16 },
            { dx: 28, dy: 16 }
        ];
        return offsets[indexInSpot] ?? { dx: 0, dy: 0 };
    }
    const offsets = [
        { dx: -26, dy: -22 },
        { dx: 26, dy: -22 },
        { dx: -26, dy: 22 },
        { dx: 26, dy: 22 }
    ];
    return offsets[indexInSpot] ?? { dx: 0, dy: 0 };
}

function escapeAttr(value: string): string {
    return value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
