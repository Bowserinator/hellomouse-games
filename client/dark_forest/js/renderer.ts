/** Optimized 2.5D galaxy canvas renderer with stars, orbiting planets, viewport culling, and cached minimap. */

import { BUILDING_MAP, CONFIG, getWorldHeight, getWorldWidth, sectorColToLabel, SHIP_MAP } from './config.js';
import { getMiniPlanetSprite, getShipSprite, getStarSprite } from './sprites.js';
import type { PlanetType, PlayerViewState, VisibleBuilding, VisibleShip, VisibleStar } from './types.js';

export interface CameraState {
    x: number;
    y: number;
    zoom: number;
}

export interface RenderOverlayState {
    selectedShipIds: Set<string>;
    selectedStarId: string | null;
    selectedBuildingId: string | null;
    hoveredStarId: string | null;
    placementMode: { starId: string; defId: string } | null;
    superweaponTargetMode: { buildingId: string } | null;
    dragBox: { x1: number; y1: number; x2: number; y2: number } | null;
    mouseWorld: { x: number; y: number } | null;
    showSensors: boolean;
    showBearings: boolean;
    accentHex: string;
    accentDim: string;
}

const DEPTH_SCALE_Y = 0.42;
const SECONDARY_PLANETS: ReadonlyArray<PlanetType> = ['terran', 'ice', 'gas_giant', 'volcanic', 'exotic_ore'];

export function screenToWorld(sx: number, sy: number, canvas: HTMLCanvasElement, cam: CameraState): { x: number; y: number } {
    const rect = canvas.getBoundingClientRect();
    const cx = rect.width / 2;
    const cy = rect.height / 2;
    return {
        x: (sx - cx) / cam.zoom + cam.x,
        y: (sy - cy) / cam.zoom + cam.y
    };
}

export function worldToScreen(wx: number, wy: number, width: number, height: number, cam: CameraState): { x: number; y: number } {
    return {
        x: (wx - cam.x) * cam.zoom + width / 2,
        y: (wy - cam.y) * cam.zoom + height / 2
    };
}

export function getBuildingVisualPos(
    b: VisibleBuilding,
    star: VisibleStar | undefined,
    nowMs: number
): { x: number; y: number } {
    if (!star) return { x: b.x, y: b.y };
    const dx = b.x - star.x;
    const dy = b.y - star.y;
    const r = Math.max(24, Math.hypot(dx, dy));
    const baseAngle = Math.atan2(dy, dx);
    const orbitSpeed = 0.00018 + ((star.seed % 5) * 0.00003);
    const angle = baseAngle + nowMs * orbitSpeed;
    const elevOffset = -star.z * DEPTH_SCALE_Y;
    return {
        x: star.x + Math.cos(angle) * r,
        y: star.y + elevOffset + Math.sin(angle) * r * 0.82
    };
}

export class GalaxyRenderer {
    private minimapCache: HTMLCanvasElement | null = null;
    private minimapCacheKey = '';
    private minimapLastBuildMs = 0;

