/** Reusable pannable node-graph tech tree renderer and draggable/resizable floating Tech Tree window. */

import { LOYALTY_DOCTRINES, TECH_TREE, type TechCategory } from './config.js';
import { getTechIconDataUrl } from './sprites.js';
import type { GameAction, PlayerViewState } from './types.js';

const STORAGE_KEY = 'dark_forest_tech_win_v1';

const CATEGORY_ORDER: ReadonlyArray<{ id: TechCategory; label: string }> = [
    { id: 'propulsion', label: 'PROPULSION' },
    { id: 'weapons', label: 'WEAPONS' },
    { id: 'production', label: 'PRODUCTION' },
    { id: 'intelligence', label: 'INTELLIGENCE' },
    { id: 'communication', label: 'COMMUNICATION' }
];

const NODE_W = 212;
const NODE_H = 98;
const COL_GAP = 64;
const ROW_GAP = 16;
const PAD_LEFT = 24;
const BAND_HEADER_H = 26;
const BAND_GAP = 32;

interface PlacedNode {
    id: string;
    x: number;
    y: number;
    w: number;
    h: number;
    prereqs: ReadonlyArray<string>;
}

interface GraphLayout {
    width: number;
    height: number;
    nodes: Map<string, PlacedNode>;
    dividers: Array<{ y: number; label: string; isFirst: boolean }>;
    loyaltyStartY: number;
}

function computeLayout(includeLoyalty: boolean): GraphLayout {
    const nodes = new Map<string, PlacedNode>();
    const dividers: Array<{ y: number; label: string; isFirst: boolean }> = [];
    let curY = 18;
    let maxRight = 800;

    CATEGORY_ORDER.forEach((cat, catIdx) => {
        dividers.push({ y: curY, label: cat.label, isFirst: catIdx === 0 });
        curY += BAND_HEADER_H;

        const items = TECH_TREE.filter(t => t.category === cat.id);
        const byTier = new Map<number, typeof items>();
        for (const t of items) {
            const list = byTier.get(t.tier) ?? [];
            list.push(t);
            byTier.set(t.tier, list);
        }

        const tiers = [...byTier.keys()].sort((a, b) => a - b);
        let maxRows = 1;
        for (const tier of tiers) {
            maxRows = Math.max(maxRows, (byTier.get(tier) ?? []).length);
        }

        const bandHeight = maxRows * NODE_H + (maxRows - 1) * ROW_GAP;

        for (const tier of tiers) {
            const colItems = byTier.get(tier) ?? [];
            const colH = colItems.length * NODE_H + (colItems.length - 1) * ROW_GAP;
            const startY = curY + Math.round((bandHeight - colH) / 2);
            const x = PAD_LEFT + (tier - 1) * (NODE_W + COL_GAP);

            colItems.forEach((tech, rIdx) => {
                const y = startY + rIdx * (NODE_H + ROW_GAP);
                nodes.set(tech.id, { id: tech.id, x, y, w: NODE_W, h: NODE_H, prereqs: tech.prereqs });
                maxRight = Math.max(maxRight, x + NODE_W + 48);
            });
        }

        curY += bandHeight + BAND_GAP;
    });

    const loyaltyStartY = curY;
    if (includeLoyalty) {
        dividers.push({ y: curY, label: 'LOYALTY DOCTRINES (CHOOSE ONE)', isFirst: false });
        curY += BAND_HEADER_H;
        LOYALTY_DOCTRINES.forEach((doc, idx) => {
            const x = PAD_LEFT + idx * (NODE_W + 24);
            nodes.set(`loyalty:${doc.id}`, { id: `loyalty:${doc.id}`, x, y: curY, w: NODE_W, h: NODE_H + 6, prereqs: [] });
            maxRight = Math.max(maxRight, x + NODE_W + 48);
        });
        curY += NODE_H + 36;
    }

    return { width: maxRight, height: curY + 24, nodes, dividers, loyaltyStartY };
}

