// The body itself: unpacked once from `mesh.js`, then bent at the joints by the bones below. No DOM.
import { MESH } from './mesh.js';
import { MUSCLES } from './muscles.js';
import { across, add, cross, dot, halfway, mul, norm, rotate, smooth, sub, swing, turnBetween } from './vec.js';

export const HALF_SPINE = 22;
export const LEG = 32;
export const ARM = 24;
export const SHOULDER = 16;
export const HIP = 8;

// At rest the body stands with its arms and legs apart. x is forward, y up, z to its right.
const SOCKET = [0, 0, HIP];
const JOINT = [0, HALF_SPINE * 2, SHOULDER];
const ARM_DOWN = norm([0, -1, 0.9]);
const LEG_DOWN = norm([0, -1, 0.22]);
const X = [1, 0, 0];
const arm = (along) => add(JOINT, ARM_DOWN, along);
const leg = (along) => add(SOCKET, LEG_DOWN, along);

// --- Bones ---
// The trunk has three; each side adds eleven. The "half" ones turn halfway, so joints keep their volume when they fold.
const PELVIS = 0;
const MIDDLE = 1;
const CHEST = 2;
const SIDE = ['shoulderHalf', 'armSwing', 'arm', 'elbowHalf', 'forearm', 'hand', 'hipHalf', 'thigh', 'kneeHalf', 'shin', 'foot'];
export const BONES = 3 + SIDE.length * 2;

/** Splits 1 between a row of bones: all on the first at `s <= stops[0][0]`, then handed on at each stop. */
function chain(s, first, stops) {
    const out = [];
    let left = 1;
    for (let i = stops.length - 1; i >= 0; i--) {
        const [from, to, bone] = stops[i];
        const w = left * smooth(from, to, s);
        out.push([bone, w]);
        left -= w;
    }
    out.push([first, left]);
    return out;
}

/** `isArm` and `isLeg` say how much a point belongs to the limb rather than the trunk. */
function boneWeights(x, y, z, isArm, isLeg) {
    const base = 3 + (z < 0 ? SIDE.length : 0);
    const bone = (name) => base + SIDE.indexOf(name);
    const p = [x, y, Math.abs(z)];
    const trunk = chain(y, PELVIS, [[9, 21, MIDDLE], [22, 33, CHEST]]);
    const u = dot(sub(p, JOINT), ARM_DOWN);
    const v = dot(sub(p, SOCKET), LEG_DOWN);
    const out = new Map();
    const give = (list, part) => { for (const [b, w] of list) out.set(b, (out.get(b) ?? 0) + w * part); };
    // Near a hip or shoulder, a point moves from the trunk to the half-turned bone and then to the limb.
    const share = (t, half, limb) => { give(trunk, (1 - t) ** 2); out.set(half, 2 * t * (1 - t)); give(limb, t * t); };
    if (y < 14 && p[2] < 32) {
        share(isLeg, bone('hipHalf'), chain(v, bone('thigh'), [[LEG - 7, LEG - 0.5, bone('kneeHalf')], [LEG + 0.5, LEG + 7, bone('shin')], [LEG * 2 - 5, LEG * 2 + 1, bone('foot')]]));
    } else {
        share(isArm, bone('shoulderHalf'), chain(u, bone('armSwing'), [[4, 17, bone('arm')], [ARM - 5, ARM - 0.3, bone('elbowHalf')], [ARM + 0.3, ARM + 5, bone('forearm')], [ARM * 2 - 2, ARM * 2 + 2, bone('hand')]]));
    }
    const top = [...out].filter(([, w]) => w > 1e-3).sort((m, n) => n[1] - m[1]).slice(0, 4);
    const total = top.reduce((s, [, w]) => s + w, 0);
    while (top.length < 4) top.push([0, 0]);
    return top.map(([b, w]) => [b, w / total]);
}

export const MUSCLE_KEYS = Object.keys(MUSCLES);
let sculpted = null;

