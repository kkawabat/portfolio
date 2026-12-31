import { fmt, LineChart, shortDay } from './chart.js';
import { addDays, bodySeries, canonicalName, convert, estimate1RM, exerciseNames, isBodyweightOnly, isPersonalBest, localDay, parseData, previousSets, RATINGS, round1, sampleData, series, setsOn, workoutsInWeek, } from './model.js';
import { animation } from './animate.js';
import { bodyMap } from './bodymap.js';
import { moveFor } from './moves.js';
import { LEVELS, levelOf, MAX_CHECK_REPS, muscleLoad, MUSCLES, musclesOf, nextCheck, strengthCheck, swapCheck, } from './muscles.js';
import { EQUIPMENT, GOALS, LENGTHS, planSettings, SETS, swap, todaysWorkout, toPlate, } from './plan.js';
import { DATA_KEY, loadData, saveData } from './storage.js';
const $ = (id) => document.getElementById(`gp-${id}`);
const METRICS = {
    e1rm: 'Estimated 1-rep max', top: 'Heaviest set', volume: 'Total weight lifted',
    reps: 'Most reps in a set', totalReps: 'Total reps',
};
const loaded = loadData();
let data = loaded.data;
let sample = false;
let editing = null;
/** Null follows today, so a tab left open overnight logs to the right day. */
let pickedDate = null;
let chartExercise = '';
/** The planned exercise that is open, and whether it was stopped early to rate it. */
let active = null;
let stopped = false;
/** Which stretch the body map shows, and the muscle picked on it. */
let bodyRange = 'week';
let picked = null;
/** The strength check, one exercise at a time: open or not, the exercise shown, ones passed over, and its fields. */
let checking = false;
let checkNow = null;
let checkDraft = null;
const skipped = new Set();
/** The exercise whose animation is playing. */
let animated = null;
let undoTo = null;
let toastTimer = 0;
const chart = new LineChart($('chart'));
const bodyChart = new LineChart($('body-chart'));
const day = () => pickedDate ?? localDay();
const newId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
function h(tag, props = {}, ...kids) {
    const e = Object.assign(document.createElement(tag), props);
    e.append(...kids);
    return e;
}
function notice(text) {
    $('notice').textContent = text;
    $('notice').hidden = !text;
}
function toast(text, undo = null) {
    undoTo = undo;
    $('toast-text').textContent = text;
    $('toast-undo').hidden = !undo;
    $('toast').hidden = false;
    clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => { $('toast').hidden = true; }, undo ? 8000 : 4000);
}
/** Swap in a new log, save it, redraw. */
function commit(next) {
    data = next;
    if (!sample && !saveData(data))
        notice('This could not be saved in this browser. Copy your log from Settings to keep it.');
    render();
}
const setText = (s) => {
    const w = round1(convert(s.weight, s.unit, data.unit));
    return s.weight ? `${fmt(w)} ${data.unit} × ${s.reps}` : `${s.reps} reps`;
};
// --- Today's workout ---
const muscleNames = (keys) => keys.map((m) => MUSCLES[m].toLowerCase()).join(', ');
/** The Animate button for an exercise, and the figure itself while it plays. */
function animate(exercise, redraw) {
    if (!moveFor(exercise))
        return [];
    const on = animated === exercise;
    const b = h('button', { type: 'button', className: 'gp-animate', textContent: on ? 'Hide animation' : 'Animate', onclick: () => { animated = on ? null : exercise; redraw(); } });
    b.setAttribute('aria-pressed', String(on));
    return on ? [animation(exercise), b] : [b];
}
/** Save one set of the open exercise for today, as planned. */
function logPlanned(item) {
    const next = { id: newId(), date: localDay(), exercise: item.name, weight: item.weight, unit: data.unit, reps: item.reps, ...(item.rating ? { rating: item.rating } : {}) };
    const before = data;
    chartExercise = item.name;
    active = item.slot;
    stopped = false;
    pickedDate = null;
    commit({ ...data, sets: [...data.sets, next] });
    toast(isPersonalBest(data, next) ? `New best for ${item.name}!` : 'Set saved.', before);
}
/** Save how hard the open exercise felt, and move on. The next workout with it goes by this. */
function rate(item, rating) {
    const before = data;
    const ids = new Set(item.done.map((s) => s.id));
    active = null;
    stopped = false;
    commit({ ...data, sets: data.sets.map((s) => (ids.has(s.id) ? { ...s, rating } : s)) });
    toast(`${item.name}: ${RATINGS[rating].toLowerCase()}. Next time will match.`, before);
}
function ratingButtons(item) {
    const id = 'gp-rate-label';
    const box = h('div', { className: 'gp-rate', role: 'group' }, ...Object.keys(RATINGS).map((key) => {
        const b = h('button', { type: 'button', textContent: RATINGS[key], onclick: () => rate(item, Number(key)) });
        b.setAttribute('aria-pressed', String(item.rating === Number(key)));
        return b;
    }));
    box.setAttribute('aria-labelledby', id);
    return [h('p', { id, textContent: `How hard was it${item.done.length < SETS ? '' : ` to do all ${SETS} sets`}?` }), box];
}
function stepper(id, label, key, by, min, name, draft) {
    const input = h('input', { id: `gp-${id}`, type: 'number', inputMode: key === 'reps' ? 'numeric' : 'decimal', min: String(min), step: 'any', value: String(draft[key]) });
    input.oninput = () => { draft[key] = Number(input.value); };
    const move = (n) => () => {
        draft[key] = round1(Math.max(min, draft[key] + n));
        input.value = String(draft[key]);
    };
    return h('div', {}, h('label', { htmlFor: input.id, textContent: label }), h('span', { className: 'gp-stepper' }, h('button', { type: 'button', textContent: '−', ariaLabel: `Less ${name}`, onclick: move(-by) }), input, h('button', { type: 'button', textContent: '+', ariaLabel: `More ${name}`, onclick: move(by) })));
}
function renderPlan() {
    const { items, trainedYesterday } = todaysWorkout(data, localDay());
    const left = items.filter((i) => !i.finished);
    const unrated = items.find((i) => i.finished && !i.rating);
    const open = items.find((i) => i.slot === active) ?? unrated ?? left[0] ?? null;
    const over = !left.length && !unrated;
    $('plan-map').hidden = !over;
    $('plan-map-body').replaceChildren(...(!over ? [] : [bodyMap(muscleLoad(data, localDay(), 'today'), 'today', (m) => { bodyRange = 'today'; picked = m; showTab('body'); })]));
    const doneSets = items.reduce((n, i) => n + Math.min(SETS, i.done.length), 0);
    $('plan-status').textContent = !left.length ? unrated ? 'Last thing: rate what you did.' : 'All done for today. Your next workout will be ready when you come back.'
        : doneSets ? `${doneSets} of ${items.length * SETS} sets done.`
            : trainedYesterday ? 'You trained yesterday, so resting today is fine too.'
                : `${items.length} exercises, ${SETS} sets each. Start at the top.`;
    $('plan').replaceChildren(...items.map((item) => {
        const done = item.done.length;
        const goal = item.weight ? `${fmt(item.weight)} ${data.unit} × ${item.reps}` : `${item.reps} reps`;
        const count = item.rating ? RATINGS[item.rating].toLowerCase() : item.finished ? 'rate it' : `${done}/${SETS}`;
        if (item !== open) {
            const b = h('button', { type: 'button', className: 'gp-plan-row', onclick: () => { active = item.slot; stopped = false; renderPlan(); } }, h('span', { className: 'gp-what' }, h('b', { textContent: item.name }), h('small', { textContent: goal })), h('span', { className: item.finished ? 'gp-best' : 'gp-muted', textContent: count }));
            b.setAttribute('aria-expanded', 'false');
            return b;
        }
        const rating = item.finished || (stopped && done);
        return h('div', { className: 'gp-panel gp-plan-open' }, h('h3', { textContent: item.name }), h('p', { className: 'gp-goal', textContent: `${SETS} sets of ${goal}` }), h('p', { className: 'gp-muted', textContent: item.why }), h('p', { className: 'gp-muted', textContent: `Works: ${muscleNames(musclesOf(item.name)?.main ?? [])}` }), ...(rating ? ratingButtons(item) : []), ...animate(item.name, renderPlan), ...(done ? [h('p', { className: 'gp-muted', textContent: `Done: ${item.done.map(setText).join(', ')}` })] : []), h('div', { className: 'gp-actions' }, h('button', { type: 'button', id: 'gp-plan-done', className: rating ? '' : 'gp-primary', textContent: item.finished ? 'Add an extra set' : `Done, save set ${done + 1} of ${SETS}`, onclick: () => logPlanned(item) }), ...(done && !rating ? [h('button', { type: 'button', id: 'gp-plan-stop', textContent: 'Stop here', onclick: () => { active = item.slot; stopped = true; renderPlan(); } })] : []), ...(done ? [] : [h('button', { type: 'button', id: 'gp-plan-swap', textContent: 'Swap', ariaLabel: `Swap ${item.name} for another exercise`, onclick: () => {
                active = item.slot;
                commit({ ...data, plan: swap(planSettings(data.plan), item.slot) });
            } })])));
    }));
}
// --- Log ---
function fillFromLast(exercise) {
    const same = data.sets.filter((s) => s.exercise === exercise && s.date <= day());
    const today = same.filter((s) => s.date === day());
    const last = today[today.length - 1] ?? previousSets(data, exercise, day())[0];
    if (!last)
        return;
    $('set-weight').value = String(round1(convert(last.weight, last.unit, data.unit)));
    $('set-reps').value = String(last.reps);
}
function pickExercise(name) {
    $('set-exercise').value = name;
    $('set-weight').value = '';
    $('set-reps').value = '';
    fillFromLast(name);
    renderLog();
}
function startEdit(id) {
    const s = data.sets.find((x) => x.id === id);
    editing = id;
    pickedDate = s.date === localDay() ? null : s.date;
    $('set-exercise').value = s.exercise;
    $('set-weight').value = String(round1(convert(s.weight, s.unit, data.unit)));
    $('set-reps').value = String(s.reps);
    $('other').open = true;
    showTab('log');
    $('set-reps').focus();
}
function dropEdit() {
    editing = null;
    pickedDate = null;
    renderLog();
}
function removeSet(id) {
    const before = data;
    if (editing === id)
        editing = null;
    commit({ ...data, sets: data.sets.filter((s) => s.id !== id) });
    toast('Set deleted.', before);
}
/** The sets of one day, grouped by exercise in the order they were done. */
function dayList(date) {
    const groups = new Map();
    for (const s of setsOn(data, date))
        groups.set(s.exercise, [...(groups.get(s.exercise) ?? []), s]);
    return h('div', {}, ...[...groups].map(([name, sets]) => h('div', { className: 'gp-exercise' }, h('h3', {}, name, ...(sets.some((s) => s.rating) ? [h('span', { className: 'gp-muted', textContent: ` ${RATINGS[sets.find((s) => s.rating).rating].toLowerCase()}` })] : [])), ...sets.map((s) => h('div', { className: 'gp-set' }, h('span', { className: 'gp-what', textContent: setText(s) }), ...(s.test ? [h('span', { className: 'gp-muted', textContent: 'check' })] : []), ...(isPersonalBest(data, s) ? [h('span', { className: 'gp-best', textContent: 'best' })] : []), h('button', { type: 'button', textContent: 'Edit', ariaLabel: `Edit ${name}, ${setText(s)}`, onclick: () => startEdit(s.id) }), h('button', { type: 'button', textContent: 'Delete', ariaLabel: `Delete ${name}, ${setText(s)}`, onclick: () => removeSet(s.id) }))))));
}
function renderLog() {
    const name = canonicalName(data, $('set-exercise').value);
    $('set-date').value = day();
    $('set-weight-label').textContent = `Weight (${data.unit})`;
    $('body-weight-label').textContent = `Body weight (${data.unit})`;
    $('set-save').textContent = editing ? 'Save changes' : 'Add set';
    $('set-cancel').hidden = !editing;
    const names = exerciseNames(data);
    $('exercise-list').replaceChildren(...names.map((value) => h('option', { value })));
    $('chips').replaceChildren(...names.slice(0, 6).map((n) => {
        const b = h('button', { type: 'button', textContent: n, onclick: () => pickExercise(n) });
        b.setAttribute('aria-pressed', String(n === name));
        return b;
    }));
    const prev = name ? previousSets(data, name, day()) : [];
    $('last-time').textContent = prev.length ? `Last time (${shortDay(prev[0].date)}): ${prev.map(setText).join(', ')}` : '';
    $('last-time').hidden = !prev.length;
    $('day-title').textContent = day() === localDay() ? 'Done today' : shortDay(day(), true);
    $('day-sets').replaceChildren(setsOn(data, day()).length ? dayList(day())
        : h('p', { className: 'gp-muted', textContent: 'No sets yet.' }));
    const body = bodySeries(data);
    const last = body[body.length - 1];
    $('body-last').textContent = last ? `Last: ${fmt(last.value)} ${data.unit} on ${shortDay(last.date, true)}` : `Saved for ${day() === localDay() ? 'today' : shortDay(day(), true)}.`;
}
$('set-form').onsubmit = (e) => {
    e.preventDefault();
    const exercise = canonicalName(data, $('set-exercise').value);
    const reps = Math.round(Number($('set-reps').value));
    const weight = Number($('set-weight').value) || 0;
    if (!exercise || reps < 1)
        return;
    const old = data.sets.find((s) => s.id === editing);
    const next = { id: old?.id ?? newId(), date: day(), exercise, weight, unit: data.unit, reps, ...(old?.test ? { test: true } : {}), ...(old?.rating && old.exercise === exercise ? { rating: old.rating } : {}) };
    // An untouched weight keeps its original number and unit, not the converted one.
    if (old && weight === round1(convert(old.weight, old.unit, data.unit)))
        Object.assign(next, { weight: old.weight, unit: old.unit });
    const before = data;
    editing = null;
    if (old)
        pickedDate = null;
    chartExercise = exercise;
    $('set-exercise').value = exercise;
    commit({ ...data, sets: old ? data.sets.map((s) => (s === old ? next : s)) : [...data.sets, next] });
    if (old)
        toast('Set updated.', before);
    else
        toast(isPersonalBest(data, next) ? `New best for ${exercise}!` : 'Set added.', before);
};
$('set-cancel').onclick = dropEdit;
$('set-exercise').onchange = () => { if (!editing)
    pickExercise(canonicalName(data, $('set-exercise').value)); };