export interface TechGraphOptions {
    mode: 'research' | 'pick';
    selectedTechId?: string;
    initialPan?: { x: number; y: number };
    onPanChange?: (pan: { x: number; y: number }) => void;
    onSendAction?: (action: GameAction) => void;
    onPickTech?: (techId: string) => void;
}

export interface TechGraphController {
    update: (view: PlayerViewState, force?: boolean) => void;
    resetPan: () => void;
    getPan: () => { x: number; y: number };
    destroy: () => void;
}

export function mountTechTreeGraph(viewport: HTMLElement, options: TechGraphOptions): TechGraphController {
    const includeLoyalty = options.mode === 'research';
    const layout = computeLayout(includeLoyalty);

    const canvasEl = document.createElement('div');
    canvasEl.className = 'tech-graph-canvas';
    canvasEl.style.width = `${layout.width}px`;
    canvasEl.style.height = `${layout.height}px`;
    viewport.replaceChildren(canvasEl);

    let panX = options.initialPan?.x ?? 0;
    let panY = options.initialPan?.y ?? 0;
    let dragging = false;
    let dragStartX = 0;
    let dragStartY = 0;
    let panStartX = 0;
    let panStartY = 0;
    let lastSig = '';

    const applyTransform = (): void => {
        const vw = viewport.clientWidth || 640;
        const vh = viewport.clientHeight || 420;
        const minX = Math.min(0, vw - layout.width);
        const minY = Math.min(0, vh - layout.height);
        panX = Math.max(minX, Math.min(24, panX));
        panY = Math.max(minY, Math.min(24, panY));
        canvasEl.style.transform = `translate3d(${Math.round(panX)}px, ${Math.round(panY)}px, 0)`;
    };

    const onPointerDown = (ev: PointerEvent): void => {
        if (ev.button !== 0 && ev.button !== 1) return;
        const target = ev.target as HTMLElement | null;
        if (target?.closest('button')) return;
        dragging = true;
        dragStartX = ev.clientX;
        dragStartY = ev.clientY;
        panStartX = panX;
        panStartY = panY;
        viewport.classList.add('is-panning');
        viewport.setPointerCapture(ev.pointerId);
    };

    const onPointerMove = (ev: PointerEvent): void => {
        if (!dragging) return;
        panX = panStartX + (ev.clientX - dragStartX);
        panY = panStartY + (ev.clientY - dragStartY);
        applyTransform();
    };

    const onPointerUp = (ev: PointerEvent): void => {
        if (!dragging) return;
        dragging = false;
        viewport.classList.remove('is-panning');
        if (viewport.hasPointerCapture(ev.pointerId)) viewport.releasePointerCapture(ev.pointerId);
        options.onPanChange?.({ x: panX, y: panY });
    };

    const onWheel = (ev: WheelEvent): void => {
        ev.preventDefault();
        if (ev.shiftKey) {
            panX -= ev.deltaY;
        } else {
            panX -= ev.deltaX;
            panY -= ev.deltaY;
        }
        applyTransform();
        options.onPanChange?.({ x: panX, y: panY });
    };

    viewport.addEventListener('pointerdown', onPointerDown);
    viewport.addEventListener('pointermove', onPointerMove);
    viewport.addEventListener('pointerup', onPointerUp);
    viewport.addEventListener('pointercancel', onPointerUp);
    viewport.addEventListener('wheel', onWheel, { passive: false });

    const render = (view: PlayerViewState, force = false): void => {
        const me = view.me;
        if (!me) return;

        const sig = [
            options.mode,
            options.selectedTechId ?? '',
            view.phase,
            me.ap,
            me.loyalty,
            me.completedTechs.join(','),
            JSON.stringify(me.techProgress),
            JSON.stringify(me.discountedTechs),
            JSON.stringify(me.loyaltyProgress)
        ].join('|');
        if (!force && sig === lastSig) return;
        lastSig = sig;

        canvasEl.replaceChildren();

        // SVG orthogonal connector layer
        const svgNS = 'http://www.w3.org/2000/svg';
        const svg = document.createElementNS(svgNS, 'svg');
        svg.setAttribute('class', 'tech-graph-links');
        svg.setAttribute('width', String(layout.width));
        svg.setAttribute('height', String(layout.height));

        for (const tech of TECH_TREE) {
            const dst = layout.nodes.get(tech.id);
            if (!dst) continue;
            const dstDone = me.completedTechs.includes(tech.id);
            for (const reqId of tech.prereqs) {
                const src = layout.nodes.get(reqId);
                if (!src) continue;
                const srcDone = me.completedTechs.includes(reqId);
                const x1 = src.x + src.w;
                const y1 = src.y + Math.round(src.h / 2);
                const x2 = dst.x;
                const y2 = dst.y + Math.round(dst.h / 2);
                const midX = Math.round(x1 + (x2 - x1) * 0.5);

                const path = document.createElementNS(svgNS, 'path');
                path.setAttribute('d', `M ${x1} ${y1} L ${midX} ${y1} L ${midX} ${y2} L ${x2 - 5} ${y2}`);
                path.setAttribute('fill', 'none');
                path.setAttribute('stroke', dstDone ? 'var(--accent)' : srcDone ? '#8c8c8c' : '#3a3a3a');
                path.setAttribute('stroke-width', dstDone ? '2' : '1.5');
                svg.append(path);

                const arrow = document.createElementNS(svgNS, 'polygon');
                arrow.setAttribute('points', `${x2},${y2} ${x2 - 6},${y2 - 3.5} ${x2 - 6},${y2 + 3.5}`);
                arrow.setAttribute('fill', dstDone ? 'var(--accent)' : srcDone ? '#8c8c8c' : '#3a3a3a');
                svg.append(arrow);
            }
        }
        canvasEl.append(svg);

        // Horizontal dashed category dividers
        for (const div of layout.dividers) {
            const band = document.createElement('div');
            band.className = `tech-divider${div.isFirst ? ' tech-divider--first' : ''}`;
            band.style.top = `${div.y}px`;
            band.style.width = `${layout.width - 24}px`;
            const lbl = document.createElement('span');
            lbl.textContent = div.label;
            band.append(lbl);
            canvasEl.append(band);
        }

        const canSpend = view.phase === 'turn' && me.ap > 0;

        // Tech nodes
        for (const tech of TECH_TREE) {
            const pos = layout.nodes.get(tech.id);
            if (!pos) continue;
            const done = me.completedTechs.includes(tech.id);
            const prereqsMet = tech.prereqs.every(r => me.completedTechs.includes(r));
            const prog = me.techProgress[tech.id] ?? 0;
            const discount = me.discountedTechs[tech.id] ? Math.round(me.discountedTechs[tech.id] * 100) : 0;
            const approxCost = Math.max(4, Math.round(tech.apCost * (1 - (me.discountedTechs[tech.id] ?? 0))));

            const node = document.createElement('div');
            const isPicked = options.mode === 'pick' && options.selectedTechId === tech.id;
            node.className = `tech-node${done ? ' tech-node--done' : !prereqsMet && options.mode === 'research' ? ' tech-node--locked' : ''}${isPicked ? ' tech-node--picked' : ''}${options.mode === 'pick' ? ' tech-node--pickable' : ''}`;
            node.style.left = `${pos.x}px`;
            node.style.top = `${pos.y}px`;
            node.style.width = `${pos.w}px`;
            node.style.height = `${pos.h}px`;

            const head = document.createElement('div');
            head.className = 'tech-node__head';

            const icon = document.createElement('img');
            icon.className = 'tech-node__icon';
            icon.src = getTechIconDataUrl(tech.id);
            icon.alt = '';
            icon.width = 24;
            icon.height = 24;

            const titleWrap = document.createElement('div');
            titleWrap.className = 'tech-node__title-wrap';
            const title = document.createElement('strong');
            title.textContent = tech.name;
            const meta = document.createElement('span');
            meta.className = 'tech-node__meta';
            if (options.mode === 'pick') {
                meta.textContent = done ? `T${tech.tier} · KNOWN` : `T${tech.tier} · BLUFF ONLY`;
            } else {
                meta.textContent = done ? `T${tech.tier} · DONE` : `T${tech.tier} · ${prog}/${approxCost} AP${discount > 0 ? ` (-${discount}%)` : ''}`;
            }
            titleWrap.append(title, meta);
            head.append(icon, titleWrap);

            const eff = document.createElement('div');
            eff.className = 'tech-node__effect';
            eff.textContent = tech.effect;

            const track = document.createElement('div');
            track.className = 'progress-track';
            const fill = document.createElement('div');
            fill.className = 'progress-fill';
            fill.style.width = `${Math.min(100, Math.round(((done ? approxCost : prog) / Math.max(1, approxCost)) * 100))}%`;
            track.append(fill);

            node.append(head, eff, track);

            if (options.mode === 'pick') {
                node.onclick = () => options.onPickTech?.(tech.id);
            } else if (!done && prereqsMet) {
                const row = document.createElement('div');
                row.className = 'tech-node__actions';
                const amounts = [2, 6, me.ap];
                amounts.forEach((amt, idx) => {
                    const b = document.createElement('button');
                    b.type = 'button';
                    b.disabled = !canSpend || amt <= 0;
                    b.textContent = idx === 2 ? `All` : `+${amt}`;
                    b.onclick = () => options.onSendAction?.({
                        type: 'spend_ap_research',
                        playerId: me.id,
                        techId: tech.id,
                        amount: amt
                    });
                    row.append(b);
                });
                node.append(row);
            }
            canvasEl.append(node);
        }

        // Loyalty doctrine nodes at bottom
        if (includeLoyalty) {
            for (const doc of LOYALTY_DOCTRINES) {
                const pos = layout.nodes.get(`loyalty:${doc.id}`);
                if (!pos) continue;
                const done = me.loyalty === doc.id;
                const locked = me.loyalty !== 'none' && !done;
                const prog = me.loyaltyProgress[doc.id] ?? 0;

                const node = document.createElement('div');
                node.className = `tech-node${done ? ' tech-node--done' : locked ? ' tech-node--locked' : ''}`;
                node.style.left = `${pos.x}px`;
                node.style.top = `${pos.y}px`;
                node.style.width = `${pos.w}px`;
                node.style.height = `${pos.h}px`;

                const head = document.createElement('div');
                head.className = 'tech-node__head';
                const icon = document.createElement('img');
                icon.className = 'tech-node__icon';
                icon.src = getTechIconDataUrl(doc.id);
                icon.alt = '';
                icon.width = 24;
                icon.height = 24;

                const titleWrap = document.createElement('div');
                titleWrap.className = 'tech-node__title-wrap';
                const title = document.createElement('strong');
                title.textContent = doc.name;
                const meta = document.createElement('span');
                meta.className = 'tech-node__meta';
                meta.textContent = done ? 'ACTIVE' : `${prog}/${doc.apCost} AP`;
                titleWrap.append(title, meta);
                head.append(icon, titleWrap);

                const eff = document.createElement('div');
                eff.className = 'tech-node__effect';
                eff.textContent = doc.summary;

                const track = document.createElement('div');
                track.className = 'progress-track';
                const fill = document.createElement('div');
                fill.className = 'progress-fill';
                fill.style.width = `${Math.min(100, Math.round(((done ? doc.apCost : prog) / doc.apCost) * 100))}%`;
                track.append(fill);

                node.append(head, eff, track);

                if (!done && !locked) {
                    const row = document.createElement('div');
                    row.className = 'tech-node__actions';
                    const amounts = [2, 5, me.ap];
                    amounts.forEach((amt, idx) => {
                        const b = document.createElement('button');
                        b.type = 'button';
                        b.disabled = !canSpend || amt <= 0;
                        b.textContent = idx === 2 ? 'All' : `+${amt}`;
                        b.onclick = () => options.onSendAction?.({
                            type: 'spend_ap_loyalty',
                            playerId: me.id,
                            doctrineId: doc.id,
                            amount: amt
                        });
                        row.append(b);
                    });
                    node.append(row);
                }
                canvasEl.append(node);
            }
        }

        applyTransform();
    };

    return {
        update: render,
        resetPan: () => {
            panX = 0;
            panY = 0;
            applyTransform();
            options.onPanChange?.({ x: 0, y: 0 });
        },
        getPan: () => ({ x: panX, y: panY }),
        destroy: () => {
            viewport.removeEventListener('pointerdown', onPointerDown);
            viewport.removeEventListener('pointermove', onPointerMove);
            viewport.removeEventListener('pointerup', onPointerUp);
            viewport.removeEventListener('pointercancel', onPointerUp);
            viewport.removeEventListener('wheel', onWheel);
        }
    };
}

