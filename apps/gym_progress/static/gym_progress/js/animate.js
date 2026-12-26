// The moving figure for an exercise. Handles the view buttons, dragging and pause.
import { draw, LOOKS } from './flat.js';
import { moveFor } from './moves.js';

const SECONDS = 3.4;
// Turn around the body and tilt from above, in degrees. 0 looks at its right side, 90 at its front (or one end, when lying).
const VIEWS = {
    upright: { Angle: [38, 14], Side: [0, 4], Front: [90, 6], Back: [-90, 8] },
    lying: { Angle: [38, 24], Side: [0, 6], Top: [0, 86], End: [90, 14] },
};
export const viewsOf = (move) => ({ ...VIEWS[move.lying ? 'lying' : 'upright'], ...(move.angle && { Angle: move.angle }) });

const light = matchMedia('(prefers-color-scheme: light)');
/** Follows the device's light or dark setting. */
const look = () => LOOKS[light.matches ? 'light' : 'dark'];

/** One player for the whole page, because the card around it is redrawn often. */
let player = null;

function build() {
    const box = document.createElement('div');
    box.className = 'gp-anim';
    const canvas = document.createElement('canvas');
    canvas.setAttribute('role', 'img');
    const views = document.createElement('div');
    views.className = 'gp-chips gp-anim-views';
    const tip = document.createElement('p');
    const note = document.createElement('p');
    note.className = 'gp-muted';
    note.textContent = 'The arrows show which way the body moves, and the colored parts do the work. The bar on the face shows the front. Drag to look around.';
    box.append(canvas, views, tip, note);

    const p = { box, exercise: null, view: 'Angle', angle: null, paused: false, clock: 0, last: 0, running: false };
    const buttons = () => {
        const set = viewsOf(p.move);
        if (!set[p.view]) p.view = 'Angle';
        views.replaceChildren(...Object.keys(set).map((name) => {
            const b = document.createElement('button');
            b.type = 'button';
            b.textContent = name;
            b.setAttribute('aria-pressed', String(!p.angle && name === p.view));
            b.onclick = () => { p.view = name; p.angle = null; buttons(); };
            return b;
        }));
        const pause = document.createElement('button');
        pause.type = 'button';
        pause.textContent = p.paused ? 'Play' : 'Pause';
        pause.onclick = () => { p.paused = !p.paused; buttons(); };
        views.append(pause);
    };
    p.show = (exercise) => {
        if (exercise !== p.exercise) {
            p.exercise = exercise;
            p.move = moveFor(exercise);
            p.angle = null;
            p.clock = 0;
            canvas.setAttribute('aria-label', `Figure doing: ${exercise}`);
            tip.textContent = p.move.tip;
        }
        buttons();
        if (!p.running) {
            p.running = true;
            p.last = performance.now();
            requestAnimationFrame(tick);
        }
    };
    const tick = (now) => {
        if (!box.isConnected) { p.running = false; return; }
        requestAnimationFrame(tick);
        // About 30 frames a second is smooth enough and easier on a phone's battery.
        if (now - p.last < 30) return;
        if (!p.paused) p.clock += Math.min(0.1, (now - p.last) / 1000);
        p.last = now;
        const scale = Math.min(2, window.devicePixelRatio || 1);
        const [w, h] = [Math.round(canvas.clientWidth * scale), Math.round(canvas.clientHeight * scale)];
        if (!w || !h) return;
        if (canvas.width !== w || canvas.height !== h) Object.assign(canvas, { width: w, height: h });
        draw(canvas, p.exercise, (p.clock / SECONDS) % 1, p.angle ?? viewsOf(p.move)[p.view], look());
    };

    let from = null;
    canvas.addEventListener('pointerdown', (e) => {
        const at = p.angle ?? viewsOf(p.move)[p.view];
        from = { x: e.clientX, y: e.clientY, at };
        canvas.setPointerCapture(e.pointerId);
    });
    canvas.addEventListener('pointermove', (e) => {
        if (!from) return;
        const [dx, dy] = [e.clientX - from.x, e.clientY - from.y];
        if (!p.angle && Math.hypot(dx, dy) < 4) return;
        const fresh = !p.angle;
        p.angle = [from.at[0] - dx * 0.6, Math.max(-5, Math.min(88, from.at[1] + dy * 0.4))];
        if (fresh) buttons();
    });
    for (const end of ['pointerup', 'pointercancel']) canvas.addEventListener(end, () => { from = null; });
    return p;
}

/** The figure for an exercise, ready to put on the page, or null when there is nothing to show. It rests while off the page. */
export function animation(exercise) {
    if (!moveFor(exercise)) return null;
    player ??= build();
    player.show(exercise);
    return player.box;
}
