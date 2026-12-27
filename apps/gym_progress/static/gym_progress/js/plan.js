// Chooses today's workout from the log: which exercises, and how heavy. Pure, no DOM.
import { canonicalName, convert, dayToDate, estimate1RM, previousSets, RATINGS, setsOn } from './model.js';
import { checkChoices } from './muscles.js';

export const SETS = 3;
export const DEFAULT_PLAN = { equipment: 'gym', goal: 'muscle', length: 4, swaps: {} };
export const EQUIPMENT = { gym: 'Full gym with cable machines', cables: 'Cable machines only', dumbbells: 'Dumbbells', bodyweight: 'No equipment' };
export const GOALS = { muscle: 'Muscle and fitness (8 to 12 reps)', strength: 'Strength (4 to 6 reps)' };
export const LENGTHS = [3, 4, 5];

/** Two full-body days that alternate. The first three slots are the main lifts; shorter workouts drop the rest. */
export const DAYS = {
    A: ['squat', 'push', 'row', 'core', 'biceps'],
    B: ['hinge', 'press', 'pull', 'legs', 'triceps'],
};

// Per slot and equipment: the first choice, then what Swap offers.
// [name, first weight in lb, first weight in kg]. No weights means body weight, counted in reps.
const SLOTS = {
    squat: {
        gym: [['Squat', 45, 20], ['Leg press', 90, 40], ['Cable squat', 30, 15]],
        cables: [['Cable squat', 30, 15], ['Bodyweight squat']],
        dumbbells: [['Goblet squat', 15, 7.5], ['Dumbbell squat', 10, 5]],
        bodyweight: [['Bodyweight squat'], ['Step-up']],
    },
    push: {
        gym: [['Bench press', 45, 20], ['Chest press machine', 30, 15],
            ['Cable chest press', 15, 7.5], ['Cable fly', 10, 5]],
        cables: [['Cable chest press', 15, 7.5], ['Cable fly', 10, 5]],
        dumbbells: [['Dumbbell bench press', 10, 5], ['Dumbbell floor press', 10, 5]],
        bodyweight: [['Push-up'], ['Knee push-up']],
    },
    row: {
        gym: [['Seated cable row', 40, 17.5], ['Barbell row', 45, 20], ['Face pull', 20, 10]],
        cables: [['Seated cable row', 40, 17.5], ['Face pull', 20, 10]],
        dumbbells: [['Dumbbell row', 15, 7.5], ['Chest-supported row', 10, 5]],
        bodyweight: [['Superman'], ['Inverted row']],
    },
    core: {
        gym: [['Cable crunch', 30, 15], ['Hanging knee raise']],
        cables: [['Cable crunch', 30, 15], ['Sit-up']],
        dumbbells: [['Sit-up'], ['Leg raise']],
        bodyweight: [['Sit-up'], ['Leg raise']],
    },
    biceps: {
        gym: [['Dumbbell curl', 10, 5], ['Cable curl', 20, 10], ['Rope hammer curl', 20, 10]],
        cables: [['Cable curl', 20, 10], ['Rope hammer curl', 20, 10]],
        dumbbells: [['Dumbbell curl', 10, 5], ['Hammer curl', 10, 5]],
        bodyweight: [['Mountain climber'], ['Bird dog']],
    },
    hinge: {
        gym: [['Deadlift', 65, 30], ['Romanian deadlift', 45, 20], ['Cable Romanian deadlift', 40, 17.5]],
        cables: [['Cable Romanian deadlift', 40, 17.5], ['Glute bridge']],
        dumbbells: [['Dumbbell Romanian deadlift', 15, 7.5], ['Dumbbell hip thrust', 20, 10]],
        bodyweight: [['Glute bridge'], ['Single-leg glute bridge']],
    },
    press: {
        gym: [['Overhead press', 45, 20], ['Shoulder press machine', 20, 10],
            ['Cable shoulder press', 10, 5], ['Cable lateral raise', 5, 2.5]],
        cables: [['Cable shoulder press', 10, 5], ['Cable lateral raise', 5, 2.5]],
        dumbbells: [['Dumbbell shoulder press', 10, 5], ['Lateral raise', 5, 2.5]],
        bodyweight: [['Pike push-up'], ['Incline push-up']],
    },
    pull: {
        gym: [['Lat pulldown', 40, 17.5], ['Pull-up'], ['Straight-arm pulldown', 20, 10]],
        cables: [['Lat pulldown', 40, 17.5], ['Straight-arm pulldown', 20, 10]],
        dumbbells: [['Dumbbell pullover', 10, 5], ['Rear delt fly', 5, 2.5]],
        bodyweight: [['Reverse snow angel'], ['Pull-up']],
    },
    legs: {
        gym: [['Leg curl', 30, 15], ['Calf raise machine', 45, 20], ['Cable kickback', 10, 5]],
        cables: [['Cable kickback', 10, 5], ['Calf raise']],
        dumbbells: [['Dumbbell lunge', 10, 5], ['Dumbbell calf raise', 15, 7.5]],
        bodyweight: [['Lunge'], ['Calf raise']],
    },
    triceps: {
        gym: [['Triceps pushdown', 20, 10], ['Overhead triceps extension', 10, 5], ['Overhead cable extension', 20, 10]],
        cables: [['Triceps pushdown', 20, 10], ['Overhead cable extension', 20, 10]],
        dumbbells: [['Overhead triceps extension', 10, 5], ['Triceps kickback', 5, 2.5]],
        bodyweight: [['Chair dip'], ['Close-grip push-up']],
    },
};

