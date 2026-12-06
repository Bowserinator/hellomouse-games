/** 3D dice roll and clash duel overlay animations. */

const FACE_ANGLES: ReadonlyArray<[number, number]> = [
    [0, 0],
    [0, -90],
    [-90, 0],
    [90, 0],
    [0, 90],
    [0, 180]
];

function getFinalDiceTransform(value: number): string {
    const [ax, ay] = FACE_ANGLES[value - 1] ?? FACE_ANGLES[0];
    return `rotateX(${720 + ax}deg) rotateY(${720 + ay}deg)`;
}

const PIP_LAYOUTS: ReadonlyArray<ReadonlyArray<number>> = [
    [4],
    [2, 6],
    [2, 4, 6],
    [0, 2, 6, 8],
    [0, 2, 4, 6, 8],
    [0, 2, 3, 5, 6, 8]
];

function createDiceCube(value: number): { scene: HTMLElement; cube: HTMLElement } {
    const scene = document.createElement('div');
    scene.className = 'dice-scene';
    const cube = document.createElement('div');
    cube.className = 'dice-cube';
    cube.style.transform = 'rotateX(45deg) rotateY(45deg)';

    for (let face = 1; face <= 6; face++) {
        const faceEl = document.createElement('div');
        faceEl.className = `dice-face dice-face-${face}`;
        for (let cell = 0; cell < 9; cell++) {
            const slot = document.createElement('div');
            slot.className = 'dice-cell';
            if (PIP_LAYOUTS[face - 1].includes(cell)) {
                const pip = document.createElement('span');
                pip.className = 'dice-pip';
                slot.appendChild(pip);
            }
            faceEl.appendChild(slot);
        }
        cube.appendChild(faceEl);
    }

    scene.appendChild(cube);
    return { scene, cube };
}

export interface ClashOverlayData {
    attackerName: string;
    defenderName: string;
    attackerRolls: Array<number>;
    attackerUsed: number;
    attackerBonus: number;
    attackerTotal: number;
    defenderRolls: Array<number>;
    defenderUsed: number;
    defenderBonus: number;
    defenderTotal: number;
    winnerName: string;
    reason: string;
    isRematch: boolean;
}

export class DiceOverlayController {
    private root: HTMLElement;
    private timers: Array<ReturnType<typeof setTimeout>> = [];

    constructor(root: HTMLElement) {
        this.root = root;
    }

    private clear(): void {
        for (const t of this.timers) clearTimeout(t);
        this.timers = [];
        this.root.innerHTML = '';
        this.root.hidden = true;
    }

    showSingleRoll(playerName: string, roll: number): void {
        this.clear();
        this.root.hidden = false;

        const wrap = document.createElement('div');
        wrap.className = 'dice-single';
        const { scene, cube } = createDiceCube(roll);
        wrap.appendChild(scene);

        const banner = document.createElement('div');
        banner.className = 'panel dice-banner';
        banner.innerHTML = `<span></span> <strong class="tabular"></strong>`;
        const spans = banner.querySelectorAll('span, strong');
        spans[0].textContent = `${playerName} rolled`;
        spans[1].textContent = String(roll);
        wrap.appendChild(banner);
        this.root.appendChild(wrap);

        void cube.offsetWidth;
        this.timers.push(setTimeout(() => {
            cube.style.transform = getFinalDiceTransform(roll);
        }, 40));
        this.timers.push(setTimeout(() => {
            wrap.classList.add('animate-dice-exit');
        }, 920));
        this.timers.push(setTimeout(() => this.clear(), 1400));
    }

    showClash(data: ClashOverlayData): void {
        this.clear();
        this.root.hidden = false;

        const row = document.createElement('div');
        row.className = 'dice-clash';

        const atkMinIdx = data.attackerRolls.length > 1
            ? (data.attackerRolls[0] <= data.attackerRolls[1] ? 0 : 1)
            : -1;
        const defMinIdx = data.defenderRolls.length > 1
            ? (data.defenderRolls[0] <= data.defenderRolls[1] ? 0 : 1)
            : -1;

        const buildSide = (
            name: string,
            rolls: Array<number>,
            used: number,
            bonus: number,
            total: number
        ) => {
            const side = document.createElement('div');
            side.className = 'dice-clash__side';
            const diceRow = document.createElement('div');
            diceRow.className = 'dice-clash__dice';
            const cubes: Array<{ scene: HTMLElement; cube: HTMLElement; val: number }> = [];
            for (const r of rolls) {
                const pair = createDiceCube(r);
                diceRow.appendChild(pair.scene);
                cubes.push({ ...pair, val: r });
            }
            side.appendChild(diceRow);

            const box = document.createElement('div');
            box.className = 'panel dice-clash__box';
            const title = document.createElement('div');
            title.className = 'dice-clash__name';
            title.textContent = name;
            const calc = document.createElement('div');
            calc.className = 'dice-clash__score tabular';
            calc.textContent = `${used}${bonus > 0 ? ` + ${bonus}` : ''} = ${total}`;
            box.appendChild(title);
            box.appendChild(calc);
            side.appendChild(box);
            return { side, cubes };
        };

        const left = buildSide(
            data.attackerName,
            data.attackerRolls,
            data.attackerUsed,
            data.attackerBonus,
            data.attackerTotal
        );
        const right = buildSide(
            data.defenderName,
            data.defenderRolls,
            data.defenderUsed,
            data.defenderBonus,
            data.defenderTotal
        );

        const center = document.createElement('div');
        center.className = 'dice-clash__center';
        const heading = document.createElement('div');
        heading.className = 'dice-clash__title';
        heading.textContent = 'CLASH';
        center.appendChild(heading);

        if (data.isRematch) {
            const rematch = document.createElement('div');
            rematch.className = 'dice-clash__rematch';
            rematch.textContent = 'Rematch';
            center.appendChild(rematch);
        }

        const verdict = document.createElement('div');
        verdict.className = 'dice-clash__verdict';
        verdict.textContent = `${data.winnerName} wins (${data.reason})`;
        verdict.hidden = true;
        center.appendChild(verdict);

        row.appendChild(left.side);
        row.appendChild(center);
        row.appendChild(right.side);
        this.root.appendChild(row);

        void row.offsetWidth;
        this.timers.push(setTimeout(() => {
            left.cubes.forEach((c, idx) => {
                c.cube.style.transform = getFinalDiceTransform(c.val);
                if (idx === atkMinIdx) c.scene.classList.add('is-dimmed');
            });
            right.cubes.forEach((c, idx) => {
                c.cube.style.transform = getFinalDiceTransform(c.val);
                if (idx === defMinIdx) c.scene.classList.add('is-dimmed');
            });
            verdict.hidden = false;
        }, 60));

        this.timers.push(setTimeout(() => {
            left.side.classList.add('animate-clash-exit-left');
            right.side.classList.add('animate-clash-exit-right');
            center.style.opacity = '0';
        }, 1750));

        this.timers.push(setTimeout(() => this.clear(), 2280));
    }
}