    render(canvas: HTMLCanvasElement, view: PlayerViewState, cam: CameraState, overlay: RenderOverlayState, nowMs: number): void {
        const rect = canvas.getBoundingClientRect();
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const w = Math.max(1, Math.floor(rect.width));
        const h = Math.max(1, Math.floor(rect.height));
        if (canvas.width !== Math.floor(w * dpr) || canvas.height !== Math.floor(h * dpr)) {
            canvas.width = Math.floor(w * dpr);
            canvas.height = Math.floor(h * dpr);
        }

        const ctx = canvas.getContext('2d')!;
        ctx.save();
        ctx.scale(dpr, dpr);
        ctx.imageSmoothingEnabled = false;

        // Neutral dark-gray void backdrop
        ctx.fillStyle = '#0a0a0a';
        ctx.fillRect(0, 0, w, h);

        const mapSize = view.settings.mapSize || CONFIG.GALAXY.DEFAULT_MAP_SIZE;
        const worldW = getWorldWidth(mapSize);
        const worldH = getWorldHeight(mapSize);
        const margin = Math.max(260, 220 / Math.max(0.06, cam.zoom));
        const viewLeft = cam.x - (w / 2) / cam.zoom - margin;
        const viewRight = cam.x + (w / 2) / cam.zoom + margin;
        const viewTop = cam.y - (h / 2) / cam.zoom - margin;
        const viewBottom = cam.y + (h / 2) / cam.zoom + margin;

        const isStrategic = cam.zoom < CONFIG.CAMERA.STRATEGIC_ZOOM_THRESHOLD;
        const isMicro = cam.zoom >= CONFIG.CAMERA.MICRO_ZOOM_THRESHOLD;

        ctx.save();
        ctx.translate(w / 2, h / 2);
        ctx.scale(cam.zoom, cam.zoom);
        ctx.translate(-cam.x, -cam.y);

        // Procedural tiled background starfield (fast for any map size up to 100x100)
        this.drawBackgroundStarfield(ctx, mapSize, viewLeft, viewRight, viewTop, viewBottom, cam.zoom);

        // Viewport-culled sector grid
        this.drawSectorGrid(ctx, mapSize, worldW, worldH, viewLeft, viewRight, viewTop, viewBottom, overlay.accentHex, overlay.accentDim, cam.zoom);

        // Cosmic topography
        for (const t of view.terrain) {
            if (t.x + t.radius < viewLeft || t.x - t.radius > viewRight || t.y + t.radius < viewTop || t.y - t.radius > viewBottom) continue;
            this.drawTerrain(ctx, t.kind, t.x, t.y, t.radius, t.seed, nowMs);
        }

        if (overlay.showSensors) {
            this.drawSensorRanges(ctx, view, overlay.accentHex);
        }

        if (overlay.showBearings) {
            this.drawBroadcastBearings(ctx, view);
        }

        // Propagating broadcast waves
        for (const wave of view.waves) {
            ctx.save();
            ctx.strokeStyle = wave.color;
            ctx.globalAlpha = Math.max(0.08, 1 - wave.radius / wave.maxRadius) * 0.6;
            ctx.lineWidth = Math.max(1, 2 / cam.zoom);
            if (wave.omni || wave.targetX === undefined || wave.targetY === undefined) {
                ctx.setLineDash([8 / cam.zoom, 6 / cam.zoom]);
                ctx.beginPath();
                ctx.arc(wave.x, wave.y, wave.radius, 0, Math.PI * 2);
                ctx.stroke();
            } else {
                const ang = Math.atan2(wave.targetY - wave.y, wave.targetX - wave.x);
                ctx.beginPath();
                ctx.arc(wave.x, wave.y, wave.radius, ang - 0.16, ang + 0.16);
                ctx.stroke();
            }
            ctx.restore();
        }

        // Wormholes
        for (const wh of view.wormholes) {
            const minX = Math.min(wh.ax, wh.bx);
            const maxX = Math.max(wh.ax, wh.bx);
            const minY = Math.min(wh.ay, wh.by);
            const maxY = Math.max(wh.ay, wh.by);
            if (maxX < viewLeft || minX > viewRight || maxY < viewTop || minY > viewBottom) continue;
            ctx.save();
            ctx.strokeStyle = wh.collapsed ? '#553038' : wh.sabotagedBy === view.myPlayerId ? '#ff4d5e' : '#7a5cff';
            ctx.lineWidth = Math.max(1, 1.5 / cam.zoom);
            ctx.setLineDash(wh.collapsed ? [3 / cam.zoom, 9 / cam.zoom] : [8 / cam.zoom, 6 / cam.zoom]);
            ctx.beginPath();
            ctx.moveTo(wh.ax, wh.ay);
            ctx.lineTo(wh.bx, wh.by);
            ctx.stroke();
            ctx.setLineDash([]);
            this.drawWormholeNode(ctx, wh.ax, wh.ay, wh.collapsed, nowMs);
            this.drawWormholeNode(ctx, wh.bx, wh.by, wh.collapsed, nowMs);
            ctx.restore();
        }

        const starById = new Map<string, VisibleStar>();
        for (const star of view.stars) {
            starById.set(star.id, star);
            if (star.x < viewLeft || star.x > viewRight || star.y < viewTop || star.y > viewBottom) continue;
            this.drawStar(ctx, star, isStrategic, isMicro, overlay, nowMs, cam.zoom);
        }

        // Wrecks
        for (const wreck of view.wrecks) {
            if (wreck.x < viewLeft || wreck.x > viewRight || wreck.y < viewTop || wreck.y > viewBottom) continue;
            ctx.fillStyle = '#ffb020';
            ctx.fillRect(Math.round(wreck.x - 4), Math.round(wreck.y - 4), 3, 3);
            ctx.fillRect(Math.round(wreck.x + 2), Math.round(wreck.y), 3, 2);
            ctx.fillStyle = '#999999';
            ctx.fillRect(Math.round(wreck.x - 1), Math.round(wreck.y + 2), 2, 2);
        }

        // Orbital buildings orbiting their parent stars
        for (const b of view.buildings) {
            const parentStar = starById.get(b.starId);
            const pos = isStrategic ? { x: b.x, y: b.y } : getBuildingVisualPos(b, parentStar, nowMs);
            if (pos.x < viewLeft || pos.x > viewRight || pos.y < viewTop || pos.y > viewBottom) continue;
            if (!isStrategic && parentStar) {
                const elevY = parentStar.y - parentStar.z * DEPTH_SCALE_Y;
                const r = Math.max(24, Math.hypot(b.x - parentStar.x, b.y - parentStar.y));
                ctx.save();
                ctx.strokeStyle = b.visibleColor;
                ctx.globalAlpha = 0.14;
                ctx.lineWidth = 1;
                ctx.beginPath();
                ctx.ellipse(parentStar.x, elevY, r, r * 0.82, 0, 0, Math.PI * 2);
                ctx.stroke();
                ctx.restore();
            }
            this.drawBuilding(ctx, b, pos.x, pos.y, isStrategic, overlay.selectedBuildingId === b.id, cam.zoom);
        }

        // Ships & queued waypoint paths
        for (const ship of view.ships) {
            const selected = overlay.selectedShipIds.has(ship.id);
            if (!selected && (ship.x < viewLeft || ship.x > viewRight || ship.y < viewTop || ship.y > viewBottom)) continue;
            this.drawShip(ctx, ship, isStrategic, isMicro, selected, cam.zoom);
        }

        // Superweapon projectiles
        for (const proj of view.projectiles) {
            ctx.save();
            ctx.strokeStyle = '#ff4d5e';
            ctx.lineWidth = Math.max(1.5, 2 / cam.zoom);
            ctx.setLineDash([6 / cam.zoom, 4 / cam.zoom]);
            ctx.beginPath();
            ctx.moveTo(proj.startX, proj.startY);
            ctx.lineTo(proj.targetX, proj.targetY);
            ctx.stroke();
            ctx.setLineDash([]);
            ctx.fillStyle = proj.kind === 'dual_vector_foil' ? '#ffffff' : '#ff4d5e';
            const r = Math.max(5, 6 / cam.zoom);
            ctx.fillRect(Math.round(proj.x - r / 2), Math.round(proj.y - r / 2), r, r);
            ctx.font = `${Math.max(10, Math.round(11 / cam.zoom))}px "IBM Plex Mono", monospace`;
            ctx.fillText(proj.kind.toUpperCase(), proj.x + r, proj.y - r);
            ctx.restore();
        }

        // Combat VFX
        for (const fx of view.vfx) {
            ctx.save();
            if (fx.kind === 'beam') {
                ctx.strokeStyle = fx.color;
                ctx.lineWidth = Math.max(1.5, 2 / cam.zoom);
                ctx.beginPath();
                ctx.moveTo(fx.x1, fx.y1);
                ctx.lineTo(fx.x2, fx.y2);
                ctx.stroke();
            } else if (fx.kind === 'collapse') {
                const rad = (fx.radius ?? 220) * (1 - fx.ttl / 2.4);
                ctx.strokeStyle = '#ffffff';
                ctx.fillStyle = 'rgba(255,255,255,0.16)';
                ctx.lineWidth = 2 / cam.zoom;
                ctx.fillRect(fx.x1 - rad, fx.y1 - rad * 0.72, rad * 2, rad * 1.44);
                ctx.strokeRect(fx.x1 - rad, fx.y1 - rad * 0.72, rad * 2, rad * 1.44);
            } else {
                ctx.strokeStyle = fx.color;
                ctx.lineWidth = 2 / cam.zoom;
                const rad = (fx.radius ?? 20) * (1.2 - fx.ttl);
                ctx.strokeRect(fx.x1 - rad, fx.y1 - rad, rad * 2, rad * 2);
            }
            ctx.restore();
        }

        // Placement preview ghost
        if (overlay.placementMode && overlay.mouseWorld) {
            const star = starById.get(overlay.placementMode.starId);
            if (star) {
                ctx.save();
                ctx.strokeStyle = overlay.accentHex;
                ctx.lineWidth = 1.5 / cam.zoom;
                ctx.setLineDash([4 / cam.zoom, 4 / cam.zoom]);
                ctx.beginPath();
                ctx.arc(star.x, star.y, 68, 0, Math.PI * 2);
                ctx.stroke();
                ctx.setLineDash([]);
                const dx = overlay.mouseWorld.x - star.x;
                const dy = overlay.mouseWorld.y - star.y;
                const d = Math.hypot(dx, dy) || 1;
                const cl = Math.max(26, Math.min(68, d));
                const px = star.x + (dx / d) * cl;
                const py = star.y + (dy / d) * cl;
                ctx.fillStyle = overlay.accentHex;
                ctx.globalAlpha = 0.35;
                ctx.fillRect(px - 8, py - 8, 16, 16);
                ctx.globalAlpha = 1;
                ctx.strokeRect(px - 8, py - 8, 16, 16);
                ctx.restore();
            }
        }

        // Superweapon targeting cursor line
        if (overlay.superweaponTargetMode && overlay.mouseWorld) {
            const silo = view.buildings.find(b => b.id === overlay.superweaponTargetMode!.buildingId);
            if (silo) {
                ctx.save();
                ctx.strokeStyle = '#ff4d5e';
                ctx.lineWidth = 1.5 / cam.zoom;
                ctx.setLineDash([6 / cam.zoom, 4 / cam.zoom]);
                ctx.beginPath();
                ctx.moveTo(silo.x, silo.y);
                ctx.lineTo(overlay.mouseWorld.x, overlay.mouseWorld.y);
                ctx.stroke();
                ctx.restore();
            }
        }

        ctx.restore();

        // Screen-space marquee drag box
        if (overlay.dragBox) {
            const bx = Math.min(overlay.dragBox.x1, overlay.dragBox.x2);
            const by = Math.min(overlay.dragBox.y1, overlay.dragBox.y2);
            const bw = Math.abs(overlay.dragBox.x2 - overlay.dragBox.x1);
            const bh = Math.abs(overlay.dragBox.y2 - overlay.dragBox.y1);
            ctx.fillStyle = overlay.accentHex;
            ctx.globalAlpha = 0.14;
            ctx.fillRect(bx, by, bw, bh);
            ctx.globalAlpha = 1;
            ctx.strokeStyle = overlay.accentHex;
            ctx.lineWidth = 1;
            ctx.strokeRect(bx + 0.5, by + 0.5, bw, bh);
        }

        ctx.restore();
    }

