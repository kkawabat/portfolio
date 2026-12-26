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
        count, pos: new Float32Array(count * 3), grip: { pos: new Float32Array(count * 3) }, shade: new Float32Array(count),
        bone: new Float32Array(count * 4), weight: new Float32Array(count * 4), muscle: new Float32Array(count * MUSCLE_KEYS.length), index: new Uint16Array(faces * 12),
    };
    const other = (i) => (i < middle ? i : i + half - middle);
    for (let i = 0; i < half; i++) for (const side of i < middle ? [1] : [1, -1]) {
        const to = side > 0 ? i : other(i);
        const place = (from, n) => [from[n * 3] / 400, from[n * 3 + 1] / 400, (from[n * 3 + 2] / 400) * side];
        const p = place(points, i);
        out.pos.set(p, to * 3);
        out.grip.pos.set(i < half - hand ? p : place(closed, i - half + hand), to * 3);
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
    out.nor = normals(out.pos, out.index);
    out.grip.nor = normals(out.grip.pos, out.index);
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