interface SavedWinState {
    left: number;
    top: number;
    width: number;
    height: number;
    panX: number;
    panY: number;
}

function loadSavedWin(): SavedWinState {
    try {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (raw) {
            const parsed = JSON.parse(raw) as Partial<SavedWinState>;
            return {
                left: typeof parsed.left === 'number' ? parsed.left : 14,
                top: typeof parsed.top === 'number' ? parsed.top : 54,
                width: typeof parsed.width === 'number' ? parsed.width : 720,
                height: typeof parsed.height === 'number' ? parsed.height : 520,
                panX: typeof parsed.panX === 'number' ? parsed.panX : 0,
                panY: typeof parsed.panY === 'number' ? parsed.panY : 0
            };
        }
    } catch {
        // Ignore storage errors
    }
    return { left: 14, top: 54, width: 720, height: 520, panX: 0, panY: 0 };
}

function saveWin(st: SavedWinState): void {
    try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(st));
    } catch {
        // Ignore storage errors
    }
}

export class FloatingTechTreeWindow {
    private root: HTMLElement;
    private winEl: HTMLElement | null = null;
    private apLabel: HTMLElement | null = null;
    private graph: TechGraphController | null = null;
    private state: SavedWinState;
    private visible = false;
    private sendAction: (action: GameAction) => void;
    private lastView: PlayerViewState | null = null;

