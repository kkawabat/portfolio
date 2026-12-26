// The moving 3D figure for an exercise. Handles the view buttons, dragging and pause.
import { frame, reach, turningParts } from './figure.js';
import { moveFor } from './moves.js';
import { musclesOf } from './muscles.js';
import { camera, stage as openStage } from './stage.js';

const SECONDS = 3.4;
// Turn around the body and tilt from above, in degrees. 0 looks at its right side, 90 at its front (or one end, when lying).
const VIEWS = {
    upright: { Angle: [38, 14], Side: [0, 4], Front: [90, 6], Back: [-90, 8] },
    lying: { Angle: [38, 24], Side: [0, 6], Top: [0, 86], End: [90, 14] },
};
const viewsOf = (move) => ({ ...VIEWS[move.lying ? 'lying' : 'upright'], ...(move.angle && { Angle: move.angle }) });

const SKIN = [0.08, 0.78, 1];
const MAIN = [1, 0.2, 0.55];
const HELP = [0.74, 0.42, 1];

/** One player for the whole page, because the card around it is redrawn often. */
let player = null;

function build() {
    const box = document.createElement('div');
    box.className = 'gp-anim';
    const stage = openStage();
    const canvas = document.createElement('canvas');
    canvas.setAttribute('role', 'img');
    const views = document.createElement('div');
    views.className = 'gp-chips gp-anim-views';
    const tip = document.createElement('p');
    const note = document.createElement('p');
    note.className = 'gp-muted';
    note.textContent = stage ? 'Yellow arrows show which way the body moves. Pink muscles do the work and purple ones help. The visor and chest light mark the front, and the lights along the spine mark the back. Drag to look around.'
        : 'This browser can\'t show the 3D figure.';
    canvas.hidden = !stage;
    views.hidden = !stage;
    box.append(canvas, views, tip, note);

    const p = { box, stage, exercise: null, view: 'Angle', angle: null, paused: false, clock: 0, last: 0, running: false };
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
            const works = musclesOf(exercise);
            p.tones = Object.fromEntries([...works.help.map((m) => [m, HELP]), ...works.main.map((m) => [m, MAIN])]);
            p.space = reach(p.move);
            p.parts = turningParts(p.move);
            p.angle = null;
            p.clock = 0;
            canvas.setAttribute('aria-label', `3D figure doing: ${exercise}`);
            tip.textContent = p.move.tip;
        }
        buttons();
        if (!p.running && stage) {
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
        const phase = (p.clock / SECONDS) % 1;
        const angle = p.angle ?? viewsOf(p.move)[p.view];
        // From the front or back both sides show; from the side, arrows only on the near one.
        const facing = Math.cos((angle[0] * Math.PI) / 180);
        const near = Math.abs(facing) < 0.5 || angle[1] > 60 ? 0 : Math.sign(facing);
        stage.tint(p.tones, SKIN);
        stage.draw(canvas, frame(p.move, (1 - Math.cos(phase * 2 * Math.PI)) / 2, phase < 0.5, p.parts, near, camera(p.space, angle, 1).eye), [{ points: p.space, angle }]);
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
