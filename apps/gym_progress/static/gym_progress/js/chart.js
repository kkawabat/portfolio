// A single-series line chart over time, with a crosshair and tooltip.
import { addDays, dayToDate } from './model.js';
const NS = 'http://www.w3.org/2000/svg';
const H = 220;
const PAD = { top: 22, right: 18, bottom: 28, left: 48 };
export const shortDay = (day, year = false) => dayToDate(day).toLocaleDateString(undefined, { month: 'short', day: 'numeric', ...(year ? { year: 'numeric' } : {}) });
export const fmt = (n) => n.toLocaleString(undefined, { maximumFractionDigits: 1 });
function niceTicks(min, max) {
    const span = max - min || Math.max(Math.abs(max) * 0.1, 1);
    const raw = span / 3;
    const mag = 10 ** Math.floor(Math.log10(raw));
    const step = [1, 2, 5, 10].map((m) => m * mag).find((s) => s >= raw);
    const ticks = [];
    const last = Math.ceil((max === min ? max + span / 2 : max) / step);
    for (let i = Math.floor(min / step); i <= last; i++)
        ticks.push(Number((i * step).toFixed(6)));
    return ticks;
}
export class LineChart {
    constructor(host) {
        this.host = host;
        this.points = [];
        this.unit = '';
        this.label = '';
        this.active = -1;
        this.xs = [];
        this.ys = [];
        this.svg = document.createElementNS(NS, 'svg');
        this.tip = document.createElement('div');
        this.cross = document.createElementNS(NS, 'g');
        host.classList.add('gp-chart');
        this.svg.setAttribute('role', 'img');
        this.svg.setAttribute('tabindex', '0');
        this.tip.className = 'gp-chart-tip';
        this.tip.hidden = true;
        host.append(this.svg, this.tip);
        new ResizeObserver(() => this.draw()).observe(host);
        const move = (e) => {
            const x = e.clientX - this.svg.getBoundingClientRect().left;
            let best = 0;
            this.xs.forEach((v, i) => { if (Math.abs(v - x) < Math.abs(this.xs[best] - x))
                best = i; });
            this.show(best);
        };
        this.svg.addEventListener('pointermove', move);
        this.svg.addEventListener('pointerdown', move);
        this.svg.addEventListener('pointerleave', () => this.show(-1));
        this.svg.addEventListener('blur', () => this.show(-1));
        this.svg.addEventListener('keydown', (e) => {
            if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')
                return;
            e.preventDefault();
            const from = this.active < 0 ? this.points.length : this.active;
            this.show(Math.min(this.points.length - 1, Math.max(0, from + (e.key === 'ArrowLeft' ? -1 : 1))));
        });
    }
    set(points, unit, label) {
        this.points = points;
        this.unit = unit;
        this.label = label;
        this.draw();
    }
    el(name, attrs, text) {
        const e = document.createElementNS(NS, name);
        for (const k in attrs)
            e.setAttribute(k, String(attrs[k]));
        if (text !== undefined)
            e.textContent = text;
        return e;
    }
    draw() {
        const w = this.host.clientWidth;
        const pts = this.points;
        this.active = -1;
        this.tip.hidden = true;
        if (!w || !pts.length) {
            this.svg.replaceChildren();
            return;
        }
        this.svg.setAttribute('width', String(w));
        this.svg.setAttribute('height', String(H));
        this.svg.setAttribute('aria-label', `${this.label}: ${pts.length} days, from ${fmt(pts[0].value)} to ${fmt(pts[pts.length - 1].value)} ${this.unit}`);
        const values = pts.map((p) => p.value);
        const ticks = niceTicks(Math.min(...values), Math.max(...values));
        const lo = ticks[0];
        const hi = ticks[ticks.length - 1];
        const t0 = dayToDate(pts[0].date).getTime();
        const t1 = dayToDate(pts[pts.length - 1].date).getTime();
        const x = (day) => t1 === t0 ? (PAD.left + w - PAD.right) / 2
            : PAD.left + ((dayToDate(day).getTime() - t0) / (t1 - t0)) * (w - PAD.left - PAD.right);
        const y = (v) => H - PAD.bottom - ((v - lo) / (hi - lo)) * (H - PAD.top - PAD.bottom);
        this.xs = pts.map((p) => x(p.date));
        this.ys = pts.map((p) => y(p.value));
        const out = [];
        for (const t of ticks) {
            out.push(this.el('line', { class: 'gp-grid', x1: PAD.left, x2: w - PAD.right, y1: y(t), y2: y(t) }));
            out.push(this.el('text', { x: PAD.left - 8, y: y(t) + 4, 'text-anchor': 'end' }, fmt(t)));
        }
        const span = Math.round((t1 - t0) / 86400000);
        const count = span ? Math.min(span, Math.max(1, Math.floor((w - PAD.left) / 110))) : 0;
        for (let i = 0; i <= count; i++) {
            const day = count ? addDays(pts[0].date, Math.round((span * i) / count)) : pts[0].date;
            const anchor = !count ? 'middle' : i === 0 ? 'start' : i === count ? 'end' : 'middle';
            out.push(this.el('text', { x: x(day), y: H - 6, 'text-anchor': anchor }, shortDay(day)));
        }
        out.push(this.el('path', { class: 'gp-line', d: this.xs.map((v, i) => `${i ? 'L' : 'M'}${v},${this.ys[i]}`).join('') }));
        if (pts.length <= 40)
            this.xs.forEach((v, i) => out.push(this.el('circle', { class: 'gp-dot', cx: v, cy: this.ys[i], r: 4 })));
        const n = pts.length - 1;
        out.push(this.el('text', { class: 'gp-last', x: this.xs[n], y: this.ys[n] - 10, 'text-anchor': count ? 'end' : 'middle' }, fmt(pts[n].value)));
        this.cross.replaceChildren();
        this.svg.replaceChildren(...out, this.cross);
    }
    show(i) {
        this.active = i;
        this.tip.hidden = i < 0;
        if (i < 0 || !this.points[i]) {
            this.cross.replaceChildren();
            return;
        }
        const px = this.xs[i];
        this.cross.replaceChildren(this.el('line', { class: 'gp-cross', x1: px, x2: px, y1: PAD.top, y2: H - PAD.bottom }), this.el('circle', { class: 'gp-dot gp-on', cx: px, cy: this.ys[i], r: 6 }));
        const value = document.createElement('b');
        value.textContent = `${fmt(this.points[i].value)} ${this.unit}`;
        this.tip.replaceChildren(value, ` ${shortDay(this.points[i].date, true)}`);
        const half = this.tip.offsetWidth / 2;
        this.tip.style.left = `${Math.min(this.host.clientWidth - half, Math.max(half, px))}px`;
    }
}