/** Points in the same places as `pos`, but facing out from the faces around them. */
function normals(pos, index) {
    const out = new Float32Array(pos.length);
    for (let i = 0; i < index.length; i += 3) {
        const [a, b, c] = [index[i] * 3, index[i + 1] * 3, index[i + 2] * 3];
        const [ux, uy, uz] = [pos[b] - pos[a], pos[b + 1] - pos[a + 1], pos[b + 2] - pos[a + 2]];
        const [vx, vy, vz] = [pos[c] - pos[a], pos[c + 1] - pos[a + 1], pos[c + 2] - pos[a + 2]];
        const n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
        for (const at of [a, b, c]) for (let k = 0; k < 3; k++) out[at + k] += n[k];
    }
    for (let i = 0; i < out.length; i += 3) {
        const long = Math.hypot(out[i], out[i + 1], out[i + 2]) || 1;
        for (let k = 0; k < 3; k++) out[i + k] /= long;
    }
    return out;
}

/** For each point, the points it shares an edge with. */
function neighbors(count, index) {
    const near = Array.from({ length: count }, () => new Set());
    for (let i = 0; i < index.length; i += 3) for (let k = 0; k < 3; k++) {
        const [a, b] = [index[i + k], index[i + ((k + 1) % 3)]];
        near[a].add(b);
        near[b].add(a);
    }
    return near.map((set) => Uint16Array.from(set));
}

/** Moves the chosen points towards the average of their neighbors, or away from it when `by` is below 0. */
function relax(pos, near, chosen, by) {
    const old = pos.slice();
    for (const i of chosen) {
        const list = near[i];
        let [x, y, z] = [0, 0, 0];
        for (let n = 0; n < list.length; n++) {
            const j = list[n] * 3;
            x += old[j];
            y += old[j + 1];
            z += old[j + 2];
        }
        pos[i * 3] += (x / list.length - old[i * 3]) * by;
        pos[i * 3 + 1] += (y / list.length - old[i * 3 + 1]) * by;
        pos[i * 3 + 2] += (z / list.length - old[i * 3 + 2]) * by;
    }
}

// Small details that general smoothing leaves behind, as `[x, y, z, how far around]`: the chest and the navel.
const SPOTS = [[7.5, 32, 7.4, 4], [7.5, 32, -7.4, 4], [6.6, 12, 0, 2.5]];

/** Takes the muscles and other bumps off. Each round pulls the points together and pushes them back a little less far, so the whole keeps its size. The head, hands and feet get their shape in `mold`, so they are left out to save time. */
function soften(pos, near) {
    const all = near.flatMap((list, i) => (list.length && pos[i * 3 + 1] < 56 && pos[i * 3 + 1] > -64 && Math.abs(pos[i * 3 + 2]) < 53 ? [i] : []));
    const spots = all.filter((i) => SPOTS.some(([x, y, z, far]) => Math.hypot(pos[i * 3] - x, pos[i * 3 + 1] - y, pos[i * 3 + 2] - z) < far));
    for (let round = 0; round < 150; round++) relax(pos, near, spots, 1);
    for (let round = 0; round < 100; round++) for (const by of [0.5, -0.52]) relax(pos, near, all, by);
}

// The mesh is a detailed person. The figure is a plain one, so its limbs become smooth tubes and its head, hands and feet simple rounded shapes.
// Tubes are rows of `[along the limb, how far forward the middle is, radius]`.
const ARM_TUBE = [[0, 0.6, 4.9], [12, 0.6, 4.5], [24, 0.7, 3.5], [32, 0.7, 3.4], [48, 0.1, 2.2]];
const LEG_TUBE = [[0, 0.4, 6.6], [16, 0.6, 6], [31, 0.2, 4.6], [40, -1.6, 4.6], [58, -0.9, 2.7], [66, -0.9, 2.6]];
const NECK_TUBE = [[0, 0.6, 4.4]];
const HEAD = { middle: [1.7, 61.4, 0], size: [7.2, 9.1, 6.3] };
const FOOT = { middle: [4.2, -65.8, 23], size: [9.6, 4.6, 3.7] };
// The sole is flat and curves up a little at the toes.
const sole = (x) => -66.6 + 0.2 * Math.max(0, x - 5);
// Along the arm, forward, and through the palm.
const FIST = { middle: [52.4, 0.2, 0], size: [4.2, 3.7, 3.4] };
const FLAT = { middle: [55, 0.2, -1.6], size: [8.4, 4, 2] };

