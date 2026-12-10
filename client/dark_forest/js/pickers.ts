/** Interactive map picker modals (stars, ships), shared tech tree picker modal, and rules modal. */

import { CONFIG, getWorldHeight, getWorldWidth } from './config.js';
import { GalaxyRenderer, screenToWorld, worldToScreen, type CameraState } from './renderer.js';
import { mountTechTreeGraph } from './techTreeModal.js';
import type { PlayerViewState, VisibleStar } from './types.js';

function getOverlayRoot(): HTMLElement {
    let root = document.getElementById('picker-modal-root');
    if (!root) {
        root = document.createElement('div');
        root.id = 'picker-modal-root';
        document.body.append(root);
    }
    return root;
}

function fitCameraToMap(canvas: HTMLCanvasElement, view: PlayerViewState): CameraState {
    const mapSize = view.settings.mapSize || CONFIG.GALAXY.DEFAULT_MAP_SIZE;
    const worldW = getWorldWidth(mapSize);
    const worldH = getWorldHeight(mapSize);
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(400, rect.width || 720);
    const h = Math.max(300, rect.height || 460);
    const zoom = Math.max(CONFIG.CAMERA.MIN_ZOOM, Math.min(0.65, Math.min((w - 24) / worldW, (h - 24) / worldH)));
    return { x: worldW / 2, y: worldH / 2, zoom };
}

function centerOnOwnCore(canvas: HTMLCanvasElement, view: PlayerViewState): CameraState {
    const core = view.stars.find(s => s.ownerId === view.myPlayerId && s.isCoreworld)
        ?? view.stars.find(s => s.ownerId === view.myPlayerId);
    if (core) return { x: core.x, y: core.y, zoom: 0.65 };
    return fitCameraToMap(canvas, view);
}

