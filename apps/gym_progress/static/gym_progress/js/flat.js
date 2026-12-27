// Draws the figure as plain flat shapes on a 2D canvas: one color for the body, one for the working muscles, one for the equipment.
import { frame, reach, turningParts } from './figure.js';
import { moveFor } from './moves.js';
import { musclesOf } from './muscles.js';
import { add, dot, sub } from './vec.js';

/** Warm grays with the site's orange. One look for dark screens and one for light ones. `far` is the arm and leg on the far side. */
export const LOOKS = {
    dark: { back: '#242424', body: '#ebe8e3', far: '#a8a49e', work: '#f7981d', gear: '#575553', arrow: '#f7981d' },
    light: { back: '#f5f0e6', body: '#3a3530', far: '#8a8176', work: '#ee8a0c', gear: '#cfc6b7', arrow: '#ee8a0c' },
};
const PART = {
    quads: 'thigh', hamstrings: 'thigh', glutes: 'thigh', calves: 'shin', biceps: 'upperArm', triceps: 'upperArm', forearms: 'forearm',
    shoulders: 'shoulder', chest: 'top', upperBack: 'top', lats: 'top', abs: 'middle', lowerBack: 'middle',
};
const WIDE = { upperArm: 7.4, shoulder: 8, forearm: 6.2, thigh: 10.5, shin: 8, foot: 5.4, trunk: 9.5, neck: 5 };
const HEAD = 7.6;
// The thin gap around each shape, which keeps an arm readable in front of the chest.
const GAP = 1.1;
const Z = [0, 0, 1];

/** Looks at the scene from `[turn, tilt]` in degrees, fitted so that every point stays in view. `at` places a point on the canvas and `depth` grows towards the viewer. */
export function camera(points, [turn, tilt], width, height) {
    const [a, b] = [(turn * Math.PI) / 180, (tilt * Math.PI) / 180];
    const eye = [Math.sin(a) * Math.cos(b), Math.sin(b), Math.cos(a) * Math.cos(b)];
    const right = [Math.cos(a), 0, -Math.sin(a)];
    const up = [-Math.sin(a) * Math.sin(b), Math.cos(b), -Math.cos(a) * Math.sin(b)];
    const range = (axis) => {
        const along = points.map((p) => dot(p, axis));
        return [Math.min(...along), Math.max(...along)];
    };
    const [x, y] = [range(right), range(up)];
    const scale = Math.min(height / Math.max(y[1] - y[0] + 20, 90), width / (x[1] - x[0] + 26));
    const at = (p) => [width / 2 + (dot(p, right) - (x[0] + x[1]) / 2) * scale, height / 2 - (dot(p, up) - (y[0] + y[1]) / 2) * scale];
    return { eye, scale, at, depth: (p) => dot(p, eye) };
}

/** The outline around a set of points on the canvas. */
function hull(points) {
    const sorted = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const half = (list) => {
        const out = [];
        for (const p of list) {
            while (out.length > 1) {
                const [a, b] = out.slice(-2);
                if ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]) > 0) break;
                out.pop();
            }
            out.push(p);
        }
        return out.slice(0, -1);
    };
    return [...half(sorted), ...half(sorted.reverse())];
}

const scenes = new Map();
/** What stays the same through a whole exercise. */
function sceneOf(exercise) {
    if (!scenes.has(exercise)) {
        const move = moveFor(exercise);
        scenes.set(exercise, { move, space: reach(move), turning: turningParts(move), work: new Set(musclesOf(exercise).main.map((m) => PART[m])) });
    }
    return scenes.get(exercise);
}

