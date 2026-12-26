// The body from the front and the back as flat shapes, with each muscle in the color of how much it was used.
import { LEVELS, levelOf } from './muscles.js';

// The right half of each view, mirrored for the left: x runs outward from the middle and y down. A shape is `[points, width]`;
// with `true` at the end its inside is filled too.
const ARM = [[19.5, 30], [24, 54], [27, 76]];
const LEG = [[7.6, 78], [9.4, 110], [10.4, 142]];
const PLAIN = [[[[0, 15], [0, 26]], 6], [[[0, 29], [14, 29], [8, 56], [8.6, 74], [0, 74]], 9.5, true], [LEG, 11.4], [ARM, 7.4]];
const SHOULDER = [[[19.7, 30.5], [20.9, 36.5]], 7.4];
const FOREARM = [[[24.6, 57], [26.6, 70]], 6.4];
const SHAPES = {
    Front: {
        plain: [...PLAIN, [[[10.4, 143], [14.5, 147.5]], 6.4]],
        chest: [[[3.2, 31.5], [12, 31.5], [10.5, 39.5], [3.2, 41]], 3, true],
        shoulders: SHOULDER,
        abs: [[[3, 47.5], [6.4, 47.5], [5.4, 57], [6, 66], [3, 70]], 3, true],
        biceps: [[[21.4, 41], [23.3, 50]], 7],
        forearms: FOREARM,
        quads: [[[8.1, 82], [9.1, 103]], 10],
    },
    Back: {
        plain: [...PLAIN, [[[10.4, 143], [11.2, 147.5]], 6.4]],
        upperBack: [[[2.4, 26.5], [12.5, 30.5], [8.5, 37], [2.4, 42.5]], 3, true],
        shoulders: SHOULDER,
        lats: [[[12.6, 38.5], [9.4, 52], [6.6, 54], [3.8, 47]], 3, true],
        lowerBack: [[[2.4, 54], [5, 60.5], [2.4, 65.5]], 3, true],
        triceps: [[[21.4, 41], [23.3, 50]], 7],
        forearms: FOREARM,
        glutes: [[[6.9, 76], [7.2, 78]], 9.6],
        hamstrings: [[[8.4, 88], [9.2, 104]], 9.6],
        calves: [[[9.6, 115], [10, 126]], 9.4],
    },
};
const VIEWS = Object.keys(SHAPES);
const NS = 'http://www.w3.org/2000/svg';
const make = (tag, attributes) => {
    const node = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attributes)) node.setAttribute(k, v);
    return node;
};

function shape([points, width, filled], side, name, level) {
    const d = `M${points.map(([x, y]) => `${x * side} ${y}`).join('L')}${filled ? 'Z' : ''}`;
    const node = make('path', { d, 'stroke-width': width, class: `${name}${filled ? ' gp-filled' : ''}` });
    if (level) node.classList.add(`gp-level-${level}`);
    return node;
}

/** The muscle closest to a click, because a tap often lands in the thin gap between two. */
function muscleAt(svg, x, y) {
    let best = { away: 14 };
    for (const node of svg.querySelectorAll('[data-muscle]')) {
        const box = node.getBoundingClientRect();
        const outside = Math.hypot(Math.max(box.left - x, 0, x - box.right), Math.max(box.top - y, 0, y - box.bottom));
        const away = outside + Math.hypot(x - (box.left + box.right) / 2, y - (box.top + box.bottom) / 2) / 100;
        if (away < best.away) best = { away, muscle: node.dataset.muscle };
    }
    return best.muscle ?? null;
}

/** Both views with a color key. `picked` stands out; `onPick` gets the muscle that was tapped. */
export function bodyMap(load, range, onPick = () => {}, picked = null) {
    const wrap = document.createElement('div');
    wrap.className = `gp-body${picked ? ' gp-body-picked' : ''}`;
    const views = document.createElement('div');
    views.className = 'gp-views';
    for (const view of VIEWS) {
        const { plain, ...muscles } = SHAPES[view];
        const svg = make('svg', { viewBox: '-36 -4 72 160', role: 'img', 'aria-label': `${view} of the body, colored by use. The list of muscles has the same information.` });
        svg.append(make('circle', { cx: 0, cy: 8.5, r: 8, class: 'gp-body-head' }));
        for (const s of plain) {
            // A thin gap keeps the arms and legs apart from the trunk, as in the moving figure.
            if (!s[2] && s[1] > 7) svg.append(...[1, -1].map((side) => shape([s[0], s[1] + 1.8], side, 'gp-body-gap')));
            svg.append(...[1, -1].map((side) => shape(s, side, 'gp-body-plain')));
        }
        if (view === 'Front') svg.append(make('path', { d: 'M-4.6 8.6Q0 10.4 4.6 8.6', class: 'gp-body-eyes' }));
        for (const [muscle, s] of Object.entries(muscles)) for (const side of [1, -1]) {
            const node = shape(s, side, 'gp-muscle', levelOf(load.sets[muscle], range));
            node.dataset.muscle = muscle;
            if (muscle === picked) node.classList.add('gp-picked');
            svg.append(node);
        }
        const label = document.createElement('span');
        label.textContent = view;
        const half = document.createElement('div');
        half.append(svg, label);
        views.append(half);
        svg.onclick = (e) => {
            const muscle = muscleAt(svg, e.clientX, e.clientY);
            if (muscle) onPick(muscle);
        };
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
    wrap.append(views, key);
    return wrap;
}