export function openStarPickerModal(
    view: PlayerViewState,
    title: string,
    initialStarId: string | null,
    accentHex: string,
    accentDim: string,
    onPick: (star: VisibleStar | null) => void
): void {
    const root = getOverlayRoot();
    const renderer = new GalaxyRenderer();
    let hoveredStar: VisibleStar | null = null;
    let rafId = 0;

    const backdrop = document.createElement('div');
    backdrop.className = 'modal-backdrop';

    const box = document.createElement('div');
    box.className = 'modal-box modal-box--wide';

    const head = document.createElement('div');
    head.className = 'picker-head';
    const heading = document.createElement('strong');
    heading.textContent = title;
    const headBtns = document.createElement('div');
    headBtns.className = 'picker-head__btns';
    const fitBtn = document.createElement('button');
    fitBtn.type = 'button';
    fitBtn.textContent = 'Fit Galaxy';
    const clearBtn = document.createElement('button');
    clearBtn.type = 'button';
    clearBtn.textContent = 'None';
    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.textContent = 'Cancel';
    headBtns.append(fitBtn, clearBtn, closeBtn);
    head.append(heading, headBtns);

    const canvas = document.createElement('canvas');
    canvas.className = 'picker-canvas';

    const footer = document.createElement('div');
    footer.className = 'picker-footer';
    footer.textContent = 'Click a star to select · Drag to pan · Scroll to zoom';

    box.append(head, canvas, footer);
    backdrop.append(box);
    root.replaceChildren(backdrop);

    let cam: CameraState = fitCameraToMap(canvas, view);
    if (initialStarId) {
        const initStar = view.stars.find(s => s.id === initialStarId);
        if (initStar) cam = { x: initStar.x, y: initStar.y, zoom: 0.65 };
    }

    const cleanup = (): void => {
        cancelAnimationFrame(rafId);
        window.removeEventListener('keydown', onKey);
        root.replaceChildren();
    };

    const onKey = (ev: KeyboardEvent): void => {
        if (ev.key === 'Escape') cleanup();
    };
    window.addEventListener('keydown', onKey);

    fitBtn.onclick = () => {
        cam = fitCameraToMap(canvas, view);
    };
    clearBtn.onclick = () => {
        cleanup();
        onPick(null);
    };
    closeBtn.onclick = cleanup;
    backdrop.onclick = ev => {
        if (ev.target === backdrop) cleanup();
    };

    let dragging = false;
    let moved = false;
    let sx = 0;
    let sy = 0;
    let cx = 0;
    let cy = 0;

    const hitStar = (wx: number, wy: number): VisibleStar | null => {
        let best: VisibleStar | null = null;
        let bestD = Math.max(24, 24 / cam.zoom);
        for (const s of view.stars) {
            const d = Math.hypot(s.x - wx, s.y - wy);
            if (d < bestD) {
                bestD = d;
                best = s;
            }
        }
        return best;
    };

    canvas.addEventListener('mousedown', ev => {
        dragging = true;
        moved = false;
        sx = ev.clientX;
        sy = ev.clientY;
        cx = cam.x;
        cy = cam.y;
    });

    canvas.addEventListener('mousemove', ev => {
        const rect = canvas.getBoundingClientRect();
        if (dragging) {
            const dx = ev.clientX - sx;
            const dy = ev.clientY - sy;
            if (Math.hypot(dx, dy) > 4) moved = true;
            cam.x = cx - dx / cam.zoom;
            cam.y = cy - dy / cam.zoom;
            return;
        }
        const world = screenToWorld(ev.clientX - rect.left, ev.clientY - rect.top, canvas, cam);
        hoveredStar = hitStar(world.x, world.y);
        footer.textContent = hoveredStar
            ? `${hoveredStar.coord} · ${hoveredStar.name} (${hoveredStar.visibleOwnerLabel}) — Click to select`
            : 'Click a star to select · Drag to pan · Scroll to zoom';
    });

    canvas.addEventListener('mouseup', ev => {
        if (!dragging) return;
        dragging = false;
        if (!moved) {
            const rect = canvas.getBoundingClientRect();
            const world = screenToWorld(ev.clientX - rect.left, ev.clientY - rect.top, canvas, cam);
            const picked = hitStar(world.x, world.y);
            if (picked) {
                cleanup();
                onPick(picked);
            }
        }
    });

    canvas.addEventListener('wheel', ev => {
        ev.preventDefault();
        const rect = canvas.getBoundingClientRect();
        const before = screenToWorld(ev.clientX - rect.left, ev.clientY - rect.top, canvas, cam);
        const factor = ev.deltaY < 0 ? 1.18 : 1 / 1.18;
        cam.zoom = Math.max(CONFIG.CAMERA.MIN_ZOOM, Math.min(CONFIG.CAMERA.MAX_ZOOM, cam.zoom * factor));
        const after = screenToWorld(ev.clientX - rect.left, ev.clientY - rect.top, canvas, cam);
        cam.x += before.x - after.x;
        cam.y += before.y - after.y;
    }, { passive: false });

    const loop = (now: number): void => {
        renderer.render(canvas, view, cam, {
            selectedShipIds: new Set(),
            selectedStarId: initialStarId,
            selectedBuildingId: null,
            hoveredStarId: hoveredStar?.id ?? null,
            placementMode: null,
            superweaponTargetMode: null,
            dragBox: null,
            mouseWorld: null,
            showSensors: false,
            showBearings: false,
            accentHex,
            accentDim
        }, now);
        rafId = requestAnimationFrame(loop);
    };
    rafId = requestAnimationFrame(loop);
}

