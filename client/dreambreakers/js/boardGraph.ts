/**
  * Movement graph for the Dreambreakers board (127 nodes at 2000x2000 coordinates)
  * and simple-path reachability helpers.
  */

import { BOTTOM_SHOP_NODE_ID, SUN_NODE_ID, TOP_SHOP_NODE_ID } from './config.js';

export type SpaceType =
    | 'base'
    | 'gray'
    | 'blue'
    | 'red'
    | 'green'
    | 'sun'
    | 'shop_top'
    | 'shop_bottom';

export interface BoardNode {
    id: number;
    x: number;
    y: number;
    type: SpaceType;
    baseSlot?: 0 | 1 | 2 | 3;
    neighbors: Array<number>;
}

interface RawNode {
    id: number;
    x: number;
    y: number;
    type: SpaceType;
    baseSlot?: 0 | 1 | 2 | 3;
}

const RAW_NODES: Array<RawNode> = [
    { id: 0, x: 998, y: 184, type: 'gray' },
    { id: 1, x: 1094, y: 208, type: 'blue' },
    { id: 2, x: 916, y: 215, type: 'blue' },
    { id: 3, x: 1163, y: 221, type: 'blue' },
    { id: 4, x: 843, y: 225, type: 'blue' },
    { id: 5, x: 1233, y: 267, type: 'green' },
    { id: 6, x: 774, y: 271, type: 'red' },
    { id: 7, x: 729, y: 325, type: 'green' },
    { id: 8, x: 1045, y: 325, type: 'red' },
    { id: 9, x: 1284, y: 326, type: 'red' },
    { id: 10, x: 956, y: 328, type: 'gray' },
    { id: 11, x: 1325, y: 384, type: 'green' },
    { id: 12, x: 674, y: 392, type: 'red' },
    { id: 13, x: 1082, y: 394, type: 'gray' },
    { id: 14, x: 918, y: 395, type: 'gray' },
    { id: 15, x: 1839, y: 429, type: 'base', baseSlot: 1 },
    { id: 16, x: 264, y: 435, type: 'base', baseSlot: 0 },
    { id: 17, x: 632, y: 452, type: 'blue' },
    { id: 18, x: 1376, y: 453, type: 'blue' },
    { id: 19, x: 1128, y: 462, type: 'blue' },
    { id: 20, x: 874, y: 463, type: 'blue' },
    { id: 21, x: 474, y: 491, type: 'gray' },
    { id: 22, x: 1533, y: 491, type: 'gray' },
    { id: 23, x: 576, y: 506, type: 'blue' },
    { id: 24, x: 1432, y: 507, type: 'blue' },
    { id: 25, x: 820, y: 521, type: 'gray' },
    { id: 26, x: 1183, y: 521, type: 'gray' },
    { id: 27, x: 1239, y: 573, type: 'red' },
    { id: 28, x: 763, y: 582, type: 'green' },
    { id: 29, x: 1619, y: 588, type: 'blue' },
    { id: 30, x: 393, y: 590, type: 'blue' },
    { id: 31, x: 1299, y: 629, type: 'blue' },
    { id: 32, x: 701, y: 634, type: 'blue' },
    { id: 33, x: 350, y: 648, type: 'blue' },
    { id: 34, x: 1663, y: 653, type: 'blue' },
    { id: 35, x: 1380, y: 709, type: 'blue' },
    { id: 36, x: 619, y: 716, type: 'blue' },
    { id: 37, x: 305, y: 723, type: 'blue' },
    { id: 38, x: 1297, y: 725, type: 'gray' },
    { id: 39, x: 1699, y: 728, type: 'blue' },
    { id: 40, x: 709, y: 729, type: 'gray' },
    { id: 41, x: 574, y: 751, type: 'gray' },
    { id: 42, x: 1434, y: 754, type: 'gray' },
    { id: 43, x: 1252, y: 773, type: 'blue' },
    { id: 44, x: 750, y: 775, type: 'blue' },
    { id: 45, x: 1725, y: 795, type: 'red' },
    { id: 46, x: 277, y: 799, type: 'green' },
    { id: 47, x: 521, y: 809, type: 'red' },
    { id: 48, x: 1479, y: 812, type: 'green' },
    { id: 49, x: 799, y: 820, type: 'red' },
    { id: 50, x: 1198, y: 820, type: 'green' },
    { id: 51, x: 1156, y: 864, type: 'blue' },
    { id: 52, x: 852, y: 869, type: 'blue' },
    { id: 53, x: 1743, y: 870, type: 'gray' },
    { id: 54, x: 261, y: 874, type: 'gray' },
    { id: 55, x: 1502, y: 878, type: 'gray' },
    { id: 56, x: 503, y: 883, type: 'gray' },
    { id: 57, x: 1105, y: 915, type: 'gray' },
    { id: 58, x: 896, y: 916, type: 'gray' },
    { id: 59, x: 1524, y: 942, type: 'red' },
    { id: 60, x: 484, y: 946, type: 'green' },
    { id: 61, x: 267, y: 997, type: 'shop_top' },
    { id: 62, x: 993, y: 997, type: 'sun' },
    { id: 63, x: 1734, y: 1002, type: 'shop_bottom' },
    { id: 64, x: 451, y: 1010, type: 'gray' },
    { id: 65, x: 1553, y: 1018, type: 'gray' },
    { id: 66, x: 481, y: 1081, type: 'red' },
    { id: 67, x: 1525, y: 1084, type: 'green' },
    { id: 68, x: 1114, y: 1120, type: 'gray' },
    { id: 69, x: 885, y: 1128, type: 'gray' },
    { id: 70, x: 493, y: 1152, type: 'gray' },
    { id: 71, x: 1505, y: 1152, type: 'gray' },
    { id: 72, x: 1741, y: 1153, type: 'gray' },
    { id: 73, x: 1160, y: 1167, type: 'blue' },
    { id: 74, x: 262, y: 1168, type: 'gray' },
    { id: 75, x: 845, y: 1173, type: 'blue' },
    { id: 76, x: 1205, y: 1212, type: 'red' },
    { id: 77, x: 795, y: 1219, type: 'green' },
    { id: 78, x: 1480, y: 1221, type: 'red' },
    { id: 79, x: 521, y: 1222, type: 'green' },
    { id: 80, x: 1720, y: 1241, type: 'green' },
    { id: 81, x: 276, y: 1244, type: 'red' },
    { id: 82, x: 1251, y: 1264, type: 'blue' },
    { id: 83, x: 752, y: 1265, type: 'blue' },
    { id: 84, x: 1439, y: 1272, type: 'gray' },
    { id: 85, x: 566, y: 1274, type: 'gray' },
    { id: 86, x: 1700, y: 1301, type: 'blue' },
    { id: 87, x: 304, y: 1304, type: 'blue' },
    { id: 88, x: 1300, y: 1313, type: 'gray' },
    { id: 89, x: 705, y: 1315, type: 'gray' },
    { id: 90, x: 617, y: 1318, type: 'blue' },
    { id: 91, x: 1385, y: 1321, type: 'blue' },
    { id: 92, x: 1669, y: 1375, type: 'blue' },
    { id: 93, x: 344, y: 1380, type: 'blue' },
    { id: 94, x: 693, y: 1393, type: 'blue' },
    { id: 95, x: 1306, y: 1394, type: 'blue' },
    { id: 96, x: 1620, y: 1447, type: 'blue' },
    { id: 97, x: 758, y: 1450, type: 'red' },
    { id: 98, x: 391, y: 1451, type: 'blue' },
    { id: 99, x: 1247, y: 1451, type: 'green' },
    { id: 100, x: 814, y: 1503, type: 'gray' },
    { id: 101, x: 1190, y: 1503, type: 'gray' },
    { id: 102, x: 1422, y: 1525, type: 'blue' },
    { id: 103, x: 581, y: 1527, type: 'blue' },
    { id: 104, x: 1536, y: 1539, type: 'gray' },
    { id: 105, x: 488, y: 1546, type: 'gray' },
    { id: 106, x: 1137, y: 1557, type: 'blue' },
    { id: 107, x: 869, y: 1561, type: 'blue' },
    { id: 108, x: 1366, y: 1580, type: 'blue' },
    { id: 109, x: 637, y: 1581, type: 'blue' },
    { id: 110, x: 1089, y: 1630, type: 'gray' },
    { id: 111, x: 914, y: 1631, type: 'gray' },
    { id: 112, x: 680, y: 1638, type: 'green' },
    { id: 113, x: 1320, y: 1638, type: 'red' },
    { id: 114, x: 1046, y: 1694, type: 'green' },
    { id: 115, x: 961, y: 1700, type: 'red' },
    { id: 116, x: 731, y: 1705, type: 'red' },
    { id: 117, x: 1271, y: 1707, type: 'green' },
    { id: 118, x: 782, y: 1762, type: 'gray' },
    { id: 119, x: 1218, y: 1769, type: 'red' },
    { id: 120, x: 1159, y: 1807, type: 'blue' },
    { id: 121, x: 846, y: 1810, type: 'blue' },
    { id: 122, x: 1814, y: 1813, type: 'base', baseSlot: 3 },
    { id: 123, x: 1091, y: 1822, type: 'blue' },
    { id: 124, x: 916, y: 1823, type: 'blue' },
    { id: 125, x: 188, y: 1843, type: 'base', baseSlot: 2 },
    { id: 126, x: 1003, y: 1880, type: 'gray' }
];