/** Draws one moment of an exercise. `phase` runs from 0 to 1 over one repetition, there and back. */
export function draw(canvas, exercise, phase, angle, look) {
    const [w, h] = [canvas.width, canvas.height];
    const { move, space, turning, work } = sceneOf(exercise);
    const { eye, scale, at, depth } = camera(space, angle, w, h);
    // From the front or back both sides show; from the side, arrows only on the near one.
    const facing = Math.cos((angle[0] * Math.PI) / 180);
    const near = Math.abs(facing) < 0.5 || angle[1] > 60 ? 0 : Math.sign(facing);
    const { body, gear, arrows } = frame(move, (1 - Math.cos(phase * 2 * Math.PI)) / 2, phase < 0.5, turning, near, eye);

    const pen = canvas.getContext('2d');
    pen.fillStyle = look.back;
    pen.fillRect(0, 0, w, h);
    pen.lineCap = 'round';
    pen.lineJoin = 'round';
    const trace = (points) => {
        pen.beginPath();
        points.forEach((p, i) => (i ? pen.lineTo(...p) : pen.moveTo(...p)));
    };
    const line = (points, wide, color) => {
        trace(points.map(at));
        pen.strokeStyle = color;
        pen.lineWidth = wide * scale;
        pen.stroke();
    };
    const shape = (points, wide, color) => {
        trace(points);
        pen.closePath();
        pen.fillStyle = color;
        pen.strokeStyle = color;
        pen.lineWidth = wide * scale;
        pen.fill();
        pen.stroke();
    };
    const middle = (points) => points.reduce((s, p) => s + depth(p), 0) / points.length;
    // Everything is drawn from the back to the front.
    const things = [];
    const put = (where, paint) => things.push({ where, paint });

    for (const { points, round } of gear) put(middle(points), () => {
        if (points.length === 2) return line(points, round * 2, look.gear);
        const outline = hull(points.map(at));
        shape(outline, round * 2 + GAP, look.back);
        return shape(outline, round * 2, look.gear);
    });

    const [one, two] = body.sides;
    const apart = depth(one.shoulder) - depth(two.shoulder);
    const farSide = Math.abs(apart) < 4 ? null : apart < 0 ? one : two;
    const color = (part, plain = look.body) => (work.has(part) ? look.work : plain);
    for (const s of body.sides) {
        const plain = s === farSide ? look.far : look.body;
        const limb = (where, parts) => put(where, () => {
            for (const [points, wide] of parts) line(points, wide + GAP * 2, look.back);
            for (const [points, wide, tone] of parts) line(points, wide, tone);
        });
        limb(middle([s.shoulder, s.elbow, s.wrist]) + 1, [
            [[s.wrist, add(s.wrist, s.palm, 4)], WIDE.forearm, plain], [[s.elbow, s.wrist], WIDE.forearm, color('forearm', plain)],
            [[s.shoulder, s.elbow], WIDE.upperArm, color('upperArm', plain)],
            ...(work.has('shoulder') ? [[[s.shoulder, add(s.shoulder, sub(s.elbow, s.shoulder), 0.28)], WIDE.shoulder, look.work]] : []),
        ]);
        limb(middle([s.socket, s.knee, s.ankle]), [
            [[s.ankle, s.toe], WIDE.foot, plain], [[s.knee, s.ankle], WIDE.shin, color('shin', plain)], [[s.socket, s.knee], WIDE.thigh, color('thigh', plain)],
        ]);
    }

    const head = add(body.chest, body.up1, 17.5);
    const chin = add(body.chest, body.up1, 17.5 - HEAD);
    put(middle([body.hip, body.waist, body.chest]), () => {
        const row = (spots) => spots.map(at);
        const [r, l] = [one.side, two.side];
        const waist = [add(body.waist, Z, 6.4 * r), add(body.waist, Z, 6.4 * l)];
        const top = row([add(one.shoulder, Z, -3.2 * r), add(two.shoulder, Z, -3.2 * l), waist[1], waist[0]]);
        const low = row([waist[0], waist[1], two.socket, one.socket]);
        line([body.chest, chin], WIDE.neck + GAP * 2, look.back);
        shape(top, WIDE.trunk + GAP * 2, look.back);
        shape(low, WIDE.trunk + GAP * 2, look.back);
        line([body.chest, chin], WIDE.neck, look.body);
        shape(low, WIDE.trunk, color('middle'));
        shape(top, WIDE.trunk, color('top'));
    });
    put(depth(head) + 3, () => {
        for (const [size, tone] of [[HEAD + GAP, look.back], [HEAD, look.body]]) {
            pen.beginPath();
            pen.arc(...at(head), size * scale, 0, 2 * Math.PI);
            pen.fillStyle = tone;
            pen.fill();
        }
        // A short bar for the eyes shows which way the figure faces. From behind there is none.
        const eyes = [-0.75, -0.375, 0, 0.375, 0.75].map((a) => add(add(add(head, body.front1, HEAD * 0.94 * Math.cos(a)), Z, HEAD * 0.94 * Math.sin(a)), body.up1, 0.8)).filter((p) => depth(p) > depth(head) - 0.5);
        if (eyes.length > 1) line(eyes, 1.7, look.back);
    });
    for (const { paint } of things.sort((a, b) => a.where - b.where)) paint();

    // Arrows sit on top of the body, so a limb never hides them.
    for (const { path, solid } of arrows) arrow(pen, path.map(at), scale, solid, look);
}

/** A thin line with a point at its end. */
function arrow(pen, path, scale, solid, look) {
    const tip = path[path.length - 1];
    const head = 6 * scale;
    // The line stops where the point begins.
    let n = path.length - 1;
    while (n > 1 && Math.hypot(tip[0] - path[n - 1][0], tip[1] - path[n - 1][1]) < head) n--;
    const far = Math.hypot(tip[0] - path[n - 1][0], tip[1] - path[n - 1][1]) || 1;
    const [dx, dy] = [(tip[0] - path[n - 1][0]) / far, (tip[1] - path[n - 1][1]) / far];
    const size = Math.min(head, far);
    const neck = [tip[0] - dx * size, tip[1] - dy * size];
    pen.globalAlpha = solid;
    for (const [wide, color] of [[GAP * 2, look.back], [0, look.arrow]]) {
        pen.strokeStyle = color;
        pen.fillStyle = color;
        pen.beginPath();
        path.slice(0, n).forEach((p, i) => (i ? pen.lineTo(...p) : pen.moveTo(...p)));
        pen.lineTo(...neck);
        pen.lineWidth = (1.5 + wide) * scale;
        pen.stroke();
        pen.beginPath();
        pen.moveTo(...tip);
        pen.lineTo(neck[0] - dy * size * 0.5, neck[1] + dx * size * 0.5);
        pen.lineTo(neck[0] + dy * size * 0.5, neck[1] - dx * size * 0.5);
        pen.closePath();
        pen.lineWidth = (0.6 + wide) * scale;
        pen.fill();
        pen.stroke();
    }
    pen.globalAlpha = 1;
}
