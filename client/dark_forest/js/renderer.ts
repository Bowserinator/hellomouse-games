/** Optimized 2.5D galaxy canvas renderer with strategic zoom, pixel-art LODs, and minimap. */

import { BUILDING_MAP, CONFIG, getPlayerColor, getWorldHeight, getWorldWidth, SHIP_MAP } from './config.js';
import { getPlanetSprite, getShipSprite } from './sprites.js';
import type { PlayerViewState, VisibleBuilding, VisibleShip, VisibleStar } from './types.js';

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

const SECTOR_LETTERS = ['A', 'B', 'C', 'D', 'E', 'F'];
const DEPTH_SCALE_Y = 0.42;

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

export class GalaxyRenderer {
    private starfield: Array<{ x: number; y: number; s: number; a: number }> = [];

    constructor() {
        const w = getWorldWidth();
        const h = getWorldHeight();
        let seed = 918273;
        const rand = (): number => {
            seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
            return seed / 4294967296;
        };
        for (let i = 0; i < 420; i++) {
            this.starfield.push({
                x: rand() * w,
                y: rand() * h,
                s: rand() > 0.82 ? 2 : 1,
                a: 0.14 + rand() * 0.34
            });
        }
    }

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

        // Deep terminal space backdrop
        ctx.fillStyle = '#040709';
        ctx.fillRect(0, 0, w, h);

        const worldW = getWorldWidth();
        const worldH = getWorldHeight();
        const viewLeft = cam.x - (w / 2) / cam.zoom - 260;
        const viewRight = cam.x + (w / 2) / cam.zoom + 260;
        const viewTop = cam.y - (h / 2) / cam.zoom - 260;
        const viewBottom = cam.y + (h / 2) / cam.zoom + 260;

        const isStrategic = cam.zoom < CONFIG.CAMERA.STRATEGIC_ZOOM_THRESHOLD;
        const isMicro = cam.zoom >= CONFIG.CAMERA.MICRO_ZOOM_THRESHOLD;

        ctx.save();
        ctx.translate(w / 2, h / 2);
        ctx.scale(cam.zoom, cam.zoom);
        ctx.translate(-cam.x, -cam.y);

        // Background starfield
        ctx.fillStyle = '#d4e6f5';
        for (const sf of this.starfield) {
            if (sf.x < viewLeft || sf.x > viewRight || sf.y < viewTop || sf.y > viewBottom) continue;
            ctx.globalAlpha = sf.a;
            ctx.fillRect(Math.round(sf.x), Math.round(sf.y), sf.s, sf.s);
        }
        ctx.globalAlpha = 1;

        // Pixelated galactic sector grid tinted with player's accent
        this.drawSectorGrid(ctx, worldW, worldH, overlay.accentHex, overlay.accentDim, cam.zoom);

        // Cosmic topography: nebulae, dust clouds, pulsar radiation zones
        for (const t of view.terrain) {
            if (t.x + t.radius < viewLeft || t.x - t.radius > viewRight || t.y + t.radius < viewTop || t.y - t.radius > viewBottom) continue;
            this.drawTerrain(ctx, t.kind, t.x, t.y, t.radius, t.seed, nowMs);
        }

        // Sensor & telescope rings
        if (overlay.showSensors) {
            this.drawSensorRanges(ctx, view, overlay.accentHex);
        }

        // Broadcast bearing cones & triangulation markers
        if (overlay.showBearings) {
            this.drawBroadcastBearings(ctx, view);
        }

        // Broadcast propagating waves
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

        // Stars (sorted back-to-front for 2.5D elevation stems)
        for (const star of view.stars) {
            if (star.x < viewLeft || star.x > viewRight || star.y < viewTop || star.y > viewBottom) continue;
            this.drawStar(ctx, star, isStrategic, isMicro, overlay, nowMs, cam.zoom);
        }

