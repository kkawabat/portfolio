// Small 3D vector and rotation helpers. Vectors are arrays; rotations are [front, up, side] axes or quaternions [x, y, z, w].
export const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const sub = (a, b) => add(a, b, -1);
export const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const norm = (a) => mul(a, 1 / (Math.hypot(...a) || 1));
export const lerp = (a, b, t) => add(mul(a, 1 - t), b, t);
/** The part of `a` at right angles to the unit vector `n`, as a unit vector. */
export const across = (a, n) => norm(add(a, n, -dot(a, n)));
export const spin = (v, axis, angle) => add(add(mul(v, Math.cos(angle)), cross(axis, v), Math.sin(angle)), axis, dot(axis, v) * (1 - Math.cos(angle)));
export const smooth = (from, to, x) => {
    const t = Math.min(1, Math.max(0, (x - from) / (to - from)));
    return t * t * (3 - 2 * t);
};

/** The rotation that carries the axes of one frame `[front, up]` to another. */
export function turnBetween([f0, u0], [f1, u1]) {
    const [s0, s1] = [cross(f0, u0), cross(f1, u1)];
    const m = [0, 1, 2].map((i) => [0, 1, 2].map((j) => f1[i] * f0[j] + u1[i] * u0[j] + s1[i] * s0[j]));
    const trace = m[0][0] + m[1][1] + m[2][2];
    if (trace > 0) {
        const s = Math.sqrt(trace + 1) * 2;
        return [(m[2][1] - m[1][2]) / s, (m[0][2] - m[2][0]) / s, (m[1][0] - m[0][1]) / s, s / 4];
    }
    const i = m[0][0] > m[1][1] && m[0][0] > m[2][2] ? 0 : m[1][1] > m[2][2] ? 1 : 2;
    const [j, k] = [(i + 1) % 3, (i + 2) % 3];
    const s = Math.sqrt(1 + m[i][i] - m[j][j] - m[k][k]) * 2;
    const q = [0, 0, 0, (m[k][j] - m[j][k]) / s];
    q[i] = s / 4;
    q[j] = (m[j][i] + m[i][j]) / s;
    q[k] = (m[k][i] + m[i][k]) / s;
    return q;
}
/** The shortest rotation from one unit vector to another. */
export function swing(a, b) {
    const w = 1 + dot(a, b);
    if (w < 1e-5) return [...across(Math.abs(a[0]) > 0.9 ? [0, 1, 0] : [1, 0, 0], a), 0];
    const c = cross(a, b);
    const n = Math.hypot(...c, w);
    return [c[0] / n, c[1] / n, c[2] / n, w / n];
}
export function halfway(a, b) {
    const s = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3] < 0 ? -1 : 1;
    const q = a.map((v, i) => v + b[i] * s);
    const n = Math.hypot(...q) || 1;
    return q.map((v) => v / n);
}
export function rotate([x, y, z, w], v) {
    const t = mul(cross([x, y, z], v), 2);
    return add(add(v, t, w), cross([x, y, z], t));
}