/** Lifts that can't go below the empty bar. */
const BARBELL = new Set(['squat', 'bench press', 'overhead press', 'barbell row', 'deadlift', 'romanian deadlift']);
const slotOf = new Map();
for (const [slot, kinds] of Object.entries(SLOTS)) {
    for (const [name] of Object.values(kinds).flat()) slotOf.set(name.toLowerCase(), slot);
}

/** Settings from a saved log. Anything missing or unknown falls back to the default. */
export function planSettings(raw) {
    const p = raw && typeof raw === 'object' ? raw : {};
    const equipment = Object.hasOwn(EQUIPMENT, p.equipment) ? p.equipment : DEFAULT_PLAN.equipment;
    const swaps = {};
    for (const slot of Object.keys(SLOTS)) {
        const at = p.swaps?.[slot];
        if (Number.isInteger(at) && at > 0 && at < SLOTS[slot][equipment].length) swaps[slot] = at;
    }
    return {
        equipment,
        goal: Object.hasOwn(GOALS, p.goal) ? p.goal : DEFAULT_PLAN.goal,
        length: LENGTHS.includes(p.length) ? p.length : DEFAULT_PLAN.length,
        swaps,
        checks: checkChoices(p.checks, equipment),
    };
}

const daysBetween = (from, to) => Math.round((dayToDate(to) - dayToDate(from)) / 86400000);
const increment = (slot, unit) => {
    const legs = slot === 'squat' || slot === 'hinge' || slot === 'legs';
    return unit === 'lb' ? (legs ? 10 : 5) : (legs ? 5 : 2.5);
};
export const toPlate = (weight, unit) => {
    const size = unit === 'lb' ? 5 : 2.5;
    return Math.max(size, Math.round(weight / size) * size);
};

/** The day whose main lifts have waited longest. Today's own sets don't count, so the answer holds all day. */
export function chooseDay(data, today) {
    const last = { A: '', B: '' };
    for (const s of data.sets) {
        if (s.date >= today) continue;
        const slot = slotOf.get(s.exercise.toLowerCase());
        for (const d of ['A', 'B']) if (DAYS[d].slice(0, 3).includes(slot) && s.date > last[d]) last[d] = s.date;
    }
    return last.B < last.A ? 'B' : 'A';
}

