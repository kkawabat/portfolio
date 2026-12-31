// Which muscles each exercise trains, how much each one has had, and the most it can lift. Pure, no DOM.
import { addDays, convert, estimate1RM, round1 } from './model.js';

export const MUSCLES = {
    chest: 'Chest', shoulders: 'Shoulders', triceps: 'Triceps', biceps: 'Biceps', forearms: 'Forearms',
    upperBack: 'Upper back', lats: 'Lats', lowerBack: 'Lower back', abs: 'Abs',
    glutes: 'Glutes', quads: 'Quads', hamstrings: 'Hamstrings', calves: 'Calves',
};

// "main muscles / helping muscles". A set counts 1 for a main muscle and 0.5 for a helper.
const WORKS = {
    'Squat': 'quads glutes / hamstrings lowerBack abs',
    'Leg press': 'quads glutes / hamstrings',
    'Goblet squat': 'quads glutes / abs upperBack',
    'Dumbbell squat': 'quads glutes / hamstrings forearms',
    'Bodyweight squat': 'quads glutes / hamstrings',
    'Step-up': 'quads glutes / hamstrings calves',
    'Lunge': 'quads glutes / hamstrings calves',
    'Dumbbell lunge': 'quads glutes / hamstrings calves forearms',
    'Leg extension': 'quads /',
    'Deadlift': 'glutes hamstrings lowerBack / quads upperBack lats forearms',
    'Romanian deadlift': 'hamstrings glutes / lowerBack forearms upperBack',
    'Dumbbell Romanian deadlift': 'hamstrings glutes / lowerBack forearms upperBack',
    'Dumbbell hip thrust': 'glutes / hamstrings quads',
    'Glute bridge': 'glutes / hamstrings',
    'Single-leg glute bridge': 'glutes hamstrings / abs',
    'Leg curl': 'hamstrings / calves',
    'Back extension': 'lowerBack / glutes hamstrings',
    'Calf raise': 'calves /',
    'Calf raise machine': 'calves /',
    'Dumbbell calf raise': 'calves / forearms',
    'Bench press': 'chest / shoulders triceps',
    'Chest press machine': 'chest / shoulders triceps',
    'Dumbbell bench press': 'chest / shoulders triceps',
    'Dumbbell floor press': 'chest triceps / shoulders',
    'Push-up': 'chest / shoulders triceps abs',
    'Knee push-up': 'chest / shoulders triceps',
    'Incline push-up': 'chest / shoulders triceps',
    'Close-grip push-up': 'triceps chest / shoulders',
    'Overhead press': 'shoulders / triceps upperBack abs',
    'Shoulder press machine': 'shoulders / triceps',
    'Dumbbell shoulder press': 'shoulders / triceps upperBack',
    'Pike push-up': 'shoulders / triceps chest',
    'Lateral raise': 'shoulders / upperBack',
    'Seated cable row': 'upperBack lats / biceps forearms shoulders',
    'Barbell row': 'upperBack lats / biceps forearms lowerBack',
    'Dumbbell row': 'upperBack lats / biceps forearms',
    'Chest-supported row': 'upperBack lats / biceps forearms',
    'Inverted row': 'upperBack lats / biceps forearms',
    'Rear delt fly': 'upperBack / shoulders',
    'Superman': 'lowerBack / glutes upperBack',
    'Reverse snow angel': 'upperBack / shoulders lowerBack',
    'Lat pulldown': 'lats / biceps upperBack forearms',
    'Pull-up': 'lats / biceps upperBack forearms',
    'Dumbbell pullover': 'lats / chest triceps',
    'Dumbbell curl': 'biceps / forearms',
    'Cable curl': 'biceps / forearms',
    'Hammer curl': 'biceps forearms /',
    'Wrist curl': 'forearms /',
    'Dumbbell wrist curl': 'forearms /',
    'Triceps pushdown': 'triceps /',
    'Overhead triceps extension': 'triceps /',
    'Triceps kickback': 'triceps /',
    'Chair dip': 'triceps / chest shoulders',
    'Cable crunch': 'abs /',
    'Cable squat': 'quads glutes / abs upperBack',
    'Cable chest press': 'chest / shoulders triceps',
    'Cable fly': 'chest / shoulders',
    'Cable shoulder press': 'shoulders / triceps',
    'Cable lateral raise': 'shoulders / upperBack',
    'Face pull': 'upperBack / shoulders biceps',
    'Cable Romanian deadlift': 'hamstrings glutes / lowerBack forearms',
    'Cable kickback': 'glutes / hamstrings',
    'Straight-arm pulldown': 'lats / triceps abs',
    'Rope hammer curl': 'biceps forearms /',
    'Overhead cable extension': 'triceps /',
    'Hanging knee raise': 'abs / forearms',
    'Sit-up': 'abs /',
    'Leg raise': 'abs /',
    'Bird dog': 'lowerBack abs / glutes',
    'Mountain climber': 'abs / shoulders quads',
};
// For exercises typed by hand. First match wins, so the specific patterns come before the general ones.
const GUESSES = [
    [/wrist/, 'Wrist curl'], [/calf|calves/, 'Calf raise'], [/leg curl|hamstring/, 'Leg curl'],
    [/leg extension/, 'Leg extension'], [/back extension|hyperextension/, 'Back extension'],
    [/romanian|\brdl\b|good morning/, 'Romanian deadlift'], [/deadlift/, 'Deadlift'],
    [/hip thrust|glute/, 'Glute bridge'], [/lunge|split squat|step.?up/, 'Lunge'], [/squat/, 'Squat'], [/leg press/, 'Leg press'],
    [/crunch|sit.?up|plank|leg raise|knee raise|\babs?\b/, 'Sit-up'],
    [/tricep|push.?down|skull|\bdips?\b/, 'Triceps pushdown'],
    [/rear delt|reverse fly|face pull|shrug/, 'Rear delt fly'], [/lateral raise|front raise/, 'Lateral raise'],
    [/overhead|shoulder|military|arnold/, 'Overhead press'],
    [/pull.?down|pull.?up|chin.?up/, 'Lat pulldown'], [/\brows?\b/, 'Seated cable row'],
    [/curl/, 'Dumbbell curl'], [/push.?up|bench|chest|\bfly\b|\bflye/, 'Bench press'],
];

