// How each exercise moves: key poses for a 3D body, and which exercise uses which. Pure, no DOM.
import { lookalike } from './muscles.js';

// Poses are drawn on a side view that faces right: x runs forward, y runs down to the floor at 150, and an
// optional third number runs outward from the middle of the body. Angles are in degrees: 0 points right, -90 up.
//   hip, torso   where the hips are and which way the spine points; `curl` bends the upper half forward
//   hand / grab  the hands, measured from the shoulder / from the page, for hands that stay put
//   foot, toe    the ankle and the tip of the foot
//   hand2 ...    the left side, where it differs from the right
//   hold         the hands are measured along the body instead, so they turn with it
//   k            the poses the body moves through and back
//   flip         face down with the head on the left, or face up with it on the right
//   elbow, knee  -1 or 1, which way the joint bends; `flare` points the elbows outward; `pole` aims them directly
//   load         what is held, `at` where it sits; `single` is one weight in both hands, `axis` how it points
//   from, tower  where the cable leaves the machine, and where its column stands (x and outward), so it never hides the body
//   angle        where the Angle view looks from, for moves that go sideways and look flat from the usual spot
//   lying        flat on the ground, so the useful views are from the side, the top and one end
const STAND = { hip: [100, 82.7], torso: -90, foot: [98, 146] };
const BENT = { hip: [80, 90], torso: -20, foot: [96, 146] };
const BENCH = [['box', 40, 110, 76, 6], ['box', 50, 116, 5, 34], ['box', 106, 116, 5, 34]];
const ON_BENCH = { hip: [108, 101], torso: 180, foot: [136, 146], lying: true, props: BENCH };
const SEAT = [['box', 66, 118, 32, 6], ['box', 78, 124, 6, 26], ['box', 66, 58, 5, 60]];
const SEATED = { hip: [84, 110], torso: -92, foot: [114, 146], props: SEAT };
const CURL = [{ hand: [13.5, 45.4] }, { hand: [19, 40.5] }, { hand: [23.3, 29.8] }, { hand: [22.6, 15.8] }, { hand: [14.8, 5.1] }];
const SQUAT = [{}, { hip: [76, 114], torso: -58 }];
const HINGE = [{ hip: [99, 82.7], torso: -90, hand: [11, 45, 3] }, { hip: [78, 90], torso: -14, hand: [-8, 45, 3] }];
const PUSH_UP = { foot: [30, 137], toe: [34, 150], flare: 0.7, k: [{ hip: [91.6, 115], torso: -19.6 }, { hip: [93.4, 133.4], torso: -3 }] };

