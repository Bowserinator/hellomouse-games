/** Canvas confetti bursts for reveals, bonuses, and the finale podium. */

interface Piece {
    x: number;
    y: number;
    vx: number;
    vy: number;
    size: number;
    rotation: number;
    spin: number;
    color: string;
    life: number;
    maxLife: number;
    shape: 'rect' | 'circle' | 'star';
}

const COLORS = ['#ffd166', '#ff4d6d', '#00d4aa', '#2ec4ff', '#ff9f1c', '#a855f7', '#fff8eb'];

export class Confetti {
    private canvas: HTMLCanvasElement;
    private ctx: CanvasRenderingContext2D;
    private pieces: Array<Piece> = [];
    private rafId = 0;
    private lastTime = 0;

    constructor(canvas: HTMLCanvasElement) {
        this.canvas = canvas;
        this.ctx = canvas.getContext('2d') as CanvasRenderingContext2D;
        this.resize();
        window.addEventListener('resize', () => this.resize());
    }

    private resize(): void {
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        this.canvas.width = Math.floor(window.innerWidth * dpr);
        this.canvas.height = Math.floor(window.innerHeight * dpr);
        this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    burst(originX = 0.5, originY = 0.38, count = 65): void {
        if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
        const x = window.innerWidth * originX;
        const y = window.innerHeight * originY;
        const shapes: Array<Piece['shape']> = ['rect', 'circle', 'star'];
        for (let i = 0; i < count; i++) {
            const angle = Math.random() * Math.PI * 2;
            const speed = 220 + Math.random() * 520;
            this.pieces.push({
                x,
                y,
                vx: Math.cos(angle) * speed,
                vy: Math.sin(angle) * speed - 220,
                size: 7 + Math.random() * 7,
                rotation: Math.random() * Math.PI * 2,
                spin: (Math.random() - 0.5) * 14,
                color: COLORS[i % COLORS.length],
                life: 0,
                maxLife: 1.4 + Math.random() * 0.9,
                shape: shapes[i % shapes.length]
            });
        }
        if (!this.rafId) {
            this.lastTime = performance.now();
            this.rafId = requestAnimationFrame(now => this.frame(now));
        }
    }

    celebrate(): void {
        this.burst(0.25, 0.35, 55);
        this.burst(0.75, 0.35, 55);
        setTimeout(() => this.burst(0.5, 0.28, 70), 320);
    }

    private frame(now: number): void {
        const dt = Math.min(0.05, (now - this.lastTime) / 1000);
        this.lastTime = now;
        this.ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);

        this.pieces = this.pieces.filter(p => {
            p.life += dt;
            if (p.life >= p.maxLife) return false;
            p.vy += 860 * dt;
            p.vx *= 0.985;
            p.x += p.vx * dt;
            p.y += p.vy * dt;
            p.rotation += p.spin * dt;
            const alpha = Math.max(0, 1 - Math.pow(p.life / p.maxLife, 1.8));
            this.ctx.save();
            this.ctx.globalAlpha = alpha;
            this.ctx.translate(p.x, p.y);
            this.ctx.rotate(p.rotation);
            this.ctx.fillStyle = p.color;
            if (p.shape === 'circle') {
                this.ctx.beginPath();
                this.ctx.arc(0, 0, p.size * 0.48, 0, Math.PI * 2);
                this.ctx.fill();
            } else if (p.shape === 'star') {
                this.ctx.beginPath();
                for (let i = 0; i < 8; i++) {
                    const r = i % 2 === 0 ? p.size * 0.6 : p.size * 0.25;
                    const a = (i * Math.PI) / 4;
                    if (i === 0) this.ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
                    else this.ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
                }
                this.ctx.closePath();
                this.ctx.fill();
            } else {
                this.ctx.fillRect(-p.size / 2, -p.size * 0.32, p.size, p.size * 0.64);
            }
            this.ctx.restore();
            return true;
        });

        if (this.pieces.length > 0) {
            this.rafId = requestAnimationFrame(next => this.frame(next));
        } else {
            this.rafId = 0;
        }
    }
}