/** The known exercise a hand-typed name most resembles, or null. */
export const lookalike = (name) => GUESSES.find(([pattern]) => pattern.test(name.toLowerCase()))?.[1] ?? null;

const parse = (text) => {
    const [main, help] = text.split('/').map((p) => p.trim().split(/\s+/).filter(Boolean));
    return { main, help };
};
const known = new Map(Object.entries(WORKS).map(([name, text]) => [name.toLowerCase(), parse(text)]));

/** `{ main, help }` lists of muscle keys, or null when the exercise isn't recognised. */
export function musclesOf(exercise) {
    const name = exercise.toLowerCase();
    if (known.has(name)) return known.get(name);
    const guess = lookalike(name);
    return guess ? known.get(guess.toLowerCase()) : null;
}

export const LEVELS = {
    none: 'Not worked', low: 'Underused', good: 'On target', high: 'Overused',
};
/** Sets where "on target" starts, and the most that still counts as it. */
export const TARGETS = { today: [2, 10], week: [4, 20] };

export function levelOf(sets, range) {
    const [from, to] = TARGETS[range];
    if (sets === 0) return 'none';
    return sets < from ? 'low' : sets > to ? 'high' : 'good';
}

/** Sets per muscle today, or over the last 7 days, plus the exercises that couldn't be placed. */
export function muscleLoad(data, today, range) {
    const from = range === 'today' ? today : addDays(today, -6);
    const sets = Object.fromEntries(Object.keys(MUSCLES).map((m) => [m, 0]));
    const unknown = new Set();
    for (const s of data.sets) {
        if (s.date < from || s.date > today) continue;
        const works = musclesOf(s.exercise);
        if (!works) { unknown.add(s.exercise); continue; }
        for (const m of works.main) sets[m] += 1;
        for (const m of works.help) sets[m] += 0.5;
    }
    return { sets, unknown: [...unknown] };
}