    private drawBackgroundStarfield(
        ctx: CanvasRenderingContext2D,
        mapSize: number,
        viewLeft: number,
        viewRight: number,
        viewTop: number,
        viewBottom: number,
        zoom: number
    ): void {
        if (zoom < 0.14) return;
        const size = CONFIG.GALAXY.SECTOR_SIZE;
        const minC = Math.max(0, Math.floor(viewLeft / size));
        const maxC = Math.min(mapSize - 1, Math.ceil(viewRight / size));
        const minR = Math.max(0, Math.floor(viewTop / size));
        const maxR = Math.min(mapSize - 1, Math.ceil(viewBottom / size));
        if ((maxC - minC + 1) * (maxR - minR + 1) > 160) return;

        ctx.fillStyle = '#cfcfcf';
        for (let r = minR; r <= maxR; r++) {
            for (let c = minC; c <= maxC; c++) {
                let s = (Math.imul(c + 1, 73856093) ^ Math.imul(r + 1, 19349663)) >>> 0;
                for (let i = 0; i < 6; i++) {
                    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
                    const fx = (s & 0xffff) / 65535;
                    const fy = ((s >>> 16) & 0xffff) / 65535;
                    ctx.globalAlpha = 0.12 + (i % 3) * 0.08;
                    ctx.fillRect(Math.round(c * size + fx * size), Math.round(r * size + fy * size), i === 0 ? 2 : 1, i === 0 ? 2 : 1);
                }
            }
        }
        ctx.globalAlpha = 1;
    }