        // Wrecks
        for (const wreck of view.wrecks) {
            if (wreck.x < viewLeft || wreck.x > viewRight || wreck.y < viewTop || wreck.y > viewBottom) continue;
            ctx.fillStyle = '#ffb020';
            ctx.fillRect(Math.round(wreck.x - 4), Math.round(wreck.y - 4), 3, 3);
            ctx.fillRect(Math.round(wreck.x + 2), Math.round(wreck.y), 3, 2);
            ctx.fillStyle = '#9aa8b8';
            ctx.fillRect(Math.round(wreck.x - 1), Math.round(wreck.y + 2), 2, 2);
        }

        // Orbital buildings
        for (const b of view.buildings) {
            if (b.x < viewLeft || b.x > viewRight || b.y < viewTop || b.y > viewBottom) continue;
            this.drawBuilding(ctx, b, isStrategic, overlay.selectedBuildingId === b.id, cam.zoom);
        }

        // Ships & waypoint lines
        for (const ship of view.ships) {
            if (ship.x < viewLeft || ship.x > viewRight || ship.y < viewTop || ship.y > viewBottom) continue;
            this.drawShip(ctx, ship, isStrategic, isMicro, overlay.selectedShipIds.has(ship.id), cam.zoom);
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
            const star = view.stars.find(s => s.id === overlay.placementMode!.starId);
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
            ctx.globalAlpha = 0.12;
            ctx.fillRect(bx, by, bw, bh);
            ctx.globalAlpha = 1;
            ctx.strokeStyle = overlay.accentHex;
            ctx.lineWidth = 1;
            ctx.strokeRect(bx + 0.5, by + 0.5, bw, bh);
        }

