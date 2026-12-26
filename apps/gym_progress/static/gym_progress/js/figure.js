// Turns a pose into joints, and builds what surrounds the body: equipment and rotation arrows. No DOM.
import { ARM, HALF_SPINE, HIP, LEG, pose, SHOULDER } from './body.js';
import { poseAt } from './moves.js';
import { across, add, cross, dot, lerp, mul, norm, smooth, spin, sub } from './vec.js';

const PAD = [0.25, 0.3, 0.75];
const FRAME = [0.35, 0.42, 0.8];
const BLOCK = [0.25, 0.3, 0.75];
const STEEL = [0.6, 0.7, 1];
const RUBBER = [0.27, 0.32, 0.85];
const RIM = [0.42, 0.48, 1];
const ARROW = [1, 0.9, 0.3];

/** From the page's side view (y down, floor at 150) to the scene (y up, floor at 0). */
const scene = ([x, y, z = 0], side = 1) => [x - 100, 150 - y, z * side];
const heading = (degrees) => [Math.cos((degrees * Math.PI) / 180), -Math.sin((degrees * Math.PI) / 180), 0];

function bend(from, to, part, pole) {
    const d = sub(to, from);
    const far = Math.min(Math.hypot(...d), part * 2 - 0.05);
    const n = norm(d);
    const out = across(pole, n);
    return { mid: add(add(from, n, far / 2), out, Math.sqrt(part * part - (far / 2) ** 2)), end: add(from, n, far), out };
}

const onBar = (move) => move.props?.some(([kind]) => kind === 'bar');

/** Every joint of the body for one pose. */
export function skeleton(move, t) {
    const p = poseAt(move, t);
    const turn = move.flip ? -1 : 1;
    const up0 = heading(p.torso);
    const up1 = heading(p.torso + (p.curl ?? 0) * turn);
    const frontOf = (up) => [up[1] * turn, -up[0] * turn, 0];
    const hip = scene(p.hip);
    const waist = add(hip, up0, HALF_SPINE);
    const chest = add(waist, up1, HALF_SPINE);
    const body = { hip, waist, chest, up0, up1, front0: frontOf(up0), front1: frontOf(up1), sides: [] };

    for (const side of [1, -1]) {
        const left = side < 0;
        const pick = (key) => (left && p[`${key}2`] !== undefined ? p[`${key}2`] : p[key]);
        const shoulder = add(chest, [0, 0, SHOULDER * side]);
        let target;
        if (move.at === 'back') target = add(backBar(body), [0, 0, 27 * side]);
        else if (pick('grab')) target = scene(pick('grab').length > 2 ? pick('grab') : [...pick('grab'), SHOULDER], side);
        else {
            const [x, y, z = 0] = pick('hand') ?? [2, 46, 3];
            target = move.hold ? add(add(add(shoulder, body.front1, x), up1, -y), [0, 0, z * side]) : add(shoulder, [x, -y, z * side]);
        }
        let reach = sub(target, shoulder);
        const bar = move.at === 'back' || (pick('grab') && onBar(move)) ? target : null;
        // On the floor or a bench the hand lies flat, with the fingers forward.
        const flatHand = pick('grab') && !onBar(move);
        if (bar) { target = add(target, norm(reach), -5); reach = sub(target, shoulder); }
        // In the side view the elbow sits behind a hanging arm; flare turns it outward.
        const flat = norm([-reach[1], reach[0], 0]);
        const armPole = move.pole && move.hold ? add(add(mul(body.front1, move.pole[0]), up1, -move.pole[1]), [0, 0, move.pole[2] * side])
            : move.pole ? [move.pole[0], -move.pole[1], move.pole[2] * side]
            : add(mul(flat, move.elbow === 1 ? 1 : -1), [0, 0, side], move.flare ?? 0.12);
        let arm = bend(shoulder, target, ARM, armPole);
        // Around a bar, the hand continues the forearm: move the wrist until the closed hand is on the bar.
        if (bar) for (let i = 0; i < 6; i++) arm = bend(shoulder, add(bar, norm(sub(arm.end, arm.mid)), -5), ARM, armPole);

        const socket = add(hip, [0, 0, HIP * side]);
        const foot = pick('foot');
        const ankleAt = scene([foot[0], foot[1], foot[2] ?? move.stance ?? 9], side);
        const down = sub(ankleAt, socket);
        const legPole = add(mul(norm([-down[1], down[0], 0]), move.knee === -1 ? -1 : 1), [0, 0, side], 0.12);
        const leg = bend(socket, ankleAt, LEG, legPole);
        const shin = norm(sub(leg.end, leg.mid));
        const kneeFront = across(leg.out, shin);
        let toe = pick('toe');
        if (left && !p.toe2 && p.foot2 && p.toe) toe = [p.foot2[0] + p.toe[0] - p.foot[0], p.foot2[1] + p.toe[1] - p.foot[1]];
        const toeAt = toe ? scene([toe[0], toe[1], (foot[2] ?? move.stance ?? 9) + 1.5], side)
            : move.flat || foot[1] >= 145 ? add(leg.end, [15, -2.5, 3 * side]) : add(add(leg.end, kneeFront, 12), shin, 7);
        const fore = norm(sub(arm.end, arm.mid));
        let palm = flatHand ? [1, 0, 0] : fore;
        if (p.wrist !== undefined) palm = heading(p.wrist);
        body.sides.push({
            side, shoulder, elbow: arm.mid, wrist: arm.end, palm, thumb: flatHand ? [0, 0, -side] : null, armBack: arm.out,
            grip: add(arm.end, palm, 5), socket, knee: leg.mid, ankle: leg.end, toe: toeAt, legFront: leg.out,
        });
    }
    return body;
}