export function openShipPickerModal(
    view: PlayerViewState,
    title: string,
    initialSelectedIds: ReadonlyArray<string>,
    controlGroups: Map<number, Array<string>>,
    accentHex: string,
    accentDim: string,
    onConfirm: (shipIds: Array<string>) => void
): void {
    const root = getOverlayRoot();
    const renderer = new GalaxyRenderer();
    const selected = new Set<string>(initialSelectedIds.filter(id => view.ships.some(s => s.id === id && s.isOwn)));
    let rafId = 0;

    const backdrop = document.createElement('div');
    backdrop.className = 'modal-backdrop';

    const box = document.createElement('div');
    box.className = 'modal-box modal-box--wide';

    const head = document.createElement('div');
    head.className = 'picker-head';
    const heading = document.createElement('strong');
    heading.textContent = title;

    const headBtns = document.createElement('div');
    headBtns.className = 'picker-head__btns';
    const allBtn = document.createElement('button');
    allBtn.type = 'button';
    allBtn.textContent = 'Select All Own';
    const clearBtn = document.createElement('button');
    clearBtn.type = 'button';
    clearBtn.textContent = 'Clear';
    const fitBtn = document.createElement('button');
    fitBtn.type = 'button';
    fitBtn.textContent = 'Fit Galaxy';
    const confirmBtn = document.createElement('button');
    confirmBtn.type = 'button';
    confirmBtn.className = 'btn-primary';
    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.textContent = 'Cancel';
    headBtns.append(allBtn, clearBtn, fitBtn, confirmBtn, closeBtn);
    head.append(heading, headBtns);

    const canvas = document.createElement('canvas');
    canvas.className = 'picker-canvas';

    const footer = document.createElement('div');
    footer.className = 'picker-footer';

    box.append(head, canvas, footer);
    backdrop.append(box);
    root.replaceChildren(backdrop);

    let cam: CameraState = centerOnOwnCore(canvas, view);

    const syncLabel = (): void => {
        confirmBtn.textContent = `Confirm (${selected.size})`;
        footer.textContent = `Selected: ${selected.size} ships · Drag box to select · Shift+Click/Drag to add · Ctrl+1..9 / 1..9 groups · Right-drag to pan`;
    };
    syncLabel();

    const cleanup = (): void => {
        cancelAnimationFrame(rafId);
        window.removeEventListener('keydown', onKey);
        root.replaceChildren();
    };

    const onKey = (ev: KeyboardEvent): void => {
        if (ev.key === 'Escape') {
            cleanup();
            return;
        }
        if (ev.key >= '1' && ev.key <= '9') {
            const num = Number(ev.key);
            if (ev.ctrlKey || ev.metaKey) {
                ev.preventDefault();
                controlGroups.set(num, [...selected]);
                syncLabel();
            } else {
                const grp = controlGroups.get(num) ?? [];
                if (!ev.shiftKey) selected.clear();
                for (const id of grp) {
                    if (view.ships.some(s => s.id === id && s.isOwn)) selected.add(id);
                }
                syncLabel();
            }
        }
    };
    window.addEventListener('keydown', onKey);

    allBtn.onclick = () => {
        for (const s of view.ships) {
            if (s.isOwn) selected.add(s.id);
        }
        syncLabel();
    };
    clearBtn.onclick = () => {
        selected.clear();
        syncLabel();
    };
    fitBtn.onclick = () => {
        cam = fitCameraToMap(canvas, view);
    };
    confirmBtn.onclick = () => {
        cleanup();
        onConfirm([...selected]);
    };
    closeBtn.onclick = cleanup;
    backdrop.onclick = ev => {
        if (ev.target === backdrop) cleanup();
    };

    let panMode = false;
    let boxMode = false;
    let sx = 0;
    let sy = 0;
    let cx = 0;
    let cy = 0;
    let dragBox: { x1: number; y1: number; x2: number; y2: number } | null = null;

    canvas.addEventListener('contextmenu', ev => ev.preventDefault());

    canvas.addEventListener('mousedown', ev => {
        const rect = canvas.getBoundingClientRect();
        if (ev.button === 1 || ev.button === 2) {
            panMode = true;
            sx = ev.clientX;
            sy = ev.clientY;
            cx = cam.x;
            cy = cam.y;
        } else if (ev.button === 0) {
            boxMode = true;
            const lx = ev.clientX - rect.left;
            const ly = ev.clientY - rect.top;
            dragBox = { x1: lx, y1: ly, x2: lx, y2: ly };
        }
    });

    canvas.addEventListener('mousemove', ev => {
        const rect = canvas.getBoundingClientRect();
        if (panMode) {
            cam.x = cx - (ev.clientX - sx) / cam.zoom;
            cam.y = cy - (ev.clientY - sy) / cam.zoom;
        } else if (boxMode && dragBox) {
            dragBox.x2 = ev.clientX - rect.left;
            dragBox.y2 = ev.clientY - rect.top;
        }
    });

    canvas.addEventListener('mouseup', ev => {
        if (panMode) {
            panMode = false;
            return;
        }
        if (boxMode && dragBox) {
            boxMode = false;
            const rect = canvas.getBoundingClientRect();
            const dx = Math.abs(dragBox.x2 - dragBox.x1);
            const dy = Math.abs(dragBox.y2 - dragBox.y1);
            if (dx > 6 || dy > 6) {
                const minX = Math.min(dragBox.x1, dragBox.x2);
                const maxX = Math.max(dragBox.x1, dragBox.x2);
                const minY = Math.min(dragBox.y1, dragBox.y2);
                const maxY = Math.max(dragBox.y1, dragBox.y2);
                if (!ev.shiftKey && !ev.ctrlKey) selected.clear();
                for (const s of view.ships) {
                    if (!s.isOwn) continue;
                    const p = worldToScreen(s.x, s.y, rect.width, rect.height, cam);
                    if (p.x >= minX && p.x <= maxX && p.y >= minY && p.y <= maxY) {
                        selected.add(s.id);
                    }
                }
            } else {
                const world = screenToWorld(ev.clientX - rect.left, ev.clientY - rect.top, canvas, cam);
                let hit: string | null = null;
                let bestD = Math.max(18, 18 / cam.zoom);
                for (const s of view.ships) {
                    if (!s.isOwn) continue;
                    const d = Math.hypot(s.x - world.x, s.y - world.y);
                    if (d < bestD) {
                        bestD = d;
                        hit = s.id;
                    }
                }
                if (hit) {
                    if (ev.shiftKey || ev.ctrlKey) {
                        if (selected.has(hit)) selected.delete(hit);
                        else selected.add(hit);
                    } else {
                        selected.clear();
                        selected.add(hit);
                    }
                } else if (!ev.shiftKey && !ev.ctrlKey) {
                    selected.clear();
                }
            }
            dragBox = null;
            syncLabel();
        }
    });

    canvas.addEventListener('wheel', ev => {
        ev.preventDefault();
        const rect = canvas.getBoundingClientRect();
        const before = screenToWorld(ev.clientX - rect.left, ev.clientY - rect.top, canvas, cam);
        const factor = ev.deltaY < 0 ? 1.18 : 1 / 1.18;
        cam.zoom = Math.max(CONFIG.CAMERA.MIN_ZOOM, Math.min(CONFIG.CAMERA.MAX_ZOOM, cam.zoom * factor));
        const after = screenToWorld(ev.clientX - rect.left, ev.clientY - rect.top, canvas, cam);
        cam.x += before.x - after.x;
        cam.y += before.y - after.y;
    }, { passive: false });

    const loop = (now: number): void => {
        renderer.render(canvas, view, cam, {
            selectedShipIds: selected,
            selectedStarId: null,
            selectedBuildingId: null,
            hoveredStarId: null,
            placementMode: null,
            superweaponTargetMode: null,
            dragBox,
            mouseWorld: null,
            showSensors: false,
            showBearings: false,
            accentHex,
            accentDim
        }, now);
        rafId = requestAnimationFrame(loop);
    };
    rafId = requestAnimationFrame(loop);
}