/** Moves the points in `pos` onto the simple shapes, and returns which way they face there: `[x, y, z, how much]` for each. */
function mold(pos, limbs, hand) {
    const facing = new Float32Array((pos.length / 3) * 4);
    const palm = cross(ARM_DOWN, X);
    const tube = (p, rows, from, down, by) => {
        const q = sub(p, from);
        const along = dot(q, down);
        const n = Math.max(0, rows.findLastIndex((r) => r[0] <= along));
        const [a, b] = [rows[n], rows[Math.min(n + 1, rows.length - 1)]];
        const t = smooth(a[0], Math.max(b[0], a[0] + 1), along);
        const middle = add(add(from, down, along), X, a[1] + (b[1] - a[1]) * t);
        return halfwayTo(p, add(middle, norm(sub(p, middle)), a[2] + (b[2] - a[2]) * t), by);
    };
    const halfwayTo = (p, q, by) => p.map((v, k) => v + (q[k] - v) * by);
    /** The nearest way out to a rounded shape whose own directions are `axes`. */
    const ball = (p, { middle, size }, axes, origin) => {
        const q = sub(p, origin);
        const out = norm(axes.map((axis, k) => (dot(q, axis) - middle[k]) / size[k]));
        const mix = (list) => axes.reduce((sum, axis, k) => add(sum, axis, list[k]), [0, 0, 0]);
        return { at: add(origin, mix(out.map((v, k) => middle[k] + v * size[k]))), faces: norm(mix(out.map((v, k) => v / size[k]))) };
    };
    const plain = [X, [0, 1, 0], [0, 0, 1]];
    for (let i = 0; i < pos.length / 3; i++) {
        const side = pos[i * 3 + 2] < 0 ? -1 : 1;
        let p = [pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2] * side];
        const [u, v] = [dot(sub(p, JOINT), ARM_DOWN), dot(sub(p, SOCKET), LEG_DOWN)];
        const [isArm, isLeg] = [limbs[i * 2], limbs[i * 2 + 1]];
        let shape = null;
        let by = 0;
        if (p[1] > 45 && !(isArm > 0.5)) {
            p = tube(p, NECK_TUBE, [0, 45, 0], [0, 1, 0], smooth(47.5, 51, p[1]) * (1 - smooth(54, 57, p[1])));
            by = smooth(52, 55, p[1]);
            shape = ball(p, HEAD, plain, [0, 0, 0]);
        } else if (p[1] < 14 && p[2] < 32) {
            p = tube(p, LEG_TUBE, SOCKET, LEG_DOWN, isLeg * smooth(5, 17, v) * (1 - smooth(57, 62, v)));
            by = smooth(-58, -64, p[1]);
            shape = ball(p, FOOT, plain, [0, 0, 0]);
            if (shape.at[1] < sole(shape.at[0])) { shape.at[1] = sole(shape.at[0]); shape.faces = [0, -1, 0]; }
        } else {
            p = tube(p, ARM_TUBE, JOINT, ARM_DOWN, isArm * smooth(4, 13, u));
            by = smooth(46.5, 50.5, u);
            shape = ball(p, hand, [ARM_DOWN, X, palm], JOINT);
        }
        p = halfwayTo(p, shape.at, by);
        pos.set([p[0], p[1], p[2] * side], i * 3);
        facing.set([shape.faces[0], shape.faces[1], shape.faces[2] * side, by], i * 4);
    }
    return facing;
}

