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
const CHECKS = {
    gym: [
        ['Squat', 'quads glutes'], ['Leg curl', 'hamstrings'], ['Calf raise machine', 'calves'],
        ['Bench press', 'chest'], ['Seated cable row', 'upperBack'], ['Lat pulldown', 'lats'],
        ['Overhead press', 'shoulders'], ['Dumbbell curl', 'biceps'], ['Triceps pushdown', 'triceps'],
        ['Cable crunch', 'abs'], ['Deadlift', 'lowerBack'], ['Dumbbell wrist curl', 'forearms'],
    ],
    cables: [
        ['Cable squat', 'quads glutes'], ['Cable Romanian deadlift', 'hamstrings'], ['Calf raise', 'calves'],
        ['Cable chest press', 'chest'], ['Seated cable row', 'upperBack'], ['Lat pulldown', 'lats'],
        ['Cable shoulder press', 'shoulders'], ['Rope hammer curl', 'biceps forearms'], ['Triceps pushdown', 'triceps'],
        ['Cable crunch', 'abs'], ['Superman', 'lowerBack'],
    ],
    dumbbells: [
        ['Goblet squat', 'quads glutes'], ['Dumbbell Romanian deadlift', 'hamstrings'], ['Dumbbell calf raise', 'calves'],
        ['Dumbbell bench press', 'chest'], ['Dumbbell row', 'upperBack'], ['Dumbbell pullover', 'lats'],
        ['Dumbbell shoulder press', 'shoulders'], ['Dumbbell curl', 'biceps'], ['Overhead triceps extension', 'triceps'],
        ['Sit-up', 'abs'], ['Superman', 'lowerBack'], ['Dumbbell wrist curl', 'forearms'],
    ],
    bodyweight: [
        ['Bodyweight squat', 'quads'], ['Single-leg glute bridge', 'glutes hamstrings'], ['Calf raise', 'calves'],
        ['Push-up', 'chest'], ['Reverse snow angel', 'upperBack'], ['Pull-up', 'lats'],
        ['Pike push-up', 'shoulders'], ['Chair dip', 'triceps'], ['Sit-up', 'abs'], ['Superman', 'lowerBack'],
    ],
};
const REPS_ONLY = new Set(['Sit-up', 'Superman', 'Pull-up', ...CHECKS.bodyweight.map(([name]) => name)]);

/** Above this many reps the one-rep estimate gets too rough to use. */
export const MAX_CHECK_REPS = 10;
/** Estimates older than this no longer say much about today. */
const FRESH_DAYS = 90;

/** The best recent result for one exercise: `{ value, unit: 'lb' | 'kg' | 'reps', date, checked }`, or null. */
export function bestFor(data, exercise, repsOnly, today) {
    const from = addDays(today, -FRESH_DAYS);
    let best = null;
    for (const s of data.sets) {
        if (s.exercise.toLowerCase() !== exercise.toLowerCase() || s.date < from || s.date > today) continue;
        if (!repsOnly && (s.weight === 0 || s.reps > MAX_CHECK_REPS)) continue;
        const value = repsOnly ? s.reps : estimate1RM(convert(s.weight, s.unit, data.unit), s.reps);
        if (!best || value > best.value) best = { value, date: s.date };
    }
    if (!best) return null;
    return { value: round1(best.value), unit: repsOnly ? 'reps' : data.unit, date: best.date };
}

/** The check for this equipment: `[{ exercise, muscles, repsOnly, best, checkedOn }]`. */
export function strengthCheck(data, equipment, today) {
    const from = addDays(today, -FRESH_DAYS);
    return CHECKS[equipment].map(([exercise, muscles]) => {
        const repsOnly = REPS_ONLY.has(exercise);
        const tests = data.sets.filter((s) => s.test && s.exercise.toLowerCase() === exercise.toLowerCase() && s.date >= from && s.date <= today);
        return {
            exercise, repsOnly, muscles: muscles.split(' '),
            best: bestFor(data, exercise, repsOnly, today),
            checkedOn: tests.reduce((m, s) => (s.date > m ? s.date : m), ''),
        };
    });
}