    constructor(root: HTMLElement, sendAction: (action: GameAction) => void) {
        this.root = root;
        this.sendAction = sendAction;
        this.state = loadSavedWin();
    }

    isOpen(): boolean {
        return this.visible;
    }

    toggle(view: PlayerViewState | null): void {
        if (this.visible) this.close();
        else if (view) this.open(view);
    }

    open(view: PlayerViewState): void {
        this.lastView = view;
        this.visible = true;
        if (!this.winEl) this.buildWindow();
        this.winEl!.hidden = false;
        this.clampGeometry();
        this.update(view, true);
    }

    close(): void {
        this.visible = false;
        if (this.winEl) this.winEl.hidden = true;
        saveWin(this.state);
    }

    update(view: PlayerViewState, force = false): void {
        this.lastView = view;
        if (!this.visible || !this.graph) return;
        if (this.apLabel && view.me) {
            this.apLabel.textContent = view.phase === 'turn'
                ? `AP: ${view.me.ap}/${view.me.apMax}`
                : 'AP: Planning Phase Only';
        }
        this.graph.update(view, force);
    }

    private clampGeometry(): void {
        if (!this.winEl) return;
        const maxW = Math.max(360, window.innerWidth - 28);
        const maxH = Math.max(260, window.innerHeight - 68);
        this.state.width = Math.max(360, Math.min(maxW, this.state.width));
        this.state.height = Math.max(260, Math.min(maxH, this.state.height));
        this.state.left = Math.max(8, Math.min(window.innerWidth - this.state.width - 8, this.state.left));
        this.state.top = Math.max(46, Math.min(window.innerHeight - this.state.height - 8, this.state.top));

        this.winEl.style.left = `${Math.round(this.state.left)}px`;
        this.winEl.style.top = `${Math.round(this.state.top)}px`;
        this.winEl.style.width = `${Math.round(this.state.width)}px`;
        this.winEl.style.height = `${Math.round(this.state.height)}px`;
    }