    private drawSectorGrid(
        ctx: CanvasRenderingContext2D,
        mapSize: number,
        worldW: number,
        worldH: number,
        viewLeft: number,
        viewRight: number,
        viewTop: number,
        viewBottom: number,
        accent: string,
        dim: string,
        zoom: number
    ): void {
        const size = CONFIG.GALAXY.SECTOR_SIZE;
        const minC = Math.max(0, Math.floor(viewLeft / size));
        const maxC = Math.min(mapSize, Math.ceil(viewRight / size));
        const minR = Math.max(0, Math.floor(viewTop / size));
        const maxR = Math.min(mapSize, Math.ceil(viewBottom / size));

        // Sub-grid ticks only when zoomed in
        if (zoom >= 0.48) {
            const subStep = size / 4;
            const sx0 = Math.max(0, Math.floor(viewLeft / subStep) * subStep);
            const sx1 = Math.min(worldW, Math.ceil(viewRight / subStep) * subStep);
            const sy0 = Math.max(0, Math.floor(viewTop / subStep) * subStep);
            const sy1 = Math.min(worldH, Math.ceil(viewBottom / subStep) * subStep);
            ctx.strokeStyle = dim;
            ctx.globalAlpha = 0.14;
            ctx.lineWidth = 1 / zoom;
            ctx.beginPath();
            for (let x = sx0; x <= sx1; x += subStep) {
                ctx.moveTo(x, sy0);
                ctx.lineTo(x, sy1);
            }
            for (let y = sy0; y <= sy1; y += subStep) {
                ctx.moveTo(sx0, y);
                ctx.lineTo(sx1, y);
            }
            ctx.stroke();
        }

        // Primary sector boundaries (step > 1 when zoomed far out on huge maps)
        const stride = zoom < 0.12 ? 5 : zoom < 0.22 ? 2 : 1;
        ctx.strokeStyle = accent;
        ctx.globalAlpha = 0.3;
        ctx.lineWidth = Math.max(1, 1.4 / zoom);
        ctx.beginPath();
        const startC = minC - (minC % stride);
        const startR = minR - (minR % stride);
        for (let c = startC; c <= maxC; c += stride) {
            const x = c * size;
            ctx.moveTo(x, Math.max(0, minR * size));
            ctx.lineTo(x, Math.min(worldH, maxR * size));
        }
        for (let r = startR; r <= maxR; r += stride) {
            const y = r * size;
            ctx.moveTo(Math.max(0, minC * size), y);
            ctx.lineTo(Math.min(worldW, maxC * size), y);
        }
        // Outer galaxy frame
        ctx.rect(0, 0, worldW, worldH);
        ctx.stroke();

        // Sector labels
        if (zoom >= 0.18) {
            ctx.fillStyle = accent;
            ctx.globalAlpha = zoom < 0.45 ? 0.58 : 0.36;
            const fontPx = Math.max(11, Math.round(13 / Math.min(1, zoom)));
            ctx.font = `700 ${fontPx}px "IBM Plex Mono", monospace`;
            const labelStride = zoom < 0.28 ? 2 : 1;
            for (let r = minR; r < Math.min(mapSize, maxR); r += labelStride) {
                for (let c = minC; c < Math.min(mapSize, maxC); c += labelStride) {
                    ctx.fillText(`${sectorColToLabel(c)}${r + 1}`, c * size + 10, r * size + fontPx + 6);
                }
            }
        }
        ctx.globalAlpha = 1;
    }