        ctx.restore();
    }

    private drawSectorGrid(ctx: CanvasRenderingContext2D, worldW: number, worldH: number, accent: string, dim: string, zoom: number): void {
        const size = CONFIG.GALAXY.SECTOR_SIZE;
        const subStep = size / 4;

        // Sub-grid pixel ticks
        if (zoom >= 0.45) {
            ctx.strokeStyle = dim;
            ctx.globalAlpha = 0.16;
            ctx.lineWidth = 1 / zoom;
            ctx.beginPath();
            for (let x = 0; x <= worldW; x += subStep) {
                ctx.moveTo(x, 0);
                ctx.lineTo(x, worldH);
            }
            for (let y = 0; y <= worldH; y += subStep) {
                ctx.moveTo(0, y);
                ctx.lineTo(worldW, y);
            }
            ctx.stroke();
        }

        // Primary sector boundaries
        ctx.strokeStyle = accent;
        ctx.globalAlpha = 0.34;
        ctx.lineWidth = Math.max(1, 1.5 / zoom);
        ctx.beginPath();
        for (let c = 0; c <= CONFIG.GALAXY.SECTOR_COLS; c++) {
            const x = c * size;
            ctx.moveTo(x, 0);
            ctx.lineTo(x, worldH);
        }
        for (let r = 0; r <= CONFIG.GALAXY.SECTOR_ROWS; r++) {
            const y = r * size;
            ctx.moveTo(0, y);
            ctx.lineTo(worldW, y);
        }
        ctx.stroke();

        // Sector labels (A1 .. F4)
        ctx.fillStyle = accent;
        ctx.globalAlpha = zoom < 0.48 ? 0.65 : 0.38;
        const fontPx = Math.max(12, Math.round(14 / Math.min(1, zoom)));
        ctx.font = `700 ${fontPx}px "IBM Plex Mono", monospace`;
        for (let r = 0; r < CONFIG.GALAXY.SECTOR_ROWS; r++) {
            for (let c = 0; c < CONFIG.GALAXY.SECTOR_COLS; c++) {
                ctx.fillText(`${SECTOR_LETTERS[c]}${r + 1}`, c * size + 10, r * size + fontPx + 6);
            }
        }
        ctx.globalAlpha = 1;
    }

    private drawTerrain(ctx: CanvasRenderingContext2D, kind: string, x: number, y: number, radius: number, seed: number, nowMs: number): void {
        ctx.save();
        if (kind === 'nebula') {
            ctx.fillStyle = 'rgba(30, 128, 120, 0.08)';
            ctx.beginPath();
            ctx.arc(x, y, radius, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = 'rgba(46, 232, 255, 0.25)';
            ctx.setLineDash([6, 6]);
            ctx.stroke();
            ctx.setLineDash([]);
            // Pixel stipple cloud
            ctx.fillStyle = 'rgba(46, 232, 255, 0.22)';
            for (let i = 0; i < 36; i++) {
                const a = ((seed + i * 73) % 360) * (Math.PI / 180);
                const d = (((seed * 13 + i * 29) % 100) / 100) * radius * 0.88;
                ctx.fillRect(Math.round(x + Math.cos(a) * d), Math.round(y + Math.sin(a) * d), 4, 4);
            }
        } else if (kind === 'dust') {
            ctx.fillStyle = 'rgba(186, 124, 42, 0.08)';
            ctx.beginPath();
            ctx.arc(x, y, radius, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = 'rgba(255, 176, 32, 0.26)';
            ctx.setLineDash([3, 5]);
            ctx.stroke();
            ctx.setLineDash([]);
            ctx.fillStyle = 'rgba(255, 176, 32, 0.24)';
            for (let i = 0; i < 30; i++) {
                const a = ((seed + i * 97) % 360) * (Math.PI / 180);
                const d = (((seed * 17 + i * 31) % 100) / 100) * radius * 0.88;
                ctx.fillRect(Math.round(x + Math.cos(a) * d), Math.round(y + Math.sin(a) * d), 3, 3);
            }
        } else {
            const pulse = 0.8 + Math.sin(nowMs * 0.005) * 0.2;
            ctx.strokeStyle = `rgba(110, 210, 255, ${0.26 * pulse})`;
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
            ctx.fillStyle = '#25144a';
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
                ctx.strokeStyle = def.isActiveRadar ? 'rgba(255, 176, 32, 0.26)' : accent;
                ctx.globalAlpha = def.isActiveRadar ? 0.55 : 0.16;
                ctx.lineWidth = 1.5;
                ctx.setLineDash([8, 8]);
                ctx.beginPath();
                ctx.arc(b.x, b.y, def.sensorRange, 0, Math.PI * 2);
                ctx.stroke();
            }
            if (def?.gravRange) {
                ctx.strokeStyle = '#c478ff';
                ctx.globalAlpha = 0.16;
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

            ctx.strokeStyle = msg.medium === 'grav_wave' ? 'rgba(196, 120, 255, 0.4)' : 'rgba(255, 176, 32, 0.4)';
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

        // 2.5D ecliptic elevation stem connecting 3D star position to 2D sector plane
        if (!isStrategic && Math.abs(elevOffset) > 4) {
            ctx.save();
            ctx.strokeStyle = star.visibleOwnerColor ?? 'rgba(160, 190, 210, 0.35)';
            ctx.globalAlpha = 0.45;
            ctx.lineWidth = 1 / zoom;
            ctx.beginPath();
            ctx.moveTo(star.x, star.y);
            ctx.lineTo(drawX, drawY);
            ctx.stroke();
            ctx.fillStyle = star.visibleOwnerColor ?? '#6d8299';
            ctx.fillRect(Math.round(star.x - 2), Math.round(star.y - 2), 4, 4);
            ctx.restore();
        }

        if (isStrategic) {
            // Crisp simplified strategic icon
            const s = star.isCoreworld ? 16 : 11;
            ctx.save();
            ctx.strokeStyle = star.destroyed ? '#555' : (star.visibleOwnerColor ?? (star.intelLevel === 'none' ? '#4a5a6a' : '#8aa2ba'));
            ctx.fillStyle = star.destroyed ? '#1a1214' : (star.visibleOwnerColor ? star.visibleOwnerColor : '#121a22');
            ctx.lineWidth = Math.max(1.5, 2 / zoom);
            if (star.isCoreworld) {
                ctx.strokeRect(drawX - s, drawY - s, s * 2, s * 2);
                ctx.fillRect(drawX - 6, drawY - 6, 12, 12);
            } else {
                ctx.fillRect(drawX - s / 2, drawY - s / 2, s, s);
                ctx.strokeRect(drawX - s / 2, drawY - s / 2, s, s);
            }
            if (star.anomalyDetected) {
                ctx.strokeStyle = '#ffb020';
                ctx.strokeRect(drawX - s - 4, drawY - s - 4, (s + 4) * 2, (s + 4) * 2);
            }
            ctx.fillStyle = '#dce6f2';
            ctx.font = `${Math.round(11 / zoom)}px "IBM Plex Mono", monospace`;
            ctx.fillText(star.coord, drawX + s + 4, drawY + 4);
            ctx.restore();
            return;
        }

        // Mid & Micro scale: high-resolution pixel-art planet sprite
        const sprite = getPlanetSprite(star.planetType, star.starClass, star.seed, star.destroyed, star.flattened2D);
        const drawSize = isMicro ? 52 : 44;
        ctx.save();
        if (star.intelLevel === 'none') ctx.globalAlpha = 0.45;
        ctx.drawImage(sprite, Math.round(drawX - drawSize / 2), Math.round(drawY - drawSize / 2), drawSize, drawSize);
        ctx.globalAlpha = 1;

        // Owner / Coreworld frame
        if (star.visibleOwnerColor) {
            ctx.strokeStyle = star.visibleOwnerColor;
            ctx.lineWidth = star.isCoreworld ? 2.5 : 1.5;
            const half = drawSize / 2 + 4;
            ctx.strokeRect(Math.round(drawX - half), Math.round(drawY - half), half * 2, half * 2);
            if (star.isCoreworld) {
                const c = half + 4;
                ctx.strokeRect(Math.round(drawX - c), Math.round(drawY - c), c * 2, c * 2);
            }
        }

        // Anomaly / Radar exposure alert brackets
        if (star.radarExposed || star.anomalyDetected) {
            const blink = Math.floor(nowMs / 450) % 2 === 0;
            ctx.strokeStyle = star.radarExposed ? '#ff4d5e' : '#ffb020';
            ctx.lineWidth = 1.5;
            if (blink) {
                const r = drawSize / 2 + 9;
                ctx.strokeRect(Math.round(drawX - r), Math.round(drawY - r), r * 2, r * 2);
            }
        }

        if (isSelected || isHovered) {
            ctx.strokeStyle = isSelected ? overlay.accentHex : '#dce6f2';
            ctx.lineWidth = 1.5 / Math.min(1, zoom);
            const r = drawSize / 2 + 8;
            ctx.strokeRect(Math.round(drawX - r), Math.round(drawY - r), r * 2, r * 2);
        }

        // Colony HP bar when owned & damaged
        if (star.ownerId && star.colonyHp < star.colonyMaxHp && !star.destroyed) {
            const bw = 36;
            const ratio = Math.max(0, star.colonyHp / star.colonyMaxHp);
            ctx.fillStyle = '#090e12';
            ctx.fillRect(drawX - bw / 2, drawY - drawSize / 2 - 12, bw, 4);
            ctx.fillStyle = star.visibleOwnerColor ?? '#39ff88';
            ctx.fillRect(drawX - bw / 2, drawY - drawSize / 2 - 12, Math.round(bw * ratio), 4);
        }

        // Coordinate & concise tag
        ctx.fillStyle = star.intelLevel === 'none' ? '#7a8a99' : '#e6f0f8';
        ctx.font = '600 11px "IBM Plex Mono", monospace';
        ctx.fillText(star.coord, Math.round(drawX - 18), Math.round(drawY + drawSize / 2 + 14));
        if (star.isCoreworld) {
            ctx.fillStyle = star.visibleOwnerColor ?? overlay.accentHex;
            ctx.font = '700 9px "IBM Plex Mono", monospace';
            ctx.fillText('CORE', Math.round(drawX - 12), Math.round(drawY - drawSize / 2 - 7));
        } else if (star.planetType === 'megastructure' && star.intelLevel !== 'none') {
            ctx.fillStyle = '#2ee8ff';
            ctx.font = '700 9px "IBM Plex Mono", monospace';
            ctx.fillText('MEGA', Math.round(drawX - 12), Math.round(drawY - drawSize / 2 - 7));
        } else if (star.starClass === 'black_hole') {
            ctx.fillStyle = '#ff9840';
            ctx.font = '700 9px "IBM Plex Mono", monospace';
            ctx.fillText('BH', Math.round(drawX - 6), Math.round(drawY - drawSize / 2 - 7));
        }
        ctx.restore();
    }

    private drawBuilding(ctx: CanvasRenderingContext2D, b: VisibleBuilding, isStrategic: boolean, selected: boolean, zoom: number): void {
        const def = BUILDING_MAP[b.defId];
        const s = isStrategic ? 6 : 8;
        ctx.save();
        ctx.fillStyle = b.completed ? b.visibleColor : '#121820';
        ctx.strokeStyle = selected ? '#ffffff' : b.visibleColor;
        ctx.lineWidth = selected ? 2 / Math.min(1, zoom) : 1.5;

        if (!b.completed) ctx.setLineDash([3, 2]);
        ctx.fillRect(Math.round(b.x - s), Math.round(b.y - s), s * 2, s * 2);
        ctx.strokeRect(Math.round(b.x - s), Math.round(b.y - s), s * 2, s * 2);
        ctx.setLineDash([]);

        if (!isStrategic) {
            ctx.fillStyle = '#040709';
            ctx.fillRect(Math.round(b.x - 3), Math.round(b.y - 3), 6, 6);
            ctx.fillStyle = def?.isSuperweapon ? '#ff4d5e' : '#ffffff';
            ctx.fillRect(Math.round(b.x - 1), Math.round(b.y - 1), 2, 2);

            if (!b.completed) {
                const ratio = b.apProgress / Math.max(1, b.apRequired);
                ctx.fillStyle = '#090e12';
                ctx.fillRect(b.x - 12, b.y - s - 7, 24, 3);
                ctx.fillStyle = '#ffb020';
                ctx.fillRect(b.x - 12, b.y - s - 7, Math.round(24 * ratio), 3);
            } else if (b.prodQueue.length > 0) {
                const item = b.prodQueue[0];
                const ratio = 1 - item.remainingSec / Math.max(0.1, item.totalSec);
                ctx.fillStyle = '#090e12';
                ctx.fillRect(b.x - 12, b.y - s - 7, 24, 3);
                ctx.fillStyle = '#2ee8ff';
                ctx.fillRect(b.x - 12, b.y - s - 7, Math.round(24 * ratio), 3);
            }
            if (zoom >= 0.85) {
                ctx.fillStyle = '#cdd9e5';
                ctx.font = '600 9px "IBM Plex Mono", monospace';
                ctx.fillText(def?.shortName ?? b.defId, b.x - 16, b.y + s + 10);
            }
        }
        ctx.restore();
    }

    private drawShip(ctx: CanvasRenderingContext2D, ship: VisibleShip, isStrategic: boolean, isMicro: boolean, selected: boolean, zoom: number): void {
        ctx.save();
        // Order vector line for selected own ships
        if (selected && ship.order && ship.order.type !== 'idle') {
            ctx.strokeStyle = ship.order.type.startsWith('attack') ? '#ff4d5e' : ship.visibleColor;
            ctx.globalAlpha = 0.6;
            ctx.lineWidth = 1.2 / Math.min(1, zoom);
            ctx.setLineDash([5 / zoom, 4 / zoom]);
            ctx.beginPath();
            ctx.moveTo(ship.x, ship.y);
            ctx.lineTo(ship.order.x, ship.order.y);
            ctx.stroke();
            ctx.setLineDash([]);
            ctx.globalAlpha = 1;
        }

        if (isStrategic || ship.intelOnly) {
            // Strategic diamond icon
            const r = Math.max(5, 6 / zoom);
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

        // IFF-off stealth indicator on own ships
        if (ship.isOwn && !ship.iffOn) {
            ctx.strokeStyle = '#ffb020';
            ctx.setLineDash([2, 2]);
            ctx.strokeRect(-11, -11, 22, 22);
            ctx.setLineDash([]);
        }

        // HP & shield bars at micro/selected view
        if (isMicro || selected || ship.hp < ship.maxHp) {
            const bw = 22;
            ctx.fillStyle = '#090e12';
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
        const worldW = getWorldWidth();
        const worldH = getWorldHeight();
        const sx = w / worldW;
        const sy = h / worldH;

        ctx.fillStyle = '#04080a';
        ctx.fillRect(0, 0, w, h);

        // Sector grid
        ctx.strokeStyle = accentHex;
        ctx.globalAlpha = 0.22;
        ctx.lineWidth = 1;
        for (let c = 1; c < CONFIG.GALAXY.SECTOR_COLS; c++) {
            const x = Math.round(c * CONFIG.GALAXY.SECTOR_SIZE * sx) + 0.5;
            ctx.beginPath();
            ctx.moveTo(x, 0);
            ctx.lineTo(x, h);
            ctx.stroke();
        }
        for (let r = 1; r < CONFIG.GALAXY.SECTOR_ROWS; r++) {
            const y = Math.round(r * CONFIG.GALAXY.SECTOR_SIZE * sy) + 0.5;
            ctx.beginPath();
            ctx.moveTo(0, y);
            ctx.lineTo(w, y);
            ctx.stroke();
        }
        ctx.globalAlpha = 1;

        for (const t of view.terrain) {
            ctx.fillStyle = t.kind === 'nebula' ? 'rgba(46,232,255,0.16)' : t.kind === 'dust' ? 'rgba(255,176,32,0.16)' : 'rgba(125,232,255,0.22)';
            ctx.beginPath();
            ctx.arc(t.x * sx, t.y * sy, Math.max(2, t.radius * sx), 0, Math.PI * 2);
            ctx.fill();
        }

        for (const s of view.stars) {
            ctx.fillStyle = s.destroyed ? '#444' : (s.visibleOwnerColor ?? (s.intelLevel === 'none' ? '#3d4c5c' : '#8aa2ba'));
            const sz = s.isCoreworld ? 4 : 2;
            ctx.fillRect(Math.round(s.x * sx - sz / 2), Math.round(s.y * sy - sz / 2), sz, sz);
        }

        for (const u of view.ships) {
            ctx.fillStyle = u.intelOnly ? '#ffb020' : u.visibleColor;
            ctx.fillRect(Math.round(u.x * sx), Math.round(u.y * sy), 2, 2);
        }

        for (const p of view.projectiles) {
            ctx.fillStyle = '#ff4d5e';
            ctx.fillRect(Math.round(p.x * sx - 1), Math.round(p.y * sy - 1), 3, 3);
        }

        // Camera viewport rectangle
        const mainRect = mainCanvas.getBoundingClientRect();
        const vw = (mainRect.width / cam.zoom) * sx;
        const vh = (mainRect.height / cam.zoom) * sy;
        const vx = cam.x * sx - vw / 2;
        const vy = cam.y * sy - vh / 2;
        ctx.strokeStyle = accentHex;
        ctx.lineWidth = 1;
        ctx.strokeRect(Math.round(vx) + 0.5, Math.round(vy) + 0.5, Math.round(vw), Math.round(vh));
    }
}

export function getShipLabel(defId: string): string {
    return SHIP_MAP[defId]?.name ?? defId;
}
