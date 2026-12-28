/** Unique cartoon shape characters rendered identically in SVG and Canvas. */
import type { CharacterId, CharacterMood } from './types.js';

export interface CharacterSpec {
    id: CharacterId;
    name: string;
    color: string;
    shade: string;
    highlight: string;
    cheek: string;
    eyeY: number;
    eyeGap: number;
    mouthY: number;
    faceScale?: number;
    bodySvg: string;
}

const INK = '#18102b';

export const CHARACTERS: Record<CharacterId, CharacterSpec> = {
    blob: {
        id: 'blob',
        name: 'Blob',
        color: '#ff5d8f',
        shade: '#d9386b',
        highlight: '#ff9ebb',
        cheek: '#ff9ebb',
        eyeY: 48,
        eyeGap: 14,
        mouthY: 64,
        bodySvg: '<circle cx="50" cy="52" r="36" />'
    },
    bot: {
        id: 'bot',
        name: 'Cube',
        color: '#00d4aa',
        shade: '#00a383',
        highlight: '#7ff3db',
        cheek: '#ff9ebb',
        eyeY: 49,
        eyeGap: 15,
        mouthY: 66,
        bodySvg: '<rect x="16" y="18" width="68" height="68" rx="16" />'
    },
    imp: {
        id: 'imp',
        name: 'Tri',
        color: '#ffd166',
        shade: '#e0a928',
        highlight: '#ffebaa',
        cheek: '#ff7b8a',
        eyeY: 55,
        eyeGap: 12,
        mouthY: 71,
        bodySvg: '<path d="M50 13 L89 79 Q92 86 84 86 L16 86 Q8 86 11 79 Z" stroke-linejoin="round" />'
    },
    star: {
        id: 'star',
        name: 'Star',
        color: '#ff9f1c',
        shade: '#d97a00',
        highlight: '#ffd08a',
        cheek: '#ff5d8f',
        eyeY: 48,
        eyeGap: 10,
        mouthY: 60,
        faceScale: 0.8,
        bodySvg: '<path d="M50.0 5.5 L66.2 28.8 L93.3 36.9 L76.2 59.5 L76.7 87.8 L50.0 78.5 L23.3 87.8 L23.8 59.5 L6.7 36.9 L33.8 28.8 Z" stroke-linejoin="round" />'
    },
    hex: {
        id: 'hex',
        name: 'Hex',
        color: '#7c5cff',
        shade: '#5638d4',
        highlight: '#b4a3ff',
        cheek: '#ff8fb1',
        eyeY: 49,
        eyeGap: 14,
        mouthY: 65,
        bodySvg: '<path d="M50 12 L84 31 L84 69 L50 88 L16 69 L16 31 Z" stroke-linejoin="round" />'
    },
    diamond: {
        id: 'diamond',
        name: 'Gem',
        color: '#2ec4ff',
        shade: '#0f92c9',
        highlight: '#96e2ff',
        cheek: '#ff94b8',
        eyeY: 50,
        eyeGap: 12,
        mouthY: 65,
        bodySvg: '<path d="M50 10 L87 50 L50 90 L13 50 Z" stroke-linejoin="round" />'
    },
    cloud: {
        id: 'cloud',
        name: 'Puff',
        color: '#f4f0ff',
        shade: '#c7b8f0',
        highlight: '#ffffff',
        cheek: '#ff8fa3',
        eyeY: 54,
        eyeGap: 14,
        mouthY: 68,
        bodySvg: '<path d="M26 76 C12 76 10 56 24 52 C20 35 38 22 54 31 C64 20 84 30 80 48 C92 53 90 76 74 76 Z" stroke-linejoin="round" />'
    },
    heart: {
        id: 'heart',
        name: 'Heart',
        color: '#ff4d6d',
        shade: '#cf2447',
        highlight: '#ff9bb0',
        cheek: '#ffd166',
        eyeY: 46,
        eyeGap: 13,
        mouthY: 61,
        bodySvg: '<path d="M50 86 C18 66 10 44 17 28 C25 13 44 16 50 30 C56 16 75 13 83 28 C90 44 82 66 50 86 Z" stroke-linejoin="round" />'
    },
    moon: {
        id: 'moon',
        name: 'Moon',
        color: '#a8e05f',
        shade: '#7cb534',
        highlight: '#d6f5a3',
        cheek: '#ff8fa3',
        eyeY: 48,
        eyeGap: 12,
        mouthY: 64,
        bodySvg: '<path d="M62 14 C33 14 14 34 14 54 C14 74 34 88 58 86 C76 85 88 72 86 64 C70 72 50 64 48 44 C46 28 56 19 62 14 Z" stroke-linejoin="round" />'
    },
    dino: {
        id: 'dino',
        name: 'Pill',
        color: '#ff784f',
        shade: '#d44d26',
        highlight: '#ffb196',
        cheek: '#ffe082',
        eyeY: 44,
        eyeGap: 13,
        mouthY: 60,
        bodySvg: '<rect x="24" y="13" width="52" height="74" rx="26" />'
    },
    clover: {
        id: 'clover',
        name: 'Leaf',
        color: '#2dd4bf',
        shade: '#149e8d',
        highlight: '#99f6e4',
        cheek: '#ff8fa3',
        eyeY: 50,
        eyeGap: 13,
        mouthY: 65,
        bodySvg: '<circle cx="34" cy="34" r="20" /><circle cx="66" cy="34" r="20" /><circle cx="34" cy="66" r="20" /><circle cx="66" cy="66" r="20" /><circle cx="50" cy="50" r="20" />'
    },
    octo: {
        id: 'octo',
        name: 'Bean',
        color: '#ff66c4',
        shade: '#cc3592',
        highlight: '#ffb3e2',
        cheek: '#ffe066',
        eyeY: 45,
        eyeGap: 13,
        mouthY: 61,
        bodySvg: '<path d="M22 68 Q16 20 50 18 Q84 20 78 68 Q82 86 68 82 Q60 76 58 84 Q50 88 42 84 Q40 76 32 82 Q18 86 22 68 Z" stroke-linejoin="round" />'
    }
};