/** The body at rest: points and normals with open hands and with closed ones (`grip`), soft shading in the creases, bones, and how much each point belongs to each muscle. */
export function sculpt() {
    if (sculpted) return sculpted;
    const bytes = Uint8Array.from(atob(MESH), (c) => c.charCodeAt(0));
    let at = 0;
    const take = (Type, length) => {
        const part = new Type(bytes.buffer, at, length);
        at += part.byteLength;
        return part;
    };
    // Half a body: first the points down the middle, which both halves share, and last the hand.
    const [half, middle, hand, faces] = take(Uint16Array, 4);
    const [points, closed, quads] = [take(Int16Array, half * 3), take(Int16Array, hand * 3), take(Uint16Array, faces * 4)];
    const [shades, limbs, names, parts] = [take(Uint8Array, half), take(Uint8Array, half * 2), take(Uint8Array, half), take(Uint8Array, half * 2)];
    const count = half * 2 - middle;
    const out = {
        count, pos: new Float32Array(count * 3), grip: { pos: new Float32Array(count * 3) }, shade: new Float32Array(count), limbs: new Float32Array(count * 2),
        bone: new Float32Array(count * 4), weight: new Float32Array(count * 4), muscle: new Float32Array(count * MUSCLE_KEYS.length), index: new Uint16Array(faces * 12),
    };
    const other = (i) => (i < middle ? i : i + half - middle);
    for (let i = 0; i < half; i++) for (const side of i < middle ? [1] : [1, -1]) {
        const to = side > 0 ? i : other(i);
        const place = (from, n) => [from[n * 3] / 400, from[n * 3 + 1] / 400, (from[n * 3 + 2] / 400) * side];
        const p = place(points, i);
        out.pos.set(p, to * 3);
        out.grip.pos.set(i < half - hand ? p : place(closed, i - half + hand), to * 3);
        out.limbs.set([limbs[i * 2] / 255, limbs[i * 2 + 1] / 255], to * 2);
        out.shade[to] = shades[i] / 255;
        boneWeights(...p, limbs[i * 2] / 255, limbs[i * 2 + 1] / 255).forEach(([b, w], j) => { out.bone[to * 4 + j] = b; out.weight[to * 4 + j] = w; });
        out.muscle[to * MUSCLE_KEYS.length + (names[i] >> 4)] += parts[i * 2] / 255;
        out.muscle[to * MUSCLE_KEYS.length + (names[i] & 15)] += parts[i * 2 + 1] / 255;
    }
    for (let f = 0; f < faces; f++) {
        const [a, b, c, d] = quads.subarray(f * 4, f * 4 + 4);
        out.index.set([a, b, c, a, c, d], f * 12);
        out.index.set([a, c, b, a, d, c].map(other), f * 12 + 6);
    }
    const near = neighbors(count, out.index);
    for (const [body, hand] of [[out, FLAT], [out.grip, FIST]]) {
        soften(body.pos, near);
        const facing = mold(body.pos, out.limbs, hand);
        body.nor = normals(body.pos, out.index);
        for (let i = 0; i < count; i++) out.shade[i] = Math.max(out.shade[i], facing[i * 4 + 3]);
        for (let i = 0; i < count; i++) for (let k = 0; k < 3; k++) body.nor[i * 3 + k] += (facing[i * 4 + k] - body.nor[i * 3 + k]) * facing[i * 4 + 3];
    }
    sculpted = out;
    return out;
}