/**
  * Path chains matching the painted trails on the board artwork.
  */
const PATH_CHAINS: Array<Array<number>> = [
    // Four corner castle bases to their large gray entrance circles
    [16, 21],
    [15, 22],
    [125, 105],
    [122, 104],

    // Outer golden ring (clockwise from top apex)
    [0, 1, 3, 5, 9, 11, 18, 24, 22],
    [22, 29, 34, 39, 45, 53, 63],
    [63, 72, 80, 86, 92, 96, 104],
    [104, 102, 108, 113, 117, 119, 120, 123, 126],
    [126, 124, 121, 118, 116, 112, 109, 103, 105],
    [105, 98, 93, 87, 81, 74, 61],
    [61, 54, 46, 37, 33, 30, 21],
    [21, 23, 17, 12, 7, 6, 4, 2, 0],

    // Shop pointer bridges linking outer shops to inner arcs
    [61, 64],
    [63, 65],

    // Top inner V-branches
    [0, 10, 14, 20, 25, 28, 32],
    [0, 8, 13, 19, 26, 27, 31],

    // Bottom inner V-branches
    [126, 115, 111, 107, 100, 97, 94],
    [126, 114, 110, 106, 101, 99, 95],

    // Left and right inner curved arcs
    [36, 41, 47, 56, 60, 64, 66, 70, 79, 85, 90],
    [35, 42, 48, 55, 59, 65, 67, 71, 78, 84, 91],

    // Four fiery-orange inner junctions (triangles)
    [32, 36, 40, 32],
    [31, 35, 38, 31],
    [94, 90, 89, 94],
    [95, 91, 88, 95],

    // Four spokes converging into the Sun Token center
    [40, 44, 49, 52, 58, 62],
    [38, 43, 50, 51, 57, 62],
    [89, 83, 77, 75, 69, 62],
    [88, 82, 76, 73, 68, 62]
];