export function createCharacterSvg(id: CharacterId, mood: CharacterMood = 'idle', className = ''): string {
    const spec = CHARACTERS[id] ?? CHARACTERS.blob;
    const lx = 50 - spec.eyeGap;
    const rx = 50 + spec.eyeGap;
    const ey = spec.eyeY;
    const my = spec.mouthY;

    let face = '';
    if (mood === 'happy' || mood === 'winner') {
        face = `
            <path d="M${lx - 6} ${ey + 1} Q${lx} ${ey - 8} ${lx + 6} ${ey + 1}" fill="none" stroke="${INK}" stroke-width="4.5" stroke-linecap="round"/>
            <path d="M${rx - 6} ${ey + 1} Q${rx} ${ey - 8} ${rx + 6} ${ey + 1}" fill="none" stroke="${INK}" stroke-width="4.5" stroke-linecap="round"/>
            <path d="M${50 - 11} ${my - 3} Q50 ${my + 13} ${50 + 11} ${my - 3} Z" fill="${INK}" stroke="${INK}" stroke-width="2" stroke-linejoin="round"/>
            <ellipse cx="50" cy="${my + 4}" rx="5" ry="2.8" fill="#ff5d8f"/>
        `;
    } else if (mood === 'sad') {
        face = `
            <path d="M${lx - 6} ${ey - 7} L${lx + 4} ${ey - 10}" stroke="${INK}" stroke-width="3.5" stroke-linecap="round"/>
            <path d="M${rx + 6} ${ey - 7} L${rx - 4} ${ey - 10}" stroke="${INK}" stroke-width="3.5" stroke-linecap="round"/>
            <circle cx="${lx}" cy="${ey}" r="4.8" fill="${INK}"/>
            <circle cx="${rx}" cy="${ey}" r="4.8" fill="${INK}"/>
            <path d="M${50 - 10} ${my + 6} Q50 ${my - 6} ${50 + 10} ${my + 6}" fill="none" stroke="${INK}" stroke-width="4.2" stroke-linecap="round"/>
            <path d="M${rx + 7} ${ey + 4} Q${rx + 12} ${ey + 11} ${rx + 7} ${ey + 15} Q${rx + 2} ${ey + 11} ${rx + 7} ${ey + 4} Z" fill="#5ce1ff" stroke="${INK}" stroke-width="1.6"/>
        `;
    } else if (mood === 'thinking') {
        face = `
            <path d="M${lx - 6} ${ey - 10} Q${lx} ${ey - 13} ${lx + 6} ${ey - 8}" fill="none" stroke="${INK}" stroke-width="3.5" stroke-linecap="round"/>
            <circle cx="${lx + 1.5}" cy="${ey - 2}" r="4.8" fill="${INK}"/>
            <circle cx="${rx + 1.5}" cy="${ey - 2}" r="4.8" fill="${INK}"/>
            <circle cx="${lx + 3}" cy="${ey - 3.6}" r="1.8" fill="#fff"/>
            <circle cx="${rx + 3}" cy="${ey - 3.6}" r="1.8" fill="#fff"/>
            <path d="M${50 - 7} ${my + 1} Q50 ${my - 3} ${50 + 7} ${my + 2}" fill="none" stroke="${INK}" stroke-width="4" stroke-linecap="round"/>
        `;
    } else if (mood === 'objection') {
        face = `
            <path d="M${lx - 7} ${ey - 11} L${lx + 6} ${ey - 4}" stroke="${INK}" stroke-width="4.2" stroke-linecap="round"/>
            <path d="M${rx + 7} ${ey - 11} L${rx - 6} ${ey - 4}" stroke="${INK}" stroke-width="4.2" stroke-linecap="round"/>
            <circle cx="${lx}" cy="${ey + 1}" r="5.2" fill="#fff" stroke="${INK}" stroke-width="2.5"/>
            <circle cx="${rx}" cy="${ey + 1}" r="5.2" fill="#fff" stroke="${INK}" stroke-width="2.5"/>
            <circle cx="${lx}" cy="${ey + 1}" r="2.2" fill="${INK}"/>
            <circle cx="${rx}" cy="${ey + 1}" r="2.2" fill="${INK}"/>
            <ellipse cx="50" cy="${my + 2}" rx="9" ry="7" fill="#ff3b5c" stroke="${INK}" stroke-width="3"/>
        `;
    } else {
        face = `
            <g class="char-eyes">
                <circle cx="${lx}" cy="${ey}" r="5.4" fill="${INK}"/>
                <circle cx="${rx}" cy="${ey}" r="5.4" fill="${INK}"/>
                <circle cx="${lx + 1.8}" cy="${ey - 2}" r="2" fill="#fff"/>
                <circle cx="${rx + 1.8}" cy="${ey - 2}" r="2" fill="#fff"/>
            </g>
            <path d="M${50 - 8} ${my - 1} Q50 ${my + 8} ${50 + 8} ${my - 1}" fill="none" stroke="${INK}" stroke-width="4" stroke-linecap="round"/>
        `;
    }

    const crown = mood === 'winner'
        ? `<path class="char-crown" d="M33 22 L30 5 L42 14 L50 2 L58 14 L70 5 L67 22 Z" fill="#ffd166" stroke="${INK}" stroke-width="3" stroke-linejoin="round"/>`
        : '';

    const outlineStroke = id === 'clover'
        ? `<g fill="${spec.color}" stroke="${INK}" stroke-width="9" stroke-linejoin="round">${spec.bodySvg}</g><g fill="${spec.color}">${spec.bodySvg}</g>`
        : `<g fill="${spec.color}" stroke="${INK}" stroke-width="4.5">${spec.bodySvg}</g>`;

    const cheeks = `
        <ellipse cx="${lx - 5}" cy="${ey + 10}" rx="5" ry="2.8" fill="${spec.cheek}" opacity="0.7"/>
        <ellipse cx="${rx + 5}" cy="${ey + 10}" rx="5" ry="2.8" fill="${spec.cheek}" opacity="0.7"/>
    `;

    const faceTransform = spec.faceScale
        ? ` transform="translate(50 53) scale(${spec.faceScale}) translate(-50 -53)"`
        : '';

    return `<svg class="char-svg mood-${mood} ${className}" viewBox="0 0 100 100" aria-hidden="true">
        ${outlineStroke}
        <ellipse cx="38" cy="30" rx="8" ry="4" fill="${spec.highlight}" opacity="0.65" transform="rotate(-22 38 30)"/>
        <g${faceTransform}>${cheeks}${face}</g>
        ${crown}
    </svg>`;
}