export function openTechPickerModal(
    view: PlayerViewState,
    currentTechId: string,
    onPick: (techId: string) => void
): void {
    const root = getOverlayRoot();

    const backdrop = document.createElement('div');
    backdrop.className = 'modal-backdrop';

    const box = document.createElement('div');
    box.className = 'modal-box modal-box--wide';

    const head = document.createElement('div');
    head.className = 'picker-head';
    const heading = document.createElement('strong');
    heading.textContent = 'SELECT RESEARCH DATA TO TRANSMIT';
    const headBtns = document.createElement('div');
    headBtns.className = 'picker-head__btns';
    const clearBtn = document.createElement('button');
    clearBtn.type = 'button';
    clearBtn.textContent = 'None';
    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.textContent = 'Cancel';
    headBtns.append(clearBtn, closeBtn);
    head.append(heading, headBtns);

    const viewport = document.createElement('div');
    viewport.className = 'tech-graph-viewport tech-graph-viewport--modal';

    const footer = document.createElement('div');
    footer.className = 'picker-footer';
    footer.textContent = 'Click any tech node to attach · Unresearched techs transmit as falsified bluff data · Drag to pan';

    box.append(head, viewport, footer);
    backdrop.append(box);
    root.replaceChildren(backdrop);

    const cleanup = (): void => {
        graph.destroy();
        window.removeEventListener('keydown', onKey);
        root.replaceChildren();
    };

    const onKey = (ev: KeyboardEvent): void => {
        if (ev.key === 'Escape') cleanup();
    };
    window.addEventListener('keydown', onKey);

    const graph = mountTechTreeGraph(viewport, {
        mode: 'pick',
        selectedTechId: currentTechId,
        onPickTech: techId => {
            cleanup();
            onPick(techId);
        }
    });
    graph.update(view, true);

    clearBtn.onclick = () => {
        cleanup();
        onPick('');
    };
    closeBtn.onclick = cleanup;
    backdrop.onclick = ev => {
        if (ev.target === backdrop) cleanup();
    };
}