const MOVES = {
    squat: { tip: 'Sit down and back, chest up, then stand.', ...STAND, stance: 14, pole: [-0.5, 1, 0.1], load: 'barbell', at: 'back', k: SQUAT },
    goblet: { tip: 'Hold the weight at your chest and sit down between your hips.', ...STAND, stance: 15, hand: [16, 12, -11], load: 'dumbbell', single: 'y', k: SQUAT },
    dumbbellSquat: { tip: 'Arms hang straight while you sit down and back.', ...STAND, stance: 11, hand: [0, 46.5, 9], load: 'dumbbell', k: SQUAT },
    airSquat: { tip: 'Sit down and back, arms forward for balance.', ...STAND, stance: 13, k: [{ hand: [8, 45, 2] }, { hip: [76, 114], torso: -58, hand: [44, 6] }] },
    legPress: { tip: 'Lower until your knees are bent, then push the platform away.', hip: [70, 122], torso: -130, stance: 11, hand: [16, 40, 4], load: 'platform', at: 'foot', lying: true, props: [['board', 62, 138, 24, 92], ['board', 58, 136, 92, 136], ['box', 68, 138, 8, 12]], k: [{ foot: [114, 78], toe: [105, 68] }, { foot: [95, 97], toe: [86, 87] }] },
    stepUp: { tip: 'Push through the foot on the box.', torso: -88, hand: [2, 46, 3], foot: [112, 122], flat: true, props: [['box', 98, 126, 42, 24]], k: [{ hip: [92, 88], torso: -80, foot2: [78, 146] }, { hip: [101, 74], torso: -84, foot2: [80, 115] }, { hip: [110, 61], foot2: [108, 122] }] },
    lunge: { tip: 'Drop your back knee toward the floor, then stand.', torso: -90, hand: [0, 47, 4], foot: [123, 146], foot2: [68, 138], toe2: [74, 150], k: [{ hip: [97, 91] }, { hip: [97, 113] }] },
    legExtension: { tip: 'Straighten your knees, then lower slowly.', ...SEATED, hand: [6, 42, 2], load: 'pad', at: 'foot', k: [{ foot: [112.7, 133.9] }, { foot: [127.9, 131.2] }, { foot: [140.1, 121.7] }, { foot: [146.4, 107.6] }] },
    deadlift: { tip: 'Keep your back flat and the bar close. Push the floor away.', foot: [96, 146], load: 'barbell', k: [{ hip: [74, 107], torso: -36, hand: [-4, 46, 5] }, { hip: [79, 91], torso: -38, hand: [-1, 46, 5] }, { hip: [98, 82.8], torso: -90, hand: [12, 44.5, 5] }] },
    hinge: { tip: 'Push your hips back with a flat back, knees slightly bent.', foot: [96, 146], load: 'barbell', k: HINGE },
    hipThrust: { tip: 'Shoulders on the bench. Lift your hips until your body is level.', foot: [138, 146], hold: true, hand: [16, 39, -8], load: 'dumbbell', single: 'z', at: 'lap', lying: true, props: [['box', 34, 129, 32, 21]], k: [{ hip: [97, 138], torso: 207 }, { hip: [104, 117], torso: 180 }] },
    bridge: { tip: 'Push through your heels and squeeze at the top.', foot: [126, 146], lying: true, k: [{ hip: [94, 140], torso: 180, hand: [44, 6, 8] }, { hip: [90, 120], torso: 153, hand: [42, 6, 8] }] },
    oneLegBridge: { tip: 'Keep one leg straight while the other lifts you.', foot: [126, 146], lying: true, k: [{ hip: [94, 140], torso: 180, hand: [44, 6, 8], foot2: [150, 112] }, { hip: [90, 120], torso: 153, hand: [42, 6, 8], foot2: [143, 87] }] },
    legCurl: { tip: 'Pull your heels toward you, hips down.', hip: [92, 101], torso: 180, flip: true, knee: -1, hand: [-10, 17, 8], load: 'pad', at: 'foot', lying: true, props: [['box', 34, 112, 92, 6], ['box', 46, 118, 5, 32], ['box', 110, 118, 5, 32]], k: [{ foot: [155.9, 100.9] }, { foot: [150.1, 83.6] }, { foot: [135.9, 72.3] }, { foot: [118.3, 70.5] }] },
    calfRaise: { angle: [22, 8], tip: 'Rise onto your toes, pause, then lower slowly.', torso: -90, hand: [0, 47, 4], toe: [112, 149], k: [{ hip: [99, 82.7], foot: [98, 146] }, { hip: [102, 72.7], foot: [102, 136] }] },
    benchPress: { angle: [64, 22], tip: 'Lower to your chest, then press straight up.', ...ON_BENCH, flare: 0.9, load: 'barbell', k: [{ hand: [2, -45, 8] }, { hand: [9, -13, 12] }] },
    floorPress: { angle: [64, 22], tip: 'Lower until your elbows touch the floor, then press.', hip: [108, 140], torso: 180, foot: [140, 146], lying: true, flare: 0.9, load: 'dumbbell', axis: 'z', k: [{ hand: [2, -46, 2] }, { hand: [9, -20, 14] }] },
    chestPress: { angle: [52, 42], tip: 'Press forward without lifting your shoulders.', ...SEATED, flare: 0.8, load: 'handle', k: [{ hand: [13, 8, 8] }, { hand: [46, 6, 2] }] },
    pushUp: { angle: [62, 12], tip: 'Keep a straight line from head to heels.', ...PUSH_UP, grab: [138, 147, 22] },
    closePushUp: { angle: [62, 12], tip: 'Hands close together, elbows brushing your sides.', ...PUSH_UP, flare: 0.1, grab: [136, 147, 11] },
    kneePushUp: { angle: [62, 12], tip: 'Knees on the floor, straight line from knees to head.', foot: [42, 128], toe: [34, 118], grab: [138, 147, 22], flare: 0.7, k: [{ hip: [93, 123], torso: -28 }, { hip: [96, 136], torso: -6 }] },
    inclinePushUp: { angle: [62, 12], tip: 'Hands on a bench or step, body straight.', foot: [40, 137], toe: [45, 150], grab: [140, 115, 22], flare: 0.7, props: [['box', 126, 118, 42, 32]], k: [{ hip: [90, 98], torso: -38 }, { hip: [98, 111], torso: -24 }] },
    pikePushUp: { angle: [62, 12], tip: 'Hips high. Lower your head toward the floor.', foot: [64, 138], toe: [69, 150], grab: [148, 147, 22], flare: 0.6, k: [{ hip: [90, 80], torso: 39 }, { hip: [96, 84], torso: 50 }] },
    overheadPress: { angle: [62, 12], tip: 'Press straight up and keep your ribs down.', ...STAND, flare: 0.3, load: 'barbell', k: [{ hand: [13, 2, 5] }, { hand: [2, -47, 6] }] },
    dumbbellPress: { angle: [62, 12], tip: 'Press straight up and keep your ribs down.', ...STAND, pole: [0.3, 1, 0.5], load: 'dumbbell', axis: 'z', k: [{ hand: [3, -8, 13] }, { hand: [1, -47, 1] }] },
    seatedPress: { angle: [62, 12], tip: 'Press up without arching your back.', ...SEATED, pole: [0.3, 1, 0.5], load: 'handle', k: [{ hand: [6, -8, 13] }, { hand: [4, -47, 3] }] },
    lateralRaise: { angle: [62, 12], tip: 'Lift out to the sides, no higher than your shoulders.', ...STAND, pole: [-1, -0.2, 0], load: 'dumbbell', k: [{ hand: [3, 47, 5] }, { hand: [5, 33, 34] }, { hand: [6, 3, 47] }] },
    cableRow: { tip: 'Pull to your stomach and squeeze your shoulder blades.', hip: [74, 115], foot: [130, 116], toe: [133, 103], hand: [0, 0], load: 'cable', from: [186, 92], props: [['box', 52, 123, 44, 6], ['box', 70, 129, 5, 21], ['board', 139, 98, 139, 128], ['pole', 141, 118, 141, 150]], k: [{ torso: -74, hand: [45, 14, -10] }, { torso: -94, hand: [14, 23, -8] }] },
    bentRow: { tip: 'Flat back. Pull the weight to your stomach.', ...BENT, flare: 0.4, load: 'barbell', k: [{ hand: [-6, 46, 5] }, { hand: [-14, 15, 5] }] },
    oneArmRow: { tip: 'One hand on the bench. Pull your elbow back past your ribs.', ...BENT, grab2: [134, 111, 10], hand2: [0, 0], load: 'dumbbell', props: [['box', 116, 113, 56, 6], ['box', 160, 119, 5, 31], ['box', 122, 119, 5, 31]], k: [{ hand: [-6, 46.5, 6] }, { hand: [-16, 17, 6] }] },
    supportedRow: { tip: 'Chest on the bench. Pull your elbows back.', hip: [80, 98], torso: -30, foot: [62, 140], toe: [67, 150], flare: 0.4, load: 'dumbbell', props: [['board', 98, 105, 127, 88], ['pole', 113, 98, 113, 150]], k: [{ hand: [2, 46.5, 7] }, { hand: [-10, 18, 8] }] },
    invertedRow: { tip: 'Hang under a sturdy bar, body straight, and pull your chest up.', foot: [36, 144], toe: [39, 130], grab: [136, 74, 22], elbow: 1, flip: true, knee: -1, flare: 0.5, lying: true, props: [['bar', 136, 74, 46], ['posts', 136, 74, 46]], k: [{ hip: [97.3, 127.6], torso: -15 }, { hip: [90.4, 111.3], torso: -31 }] },
    rearFly: { tip: 'Bend forward and open your arms wide.', ...BENT, pole: [-0.2, -1, 0], load: 'dumbbell', k: [{ hand: [2, 46, 1] }, { hand: [2, 34, 32] }, { hand: [2, 0, 47] }] },
    superman: { tip: 'Face down. Lift your arms, chest and legs together.', hip: [96, 140], pole: [0, -0.3, 1], lying: true, k: [{ torso: 0, curl: 0, hand: [46, 5, -2], foot: [33, 143] }, { torso: -6, curl: -16, hand: [43, -16, -2], foot: [35, 124] }] },
    snowAngel: { angle: [52, 42], tip: 'Face down. Sweep your arms from your hips to overhead, thumbs up.', hip: [96, 140], torso: 0, curl: -8, foot: [33, 143], pole: [0, -1, 0], lying: true, k: [{ hand: [-45, 2, 12] }, { hand: [0, -4, 47] }, { hand: [45, -4, 10] }] },
    pulldown: { angle: [62, 12], tip: 'Pull the bar to your upper chest.', ...SEATED, props: SEAT.slice(0, 2), pole: [-0.5, 1, 0.5], load: 'wideBar', from: [94, -14], tower: [150, -34], k: [{ hand: [7, -43, 14] }, { torso: -98, hand: [15, 2, 14] }] },
    pullUp: { angle: [62, 12], tip: 'Pull until your chin is over the bar.', torso: -88, grab: [103, 14, 28], pole: [-0.3, 1, 0.6], props: [['bar', 103, 14, 50], ['posts', 103, 14, 50]], k: [{ hip: [96, 101], foot: [72, 144], toe: [60, 149] }, { hip: [94, 71], torso: -99, foot: [70, 114], toe: [58, 119] }] },
    pullover: { tip: 'Lower the weight behind your head with nearly straight arms.', ...ON_BENCH, load: 'dumbbell', single: 'y', k: [{ hand: [2, -44, -12] }, { hand: [-28, -34, -12] }, { hand: [-42, -12, -12] }] },
    curl: { tip: 'Keep your elbows by your sides.', ...STAND, load: 'dumbbell', axis: 'z', k: CURL },
    hammerCurl: { tip: 'Thumbs up, elbows by your sides.', ...STAND, load: 'dumbbell', axis: 'up', k: CURL },
    cableCurl: { tip: 'Keep your elbows by your sides.', ...STAND, load: 'cable', from: [160, 144], k: CURL },
    wristCurl: { tip: 'Forearms on your thighs. Move only your wrists.', ...SEATED, torso: -68, load: 'dumbbell', axis: 'z', k: [{ hand: [28, 33, -6], wrist: 50 }, { hand: [28, 33, -6], wrist: -50 }] },
    pushdown: { tip: 'Elbows by your sides. Push down until your arms are straight.', ...STAND, load: 'cable', from: [146, 6], k: [{ hand: [22.3, 15, -3] }, { hand: [23.9, 25.7, -3] }, { hand: [20.8, 36, -3] }, { hand: [16.5, 42.5, -3] }, { hand: [12.5, 45.7, -3] }] },
    overheadExtension: { tip: 'Elbows point up. Lower behind your head, then straighten.', ...STAND, load: 'dumbbell', single: 'y', k: [{ hand: [-14.8, -8.1, -9] }, { hand: [-19.5, -20.4, -9] }, { hand: [-16.6, -33.3, -9] }, { hand: [-7.6, -42, -9] }, { hand: [3, -44.6, -9] }] },
    kickback: { tip: 'Upper arm still. Straighten your elbow behind you.', ...BENT, load: 'dumbbell', k: [{ hand: [-23.3, 32.2, 5] }, { hand: [-32.3, 30.1, 5] }, { hand: [-39.8, 24.9, 5] }, { hand: [-44.4, 18, 5] }] },
    dip: { tip: 'Use a chair that can\'t slide. Lower until your elbows are bent.', torso: -90, foot: [138, 146], grab: [80, 109, 18], props: [['box', 46, 112, 34, 6], ['box', 48, 118, 5, 32], ['box', 73, 118, 5, 32], ['box', 46, 72, 5, 40]], k: [{ hip: [94, 107] }, { hip: [97, 130] }] },
    cableCrunch: { tip: 'Kneel and curl your ribs toward your hips.', hip: [84, 113], foot: [56, 145], toe: [44, 149], hold: true, hand: [14, -33, -5], pole: [1, 0.6, 0.6], load: 'rope', from: [146, 6], k: [{ torso: -80, curl: 0 }, { torso: -52, curl: 62 }] },
    cableSquat: { tip: 'Hold the handle at your chest and sit down between your hips.', ...STAND, stance: 15, hand: [17, 14, -11], load: 'cable', from: [168, 144], k: SQUAT },
    cablePress: { angle: [52, 42], tip: 'Stand facing away. Press forward without leaning.', ...STAND, flare: 0.8, load: 'cables', from: [62, 38, 54], k: [{ hand: [15, 8, 10] }, { hand: [46, 6, 2] }] },
    cableFly: { angle: [52, 42], tip: 'Elbows slightly bent. Bring your hands together in a wide hug.', ...STAND, pole: [-1, 0.3, 0.6], load: 'cables', from: [62, 30, 52], k: [{ hand: [8, 4, 44] }, { hand: [34, 9, 24] }, { hand: [43, 14, -10] }] },
    cableShoulderPress: { angle: [62, 12], tip: 'Press straight up and keep your ribs down.', ...STAND, pole: [0.3, 1, 0.5], load: 'cables', from: [82, 144, 46], k: [{ hand: [5, -8, 13] }, { hand: [3, -47, 1] }] },
    cableLateralRaise: { angle: [62, 12], tip: 'One arm at a time. Lift out to the side, no higher than your shoulder.', ...STAND, pole: [-1, -0.2, 0], hand2: [2, 46, 3], load: 'cables', from: [124, 144, -44], tower: [124, -60], k: [{ hand: [17, 43, -8] }, { hand: [11, 34, 30] }, { hand: [6, 3, 47] }] },
    facePull: { angle: [52, 42], tip: 'Pull the rope toward your face, elbows high and wide.', ...STAND, pole: [-0.4, 0.2, 1], load: 'rope', from: [172, 24], k: [{ hand: [46, -8, -11] }, { hand: [20, -14, 8] }] },
    cableHinge: { tip: 'Push your hips back with a flat back, knees slightly bent.', foot: [96, 146], load: 'cable', from: [160, 144], k: HINGE },
    cableKickback: { tip: 'Hold on, stay tall and push one leg straight back.', hip: [97, 83], torso: -76, grab: [140, 66, 12], foot2: [98, 146], load: 'strap', from: [152, 144, 9], tower: [152, -34], props: [['bar', 140, 66, 16], ['posts', 140, 66, 16]], k: [{ foot: [104, 144] }, { foot: [80, 142] }, { foot: [61, 134] }] },
    straightArm: { tip: 'Arms almost straight. Sweep the bar down to your thighs.', ...STAND, hip: [97, 82.8], torso: -80, load: 'cable', from: [156, 6], k: [{ hand: [42, -20, -2] }, { hand: [46, 6, -2] }, { hand: [36, 29, -2] }, { hand: [11, 45, -2] }] },
    ropeCurl: { tip: 'Thumbs up, elbows by your sides.', ...STAND, load: 'rope', from: [160, 144], k: CURL.map(({ hand }) => ({ hand: [...hand, -4] })) },
    overheadCable: { tip: 'Face away. Elbows point up. Straighten your arms overhead.', ...STAND, load: 'rope', from: [46, 144], k: [{ hand: [-14.8, -8.1, -9] }, { hand: [-19.5, -20.4, -9] }, { hand: [-16.6, -33.3, -9] }, { hand: [-7.6, -42, -9] }, { hand: [3, -44.6, -9] }] },
    kneeRaise: { tip: 'Lift your knees without swinging.', torso: -90, grab: [102, -12, 20], props: [['bar', 102, -12, 46], ['posts', 102, -12, 46]], k: [{ hip: [100, 77], foot: [101, 139] }, { hip: [97, 77], torso: -98, foot: [126, 104] }] },
    sitUp: { tip: 'Curl up slowly and lower slowly.', hip: [96, 140], foot: [132, 146], lying: true, hold: true, pole: [0.5, 1, 0.6], hand: [13, 9, -14], k: [{ torso: 180, curl: 0 }, { torso: 238, curl: 30 }] },
    legRaise: { tip: 'Keep your lower back on the floor.', hip: [96, 140], torso: 180, hand: [44, 6, 6], lying: true, k: [{ foot: [159.6, 140.0] }, { foot: [158.2, 126.8] }, { foot: [154.1, 114.1] }, { foot: [147.5, 102.6] }, { foot: [138.6, 92.7] }, { foot: [127.8, 84.9] }, { foot: [115.7, 79.5] }, { foot: [99.3, 76.5] }] },
    birdDog: { tip: 'Reach one arm and the opposite leg, and keep your back level.', hip: [76, 114], torso: -4, foot: [44, 144], toe: [32, 148], grab: [124, 147, 14], k: [{ grab2: [124, 147, 14], foot2: [44, 144], toe2: [32, 148] }, { grab2: [166, 98, 14], foot2: [14, 104], toe2: [0, 106] }] },
    climber: { tip: 'Hold a push-up and drive one knee forward at a time.', ...PUSH_UP, grab: [138, 147, 18], flare: 0.2, toe: undefined, hip: [92, 113], torso: -18, k: [{ foot: [30, 137], foot2: [84, 136] }, { foot: [60, 128], foot2: [60, 128] }, { foot: [84, 136], foot2: [30, 137] }] },
    backExtension: { tip: 'Bend at the hips, then rise until your body is straight.', hip: [92, 96], foot: [50, 142], toe: [56, 150], hold: true, hand: [13, 10, -14], pole: [0.5, 1, 0.6], props: [['board', 89, 125.5, 102.5, 111.5], ['pole', 97, 121, 97, 150]], k: [{ torso: 40 }, { torso: -46 }] },
};