export function roundedRectPath(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
    const rad = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rad, y);
    ctx.arcTo(x + w, y, x + w, y + h, rad);
    ctx.arcTo(x + w, y + h, x, y + h, rad);
    ctx.arcTo(x, y + h, x, y, rad);
    ctx.arcTo(x, y, x + w, y, rad);
    ctx.closePath();
}

export function drawCharacterOnCanvas(
    ctx: CanvasRenderingContext2D,
    id: CharacterId,
    cx: number,
    cy: number,
    radius: number,
    mood: CharacterMood
): void {
    const spec = CHARACTERS[id] ?? CHARACTERS.blob;
    const s = radius / 36;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(s, s);
    ctx.translate(-50, -52);

    ctx.fillStyle = spec.color;
    ctx.strokeStyle = INK;
    ctx.lineWidth = 5;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';

    const drawShape = (): void => {
        ctx.beginPath();
        switch (spec.id) {
            case 'blob':
                ctx.arc(50, 52, 36, 0, Math.PI * 2);
                break;
            case 'bot':
                roundedRectPath(ctx, 16, 18, 68, 68, 16);
                break;
            case 'imp':
                ctx.moveTo(50, 14);
                ctx.lineTo(88, 84);
                ctx.lineTo(12, 84);
                ctx.closePath();
                break;
            case 'star': {
                for (let i = 0; i < 10; i++) {
                    const angle = -Math.PI / 2 + (i * Math.PI) / 5;
                    const r = i % 2 === 0 ? 45.5 : 27.5;
                    const px = 50 + Math.cos(angle) * r;
                    const py = 51 + Math.sin(angle) * r;
                    if (i === 0) ctx.moveTo(px, py);
                    else ctx.lineTo(px, py);
                }
                ctx.closePath();
                break;
            }
            case 'hex':
                ctx.moveTo(50, 12);
                ctx.lineTo(84, 31);
                ctx.lineTo(84, 69);
                ctx.lineTo(50, 88);
                ctx.lineTo(16, 69);
                ctx.lineTo(16, 31);
                ctx.closePath();
                break;
            case 'diamond':
                ctx.moveTo(50, 10);
                ctx.lineTo(87, 50);
                ctx.lineTo(50, 90);
                ctx.lineTo(13, 50);
                ctx.closePath();
                break;
            case 'cloud':
                ctx.arc(32, 60, 18, 0, Math.PI * 2);
                ctx.arc(50, 46, 22, 0, Math.PI * 2);
                ctx.arc(68, 60, 18, 0, Math.PI * 2);
                break;
            case 'heart':
                ctx.moveTo(50, 86);
                ctx.bezierCurveTo(18, 66, 10, 44, 17, 28);
                ctx.bezierCurveTo(25, 13, 44, 16, 50, 30);
                ctx.bezierCurveTo(56, 16, 75, 13, 83, 28);
                ctx.bezierCurveTo(90, 44, 82, 66, 50, 86);
                ctx.closePath();
                break;
            case 'moon':
                ctx.arc(50, 52, 34, 0.3, Math.PI * 1.75);
                ctx.quadraticCurveTo(44, 52, 76, 22);
                ctx.closePath();
                break;
            case 'dino':
                roundedRectPath(ctx, 24, 13, 52, 74, 26);
                break;
            case 'clover':
                ctx.arc(35, 35, 19, 0, Math.PI * 2);
                ctx.arc(65, 35, 19, 0, Math.PI * 2);
                ctx.arc(35, 65, 19, 0, Math.PI * 2);
                ctx.arc(65, 65, 19, 0, Math.PI * 2);
                break;
            case 'octo':
                roundedRectPath(ctx, 20, 18, 60, 64, 28);
                break;
        }
    };

    if (spec.id === 'clover' || spec.id === 'cloud') {
        const circles = spec.id === 'clover'
            ? [[35, 35, 19], [65, 35, 19], [35, 65, 19], [65, 65, 19], [50, 50, 19]]
            : [[30, 60, 17], [50, 45, 21], [70, 60, 17], [50, 64, 18]];
        ctx.fillStyle = INK;
        for (const [x, y, r] of circles) {
            ctx.beginPath();
            ctx.arc(x, y, r + 4.5, 0, Math.PI * 2);
            ctx.fill();
        }
        ctx.fillStyle = spec.color;
        for (const [x, y, r] of circles) {
            ctx.beginPath();
            ctx.arc(x, y, r, 0, Math.PI * 2);
            ctx.fill();
        }
    } else {
        drawShape();
        ctx.fill();
        ctx.stroke();
    }

    const lx = 50 - spec.eyeGap;
    const rx = 50 + spec.eyeGap;
    const ey = spec.eyeY;
    const my = spec.mouthY;

    if (spec.faceScale) {
        ctx.save();
        ctx.translate(50, 53);
        ctx.scale(spec.faceScale, spec.faceScale);
        ctx.translate(-50, -53);
    }

    ctx.fillStyle = spec.cheek;
    ctx.globalAlpha = 0.65;
    ctx.beginPath();
    ctx.ellipse(lx - 5, ey + 10, 5, 2.8, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(rx + 5, ey + 10, 5, 2.8, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;

    ctx.strokeStyle = INK;
    ctx.fillStyle = INK;
    if (mood === 'happy' || mood === 'winner') {
        ctx.lineWidth = 4.5;
        ctx.beginPath();
        ctx.moveTo(lx - 6, ey + 1);
        ctx.quadraticCurveTo(lx, ey - 8, lx + 6, ey + 1);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(rx - 6, ey + 1);
        ctx.quadraticCurveTo(rx, ey - 8, rx + 6, ey + 1);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(39, my - 3);
        ctx.quadraticCurveTo(50, my + 13, 61, my - 3);
        ctx.closePath();
        ctx.fill();
    } else if (mood === 'sad') {
        ctx.beginPath();
        ctx.arc(lx, ey, 4.8, 0, Math.PI * 2);
        ctx.arc(rx, ey, 4.8, 0, Math.PI * 2);
        ctx.fill();
        ctx.lineWidth = 4.2;
        ctx.beginPath();
        ctx.moveTo(40, my + 6);
        ctx.quadraticCurveTo(50, my - 6, 60, my + 6);
        ctx.stroke();
        ctx.fillStyle = '#5ce1ff';
        ctx.beginPath();
        ctx.arc(rx + 7, ey + 11, 4, 0, Math.PI * 2);
        ctx.fill();
    } else {
        ctx.beginPath();
        ctx.arc(lx, ey, 5.2, 0, Math.PI * 2);
        ctx.arc(rx, ey, 5.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#fff';
        ctx.beginPath();
        ctx.arc(lx + 1.8, ey - 2, 1.9, 0, Math.PI * 2);
        ctx.arc(rx + 1.8, ey - 2, 1.9, 0, Math.PI * 2);
        ctx.fill();
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(42, my - 1);
        ctx.quadraticCurveTo(50, my + 8, 58, my - 1);
        ctx.stroke();
    }

    if (spec.faceScale) {
        ctx.restore();
    }

    if (mood === 'winner') {
        ctx.fillStyle = '#ffd166';
        ctx.strokeStyle = INK;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(33, 22);
        ctx.lineTo(30, 5);
        ctx.lineTo(42, 14);
        ctx.lineTo(50, 2);
        ctx.lineTo(58, 14);
        ctx.lineTo(70, 5);
        ctx.lineTo(67, 22);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
    }

    ctx.restore();
}