/** How each bone moves the sculpted body into a pose from `skeleton`: three rows of four numbers per bone. */
export function pose(b) {
    const rows = new Float32Array(BONES * 12);
    const set = (i, q, from, to) => {
        const [x, y, z] = [rotate(q, [1, 0, 0]), rotate(q, [0, 1, 0]), rotate(q, [0, 0, 1])];
        const t = sub(to, rotate(q, from));
        for (let r = 0; r < 3; r++) rows.set([x[r], y[r], z[r], t[r]], (i * 3 + r) * 4);
    };
    const up = [0, 1, 0];
    const pelvis = turnBetween([X, up], [b.front0, b.up0]);
    const chest = turnBetween([X, up], [b.front1, b.up1]);
    set(PELVIS, pelvis, [0, 0, 0], b.hip);
    set(MIDDLE, halfway(pelvis, chest), [0, HALF_SPINE, 0], b.waist);
    set(CHEST, chest, [0, HALF_SPINE * 2, 0], b.chest);
    const times = ([x, y, z, w], [a, c, d, e]) => [w * a + x * e + y * d - z * c, w * c - x * d + y * e + z * a, w * d + x * c - y * a + z * e, w * e - x * a - y * c - z * d];
    // Lying poses that point the other way have the body's right side where its left side is when standing.
    const turned = rotate(pelvis, [0, 0, 1])[2] < 0;
    b.sides.forEach((s, i) => {
        const n = turned ? 1 - i : i;
        const side = turned ? -s.side : s.side;
        const at = (name) => 3 + n * SIDE.length + SIDE.indexOf(name);
        const flip = (v) => [v[0], v[1], v[2] * side];
        const dir = (p, q) => norm(sub(q, p));
        const minus = (v) => mul(v, -1);

        const restArm = flip(ARM_DOWN);
        const upper = dir(s.shoulder, s.elbow);
        const fore = dir(s.elbow, s.wrist);
        const armFront = across(minus(s.armBack), upper);
        const hinge = cross(armFront, minus(upper));
        const swung = times(swing(rotate(chest, restArm), upper), chest);
        const restFrame = [X, minus(restArm)];
        const full = turnBetween(restFrame, [armFront, minus(upper)]);
        const low = turnBetween(restFrame, [cross(minus(fore), hinge), minus(fore)]);
        const palm = turnBetween(restFrame, [s.thumb ?? across(cross(minus(s.palm), hinge), s.palm), minus(s.palm)]);
        const [S, E, W] = [flip(JOINT), flip(arm(ARM)), flip(arm(ARM * 2))];
        set(at('shoulderHalf'), halfway(chest, swung), S, s.shoulder);
        set(at('armSwing'), halfway(swung, full), S, s.shoulder);
        set(at('arm'), full, E, s.elbow);
        set(at('elbowHalf'), halfway(full, low), E, s.elbow);
        set(at('forearm'), low, E, s.elbow);
        set(at('hand'), palm, W, s.wrist);

        const restLeg = flip(LEG_DOWN);
        const legFrame = [X, minus(restLeg)];
        const thigh = dir(s.socket, s.knee);
        const shin = dir(s.knee, s.ankle);
        const legFront = across(s.legFront, thigh);
        const axis = cross(legFront, minus(thigh));
        const high = turnBetween(legFrame, [legFront, minus(thigh)]);
        const calf = turnBetween(legFrame, [cross(minus(shin), axis), minus(shin)]);
        const ahead = dir(s.ankle, s.toe);
        const sole = turnBetween(legFrame, [ahead, across(minus(shin), ahead)]);
        const [P, K, A] = [flip(SOCKET), flip(leg(LEG)), flip(leg(LEG * 2))];
        set(at('hipHalf'), halfway(pelvis, high), P, s.socket);
        set(at('thigh'), high, P, s.socket);
        set(at('kneeHalf'), halfway(high, calf), K, s.knee);
        set(at('shin'), calf, K, s.knee);
        set(at('foot'), sole, A, s.ankle);
    });
    return rows;
}

/** Where the sculpted body's points end up in a pose. */
export function posed(rows) {
    const { count, pos, bone, weight } = sculpt();
    const out = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) for (let j = 0; j < 4; j++) {
        const w = weight[i * 4 + j];
        const at = bone[i * 4 + j] * 12;
        if (w) for (let r = 0; r < 3; r++) out[i * 3 + r] += w * (rows[at + r * 4] * pos[i * 3] + rows[at + r * 4 + 1] * pos[i * 3 + 1] + rows[at + r * 4 + 2] * pos[i * 3 + 2] + rows[at + r * 4 + 3]);
    }
    return out;
}