$('set-date').onchange = () => {
    const v = $('set-date').value;
    pickedDate = !v || v === localDay() ? null : v;
    renderLog();
};
const step = (id, by, min) => () => {
    $(id).value = String(round1(Math.max(min, (Number($(id).value) || 0) + by())));
};
const plate = () => (data.unit === 'lb' ? 5 : 2.5);
$('weight-down').onclick = step('set-weight', () => -plate(), 0);
$('weight-up').onclick = step('set-weight', plate, 0);
$('reps-down').onclick = step('set-reps', () => -1, 1);
$('reps-up').onclick = step('set-reps', () => 1, 1);
$('body-form').onsubmit = (e) => {
    e.preventDefault();
    const weight = Number($('body-weight').value);
    if (!(weight >= 1))
        return;
    const before = data;
    const date = day();
    commit({ ...data, body: [...data.body.filter((b) => b.date !== date), { date, weight, unit: data.unit }] });
    $('body-weight').value = '';
    toast(`Body weight saved for ${shortDay(date)}.`, before);
};
// --- Body ---
const setCount = (n) => `${fmt(n)} ${n === 1 ? 'set' : 'sets'}`;
const checks = () => {
    const { equipment, checks: chosen } = planSettings(data.plan);
    return strengthCheck(data, equipment, localDay(), chosen);
};
function pickMuscle(muscle) {
    picked = picked === muscle ? null : muscle;
    renderBody();
}
function renderBody() {
    const load = muscleLoad(data, localDay(), bodyRange);
    const list = checks();
    for (const r of ['today', 'week'])
        $(`body-${r}`).setAttribute('aria-pressed', String(r === bodyRange));
    $('body-map').replaceChildren(bodyMap(load, bodyRange, pickMuscle, picked));
    const when = bodyRange === 'today' ? 'today' : 'in the last 7 days';
    const missing = Object.keys(MUSCLES).filter((m) => load.sets[m] === 0);
    $('body-note').textContent = missing.length === Object.keys(MUSCLES).length ? `No sets logged ${when}.`
        : missing.length ? `Not worked ${when}: ${muscleNames(missing)}.` : `Every muscle was worked ${when}.`;
    $('body-unknown').hidden = !load.unknown.length;
    $('body-unknown').textContent = `Not on the map, because I don't know which muscles they use: ${load.unknown.join(', ')}.`;
    $('muscles').replaceChildren(...Object.entries(MUSCLES).map(([m, name]) => {
        const level = levelOf(load.sets[m], bodyRange);
        const check = list.find((c) => c.muscles.includes(m));
        const best = check?.shown;
        const row = h('button', { type: 'button', className: 'gp-plan-row', onclick: () => pickMuscle(m) }, h('i', { className: `gp-dot-key gp-level-${level}` }), h('span', { className: 'gp-what' }, h('b', { textContent: name }), h('small', { textContent: `${LEVELS[level]}${load.sets[m] ? `, ${setCount(load.sets[m])}` : ''}` })), h('span', { className: 'gp-max' }, h('b', { textContent: best ? `${best.rough ? 'about ' : ''}${fmt(best.rough ? Math.round(best.value) : best.value)} ${best.unit}` : '–' }), h('small', { textContent: best ? best.exercise : check ? 'no number yet' : 'no test' })));
        row.setAttribute('aria-pressed', String(m === picked));
        return row;
    }));
    renderCheck(list);
}
function renderCheck(list) {
    const missing = list.filter((c) => !c.shown).flatMap((c) => c.muscles);
    const today = list.filter((c) => c.checkedOn === localDay()).map((c) => c.exercise);
    // A muscle picked on the map is the one to test.
    const offer = list.find((c) => c.muscles.includes(picked) && !skipped.has(c.exercise)) ?? nextCheck(list, skipped) ?? list[0];
    $('check-start').hidden = checking;
    $('check').hidden = !checking;
    $('check-start').textContent = `Test ${offer.exercise}`;
    $('check-start').onclick = () => { checking = true; checkNow = offer.exercise; renderBody(); };
    $('check-status').textContent = today.length ? `You tested ${today.join(', ')} today. That's plenty, so the rest can wait.`
        : missing.length > 4 ? 'No need to test yet. Most of the missing numbers fill in as you do and rate your next workouts.'
            : missing.length ? `Still missing: ${muscleNames(missing)}.` : 'You have a number for every muscle.';
    if (!checking)
        return;
    const now = list.find((c) => c.exercise === checkNow) ?? offer;
    const known = now.best && !now.repsOnly ? toPlate(now.best.value / (1 + 5 / 30), data.unit) : 0;
    const key = [now.exercise, data.unit].join('|');
    if (checkDraft?.key !== key)
        checkDraft = { key, weight: known, reps: now.repsOnly ? now.best?.value ?? 10 : 5 };
    const how = now.repsOnly ? 'Warm up, then do as many good reps as you can in one set. Stop when your form slips.'
        : `Warm up with two or three lighter sets, adding weight each time. Then find a weight you can lift about 5 times, and do as many good reps as you can.${known ? ` Try about ${fmt(known)} ${data.unit}.` : ''}`;
    const barbell = ['Squat', 'Bench press', 'Overhead press'].includes(now.exercise);
    $('check').replaceChildren(h('h3', { textContent: now.exercise }), h('p', { className: 'gp-muted', textContent: `Tests: ${muscleNames(now.muscles)}` }), h('p', { textContent: how }), ...animate(now.exercise, renderBody), ...(barbell ? [h('p', { className: 'gp-muted', textContent: 'Use safety bars or a spotter.' })] : []), h('p', { textContent: 'What was your best set?' }), h('div', { className: 'gp-row' }, ...(now.repsOnly ? [] : [stepper('check-weight', `Weight (${data.unit})`, 'weight', plate(), 0, 'weight', checkDraft)]), stepper('check-reps', 'Reps', 'reps', 1, 1, 'reps', checkDraft)), h('div', { className: 'gp-actions' }, h('button', { type: 'button', id: 'gp-check-save', className: 'gp-primary', textContent: 'Save my best set', onclick: () => saveCheck(now) }), ...(!now.canSwap ? [] : [h('button', { type: 'button', id: 'gp-check-swap', textContent: 'Swap', ariaLabel: `Swap ${now.exercise} for another exercise`, onclick: () => {
                const plan = swapCheck(planSettings(data.plan), now.exercise);
                // Stay on this muscle, even if the new exercise was already tested.
                checkNow = strengthCheck(data, plan.equipment, localDay(), plan.checks)[list.indexOf(now)].exercise;
                commit({ ...data, plan });
            } })]), h('button', { type: 'button', id: 'gp-check-skip', textContent: 'Another muscle', onclick: () => {
            skipped.add(now.exercise);
            const next = nextCheck(list, skipped);
            if (!next) {
                stopCheck();
                return;
            }
            checkNow = next.exercise;
            renderBody();
        } }), h('button', { type: 'button', textContent: 'Not now', onclick: stopCheck })));
}
function stopCheck() {
    checking = false;
    checkNow = null;
    skipped.clear();
    renderBody();
}
function saveCheck(now) {
    const reps = Math.round(checkDraft.reps);
    const weight = now.repsOnly ? 0 : checkDraft.weight;
    if (!(reps >= 1) || (!now.repsOnly && !(weight > 0))) {
        toast(now.repsOnly ? 'Enter at least 1 rep.' : 'Enter the weight you lifted and at least 1 rep.');
        return;
    }
    if (!now.repsOnly && reps > MAX_CHECK_REPS) {
        toast(`More than ${MAX_CHECK_REPS} reps is too light for a good estimate. Rest, add weight and try again.`);
        return;
    }
    const before = data;
    const exercise = canonicalName(data, now.exercise);
    chartExercise = exercise;
    // One test is enough for a visit.
    checking = false;
    checkNow = null;
    checkDraft = null;
    skipped.clear();
    commit({ ...data, sets: [...data.sets, { id: newId(), date: localDay(), exercise, weight, unit: data.unit, reps, test: true }] });
    toast(now.repsOnly ? `${now.exercise}: ${reps} reps saved.` : `${now.exercise}: estimated maximum ${fmt(round1(estimate1RM(weight, reps)))} ${data.unit}.`, before);
}
$('body-today').onclick = () => { bodyRange = 'today'; renderBody(); };
$('body-week').onclick = () => { bodyRange = 'week'; renderBody(); };
// --- Progress ---
const table = (points, unit) => h('table', {}, h('tr', {}, h('th', { textContent: 'Date' }), h('th', { textContent: unit })), ...[...points].reverse().map((p) => h('tr', {}, h('td', { textContent: shortDay(p.date, true) }), h('td', { textContent: fmt(p.value) }))));
function change(points, unit) {
    if (!points.length)
        return 'Nothing logged in this period.';
    if (points.length === 1)
        return `One entry so far, on ${shortDay(points[0].date, true)}.`;
    const diff = round1(points[points.length - 1].value - points[0].value);
    const since = `since ${shortDay(points[0].date, true)}`;
    return diff ? `${diff > 0 ? 'Up' : 'Down'} ${fmt(Math.abs(diff))} ${unit} ${since}` : `No change ${since}`;
}
function renderProgress() {
    const has = data.sets.length > 0;
    $('progress-empty').hidden = has;
    $('progress-main').hidden = !has;
    const days = Number($('chart-range').value);
    const from = days ? addDays(localDay(), -days) : '';
    const inRange = (p) => p.date >= from;
    const body = bodySeries(data).filter(inRange);
    $('body-panel').hidden = !data.body.length;
    $('body-summary').textContent = change(body, data.unit);
    bodyChart.set(body, data.unit, 'Body weight');
    $('body-table').replaceChildren(table(body, data.unit));
    if (!has)
        return;
    const names = exerciseNames(data).filter((n) => data.sets.some((s) => s.exercise === n));
    if (!names.includes(chartExercise))
        chartExercise = names[0];
    $('chart-exercise').replaceChildren(...names.map((n) => h('option', { value: n, textContent: n })));
    $('chart-exercise').value = chartExercise;
    const bodyOnly = isBodyweightOnly(data, chartExercise);
    const options = bodyOnly ? ['reps', 'totalReps'] : ['e1rm', 'top', 'volume'];
    const wanted = $('chart-metric').value;
    const metric = options.includes(wanted) ? wanted : options[0];
    $('chart-metric').replaceChildren(...options.map((m) => h('option', { value: m, textContent: METRICS[m] })));
    $('chart-metric').value = metric;
    const unit = bodyOnly ? 'reps' : data.unit;
    const points = series(data, chartExercise, metric).filter(inRange);
    $('chart-title').textContent = `${chartExercise}: ${METRICS[metric].toLowerCase()}`;
    $('chart-summary').textContent = change(points, unit);
    chart.set(points, unit, `${chartExercise}, ${METRICS[metric]}`);
    $('chart-table').replaceChildren(table(points, unit));
    const sets = data.sets.filter((s) => s.exercise === chartExercise);
    const score = (s) => bodyOnly ? s.reps : estimate1RM(convert(s.weight, s.unit, 'kg'), s.reps);
    const best = sets.reduce((a, b) => (score(b) > score(a) ? b : a));
    const stat = (label, value, note) => h('div', {}, h('dt', { textContent: label }), h('dd', {}, value, h('small', { textContent: note })));
    $('stats').replaceChildren(stat('Best set ever', setText(best), shortDay(best.date, true)), stat('Workouts this week', String(workoutsInWeek(data, localDay())), `${workoutsInWeek(data, addDays(localDay(), -7))} last week`));
}
$('chart-exercise').onchange = () => { chartExercise = $('chart-exercise').value; renderProgress(); };
$('chart-metric').onchange = renderProgress;
$('chart-range').onchange = renderProgress;
// --- History ---
function renderHistory() {
    const dates = [...new Set(data.sets.map((s) => s.date))].sort().reverse();
    $('history').replaceChildren(...(dates.length
        ? dates.map((d) => h('div', { className: 'gp-panel' }, h('h2', { textContent: shortDay(d, true) }), dayList(d)))
        : [h('p', { className: 'gp-panel', textContent: 'Past workouts will be listed here.' })]));
}
// --- Settings ---
const PLAN_FIELDS = [
    ['plan-equipment', 'equipment', Object.entries(EQUIPMENT)],
    ['plan-goal', 'goal', Object.entries(GOALS)],
    ['plan-length', 'length', LENGTHS.map((n) => [n, `${n} exercises`])],
];
for (const [id, key, options] of PLAN_FIELDS) {
    $(id).replaceChildren(...options.map(([value, textContent]) => h('option', { value: String(value), textContent })));
    $(id).onchange = () => {
        active = null;
        const v = $(id).value;
        const next = { ...planSettings(data.plan), [key]: key === 'length' ? Number(v) : v };
        // The choices per slot differ by equipment, so old swaps mean nothing there.
        if (key === 'equipment')
            Object.assign(next, { swaps: {}, checks: {} });
        commit({ ...data, plan: next });
    };
}
$('unit').onchange = () => {
    const typed = $('set-weight').value;
    const unit = $('unit').value;
    if (typed)
        $('set-weight').value = String(round1(convert(Number(typed), data.unit, unit)));
    commit({ ...data, unit });
};
$('backup-copy').onclick = async () => {
    const text = JSON.stringify(data);
    $('backup').value = text;
    try {
        await navigator.clipboard.writeText(text);
        toast('Your log is copied. Paste it somewhere safe.');
    }
    catch {
        $('backup').select();
        toast('Select and copy the text in the box.');
    }
};
$('backup-restore').onclick = () => {
    let next;
    try {
        next = parseData($('backup').value);
    }
    catch (e) {
        toast(e instanceof SyntaxError ? 'That text is not a complete backup.' : e.message);
        return;
    }
    const before = data;
    editing = null;
    commit(next);
    $('backup').value = '';
    toast(`Restored ${next.sets.length} sets. This replaced the log that was here.`, before);
};
// --- Shell ---
const TABS = ['log', 'body', 'progress', 'history', 'settings'];
let tab = 'log';
function render() {
    $('sample-bar').hidden = !sample;
    $('unit').value = data.unit;
    const settings = planSettings(data.plan);
    for (const [id, key] of PLAN_FIELDS)
        $(id).value = String(settings[key]);
    if (tab === 'log') {
        renderPlan();
        renderLog();
    }
    if (tab === 'body')
        renderBody();
    if (tab === 'progress')
        renderProgress();
    if (tab === 'history')
        renderHistory();
}
function showTab(next) {
    tab = next;
    for (const t of TABS) {
        $(`tab-${t}`).hidden = t !== tab;
        const b = document.querySelector(`[data-tab=${t}]`);
        if (t === tab)
            b.setAttribute('aria-current', 'page');
        else
            b.removeAttribute('aria-current');
    }
    render();
}
document.querySelectorAll('[data-tab]').forEach((b) => { b.onclick = () => showTab(b.dataset.tab); });
function setSample(on) {
    sample = on;
    editing = null;
    active = null;
    checking = false;
    checkNow = null;
    $('toast').hidden = true;
    data = on ? sampleData(localDay()) : loadData().data;
    if (on)
        chartExercise = 'Squat';
    render();
}
$('sample-start').onclick = () => setSample(true);
$('sample-exit').onclick = () => setSample(false);
$('toast-undo').onclick = () => {
    if (!undoTo)
        return;
    editing = null;
    commit(undoTo);
    $('toast').hidden = true;
};
// Another tab saved, or this one sat open past midnight.
window.addEventListener('storage', (e) => {
    if (e.key !== DATA_KEY || sample)
        return;
    data = loadData().data;
    if (editing && !data.sets.some((s) => s.id === editing))
        editing = null;
    $('toast').hidden = true;
    render();
});
document.addEventListener('visibilitychange', () => { if (!document.hidden && !editing)
    render(); });
if (loaded.error)
    notice(loaded.error);
const recent = data.sets[data.sets.length - 1];
if (recent)
    pickExercise(recent.exercise);
showTab('log');