    private drawTerrain(ctx: CanvasRenderingContext2D, kind: string, x: number, y: number, radius: number, seed: number, nowMs: number): void {
        ctx.save();
        if (kind === 'nebula') {
            ctx.fillStyle = 'rgba(60, 145, 138, 0.08)';
            ctx.beginPath();
            ctx.arc(x, y, radius, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = 'rgba(72, 210, 200, 0.24)';
            ctx.setLineDash([6, 6]);
            ctx.stroke();
            ctx.setLineDash([]);
            ctx.fillStyle = 'rgba(72, 210, 200, 0.2)';
            for (let i = 0; i < 28; i++) {
                const a = ((seed + i * 73) % 360) * (Math.PI / 180);
                const d = (((seed * 13 + i * 29) % 100) / 100) * radius * 0.88;
                ctx.fillRect(Math.round(x + Math.cos(a) * d), Math.round(y + Math.sin(a) * d), 4, 4);
            }
        } else if (kind === 'dust') {
            ctx.fillStyle = 'rgba(186, 124, 42, 0.08)';
            ctx.beginPath();
            ctx.arc(x, y, radius, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = 'rgba(255, 176, 32, 0.24)';
            ctx.setLineDash([3, 5]);
            ctx.stroke();
            ctx.setLineDash([]);
            ctx.fillStyle = 'rgba(255, 176, 32, 0.22)';
            for (let i = 0; i < 24; i++) {
                const a = ((seed + i * 97) % 360) * (Math.PI / 180);
                const d = (((seed * 17 + i * 31) % 100) / 100) * radius * 0.88;
                ctx.fillRect(Math.round(x + Math.cos(a) * d), Math.round(y + Math.sin(a) * d), 3, 3);
            }
        } else {
            const pulse = 0.8 + Math.sin(nowMs * 0.005) * 0.2;
            ctx.strokeStyle = `rgba(140, 210, 240, ${0.24 * pulse})`;
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            ctx.arc(x, y, radius, 0, Math.PI * 2);
            ctx.stroke();
        }
        ctx.restore();
    }

    private drawWormholeNode(ctx: CanvasRenderingContext2D, x: number, y: number, collapsed: boolean, nowMs: number): void {
        const s = 10;
        ctx.save();
        ctx.translate(x, y);
        if (!collapsed) ctx.rotate(nowMs * 0.0018);
        ctx.strokeStyle = collapsed ? '#663c44' : '#b68cff';
        ctx.lineWidth = 2;
        ctx.strokeRect(-s, -s, s * 2, s * 2);
        if (!collapsed) {
            ctx.fillStyle = '#251c33';
            ctx.fillRect(-5, -5, 10, 10);
            ctx.fillStyle = '#e5d4ff';
            ctx.fillRect(-2, -2, 4, 4);
        }
        ctx.restore();
    }

    private drawSensorRanges(ctx: CanvasRenderingContext2D, view: PlayerViewState, accent: string): void {
        ctx.save();
        for (const b of view.buildings) {
            if (!b.isOwn || !b.completed) continue;
            const def = BUILDING_MAP[b.defId];
            if (def?.sensorRange) {
                ctx.strokeStyle = def.isActiveRadar ? 'rgba(255, 176, 32, 0.35)' : accent;
                ctx.globalAlpha = def.isActiveRadar ? 0.55 : 0.16;
                ctx.lineWidth = 1.5;
                ctx.setLineDash([8, 8]);
                ctx.beginPath();
                ctx.arc(b.x, b.y, def.sensorRange, 0, Math.PI * 2);
                ctx.stroke();
            }
            if (def?.gravRange) {
                ctx.strokeStyle = '#c478ff';
                ctx.globalAlpha = 0.18;
                ctx.setLineDash([4, 10]);
                ctx.beginPath();
                ctx.arc(b.x, b.y, def.gravRange, 0, Math.PI * 2);
                ctx.stroke();
            }
        }
        ctx.restore();
    }

    private drawBroadcastBearings(ctx: CanvasRenderingContext2D, view: PlayerViewState): void {
        const recent = view.inbox.slice(-6);
        ctx.save();
        for (const msg of recent) {
            if (msg.bearingSpreadRad <= 0) continue;
            const len = 760;
            ctx.fillStyle = msg.medium === 'grav_wave' ? 'rgba(196, 120, 255, 0.08)' : 'rgba(255, 176, 32, 0.07)';
            ctx.beginPath();
            ctx.moveTo(msg.receiverX, msg.receiverY);
            ctx.arc(msg.receiverX, msg.receiverY, len, msg.bearingRad - msg.bearingSpreadRad, msg.bearingRad + msg.bearingSpreadRad);
            ctx.closePath();
            ctx.fill();

            ctx.strokeStyle = msg.medium === 'grav_wave' ? 'rgba(196, 120, 255, 0.42)' : 'rgba(255, 176, 32, 0.42)';
            ctx.lineWidth = 1;
            ctx.setLineDash([6, 6]);
            ctx.beginPath();
            ctx.moveTo(msg.receiverX, msg.receiverY);
            ctx.lineTo(msg.receiverX + Math.cos(msg.bearingRad) * len, msg.receiverY + Math.sin(msg.bearingRad) * len);
            ctx.stroke();
            ctx.setLineDash([]);

            if (msg.triangulatedX !== undefined && msg.triangulatedY !== undefined) {
                ctx.strokeStyle = '#ffb020';
                ctx.strokeRect(msg.triangulatedX - 18, msg.triangulatedY - 18, 36, 36);
            }
        }
        ctx.restore();
    }

    private drawStar(ctx: CanvasRenderingContext2D, star: VisibleStar, isStrategic: boolean, isMicro: boolean, overlay: RenderOverlayState, nowMs: number, zoom: number): void {
        const elevOffset = -star.z * DEPTH_SCALE_Y;
        const drawX = star.x;
        const drawY = star.y + elevOffset;
        const isSelected = overlay.selectedStarId === star.id;
        const isHovered = overlay.hoveredStarId === star.id;

        if (!isStrategic && Math.abs(elevOffset) > 4) {
            ctx.save();
            ctx.strokeStyle = star.visibleOwnerColor ?? 'rgba(170, 170, 170, 0.3)';
            ctx.globalAlpha = 0.42;
            ctx.lineWidth = 1 / zoom;
            ctx.beginPath();
            ctx.moveTo(star.x, star.y);
            ctx.lineTo(drawX, drawY);
            ctx.stroke();
            ctx.fillStyle = star.visibleOwnerColor ?? '#7a7a7a';
            ctx.fillRect(Math.round(star.x - 2), Math.round(star.y - 2), 4, 4);
            ctx.restore();
        }

        if (isStrategic) {
            const s = star.isCoreworld ? Math.max(12, 8 / zoom) : Math.max(6, 5 / zoom);
            ctx.save();
            const starTint = star.starClass === 'yellow' ? '#ffd86b'
                : star.starClass === 'blue' ? '#80d8ff'
                : star.starClass === 'red' ? '#ff734d'
                : star.starClass === 'pulsar' ? '#6beeff'
                : '#ff9642';
            ctx.strokeStyle = star.destroyed ? '#555' : (star.visibleOwnerColor ?? (star.intelLevel === 'none' ? '#585858' : starTint));
            ctx.fillStyle = star.destroyed ? '#1c1818' : (star.visibleOwnerColor ?? (star.intelLevel === 'none' ? '#262626' : starTint));
            ctx.lineWidth = Math.max(1.2, 1.8 / zoom);
            if (star.isCoreworld) {
                ctx.strokeRect(drawX - s, drawY - s, s * 2, s * 2);
                ctx.fillRect(drawX - s * 0.45, drawY - s * 0.45, s * 0.9, s * 0.9);
            } else {
                // 4-point pixel star cross in strategic view
                ctx.fillRect(drawX - s * 0.4, drawY - s * 0.4, s * 0.8, s * 0.8);
                if (star.visibleOwnerColor) {
                    ctx.strokeRect(drawX - s * 0.85, drawY - s * 0.85, s * 1.7, s * 1.7);
                }
            }
            if (isSelected || isHovered) {
                ctx.strokeStyle = isSelected ? overlay.accentHex : '#ffffff';
                ctx.strokeRect(drawX - s - 4, drawY - s - 4, (s + 4) * 2, (s + 4) * 2);
            }
            if (star.anomalyDetected) {
                ctx.strokeStyle = '#ffb020';
                ctx.strokeRect(drawX - s - 3, drawY - s - 3, (s + 3) * 2, (s + 3) * 2);
            }
            if (zoom >= 0.24 || isSelected || isHovered || star.isCoreworld) {
                ctx.fillStyle = '#e0e0e0';
                ctx.font = `${Math.round(10 / zoom)}px "IBM Plex Mono", monospace`;
                ctx.fillText(star.coord, drawX + s + 4, drawY + 4);
            }
            ctx.restore();
            return;
        }

        // Mid & Micro scale: glowing pixel-art star with orbiting planets
        const starSprite = getStarSprite(star.starClass, star.seed, star.destroyed, star.flattened2D);
        const starDrawSize = isMicro ? 38 : 32;
        const pCount = star.destroyed || star.flattened2D ? 0 : (star.planetCount ?? (star.starClass === 'black_hole' ? 0 : 2));

        ctx.save();
        if (star.intelLevel === 'none') ctx.globalAlpha = 0.5;

        // Draw faint orbital tracks behind star
        for (let i = 0; i < pCount; i++) {
            const orbitR = 20 + i * 9;
            ctx.strokeStyle = 'rgba(200, 200, 200, 0.14)';
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.ellipse(drawX, drawY, orbitR, orbitR * 0.78, 0, 0, Math.PI * 2);
            ctx.stroke();
        }

        // Draw central star
        ctx.drawImage(starSprite, Math.round(drawX - starDrawSize / 2), Math.round(drawY - starDrawSize / 2), starDrawSize, starDrawSize);

        // Draw orbiting pixel-art planets
        for (let i = 0; i < pCount; i++) {
            const orbitR = 20 + i * 9;
            const speed = (0.00055 - i * 0.00012) * (i % 2 === 0 ? 1 : -1);
            const phase = ((star.seed + i * 137) % 628) / 100;
            const ang = phase + nowMs * speed;
            const px = drawX + Math.cos(ang) * orbitR;
            const py = drawY + Math.sin(ang) * orbitR * 0.78;
            const pType: PlanetType = i === 0
                ? star.planetType
                : SECONDARY_PLANETS[(star.seed + i * 3) % SECONDARY_PLANETS.length];
            const pSprite = getMiniPlanetSprite(pType, star.seed + i * 19);
            const ps = i === 0 ? (isMicro ? 14 : 12) : (isMicro ? 11 : 9);
            ctx.drawImage(pSprite, Math.round(px - ps / 2), Math.round(py - ps / 2), ps, ps);
        }

        ctx.globalAlpha = 1;

        const frameHalf = Math.max(22, 18 + pCount * 7);
        if (star.visibleOwnerColor) {
            ctx.strokeStyle = star.visibleOwnerColor;
            ctx.lineWidth = star.isCoreworld ? 2.2 : 1.4;
            ctx.strokeRect(Math.round(drawX - frameHalf), Math.round(drawY - frameHalf), frameHalf * 2, frameHalf * 2);
            if (star.isCoreworld) {
                const c = frameHalf + 4;
                ctx.strokeRect(Math.round(drawX - c), Math.round(drawY - c), c * 2, c * 2);
            }
        }

        if (star.radarExposed || star.anomalyDetected) {
            const blink = Math.floor(nowMs / 450) % 2 === 0;
            ctx.strokeStyle = star.radarExposed ? '#ff4d5e' : '#ffb020';
            ctx.lineWidth = 1.5;
            if (blink) {
                const r = frameHalf + 6;
                ctx.strokeRect(Math.round(drawX - r), Math.round(drawY - r), r * 2, r * 2);
            }
        }

        if (isSelected || isHovered) {
            ctx.strokeStyle = isSelected ? overlay.accentHex : '#e6e6e6';
            ctx.lineWidth = 1.5 / Math.min(1, zoom);
            const r = frameHalf + 5;
            ctx.strokeRect(Math.round(drawX - r), Math.round(drawY - r), r * 2, r * 2);
        }

        // Colony HP bar when owned & damaged
        if (star.ownerId && star.colonyHp < star.colonyMaxHp && !star.destroyed) {
            const bw = 38;
            const ratio = Math.max(0, star.colonyHp / star.colonyMaxHp);
            ctx.fillStyle = '#121212';
            ctx.fillRect(drawX - bw / 2, drawY - frameHalf - 10, bw, 4);
            ctx.fillStyle = star.visibleOwnerColor ?? '#39ff88';
            ctx.fillRect(drawX - bw / 2, drawY - frameHalf - 10, Math.round(bw * ratio), 4);
        }

        // Coordinate & concise tag
        ctx.fillStyle = star.intelLevel === 'none' ? '#7a7a7a' : '#e6e6e6';
        ctx.font = '600 11px "IBM Plex Mono", monospace';
        ctx.fillText(star.coord, Math.round(drawX - 18), Math.round(drawY + frameHalf + 13));
        if (star.isCoreworld) {
            ctx.fillStyle = star.visibleOwnerColor ?? overlay.accentHex;
            ctx.font = '700 9px "IBM Plex Mono", monospace';
            ctx.fillText('CORE', Math.round(drawX - 12), Math.round(drawY - frameHalf - 6));
        } else if (star.planetType === 'megastructure' && star.intelLevel !== 'none') {
            ctx.fillStyle = '#2ee8ff';
            ctx.font = '700 9px "IBM Plex Mono", monospace';
            ctx.fillText('MEGA', Math.round(drawX - 12), Math.round(drawY - frameHalf - 6));
        } else if (star.starClass === 'black_hole') {
            ctx.fillStyle = '#ff9840';
            ctx.font = '700 9px "IBM Plex Mono", monospace';
            ctx.fillText('BH', Math.round(drawX - 6), Math.round(drawY - frameHalf - 6));
        }
        ctx.restore();
    }

    private drawBuilding(ctx: CanvasRenderingContext2D, b: VisibleBuilding, bx: number, by: number, isStrategic: boolean, selected: boolean, zoom: number): void {
        const def = BUILDING_MAP[b.defId];
        const s = isStrategic ? 6 : 7;
        ctx.save();
        ctx.fillStyle = b.completed ? b.visibleColor : '#1a1a1a';
        ctx.strokeStyle = selected ? '#ffffff' : b.visibleColor;
        ctx.lineWidth = selected ? 2 / Math.min(1, zoom) : 1.4;

        if (!b.completed) ctx.setLineDash([3, 2]);
        ctx.fillRect(Math.round(bx - s), Math.round(by - s), s * 2, s * 2);
        ctx.strokeRect(Math.round(bx - s), Math.round(by - s), s * 2, s * 2);
        ctx.setLineDash([]);

        if (!isStrategic) {
            ctx.fillStyle = '#0a0a0a';
            ctx.fillRect(Math.round(bx - 3), Math.round(by - 3), 6, 6);
            ctx.fillStyle = def?.isSuperweapon ? '#ff4d5e' : '#ffffff';
            ctx.fillRect(Math.round(bx - 1), Math.round(by - 1), 2, 2);

            if (!b.completed) {
                const ratio = b.apProgress / Math.max(1, b.apRequired);
                ctx.fillStyle = '#121212';
                ctx.fillRect(bx - 12, by - s - 7, 24, 3);
                ctx.fillStyle = '#ffb020';
                ctx.fillRect(bx - 12, by - s - 7, Math.round(24 * ratio), 3);
            } else if (b.prodQueue.length > 0) {
                const item = b.prodQueue[0];
                const ratio = 1 - item.remainingSec / Math.max(0.1, item.totalSec);
                ctx.fillStyle = '#121212';
                ctx.fillRect(bx - 12, by - s - 7, 24, 3);
                ctx.fillStyle = '#2ee8ff';
                ctx.fillRect(bx - 12, by - s - 7, Math.round(24 * ratio), 3);
            }
            if (zoom >= 0.85) {
                ctx.fillStyle = '#d4d4d4';
                ctx.font = '600 9px "IBM Plex Mono", monospace';
                ctx.fillText(def?.shortName ?? b.defId, bx - 16, by + s + 10);
            }
        }
        ctx.restore();
    }

    private drawShip(ctx: CanvasRenderingContext2D, ship: VisibleShip, isStrategic: boolean, isMicro: boolean, selected: boolean, zoom: number): void {
        ctx.save();
        // Full queued waypoint vector chain for selected own ships
        if (selected && ship.order && ship.order.type !== 'idle') {
            const chain = [ship.order, ...(ship.orderQueue ?? [])];
            ctx.strokeStyle = ship.order.type.startsWith('attack') ? '#ff4d5e' : ship.visibleColor;
            ctx.globalAlpha = 0.72;
            ctx.lineWidth = Math.max(1, 1.3 / Math.min(1, zoom));
            ctx.setLineDash([5 / Math.max(0.25, zoom), 4 / Math.max(0.25, zoom)]);
            ctx.beginPath();
            ctx.moveTo(ship.x, ship.y);
            for (const step of chain) {
                ctx.lineTo(step.x, step.y);
            }
            ctx.stroke();
            ctx.setLineDash([]);

            const markerR = Math.max(3, 3.5 / Math.min(1, zoom));
            chain.forEach((step, idx) => {
                ctx.fillStyle = step.type.startsWith('attack') ? '#ff4d5e' : ship.visibleColor;
                ctx.fillRect(step.x - markerR, step.y - markerR, markerR * 2, markerR * 2);
                if (chain.length > 1) {
                    ctx.fillStyle = '#ffffff';
                    ctx.font = `700 ${Math.max(9, Math.round(10 / Math.min(1, zoom)))}px "IBM Plex Mono", monospace`;
                    ctx.fillText(String(idx + 1), step.x + markerR + 2, step.y + 3);
                }
            });
            ctx.globalAlpha = 1;
        }

        if (isStrategic || ship.intelOnly) {
            const r = Math.max(5, 5.5 / zoom);
            ctx.translate(ship.x, ship.y);
            ctx.fillStyle = ship.intelOnly ? '#ffb020' : ship.visibleColor;
            ctx.beginPath();
            ctx.moveTo(0, -r);
            ctx.lineTo(r, 0);
            ctx.lineTo(0, r);
            ctx.lineTo(-r, 0);
            ctx.closePath();
            ctx.fill();
            if (selected) {
                ctx.strokeStyle = '#ffffff';
                ctx.lineWidth = 1.5 / zoom;
                ctx.strokeRect(-r - 3, -r - 3, (r + 3) * 2, (r + 3) * 2);
            }
            ctx.restore();
            return;
        }

        const sprite = getShipSprite(ship.defId, ship.visibleColor);
        const scale = isMicro ? 1.15 : 0.9;
        ctx.translate(Math.round(ship.x), Math.round(ship.y));
        ctx.rotate(ship.angle);
        ctx.drawImage(sprite, -sprite.width * scale / 2, -sprite.height * scale / 2, sprite.width * scale, sprite.height * scale);
        ctx.rotate(-ship.angle);

        if (selected) {
            ctx.strokeStyle = '#ffffff';
            ctx.lineWidth = 1.4;
            ctx.strokeRect(-14, -14, 28, 28);
        }

        if (ship.isOwn && !ship.iffOn) {
            ctx.strokeStyle = '#ffb020';
            ctx.setLineDash([2, 2]);
            ctx.strokeRect(-11, -11, 22, 22);
            ctx.setLineDash([]);
        }

        if (isMicro || selected || ship.hp < ship.maxHp) {
            const bw = 22;
            ctx.fillStyle = '#121212';
            ctx.fillRect(-bw / 2, -18, bw, 3);
            ctx.fillStyle = ship.visibleColor;
            ctx.fillRect(-bw / 2, -18, Math.round(bw * Math.max(0, ship.hp / ship.maxHp)), 3);
            if (ship.maxShield > 0 && ship.shield > 0) {
                ctx.fillStyle = '#2ee8ff';
                ctx.fillRect(-bw / 2, -21, Math.round(bw * Math.max(0, ship.shield / ship.maxShield)), 2);
            }
        }
        ctx.restore();
    }

    renderMinimap(canvas: HTMLCanvasElement, view: PlayerViewState, cam: CameraState, mainCanvas: HTMLCanvasElement, accentHex: string): void {
        const ctx = canvas.getContext('2d')!;
        const w = canvas.width;
        const h = canvas.height;
        const mapSize = view.settings.mapSize || CONFIG.GALAXY.DEFAULT_MAP_SIZE;
        const worldW = getWorldWidth(mapSize);
        const worldH = getWorldHeight(mapSize);
        const sx = w / worldW;
        const sy = h / worldH;

        const now = performance.now();
        const cacheKey = `${mapSize}_${view.stars.length}_${view.turn}_${accentHex}_${w}x${h}`;
        if (!this.minimapCache || this.minimapCacheKey !== cacheKey || now - this.minimapLastBuildMs > 400) {
            if (!this.minimapCache) this.minimapCache = document.createElement('canvas');
            this.minimapCache.width = w;
            this.minimapCache.height = h;
            const mctx = this.minimapCache.getContext('2d')!;
            mctx.fillStyle = '#0d0d0d';
            mctx.fillRect(0, 0, w, h);

            const gridStride = mapSize > 36 ? 10 : mapSize > 18 ? 6 : 3;
            mctx.strokeStyle = accentHex;
            mctx.globalAlpha = 0.2;
            mctx.lineWidth = 1;
            for (let c = gridStride; c < mapSize; c += gridStride) {
                const x = Math.round(c * CONFIG.GALAXY.SECTOR_SIZE * sx) + 0.5;
                mctx.beginPath();
                mctx.moveTo(x, 0);
                mctx.lineTo(x, h);
                mctx.stroke();
            }
            for (let r = gridStride; r < mapSize; r += gridStride) {
                const y = Math.round(r * CONFIG.GALAXY.SECTOR_SIZE * sy) + 0.5;
                mctx.beginPath();
                mctx.moveTo(0, y);
                mctx.lineTo(w, y);
                mctx.stroke();
            }
            mctx.globalAlpha = 1;

            for (const t of view.terrain) {
                mctx.fillStyle = t.kind === 'nebula' ? 'rgba(72,210,200,0.16)' : t.kind === 'dust' ? 'rgba(255,176,32,0.16)' : 'rgba(140,210,240,0.2)';
                mctx.beginPath();
                mctx.arc(t.x * sx, t.y * sy, Math.max(1.5, t.radius * sx), 0, Math.PI * 2);
                mctx.fill();
            }

            const dotSz = mapSize > 45 ? 1 : 2;
            for (const s of view.stars) {
                mctx.fillStyle = s.destroyed ? '#444444' : (s.visibleOwnerColor ?? (s.intelLevel === 'none' ? '#444444' : '#969696'));
                const sz = s.isCoreworld ? Math.max(3, dotSz + 2) : dotSz;
                mctx.fillRect(Math.round(s.x * sx - sz / 2), Math.round(s.y * sy - sz / 2), sz, sz);
            }

            this.minimapCacheKey = cacheKey;
            this.minimapLastBuildMs = now;
        }

        ctx.drawImage(this.minimapCache, 0, 0);

        for (const u of view.ships) {
            ctx.fillStyle = u.intelOnly ? '#ffb020' : u.visibleColor;
            ctx.fillRect(Math.round(u.x * sx), Math.round(u.y * sy), 2, 2);
        }

        for (const p of view.projectiles) {
            ctx.fillStyle = '#ff4d5e';
            ctx.fillRect(Math.round(p.x * sx - 1), Math.round(p.y * sy - 1), 3, 3);
        }

        const mainRect = mainCanvas.getBoundingClientRect();
        const vw = (mainRect.width / cam.zoom) * sx;
        const vh = (mainRect.height / cam.zoom) * sy;
        const vx = cam.x * sx - vw / 2;
        const vy = cam.y * sy - vh / 2;
        ctx.strokeStyle = accentHex;
        ctx.lineWidth = 1;
        ctx.strokeRect(Math.round(vx) + 0.5, Math.round(vy) + 0.5, Math.max(4, Math.round(vw)), Math.max(4, Math.round(vh)));
    }
}

export function getShipLabel(defId: string): string {
    return SHIP_MAP[defId]?.name ?? defId;
}