// --- Strength check ---
// One exercise stands for each muscle, because a maximum only means something for a given lift.
// Exercises that also measure a second muscle come once.
// The muscles, then the first choice and what Swap offers. No exercise is offered twice for the same equipment.
const CHECKS = {
    gym: [
        ['quads glutes', 'Squat', 'Leg press', 'Cable squat'],
        ['hamstrings', 'Leg curl', 'Romanian deadlift', 'Cable Romanian deadlift'],
        ['calves', 'Calf raise machine', 'Dumbbell calf raise'],
        ['chest', 'Bench press', 'Chest press machine', 'Dumbbell bench press', 'Cable chest press'],
        ['upperBack', 'Seated cable row', 'Barbell row', 'Dumbbell row'],
        ['lats', 'Lat pulldown', 'Pull-up', 'Straight-arm pulldown'],
        ['shoulders', 'Overhead press', 'Shoulder press machine', 'Dumbbell shoulder press', 'Cable shoulder press'],
        ['biceps', 'Dumbbell curl', 'Cable curl'],
        ['triceps', 'Triceps pushdown', 'Overhead triceps extension', 'Overhead cable extension'],
        ['abs', 'Cable crunch', 'Hanging knee raise', 'Sit-up'],
        ['lowerBack', 'Deadlift', 'Superman'],
        ['forearms', 'Dumbbell wrist curl', 'Hammer curl', 'Rope hammer curl'],
    ],
    cables: [
        ['quads glutes', 'Cable squat', 'Bodyweight squat'],
        ['hamstrings', 'Cable Romanian deadlift', 'Single-leg glute bridge'],
        ['calves', 'Calf raise'],
        ['chest', 'Cable chest press', 'Cable fly', 'Push-up'],
        ['upperBack', 'Seated cable row', 'Face pull'],
        ['lats', 'Lat pulldown', 'Straight-arm pulldown'],
        ['shoulders', 'Cable shoulder press', 'Cable lateral raise'],
        ['biceps forearms', 'Rope hammer curl', 'Cable curl'],
        ['triceps', 'Triceps pushdown', 'Overhead cable extension'],
        ['abs', 'Cable crunch', 'Sit-up', 'Leg raise'],
        ['lowerBack', 'Superman', 'Bird dog'],
    ],
    dumbbells: [
        ['quads glutes', 'Goblet squat', 'Dumbbell squat', 'Dumbbell lunge'],
        ['hamstrings', 'Dumbbell Romanian deadlift', 'Single-leg glute bridge'],
        ['calves', 'Dumbbell calf raise', 'Calf raise'],
        ['chest', 'Dumbbell bench press', 'Dumbbell floor press', 'Push-up'],
        ['upperBack', 'Dumbbell row', 'Chest-supported row', 'Rear delt fly'],
        ['lats', 'Dumbbell pullover', 'Pull-up'],
        ['shoulders', 'Dumbbell shoulder press', 'Lateral raise'],
        ['biceps', 'Dumbbell curl', 'Hammer curl'],
        ['triceps', 'Overhead triceps extension', 'Triceps kickback'],
        ['abs', 'Sit-up', 'Leg raise'],
        ['lowerBack', 'Superman', 'Bird dog'],
        ['forearms', 'Dumbbell wrist curl'],
    ],
    bodyweight: [
        ['quads', 'Bodyweight squat', 'Lunge', 'Step-up'],
        ['glutes hamstrings', 'Single-leg glute bridge', 'Glute bridge'],
        ['calves', 'Calf raise'],
        ['chest', 'Push-up', 'Knee push-up', 'Incline push-up'],
        ['upperBack', 'Reverse snow angel', 'Inverted row'],
        ['lats', 'Pull-up'],
        ['shoulders', 'Pike push-up'],
        ['triceps', 'Chair dip', 'Close-grip push-up'],
        ['abs', 'Sit-up', 'Leg raise', 'Mountain climber'],
        ['lowerBack', 'Superman', 'Bird dog'],
    ],
};
const REPS_ONLY = new Set(['Hanging knee raise', ...CHECKS.bodyweight.flatMap(([, ...options]) => options)]);