function buildGraph(): { nodes: Array<BoardNode>; edges: Array<[number, number]> } {
    const neighborSets = new Map<number, Set<number>>();
    for (const raw of RAW_NODES)
        neighborSets.set(raw.id, new Set());


    for (const chain of PATH_CHAINS)
        for (let i = 0; i < chain.length - 1; i++) {
            const a = chain[i];
            const b = chain[i + 1];
            neighborSets.get(a)?.add(b);
            neighborSets.get(b)?.add(a);
        }


    const edgeSet = new Set<string>();
    const edges: Array<[number, number]> = [];
    for (const [a, set] of neighborSets)
        for (const b of set) {
            const key = a < b ? `${a}-${b}` : `${b}-${a}`;
            if (!edgeSet.has(key)) {
                edgeSet.add(key);
                edges.push([Math.min(a, b), Math.max(a, b)]);
            }
        }


    const nodes: Array<BoardNode> = RAW_NODES.map(raw => ({
        ...raw,
        neighbors: Array.from(neighborSets.get(raw.id) ?? []).sort((a, b) => a - b)
    }));

    return { nodes, edges };
}

const built = buildGraph();
export const BOARD_NODES: ReadonlyArray<BoardNode> = built.nodes;
export const BOARD_EDGES: ReadonlyArray<[number, number]> = built.edges;
export const BOARD_NODE_MAP: ReadonlyMap<number, BoardNode> = new Map(
    BOARD_NODES.map(node => [node.id, node])
);

export function getNode(id: number): BoardNode {
    const node = BOARD_NODE_MAP.get(id);
    if (!node)
        throw new Error(`Unknown board node: ${id}`);

    return node;
}

export interface ReachableOption {
    targetNodeId: number;
    path: Array<number>;
    steps: number;
    passedSun: boolean;
    passedTopShop: boolean;
    passedBottomShop: boolean;
    isEnemyBaseKill: boolean;
}

export interface ReachableQuery {
    startNodeId: number;
    allowedSteps: Array<number>;
    enemyBaseNodeIds: Set<number>;
    allowExcessOnEnemyBase: boolean;
}