// Exercise name: move, and the load when it differs from the move's own.
const SHOWS = {
    'Squat': ['squat'], 'Leg press': ['legPress'], 'Goblet squat': ['goblet'], 'Dumbbell squat': ['dumbbellSquat'],
    'Bodyweight squat': ['airSquat'], 'Step-up': ['stepUp'], 'Lunge': ['lunge'], 'Dumbbell lunge': ['lunge', 'dumbbell'],
    'Leg extension': ['legExtension'], 'Deadlift': ['deadlift'], 'Romanian deadlift': ['hinge'],
    'Dumbbell Romanian deadlift': ['hinge', 'dumbbell'], 'Dumbbell hip thrust': ['hipThrust'], 'Glute bridge': ['bridge'],
    'Single-leg glute bridge': ['oneLegBridge'], 'Leg curl': ['legCurl'], 'Back extension': ['backExtension'],
    'Calf raise': ['calfRaise'], 'Calf raise machine': ['calfRaise', 'pads'], 'Dumbbell calf raise': ['calfRaise', 'dumbbell'],
    'Bench press': ['benchPress'], 'Chest press machine': ['chestPress'], 'Dumbbell bench press': ['benchPress', 'dumbbell'],
    'Dumbbell floor press': ['floorPress'], 'Push-up': ['pushUp'], 'Knee push-up': ['kneePushUp'],
    'Incline push-up': ['inclinePushUp'], 'Close-grip push-up': ['closePushUp'], 'Overhead press': ['overheadPress'],
    'Shoulder press machine': ['seatedPress'], 'Dumbbell shoulder press': ['dumbbellPress'],
    'Pike push-up': ['pikePushUp'], 'Lateral raise': ['lateralRaise'], 'Seated cable row': ['cableRow'],
    'Barbell row': ['bentRow'], 'Dumbbell row': ['oneArmRow'], 'Chest-supported row': ['supportedRow'],
    'Inverted row': ['invertedRow'], 'Rear delt fly': ['rearFly'], 'Superman': ['superman'],
    'Reverse snow angel': ['snowAngel'], 'Lat pulldown': ['pulldown'], 'Pull-up': ['pullUp'],
    'Dumbbell pullover': ['pullover'], 'Dumbbell curl': ['curl'], 'Cable curl': ['cableCurl'], 'Hammer curl': ['hammerCurl'],
    'Wrist curl': ['wristCurl'], 'Dumbbell wrist curl': ['wristCurl'], 'Triceps pushdown': ['pushdown'],
    'Overhead triceps extension': ['overheadExtension'], 'Triceps kickback': ['kickback'], 'Chair dip': ['dip'],
    'Cable squat': ['cableSquat'], 'Cable chest press': ['cablePress'], 'Cable fly': ['cableFly'],
    'Cable shoulder press': ['cableShoulderPress'], 'Cable lateral raise': ['cableLateralRaise'], 'Face pull': ['facePull'],
    'Cable Romanian deadlift': ['cableHinge'], 'Cable kickback': ['cableKickback'], 'Straight-arm pulldown': ['straightArm'],
    'Rope hammer curl': ['ropeCurl'], 'Overhead cable extension': ['overheadCable'],
    'Cable crunch': ['cableCrunch'], 'Hanging knee raise': ['kneeRaise'], 'Sit-up': ['sitUp'], 'Leg raise': ['legRaise'],
    'Bird dog': ['birdDog'], 'Mountain climber': ['climber'],
};
const byName = new Map(Object.entries(SHOWS).map(([name, show]) => [name.toLowerCase(), show]));