    private buildWindow(): void {
        const win = document.createElement('section');
        win.className = 'floating-window';
        win.setAttribute('aria-label', 'Tech Tree');

        const head = document.createElement('header');
        head.className = 'floating-window__head';

        const title = document.createElement('strong');
        title.textContent = 'TECH TREE';

        const ap = document.createElement('span');
        ap.className = 'floating-window__ap';
        this.apLabel = ap;

        const controls = document.createElement('div');
        controls.className = 'floating-window__controls';
        const resetBtn = document.createElement('button');
        resetBtn.type = 'button';
        resetBtn.textContent = 'Reset View';
        resetBtn.onclick = () => this.graph?.resetPan();

        const closeBtn = document.createElement('button');
        closeBtn.type = 'button';
        closeBtn.textContent = 'Close';
        closeBtn.onclick = () => this.close();
        controls.append(resetBtn, closeBtn);
        head.append(title, ap, controls);

        const viewport = document.createElement('div');
        viewport.className = 'tech-graph-viewport';

        const resizeHandle = document.createElement('div');
        resizeHandle.className = 'floating-window__resize';
        resizeHandle.title = 'Resize';

        win.append(head, viewport, resizeHandle);
        this.root.replaceChildren(win);
        this.winEl = win;

        this.graph = mountTechTreeGraph(viewport, {
            mode: 'research',
            initialPan: { x: this.state.panX, y: this.state.panY },
            onPanChange: pan => {
                this.state.panX = pan.x;
                this.state.panY = pan.y;
                saveWin(this.state);
            },
            onSendAction: action => this.sendAction(action)
        });

        // Drag window by header
        let dragWin = false;
        let sx = 0;
        let sy = 0;
        let origL = 0;
        let origT = 0;
        head.addEventListener('pointerdown', ev => {
            if ((ev.target as HTMLElement).closest('button')) return;
            dragWin = true;
            sx = ev.clientX;
            sy = ev.clientY;
            origL = this.state.left;
            origT = this.state.top;
            head.setPointerCapture(ev.pointerId);
        });
        head.addEventListener('pointermove', ev => {
            if (!dragWin) return;
            this.state.left = origL + (ev.clientX - sx);
            this.state.top = origT + (ev.clientY - sy);
            this.clampGeometry();
        });
        head.addEventListener('pointerup', ev => {
            if (!dragWin) return;
            dragWin = false;
            if (head.hasPointerCapture(ev.pointerId)) head.releasePointerCapture(ev.pointerId);
            saveWin(this.state);
        });

        // Resize window by bottom-right corner
        let resizing = false;
        let origW = 0;
        let origH = 0;
        resizeHandle.addEventListener('pointerdown', ev => {
            ev.stopPropagation();
            resizing = true;
            sx = ev.clientX;
            sy = ev.clientY;
            origW = this.state.width;
            origH = this.state.height;
            resizeHandle.setPointerCapture(ev.pointerId);
        });
        resizeHandle.addEventListener('pointermove', ev => {
            if (!resizing) return;
            this.state.width = origW + (ev.clientX - sx);
            this.state.height = origH + (ev.clientY - sy);
            this.clampGeometry();
        });
        resizeHandle.addEventListener('pointerup', ev => {
            if (!resizing) return;
            resizing = false;
            if (resizeHandle.hasPointerCapture(ev.pointerId)) resizeHandle.releasePointerCapture(ev.pointerId);
            saveWin(this.state);
        });

        this.clampGeometry();
        if (this.lastView) this.graph.update(this.lastView, true);
    }
}