export function openRulesModal(): void {
    const root = getOverlayRoot();
    const backdrop = document.createElement('div');
    backdrop.className = 'modal-backdrop';

    const box = document.createElement('div');
    box.className = 'modal-box modal-box--rules';

    const head = document.createElement('div');
    head.className = 'picker-head';
    const title = document.createElement('strong');
    title.textContent = 'THE DARK FOREST // RULES & CONTROLS';
    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.textContent = 'Close';
    head.append(title, closeBtn);

    const body = document.createElement('div');
    body.className = 'rules-body';
    body.innerHTML = `
        <section>
            <h3>OBJECTIVE &amp; COREWORLD</h3>
            <p>Survive and eliminate rival civilizations. Your Coreworld has 10× colony HP and a heavy defensive battery (5× Corvette damage, scaling with weapon tech). If your Coreworld falls, your empire either self-destructs or suffers halved output until relocated.</p>
        </section>
        <section>
            <h3>PLANNING PHASE VS REAL-TIME PHASE</h3>
            <p><strong>Planning Phase:</strong> Spend Action Points (AP) on Tech, Loyalty Doctrines, orbital stations, and diplomacy. Ready up (Space) to advance early.</p>
            <p><strong>Real-Time Phase:</strong> Fleets travel, colonize, reclaim wrecks, fight, and launch superweapons while Mass and Energy accumulate.</p>
        </section>
        <section>
            <h3>FOG OF WAR, IFF &amp; SIGNALS</h3>
            <p>Unshared units appear as anonymous UNKNOWN contacts. Share IFF or exchange encryption keys in Comms to identify allies. Every broadcast emits a bearing cone that rivals can triangulate.</p>
        </section>
        <section>
            <h3>CONTROLS</h3>
            <ul>
                <li><strong>Left-Click / Drag:</strong> Select stars, stations, or box-select ships.</li>
                <li><strong>Right-Click:</strong> Executes the single default order (e.g. Move) immediately; opens context menu when multiple actions apply.</li>
                <li><strong>Shift + Right-Click:</strong> Queue multiple waypoints / targets for selected ships.</li>
                <li><strong>Shift + G:</strong> Spread Move — distributes selected ships across all queued targets simultaneously.</li>
                <li><strong>WASD / Middle-Drag / Wheel:</strong> Pan and zoom galaxy map.</li>
                <li><strong>Ctrl+1..9 / 1..9:</strong> Assign and recall fleet control groups.</li>
                <li><strong>T / B / P / Space:</strong> Tech Tree, Comms, Strategy Plans, End Planning.</li>
            </ul>
        </section>
    `;

    box.append(head, body);
    backdrop.append(box);
    root.replaceChildren(backdrop);

    const cleanup = (): void => {
        window.removeEventListener('keydown', onKey);
        root.replaceChildren();
    };
    const onKey = (ev: KeyboardEvent): void => {
        if (ev.key === 'Escape') cleanup();
    };
    window.addEventListener('keydown', onKey);
    closeBtn.onclick = cleanup;
    backdrop.onclick = ev => {
        if (ev.target === backdrop) cleanup();
    };
}
