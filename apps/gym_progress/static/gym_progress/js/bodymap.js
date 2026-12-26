// The 3D body from the front and the back, with each muscle in the color of how much it was used.
import { MUSCLE_KEYS, posed, sculpt } from './body.js';
import { standing } from './figure.js';
import { LEVELS, levelOf } from './muscles.js';
import { camera, stage as openStage } from './stage.js';

const SKIN = [0.34, 0.36, 0.42];
// The same hues as the .gp-level colors in the stylesheet, a little deeper because the light adds to them.
const COLORS = { none: [0.46, 0.48, 0.54], low: [0.12, 0.5, 1], good: [0.12, 0.88, 0.5], high: [1, 0.2, 0.25] };
const VIEWS = [['Front', 90], ['Back', -90]];
const MARGIN = 7;
let stand = null;

/** The muscle under a point of the picture, or null. `x` and `y` run from 0 to 1. */
function muscleAt(x, y, aspect) {
    const half = x < 0.5 ? 0 : 1;
    const { matrix: m } = camera(stand.points, [VIEWS[half][1], 3], aspect / 2, MARGIN);
    const [px, py] = [(x * 2 - half) * 2 - 1, 1 - y * 2];
    const { muscle, count } = sculpt();
    const points = posed(stand.bones);
    const touched = [];
    for (let i = 0; i < count; i++) {
        const p = points.subarray(i * 3, i * 3 + 3);
        const at = (r) => m[r] * p[0] + m[4 + r] * p[1] + m[8 + r] * p[2] + m[12 + r];
        const away = Math.hypot((at(0) - px) * (aspect / 2), at(1) - py);
        if (away < 0.05) touched.push({ i, away, depth: at(2) });
    }
    // The skin under the finger is what is nearest to the viewer there. Then the closest muscle on that skin counts,
    // because a tap often lands in the thin gap between two.
    const under = touched.filter((t) => t.away < 0.025);
    if (!under.length) return null;
    const front = Math.min(...under.map((t) => t.depth));
    let best = null;
    for (const { i, away, depth } of touched) {
        if (depth > front + 0.015 || (best && away >= best.away)) continue;
        const key = MUSCLE_KEYS.find((_, k) => muscle[i * MUSCLE_KEYS.length + k] > 0.4);
        if (key) best = { key, away };
    }
    return best?.key ?? null;
}

/** Both views with a color key. `picked` stands out; `onPick` gets the muscle that was tapped. */
export function bodyMap(load, range, onPick = () => {}, picked = null) {
    const wrap = document.createElement('div');
    wrap.className = 'gp-body';
    const stage = openStage();
    if (stage) {
        stand ??= standing();
        const canvas = document.createElement('canvas');
        canvas.setAttribute('role', 'img');
        canvas.setAttribute('aria-label', 'Front and back of the body, colored by use. The list of muscles has the same information.');
        const tones = Object.fromEntries(MUSCLE_KEYS.map((m) => {
            const color = COLORS[levelOf(load.sets[m], range)];
            return [m, !picked ? color : m === picked ? color.map((c) => c + (1 - c) * 0.3) : color.map((c) => c * 0.72)];
        }));
        const draw = () => {
            stage.tint(tones, SKIN);
            stage.draw(canvas, stand, VIEWS.map(([, turn], i) => ({ points: stand.points, angle: [turn, 3], left: i / 2, width: 0.5, margin: MARGIN })));
        };
        // Draws once it is on the page and has a size, and again when that changes.
        new ResizeObserver(draw).observe(canvas);
        canvas.onclick = (e) => {
            const muscle = muscleAt(e.offsetX / canvas.clientWidth, e.offsetY / canvas.clientHeight, canvas.clientWidth / canvas.clientHeight);
            if (muscle) onPick(muscle);
        };
        const labels = document.createElement('div');
        labels.className = 'gp-views';
        labels.append(...VIEWS.map(([name]) => Object.assign(document.createElement('span'), { textContent: name })));
        wrap.append(canvas, labels);
    }
    const key = document.createElement('ul');
    key.className = 'gp-key';
    for (const [level, label] of Object.entries(LEVELS)) {
        const li = document.createElement('li');
        const dot = document.createElement('i');
        dot.className = `gp-level-${level}`;
        li.append(dot, label);
        key.append(li);
    }
    wrap.append(key);
    return wrap;
}