/** The saved swaps that still fit this equipment: `{ [first muscle]: exercise }`. */
export function checkChoices(raw, equipment) {
    const chosen = {};
    for (const [muscles, first, ...others] of CHECKS[equipment]) {
        const key = muscles.split(' ')[0];
        if (others.includes(raw?.[key])) chosen[key] = raw[key];
    }
    return chosen;
}

/** Switch one test to its next exercise, and from the last back to the first. */
export function swapCheck(plan, exercise) {
    const [muscles, ...options] = CHECKS[plan.equipment].find((row) => row.includes(exercise));
    const next = options[(options.indexOf(exercise) + 1) % options.length];
    return { ...plan, checks: checkChoices({ ...plan.checks, [muscles.split(' ')[0]]: next }, plan.equipment) };
}

/** Above this many reps the one-rep estimate gets too rough to use. */
export const MAX_CHECK_REPS = 10;
/** Estimates older than this no longer say much about today. */
const FRESH_DAYS = 90;

/**
 * The best recent result for one exercise: `{ value, unit: 'lb' | 'kg' | 'reps', date, rough }`, or null.
 * A normal set stops short of the limit, so its rating says how many more reps were left: none for very
 * difficult, up to four for very easy. That makes the result `rough`, and once there is a test it isn't used.
 */
export function bestFor(data, exercise, repsOnly, today) {
    const from = addDays(today, -FRESH_DAYS);
    const recent = data.sets.filter((s) => s.exercise.toLowerCase() === exercise.toLowerCase() && s.date >= from && s.date <= today);
    const tested = recent.some((s) => s.test);
    let best = null;
    for (const s of recent) {
        if (!repsOnly && (s.weight === 0 || s.reps > MAX_CHECK_REPS)) continue;
        const spare = repsOnly || tested || !s.rating ? 0 : s.rating - 1;
        const value = repsOnly ? s.reps : estimate1RM(convert(s.weight, s.unit, data.unit), s.reps + spare);
        if (!best || value > best.value) best = { value, date: s.date, rough: spare > 0 };
    }
    if (!best) return null;
    return { value: round1(best.value), unit: repsOnly ? 'reps' : data.unit, date: best.date, rough: best.rough };
}

/** The one test most worth doing: a muscle with no result yet, then one only known from workouts, then the oldest test. */
export function nextCheck(list, skipped = new Set()) {
    const rank = (c) => (!c.shown ? 0 : !c.checkedOn ? 1 : 2);
    return list.filter((c) => !skipped.has(c.exercise))
        .sort((a, b) => rank(a) - rank(b) || a.checkedOn.localeCompare(b.checkedOn))[0] ?? null;
}

/**
 * The check for this equipment: `[{ exercise, muscles, repsOnly, canSwap, best, shown, checkedOn }]`.
 * `shown` is `best`, or the result of another exercise for the same muscles when this one has none.
 */
export function strengthCheck(data, equipment, today, chosen = {}) {
    const from = addDays(today, -FRESH_DAYS);
    return CHECKS[equipment].map(([text, ...options]) => {
        const all = text.split(' ');
        const exercise = chosen[all[0]] ?? options[0];
        const result = (name) => {
            const best = bestFor(data, name, REPS_ONLY.has(name), today);
            return best && { ...best, exercise: name };
        };
        const best = result(exercise);
        const tests = data.sets.filter((s) => s.test && s.exercise.toLowerCase() === exercise.toLowerCase() && s.date >= from && s.date <= today);
        return {
            exercise, best, repsOnly: REPS_ONLY.has(exercise), canSwap: options.length > 1,
            muscles: all.filter((m) => musclesOf(exercise).main.includes(m)),
            shown: best ?? options.map(result).find(Boolean) ?? null,
            checkedOn: tests.reduce((m, s) => (s.date > m ? s.date : m), ''),
        };
    });
}