const backBar = (b) => add(add(b.chest, b.up1, 2), b.front1, -13);

// --- Mesh ---
/** Triangles with normals, ready to hand to WebGL. Arrows have a fourth color number: how solid they are. */
class Mesh {
    constructor() { this.pos = []; this.nor = []; this.col = []; this.index = []; }

    /** Joins rings of `{ points, normals, colors }`, each with the same number of points. */
    skin(rings) {
        const n = rings[0].points.length;
        const start = this.pos.length / 3;
        for (const r of rings) for (let j = 0; j < n; j++) {
            this.pos.push(...r.points[j]);
            this.nor.push(...r.normals[j]);
            this.col.push(...r.color.slice(0, 3), r.color[3] ?? 1);
        }
        for (let i = 0; i < rings.length - 1; i++) for (let j = 0; j < n; j++) {
            const a = start + i * n + j;
            const b = start + i * n + ((j + 1) % n);
            this.index.push(a, b, a + n, b, b + n, a + n);
        }
    }

    /** A turned shape around `axis`. Rows are `[along, radius, color?]`; every edge between rows stays crisp. */
    lathe(c, axis, rows, color, sides = 28) {
        const u = across(Math.abs(axis[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0], axis);
        const v = cross(axis, u);
        for (let i = 0; i < rows.length - 1; i++) {
            const [a, b] = [rows[i], rows[i + 1]];
            const slope = [b[0] - a[0], b[1] - a[1]];
            const size = Math.hypot(...slope) || 1;
            this.skin([a, b].map(([along, radius]) => {
                const points = [];
                const normals = [];
                for (let j = 0; j < sides; j++) {
                    const t = (j / sides) * 2 * Math.PI;
                    const out = add(mul(u, Math.cos(t)), v, Math.sin(t));
                    points.push(add(add(c, axis, along), out, radius));
                    normals.push(add(mul(out, slope[0] / size), axis, -slope[1] / size));
                }
                return { points, normals, color: a[2] ?? color };
            }));
        }
    }

    rod(from, to, radius, color, sides = 14) {
        const d = sub(to, from);
        const length = Math.hypot(...d);
        const soft = Math.min(radius * 0.4, length / 3);
        this.lathe(from, norm(d), [[0, 0], [0, radius - soft], [soft, radius], [length - soft, radius], [length, radius - soft], [length, 0]], color, sides);
    }

    /** A box with rounded edges: a ball pulled apart at its corners. `u`, `v` and `w` are its half-edges. */
    box(c, u, v, w, round, color) {
        const [a, b, d] = [u, v, w].map(norm);
        const flat = [u, v, w].map((e) => Math.max(0.01, Math.hypot(...e) - round));
        const N = 20;
        const rings = [];
        for (let i = 0; i < 10; i++) {
            const tilt = ((i + 0.0001) / 9.0002 - 0.5) * Math.PI;
            const ring = { points: [], normals: [], color };
            for (let j = 0; j < N; j++) {
                const t = ((j + 0.5) / N) * 2 * Math.PI;
                const n = [Math.cos(tilt) * Math.cos(t), Math.sin(tilt), Math.cos(tilt) * Math.sin(t)];
                const corner = n.map((x, k) => Math.sign(x) * flat[k] + x * round);
                ring.points.push(add(add(add(c, a, corner[0]), b, corner[1]), d, corner[2]));
                ring.normals.push(add(add(mul(a, n[0]), b, n[1]), d, n[2]));
            }
            rings.push(ring);
        }
        // Close the flat top and bottom.
        const cap = (ring, s) => ({ ...ring, normals: ring.normals.map(() => mul(b, s)) });
        const point = (ring, s) => ({ ...cap(ring, s), points: ring.points.map(() => add(c, b, s * (flat[1] + round))) });
        this.skin([point(rings[0], -1), cap(rings[0], -1)]);
        this.skin(rings);
        this.skin([cap(rings[9], 1), point(rings[9], 1)]);
    }

    /** A bent line that swells and fades in from its start. `radius` and `alpha` go from 0 (start) to 1 (end). */
    ribbon(path, radius, alpha, color) {
        const rings = path.map((c, i) => {
            const n = norm(sub(path[Math.min(path.length - 1, i + 1)], path[Math.max(0, i - 1)]));
            const u = across(Math.abs(n[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0], n);
            const v = cross(n, u);
            const t = i / (path.length - 1);
            const ring = { points: [], normals: [], color: [...color, alpha(t)] };
            for (let j = 0; j < 10; j++) {
                const a = (j / 10) * 2 * Math.PI;
                const out = add(mul(u, Math.cos(a)), v, Math.sin(a));
                ring.normals.push(out);
                ring.points.push(add(c, out, radius(t)));
            }
            return ring;
        });
        this.skin(rings);
    }
}

// --- Equipment ---
const Z = [0, 0, 1];
const plate = (r, t, s) => [[-t, 1.2], [-t, r * 0.3, RIM], [-t * 0.55, r * 0.34], [-t * 0.55, r * 0.74], [-t, r * 0.8, RIM], [-t, r * 0.94], [-t * 0.5, r], [t * 0.5, r], [t, r * 0.94, RIM],
    [t, r * 0.8], [t * 0.55, r * 0.74], [t * 0.55, r * 0.34, RIM], [t, r * 0.3, RIM], [t, 1.2]].map(([a, ...rest]) => [a + s, ...rest]);

function equipment(mesh, move, b) {
    for (const [kind, ...n] of move.props ?? []) {
        if (kind === 'box') {
            const [x, y, w, h] = n;
            const c = scene([x + w / 2, y + h / 2]);
            const cushion = h <= 8 || w <= 6 && h >= 40;
            const post = w <= 6 && h < 40;
            // A seat back is narrow, so it doesn't hide the body from behind.
            if (post) for (const z of [-9, 9]) mesh.box(add(c, Z, z), [1.3, 0, 0], [0, h / 2 + 1, 0], [0, 0, 1.3], 0.5, FRAME);
            else mesh.box(c, [w / 2, 0, 0], [0, h / 2, 0], [0, 0, h >= 40 ? 5 : 13], cushion ? 2.2 : 1.2, cushion ? PAD : BLOCK);
        } else if (kind === 'board') {
            const [from, to] = [scene([n[0], n[1]]), scene([n[2], n[3]])];
            const along = mul(sub(to, from), 0.5);
            mesh.box(lerp(from, to, 0.5), along, mul(cross(norm(along), Z), 2.4), [0, 0, 12], 2, PAD);
        } else if (kind === 'pole') mesh.rod(scene([n[0], n[1]]), scene([n[2], n[3]]), 1.5, FRAME);
        else if (kind === 'bar') mesh.rod(scene([n[0], n[1], -n[2]]), scene([n[0], n[1], n[2]]), 1.2, STEEL);
        else if (kind === 'posts') for (const z of [-n[2], n[2]]) mesh.rod(scene([n[0], n[1] - 1.5, z]), scene([n[0], 150, z]), 1.5, FRAME);
    }
    const [r, l] = b.sides;
    const middle = lerp(r.grip, l.grip, 0.5);
    const rod = (c, axis, half, radius, color) => mesh.rod(add(c, axis, -half), add(c, axis, half), radius, color);
    const dumbbell = (c, axis) => {
        rod(c, axis, 5, 1, STEEL);
        for (const s of [-1, 1]) mesh.lathe(add(c, axis, s * 7), axis, [[-2.7, 0], [-2.7, 3.7, RIM], [-1.9, 4.7], [1.9, 4.7, RIM], [2.7, 3.7], [2.7, 1.6, STEEL], [2.7, 0]], RUBBER, 24);
    };
    switch (move.load) {
        case 'barbell': {
            const c = move.at === 'back' ? backBar(b) : middle;
            rod(c, Z, 44, 0.9, STEEL);
            for (const s of [-1, 1]) {
                rod(add(c, Z, s * 54), Z, 10, 1.5, STEEL);
                mesh.lathe(c, Z, plate(16.5, 1.8, s * 49), RUBBER, 40);
                mesh.lathe(c, Z, plate(11, 1.3, s * 52.6), RUBBER, 36);
            }
            break;
        }
        case 'dumbbell': {
            if (move.single) {
                const c = move.at === 'lap' ? add(add(b.hip, b.front0, 15.5), b.up0, 3) : middle;
                dumbbell(c, move.single === 'y' ? [0, 1, 0] : Z);
                break;
            }
            for (const s of b.sides) {
                if (move.grab2 && s.side < 0) continue;
                const fore = norm(sub(s.wrist, s.elbow));
                // Level with the floor and in line with the body, unless the move says otherwise.
                const axis = move.axis === 'z' ? across(Z, s.palm) : move.axis === 'up' ? cross(fore, Z) : across(Math.abs(fore[0]) > 0.8 ? [0, 1, 0] : [1, 0, 0], fore);
                dumbbell(s.grip, axis);
            }
            break;
        }
        case 'cable': rod(middle, Z, Math.abs(r.grip[2] - l.grip[2]) / 2 + 4, 1.2, STEEL); break;
        case 'wideBar': rod(middle, Z, Math.abs(r.grip[2]) + 8, 1.2, STEEL); break;
        case 'cables': for (const { side } of cables(move, b)) rod(side.grip, across(Z, side.palm), 5, 1.5, STEEL); break;
        case 'rope':
            for (const s of b.sides) {
                const pull = norm(sub(s.grip, cables(move, b)[0].to));
                mesh.rod(cables(move, b)[0].to, add(s.grip, pull, 2.5), 1, FRAME, 8);
                mesh.rod(add(s.grip, pull, 2.5), add(s.grip, pull, 5), 2, RIM, 12);
            }
            break;
        case 'strap': rod(cuff(r), norm(sub(r.knee, r.ankle)), 2.6, 5.2, PAD); break;
        case 'handle': for (const s of b.sides) rod(s.grip, across(Z, s.palm), 5, 1.5, STEEL); break;
        case 'pad': rod(add(lerp(r.ankle, l.ankle, 0.5), r.legFront, move.flip ? -8.8 : 8.8), Z, 16, 3.4, PAD); break;
        case 'pads': for (const s of b.sides) mesh.box(add(s.shoulder, [0, 9, 3 * s.side]), [7, 0, 0], [0, 2.4, 0], [0, 0, 5], 1.8, PAD); break;
        case 'platform': {
            const sole = norm(sub(r.toe, r.ankle));
            const away = across(sub(r.ankle, r.knee), sole);
            mesh.box(add(add(lerp(r.ankle, l.ankle, 0.5), away, 6), sole, 4), mul(sole, 17), mul(away, 1.6), [0, 0, 22], 1.2, RUBBER);
            break;
        }
        default:
    }
    for (const c of cables(move, b)) machine(mesh, move, c);
}

// --- Cable machines ---
/** Where each cable runs: `{ from, to, tower, side }`. A pair of cables has a column on each side. */
function cables(move, b) {
    if (!move.from) return [];
    const [r, l] = b.sides;
    const run = (side, s, to) => {
        const from = scene(move.from, s);
        const [x, z] = move.tower ?? [move.from[0], move.from[2] ?? -34];
        return { from, to, tower: [x - 100, 0, z * s], side };
    };
    if (move.load === 'cables') return b.sides.filter((s) => s === r || !move.hand2).map((s) => run(s, s.side, s.grip));
    if (move.load === 'strap') return [run(r, 1, cuff(r))];
    const middle = lerp(r.grip, l.grip, 0.5);
    // A rope splits in two a little ahead of the hands.
    return [run(r, 1, move.load === 'rope' ? add(middle, norm(sub(scene(move.from), middle)), 11) : middle)];
}

const cuff = (s) => add(s.ankle, norm(sub(s.knee, s.ankle)), 6);
const towerHeight = (from) => Math.max(from[1] + 5, 112);
const STACK = 10;
const slack = new WeakMap();

/** A column with a weight stack that rises as the cable is pulled, an arm, a pulley and the cable. */
function machine(mesh, move, { from, to, tower }) {
    const long = (c) => Math.hypot(...sub(c.to, c.from));
    if (!slack.has(move)) slack.set(move, Math.min(...[0, 0.25, 0.5, 0.75, 1].map((t) => long(cables(move, skeleton(move, t))[0]))));
    const lift = Math.max(0, Math.min(50, long({ from, to }) - slack.get(move)));
    const top = towerHeight(from);
    const at = (x, y, z) => add(tower, [x, y, z]);
    mesh.box(at(0, 1.5, 0), [7, 0, 0], [0, 1.5, 0], [0, 0, 11], 1, BLOCK);
    mesh.box(at(0, top, 0), [3, 0, 0], [0, 2, 0], [0, 0, 11], 1, FRAME);
    for (const z of [-9, 9]) mesh.rod(at(0, 2, z), at(0, top, z), 1.6, FRAME);
    for (let i = 0; i < STACK; i++) {
        const raised = i >= STACK - 4;
        mesh.box(at(0, 6 + i * 3.4 + (raised ? lift : 0), 0), [4.5, 0, 0], [0, 1.4, 0], [0, 0, 6.5], 0.6, raised ? RIM : RUBBER);
    }
    mesh.rod(at(0, 4 + STACK * 3.4 + lift, 0), at(0, top, 0), 0.5, STEEL, 6);
    const corner = [tower[0], from[1], from[2]];
    if (Math.abs(corner[2] - tower[2]) > 1) mesh.rod([tower[0], from[1], tower[2]], corner, 1.3, FRAME);
    if (Math.abs(corner[0] - from[0]) > 1) mesh.rod(corner, from, 1.3, FRAME);
    mesh.lathe(from, Z, [[-1.2, 0], [-1.2, 3.6, RIM], [-0.5, 2.8], [0.5, 2.8], [1.2, 3.6, RIM], [1.2, 0]], RUBBER, 20);
    mesh.rod(from, to, 0.45, STEEL, 6);
}

// --- Rotation arrows ---
/** The parts of the body that can turn: `[near end, far end, arrow radius, side, part it hangs from]`. The torso has two. */
function limbs(b) {
    const list = [[b.hip, b.waist, 27, 0, null], [b.waist, b.chest, 27, 0, 0]];
    for (const s of b.sides) {
        const at = list.length;
        list.push(
            [s.shoulder, s.elbow, 16, s.side, 1], [s.elbow, s.wrist, 16, s.side, at], [s.wrist, add(s.wrist, s.thumb ? [1, 0, 0] : s.palm, 8), 13, s.side, at + 1],
            [s.socket, s.knee, 20, s.side, 0], [s.knee, s.ankle, 18, s.side, at + 3], [s.ankle, s.toe, 20, s.side, at + 4],
        );
    }
    return list;
}
const way = ([from, to]) => norm(sub(to, from));
const between = (a, b) => Math.acos(Math.max(-1, Math.min(1, dot(a, b))));

/**
 * Which parts turn enough over the whole move to deserve an arrow, by their place in `limbs`, and how far they turn:
 * 0 for none, and below 0 when a part turns about its far end, like a thigh about the knee of a planted leg.
 * Then the body is what moves, so the arrow shows where the hip, shoulder or heel goes.
 */
export function turningParts(move) {
    const start = skeleton(move, 0);
    const first = limbs(start);
    // An arm swings in every direction, so it is compared with the front of the chest too, not only with the spine.
    const onChest = (b, part) => [dot(way(part), b.up1), dot(way(part), b.front1), way(part)[2]];
    const [seen, bent] = [first.map(() => 0), first.map(() => 0)];
    // How a part sits against the one it hangs from. The first part has none, so it is compared with the thighs.
    const fold = (list, k) => (list[k][4] === null ? Math.min(...[5, 11].map((i) => between(way(list[k]), way(list[i])))) : between(way(list[k]), way(list[list[k][4]])));
    let last = first;
    for (let i = 1; i <= 16; i++) {
        const b = skeleton(move, i / 16);
        const now = limbs(b);
        now.forEach((part, k) => {
            seen[k] += between(way(last[k]), way(part));
            bent[k] = Math.max(bent[k], part[4] === 1 ? between(onChest(b, part), onChest(start, first[k])) : Math.abs(fold(now, k) - fold(first, k)));
        });
        last = now;
    }
    // Thighs, shins and feet of a planted leg turn by bending the joint above or below them.
    const joint = (k) => Math.max(bent[k], ...first.map((part, i) => (part[4] === k ? bent[i] : 0)));
    const most = Math.max(...seen.map((a, k) => (joint(k) > 0.25 ? a : 0)));
    const picked = seen.map((a, k) => {
        if (a <= Math.max(0.3, most * 0.35) || joint(k) <= 0.25) return 0;
        // The two halves of the torso share an arrow unless the back bends.
        if (k === 1 && bent[1] < 0.25) return 0;
        // The body often moves over a planted hand or foot, so an arrow only counts if that spot really travels its way.
        // Only a hand that holds on to something can carry the shoulder.
        const planted = k > 1 && (![2, 3, 4].includes(k % 6) || Boolean(move.grab));
        const [near, end] = [follows(move, k, 1), planted ? follows(move, k, -1) : 0];
        return Math.max(near, end) < 0.4 ? 0 : end > near + 0.05 ? -a : a;
    });
    for (const at of [2, 8]) {
        // One arrow per arm: whichever half turns less only follows along. So does the shin of a planted leg.
        if (picked[at] && picked[at + 1]) picked[Math.abs(picked[at + 1]) < Math.abs(picked[at]) ? at + 1 : at] = 0;
        if (picked[at + 4] < 0) picked[at + 4] = 0;
    }
    return picked;
}

/** How well an arrow about one end of a part agrees with where that spot of the body goes: 1 the same way, -1 the opposite. */
function follows(move, k, end) {
    let [along, all] = [0, 0];
    let before = limbs(skeleton(move, 0))[k];
    const bone = (part) => mul(way(part), end);
    const spot = (part) => add(part[end > 0 ? 0 : 1], bone(part), part[2]);
    for (let i = 1; i <= 24; i++) {
        const part = limbs(skeleton(move, i / 24))[k];
        const turn = cross(way(before), way(part));
        const moved = sub(spot(part), spot(before));
        if (Math.hypot(...turn) > 0.008) {
            // The arrow runs ahead of the part, so judge the direction from here to its middle.
            along += dot(norm(sub(spin(bone(before), norm(turn), 0.5), bone(before))), moved);
            all += Math.hypot(...moved);
        }
        before = part;
    }
    return all ? along / all : 0;
}

/** The joint a planted limb carries: the hip, the shoulder (also for a forearm) or the heel. */
const carried = (list, k) => list[k === 3 || k === 9 ? k - 1 : k][0];

/** The next stretch of a joint's way through the move, `length` long. Past the end of the move it carries straight on. */
function ahead(move, k, t, forward, length) {
    const path = [carried(limbs(skeleton(move, t)), k)];
    let left = length;
    for (let i = 1; i <= 24 && left > 0; i++) {
        const u = t + (forward ? i : -i) / 24;
        if (u < 0 || u > 1) break;
        const p = carried(limbs(skeleton(move, u)), k);
        const long = Math.hypot(...sub(p, path[path.length - 1]));
        if (long < 0.05) continue;
        path.push(long > left ? lerp(path[path.length - 1], p, left / long) : p);
        left -= long;
    }
    if (path.length < 2) {
        const before = carried(limbs(skeleton(move, t + (forward ? -0.04 : 0.04))), k);
        path.push(add(path[0], norm(sub(path[0], before)), 0.5));
        left -= 0.5;
    }
    const [a, b] = path.slice(-2);
    if (left > 0) path.push(add(b, norm(sub(b, a)), left));
    return path;
}

/** A line with a point at its end. */
function arrow(mesh, path, solid) {
    // Even steps, so it bends smoothly and the point has a fixed length.
    const long = path.slice(1).map((p, i) => Math.hypot(...sub(p, path[i])));
    const total = long.reduce((s, v) => s + v, 0);
    const at = (d) => {
        let i = 0;
        while (i < long.length - 1 && d > long[i]) { d -= long[i]; i++; }
        return lerp(path[i], path[i + 1], d / long[i]);
    };
    const head = 7;
    const line = [];
    for (let i = 0; i <= 18; i++) line.push(at(((total - head) * i) / 18));
    mesh.ribbon(line, (v) => 0.35 + 0.75 * v, (v) => solid * smooth(0, 0.5, v), ARROW);
    const [neck, tip] = [at(total - head - 0.4), at(total)];
    const length = Math.hypot(...sub(tip, neck));
    mesh.lathe(neck, norm(sub(tip, neck)), [[0, 0], [0, 2.9], [0.5, 3.1], [length, 0.15], [length, 0]], [...ARROW, solid], 18);
}

function arrows(mesh, move, t, forward, parts, near, eye) {
    const step = 0.03;
    const [a, b] = forward ? (t + step <= 1 ? [t, t + step] : [t - step, t]) : (t - step >= 0 ? [t, t - step] : [t + step, t]);
    const [from, to, now] = [a, b, t].map((v) => limbs(skeleton(move, v)));
    // One-sided moves keep their arrows, whichever side is doing the work.
    if (near && !now.some(([, , , side], k) => parts[k] && side !== -near)) near = -near;
    now.forEach((part, k) => {
        const [, , size, side] = part;
        if (!parts[k] || (side && near && side !== near)) return;
        let path = [];
        let speed;
        if (parts[k] > 0) {
            const turn = cross(way(from[k]), way(to[k]));
            speed = Math.hypot(...turn) * 25;
            const axis = norm(turn);
            const bone = across(way(part), axis);
            // The arrow is about as long as the turn itself. Short ones sit further out, where they are easier to see.
            const end = Math.max(0.7, Math.min(1.25, parts[k]));
            const radius = size * Math.sqrt(1.25 / end);
            for (let i = 0; i <= 24; i++) path.push(add(add(part[0], [0, 0, side * 9]), spin(bone, axis, 0.1 + ((end - 0.1) * i) / 24), radius));
        } else {
            speed = Math.hypot(...sub(carried(to, k), carried(from, k)));
            const out = [0, 0, side * (k % 6 === 1 ? 5 : 14)];
            path = ahead(move, k, t, forward, k % 6 === 1 ? 16 : 22).map((p) => add(p, out));
        }
        // Arrows that point at the viewer say nothing, and a part that is standing still needs none.
        const solid = smooth(0.35, 0.6, Math.hypot(...cross(norm(sub(path[path.length - 1], path[0])), eye))) * smooth(0.05, 0.25, speed);
        if (solid > 0.02) arrow(mesh, path, solid);
    });
}

const HELD = ['barbell', 'dumbbell', 'cable', 'handle', 'wideBar', 'cables', 'rope'];
/** How far each hand is closed, right and left: 1 around a bar, 0 flat on the floor, and loosely curled when it does nothing. */
function grips(move) {
    return ['', '2'].map((left) => {
        const spot = move[`grab${left}`] ?? move.grab ?? move.k.some((k) => k[`grab${left}`]);
        if (spot) return onBar(move) ? 1 : 0;
        return HELD.includes(move.load) && !(left && move.load === 'cables' && move.hand2) ? 1 : 0.2;
    });
}

/** Everything in one frame: how the bones sit, how the hands are closed, the equipment and the arrows. `near` limits arrows to one side of the body (1 or -1; 0 for both), and `eye` points at the viewer. */
export function frame(move, t, forward, parts, near, eye) {
    const b = skeleton(move, t);
    const gear = new Mesh();
    equipment(gear, move, b);
    const over = new Mesh();
    arrows(over, move, t, forward, parts, near, eye);
    return { bones: pose(b), grip: grips(move), gear, arrows: over };
}

/** Standing relaxed, for the body map. */
export function standing() {
    const move = { hip: [100, 82.4], torso: -90, foot: [99, 146, 13], hand: [2, 45, 13], k: [{}, {}] };
    const b = skeleton(move, 0);
    return { bones: pose(b), grip: grips(move), points: around(b) };
}

const around = (b) => [add(b.chest, b.up1, 31), b.hip, ...b.sides.flatMap((s) => [s.shoulder, s.elbow, s.grip, s.knee, s.toe])];

/** Points around everything that has to stay in view over the whole move. */
export function reach(move) {
    const points = [];
    for (let i = 0; i <= 8; i++) {
        const b = skeleton(move, i / 8);
        const joints = around(b);
        if (move.load === 'barbell') for (const z of [-62, 62]) joints.push(add(move.at === 'back' ? backBar(b) : lerp(b.sides[0].grip, b.sides[1].grip, 0.5), [0, 0, z]));
        for (const { from, tower } of cables(move, b)) for (const z of [-11, 11]) joints.push(add(tower, [0, 0, z]), add(tower, [0, towerHeight(from), z]));
        for (const p of joints) points.push([p[0], Math.max(0, p[1]), p[2]]);
    }
    return points;
}