/** The move for an exercise, or null when there is nothing fitting to show. */
export function moveFor(exercise) {
    const show = byName.get(exercise.toLowerCase()) ?? byName.get(lookalike(exercise)?.toLowerCase());
    if (!show) return null;
    const [name, load] = show;
    return load ? { ...MOVES[name], load, at: load === 'pads' ? 'pads' : 'hand' } : MOVES[name];
}

const mix = (a, b, t) => (Array.isArray(a) ? a.map((v, i) => v + ((b[i] ?? 0) - v) * t) : a + (b - a) * t);
const KEYS = ['hip', 'torso', 'curl', 'hand', 'grab', 'foot', 'toe', 'hand2', 'grab2', 'foot2', 'toe2', 'wrist'];

/** The pose at `t`, from 0 (first key pose) to 1 (last). */
export function poseAt(move, t) {
    const steps = move.k.length - 1;
    const i = Math.min(steps - 1, Math.floor(t * steps));
    const a = { ...move, ...move.k[i] };
    const b = { ...move, ...move.k[i + 1] };
    const pose = {};
    for (const key of KEYS) if (a[key] !== undefined) pose[key] = mix(a[key], b[key], t * steps - i);
    // Hands swing around the shoulder: keep their distance, rather than cutting the corner and bending the elbow.
    for (const key of ['hand', 'hand2']) {
        if (!pose[key]) continue;
        const size = Math.hypot(...pose[key]);
        const wanted = mix(Math.hypot(...a[key]), Math.hypot(...b[key]), t * steps - i);
        if (size > 1) pose[key] = pose[key].map((v) => (v * wanted) / size);
    }
    return pose;
}
