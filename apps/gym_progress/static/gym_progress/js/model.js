// The gym log and everything computed from it. Pure, no DOM.
export const STARTER_EXERCISES = [
    'Squat', 'Bench press', 'Deadlift', 'Overhead press', 'Barbell row', 'Pull-up',
];
/** How hard an exercise felt, saved with its sets as 1 to 5. */
export const RATINGS = { 1: 'Very difficult', 2: 'Difficult', 3: 'Neutral', 4: 'Easy', 5: 'Very easy' };
export const emptyData = () => ({ version: 1, unit: 'lb', sets: [], body: [] });
const LB_PER_KG = 2.2046226218;
export function convert(weight, from, to) {
    if (from === to)
        return weight;
    return from === 'kg' ? weight * LB_PER_KG : weight / LB_PER_KG;
}
export const round1 = (n) => Math.round(n * 10) / 10;
/** Epley estimate of the most you could lift once. */
export const estimate1RM = (weight, reps) => reps <= 1 ? weight : weight * (1 + reps / 30);
export function localDay(d = new Date()) {
    const p = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
/** Local noon, so a day never slips across a time zone or clock change. */
export function dayToDate(day) {
    const [y, m, d] = day.split('-').map(Number);
    return new Date(y, m - 1, d, 12);
}
export function addDays(day, n) {
    const d = dayToDate(day);
    d.setDate(d.getDate() + n);
    return localDay(d);
}
/** Exercises already logged, most recent first, then unused starters. */
export function exerciseNames(data) {
    const last = new Map();
    for (const s of data.sets) {
        if ((last.get(s.exercise) ?? '') < s.date)
            last.set(s.exercise, s.date);
    }
    const used = [...last.keys()].sort((a, b) => last.get(b).localeCompare(last.get(a)) || a.localeCompare(b));
    return [...used, ...STARTER_EXERCISES.filter((e) => !last.has(e))];
}
/** Reuse the spelling already in the log, so "bench press" and "Bench press" stay one exercise. */
export function canonicalName(data, name) {
    const clean = name.trim().replace(/\s+/g, ' ');
    return exerciseNames(data).find((e) => e.toLowerCase() === clean.toLowerCase()) ?? clean;
}
export const setsOn = (data, date) => data.sets.filter((s) => s.date === date);
/** The sets of the latest workout before `date` that included this exercise. */
export function previousSets(data, exercise, date) {
    const earlier = data.sets.filter((s) => s.exercise === exercise && s.date < date);
    const day = earlier.reduce((m, s) => (s.date > m ? s.date : m), '');
    return earlier.filter((s) => s.date === day);
}
export const isBodyweightOnly = (data, exercise) => data.sets.every((s) => s.exercise !== exercise || s.weight === 0);
function setValue(s, metric, unit) {
    const w = convert(s.weight, s.unit, unit);
    switch (metric) {
        case 'e1rm': return estimate1RM(w, s.reps);
        case 'top': return w;
        case 'volume': return w * s.reps;
        default: return s.reps;
    }
}
/** One point per workout day, oldest first. */
export function series(data, exercise, metric) {
    const adds = metric === 'volume' || metric === 'totalReps';
    const days = new Map();
    for (const s of data.sets) {
        if (s.exercise !== exercise)
            continue;
        const v = setValue(s, metric, data.unit);
        const old = days.get(s.date) ?? 0;
        days.set(s.date, adds ? old + v : Math.max(old, v));
    }
    return [...days].map(([date, value]) => ({ date, value: round1(value) }))
        .sort((a, b) => a.date.localeCompare(b.date));
}
export const bodySeries = (data) => data.body.map((b) => ({ date: b.date, value: round1(convert(b.weight, b.unit, data.unit)) }))
    .sort((a, b) => a.date.localeCompare(b.date));
/** True when `s` beats every other set of an exercise that has been logged before. */
export function isPersonalBest(data, s) {
    const others = data.sets.filter((o) => o.exercise === s.exercise && o.id !== s.id);
    if (!others.length)
        return false;
    const metric = s.weight === 0 ? 'reps' : 'e1rm';
    const comparable = s.weight === 0 ? others.filter((o) => o.weight === 0) : others;
    return comparable.length > 0
        && comparable.every((o) => setValue(o, metric, 'kg') < setValue(s, metric, 'kg') - 1e-6);
}
/** Workout days in the Monday-to-Sunday week that contains `day`. */
export function workoutsInWeek(data, day) {
    const start = addDays(day, -((dayToDate(day).getDay() + 6) % 7));
    const end = addDays(start, 6);
    return new Set(data.sets.filter((s) => s.date >= start && s.date <= end).map((s) => s.date)).size;
}
const isDay = (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && localDay(dayToDate(v)) === v;
const isUnit = (v) => v === 'lb' || v === 'kg';
const isNum = (v, min) => typeof v === 'number' && Number.isFinite(v) && v >= min;
/** Read a saved log or a backup. Throws when it is not one, rather than dropping rows. */
export function parseData(text) {
    const raw = JSON.parse(text);
    if (!raw || raw.version !== 1 || !isUnit(raw.unit) || !Array.isArray(raw.sets) || !Array.isArray(raw.body)) {
        throw new Error('This is not a gym progress backup.');
    }
    const ids = new Set();
    const sets = raw.sets.map((s, i) => {
        const ok = s && typeof s.id === 'string' && !ids.has(s.id) && isDay(s.date) && isUnit(s.unit)
            && typeof s.exercise === 'string' && s.exercise.trim() && isNum(s.weight, 0) && isNum(s.reps, 1);
        if (!ok)
            throw new Error(`Set ${i + 1} in this backup is damaged.`);
        ids.add(s.id);
        return { id: s.id, date: s.date, exercise: s.exercise, weight: s.weight, unit: s.unit, reps: s.reps, ...(s.test === true ? { test: true } : {}), ...(RATINGS[s.rating] ? { rating: s.rating } : {}) };
    });
    const body = raw.body.map((b, i) => {
        if (!b || !isDay(b.date) || !isUnit(b.unit) || !isNum(b.weight, 1)) {
            throw new Error(`Body weight ${i + 1} in this backup is damaged.`);
        }
        return { date: b.date, weight: b.weight, unit: b.unit };
    });
    return { version: 1, unit: raw.unit, sets, body, ...(raw.plan ? { plan: raw.plan } : {}) };
}
/** Three months of made-up training, to show the charts before there is a real log. */
export function sampleData(today) {
    const data = emptyData();
    const plan = [
        ['Squat', 155, 5, 5], ['Bench press', 115, 2.5, 5], ['Deadlift', 185, 5, 5], ['Pull-up', 0, 0, 5],
    ];
    for (let week = 0; week < 12; week++) {
        plan.forEach(([exercise, start, step, reps], i) => {
            const date = addDays(today, -7 * (11 - week) - (3 - i));
            const dip = week % 4 === 3 ? 2 : 0;
            for (let n = 0; n < 3; n++) {
                data.sets.push({
                    id: `sample-${week}-${i}-${n}`, date, exercise, unit: 'lb',
                    weight: start ? start + step * (week - dip) : 0,
                    reps: start ? reps + (n === 0 ? week % 3 : 0) : reps + Math.floor(week / 2) - n,
                });
            }
        });
        data.body.push({ date: addDays(today, -7 * (11 - week)), weight: round1(172 - week * 0.4 + (week % 3) * 0.5), unit: 'lb' });
    }
    return data;
}