/**
  * Finds all legal destinations reachable without revisiting any node in the same turn.
  * When multiple simple paths reach the same node, prefers paths that pass the Sun or a Shop.
  */
export function findReachableOptions(query: ReachableQuery): Map<number, ReachableOption> {
    const { startNodeId, allowedSteps, enemyBaseNodeIds, allowExcessOnEnemyBase } = query;
    const cleanSteps = Array.from(new Set(allowedSteps.filter(s => s >= 0))).sort((a, b) => a - b);
    const results = new Map<number, ReachableOption>();

    if (cleanSteps.length === 0)
        return results;


    const maxStep = cleanSteps[cleanSteps.length - 1];
    const allowedSet = new Set(cleanSteps);

    const recordOption = (path: Array<number>, isEnemyBaseKill: boolean) => {
        const targetNodeId = path[path.length - 1];
        const visitedInteriorOrEnd = path.slice(1);
        const option: ReachableOption = {
            targetNodeId,
            path: [...path],
            steps: path.length - 1,
            passedSun: visitedInteriorOrEnd.includes(SUN_NODE_ID),
            passedTopShop: visitedInteriorOrEnd.includes(TOP_SHOP_NODE_ID),
            passedBottomShop: visitedInteriorOrEnd.includes(BOTTOM_SHOP_NODE_ID),
            isEnemyBaseKill
        };

        const existing = results.get(targetNodeId);
        if (!existing) {
            results.set(targetNodeId, option);
            return;
        }

        const score = (opt: ReachableOption) =>
            (opt.passedSun ? 4 : 0) +
            (opt.passedTopShop ? 2 : 0) +
            (opt.passedBottomShop ? 2 : 0) +
            (opt.isEnemyBaseKill ? 8 : 0);

        if (score(option) > score(existing))
            results.set(targetNodeId, option);
    };

    if (allowedSet.has(0))
        recordOption([startNodeId], false);


    const visited = new Set<number>([startNodeId]);
    const currentPath: Array<number> = [startNodeId];

    const dfs = (nodeId: number, depth: number) => {
        if (depth >= maxStep)
            return;

        const node = BOARD_NODE_MAP.get(nodeId);
        if (!node) return;

        for (const nextId of node.neighbors) {
            if (visited.has(nextId)) continue;

            const nextDepth = depth + 1;
            visited.add(nextId);
            currentPath.push(nextId);

            const isEnemyBase = enemyBaseNodeIds.has(nextId);
            if (isEnemyBase && allowExcessOnEnemyBase && nextDepth <= maxStep)
                recordOption(currentPath, true);
            else if (allowedSet.has(nextDepth))
                recordOption(currentPath, false);


            if (nextDepth < maxStep)
                dfs(nextId, nextDepth);


            currentPath.pop();
            visited.delete(nextId);
        }
    };

    dfs(startNodeId, 0);
    return results;
}

/**
  * Shortest step count between two nodes via breadth-first search.
  */
export function shortestDistance(fromId: number, toId: number): number {
    if (fromId === toId) return 0;
    const visited = new Set<number>([fromId]);
    const queue: Array<[number, number]> = [[fromId, 0]];
    let head = 0;

    while (head < queue.length) {
        const [cur, dist] = queue[head++];
        const node = BOARD_NODE_MAP.get(cur);
        if (!node) continue;
        for (const next of node.neighbors) {
            if (next === toId) return dist + 1;
            if (!visited.has(next)) {
                visited.add(next);
                queue.push([next, dist + 1]);
            }
        }
    }
    return Infinity;
}

/**
  * Shortest path (array of node IDs inclusive) between two nodes.
  */
export function shortestPath(fromId: number, toId: number): Array<number> {
    if (fromId === toId) return [fromId];
    const parent = new Map<number, number>();
    const visited = new Set<number>([fromId]);
    const queue: Array<number> = [fromId];
    let head = 0;

    while (head < queue.length) {
        const cur = queue[head++];
        const node = BOARD_NODE_MAP.get(cur);
        if (!node) continue;
        for (const next of node.neighbors) {
            if (visited.has(next)) continue;
            visited.add(next);
            parent.set(next, cur);
            if (next === toId) {
                const path: Array<number> = [toId];
                let step = toId;
                while (step !== fromId) {
                    step = parent.get(step)!;
                    path.push(step);
                }
                return path.reverse();
            }
            queue.push(next);
        }
    }
    return [fromId];
}