/** Weight, reps and the reason for them, from how the last workout with this exercise went and how hard it felt. */
export function target(data, slot, [name, lb, kg], goal, today) {
    const { unit } = data;
    const loaded = lb !== undefined;
    const main = Object.values(DAYS).some((d) => d.slice(0, 3).includes(slot));
    const [lo, hi] = goal === 'strength' && main && loaded ? [4, 6] : [8, 12];
    const last = previousSets(data, name, today);
    const bar = !BARBELL.has(name.toLowerCase()) ? 0 : unit === 'lb' ? 45 : 20;
    if (!last.length) {
        return loaded
            ? { weight: unit === 'lb' ? lb : kg, reps: lo, why: 'First time, so this starts light. Your rating sets the next one.' }
            : { weight: 0, reps: lo, why: 'First time. Your rating sets the next one.' };
    }
    const weights = last.map((s) => convert(s.weight, s.unit, unit));
    const heavy = Math.max(...weights);
    // A strength check is an all-out set, so train below it: two reps short of the limit, or 70% of the reps.
    const tests = last.filter((s) => s.test);
    if (tests.length) {
        const max = Math.max(...tests.map((s) => estimate1RM(convert(s.weight, s.unit, unit), s.reps)));
        const why = 'Set from your strength check.';
        return heavy === 0
            ? { weight: 0, reps: Math.max(1, Math.round(Math.max(...tests.map((s) => s.reps)) * 0.7)), why }
            : { weight: Math.max(bar, toPlate(max / (1 + (lo + 2) / 30), unit)), reps: lo, why };
    }
    const work = last.filter((s, i) => weights[i] > heavy - 0.1);
    const fewest = Math.min(...work.map((s) => s.reps));
    const most = Math.max(...work.map((s) => s.reps));
    const away = daysBetween(last[0].date, today);

    const rating = last.find((s) => s.rating)?.rating;
    const felt = rating && `You rated it ${RATINGS[rating].toLowerCase()} last time`;

    if (heavy === 0) {
        if (away > 21) return { weight: 0, reps: Math.max(1, Math.round(fewest * 0.8)), why: `It's been ${away} days, so ease back in.` };
        const by = { 1: -2, 2: 0, 3: 1, 4: 2, 5: 4 }[rating ?? 3];
        const reps = Math.max(1, fewest + by);
        const change = reps === fewest ? 'the reps stay the same' : `do ${Math.abs(reps - fewest)} ${reps > fewest ? 'more' : 'fewer'}`;
        return { weight: 0, reps, why: rating ? `${felt}, so ${change}.` : 'One more rep than last time.' };
    }
    const same = toPlate(heavy, unit);
    const lighter = Math.min(same, Math.max(bar, Math.min(toPlate(heavy * 0.9, unit), toPlate(heavy - (unit === 'lb' ? 5 : 2.5), unit))));
    const up = increment(slot, unit);
    const reps = Math.min(hi, Math.max(lo, fewest));
    if (away > 21) return { weight: lighter, reps: lo, why: `It's been ${away} days, so this is a little lighter.` };
    if (rating === 1) {
        return lighter < same ? { weight: lighter, reps: lo, why: `${felt}, so this is lighter.` }
            : { weight: same, reps: lo, why: `${felt}, but this is the lightest weight. Swap it if it's still too hard.` };
    }
    if (most < lo) return { weight: lighter, reps: lo, why: `Last time was too heavy for ${lo} reps, so go a little lighter.` };
    if (rating === 2) return { weight: same, reps, why: `${felt}, so nothing changes yet.` };
    if (rating >= 4) {
        // On a light weight one step up is a big jump, so an easy set earns more reps first.
        const add = rating === 5 && up * 2 <= heavy * 0.25 ? up * 2 : up;
        if (rating === 5 || add <= heavy * 0.25 || fewest >= hi) return { weight: toPlate(heavy + add, unit), reps: lo, why: `${felt}, so add ${add} ${unit}.` };
        return { weight: same, reps: Math.min(hi, reps + 2), why: `${felt}, so do more reps before the weight goes up.` };
    }
    if (work.length < SETS) return { weight: same, reps, why: `Same as last time. Aim for all ${SETS} sets.` };
    if (fewest >= hi) return { weight: toPlate(heavy + up, unit), reps: lo, why: `You did ${hi} reps in every set last time, so add ${up} ${unit}.` };
    return { weight: same, reps: Math.min(hi, reps + 1), why: 'Same weight as last time, one more rep.' };
}

/** Today's workout: `{ day, trainedYesterday, items: [{ slot, name, weight, reps, why, done, rating, finished }] }`. */
export function todaysWorkout(data, today) {
    const { equipment, goal, length, swaps } = planSettings(data.plan);
    const day = chooseDay(data, today);
    const todays = setsOn(data, today);
    const items = DAYS[day].slice(0, length).map((slot) => {
        const [first, lb, kg] = SLOTS[slot][equipment][swaps[slot] ?? 0];
        const name = canonicalName(data, first);
        const done = todays.filter((s) => s.exercise === name);
        const rating = done.find((s) => s.rating)?.rating;
        // Rating early ends the exercise.
        return { slot, name, ...target(data, slot, [name, lb, kg], goal, today), done, rating, finished: Boolean(rating) || done.length >= SETS };
    });
    const yesterday = data.sets.some((s) => s.date < today && daysBetween(s.date, today) === 1);
    return { day, items, trainedYesterday: yesterday };
}

/** Switch one slot to its next exercise, and from the last back to the first. */
export function swap(plan, slot) {
    const swaps = { ...plan.swaps };
    const next = ((swaps[slot] ?? 0) + 1) % SLOTS[slot][plan.equipment].length;
    if (next) swaps[slot] = next; else delete swaps[slot];
    return { ...plan, swaps };
}
