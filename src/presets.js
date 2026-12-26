// Edit these freely. Changes apply to a fresh install (or after Profile > Erase all data).
// Each exercise: [name, sets, rep range or target, note]
const routine = (id, group, name, list) => ({
  id, group, name,
  exercises: list.map(([exercise, sets = 3, reps = '', note = '']) => ({ name: exercise, sets, reps, note, rest: 120 })),
});

// Always offered when adding an exercise.
export const EXTRA_EXERCISES = ['Wall Sit', 'Single Leg Balance', 'Side Plank'];

export const MY_ROUTINES = [
  routine('my-push', 'mine', 'Push', [
    ['Incline Bench Press (Smith Machine)', 3, '5-8'],
    ['Triceps Extension', 3, '8-12'],
    ['Shoulder Press (Machine)', 3, '6-10'],
    ['Chest Fly', 3, '6-10'],
    ['Triceps Extension (Cable)', 3],
    ['Lateral Raise (Cable)', 3, '8-12'],
  ]),
  routine('my-pull', 'mine', 'pull', [
    ['Lat Pulldown (Cable)', 3, '6-10'],
    ['Preacher Curl (Machine)', 3, '7-12'],
    ['Lat Pulldown (Cable)', 3, '7-12', 'single arm close grip'],
    ['Seated Row (Machine)', 3, '6-10'],
    ['Hammer Curl (Cable)', 3, '8-12'],
    ['Reverse Fly (Machine)', 3, '10-15'],
  ]),
  routine('my-legs', 'mine', 'leg day', [
    ['Hack Squat', 3, '5-8'],
    ['Deadlift (Smith Machine)', 3, '5-8'],
    ['Lying Leg Curl (Machine)', 3, '8-12'],
    ['Hip Thrust', 3],
    ['Leg Extension (Machine)', 3, '8-12'],
    ['Standing Calf Raise (Machine)', 3, '10-15'],
    ['Hip Abductor (Machine)', 2, '10-15'],
    ['Hip Adductor (Machine)', 2, '10-15'],
    ['Lateral Raise (Cable)', 3, '8-12'],
  ]),
];

export const PRESETS = [
  routine('p-full-a', 'preset', 'Full Body A', [['Squat (Barbell)', 3, '5-8'], ['Bench Press (Barbell)', 3, '5-8'], ['Seated Row (Cable)', 3, '8-12'], ['Plank', 3]]),
  routine('p-full-b', 'preset', 'Full Body B', [['Deadlift (Barbell)', 3, '5'], ['Overhead Press (Barbell)', 3, '6-10'], ['Lat Pulldown (Cable)', 3, '8-12'], ['Leg Press', 3, '10-12']]),
  routine('p-upper', 'preset', 'Upper Body', [['Incline Bench Press (Barbell)', 3, '6-10'], ['Seated Row (Machine)', 3, '8-12'], ['Shoulder Press (Machine)', 3, '8-12'], ['Lat Pulldown (Cable)', 3, '8-12'], ['Bicep Curl (Cable)', 2, '10-12'], ['Triceps Pushdown (Cable - Straight Bar)', 2, '10-12']]),
  routine('p-lower', 'preset', 'Lower Body', [['Hack Squat', 3, '6-10'], ['Seated Leg Curl (Machine)', 3, '8-12'], ['Leg Extension (Machine)', 3, '10-15'], ['Hip Thrust (Barbell)', 3, '8-12'], ['Standing Calf Raise (Machine)', 3, '10-15']]),
  routine('p-5x5-a', 'preset', '5x5 Workout A', [['Squat (Barbell)', 5, '5'], ['Bench Press (Barbell)', 5, '5'], ['Bent Over Row (Barbell)', 5, '5']]),
  routine('p-5x5-b', 'preset', '5x5 Workout B', [['Squat (Barbell)', 5, '5'], ['Overhead Press (Barbell)', 5, '5'], ['Deadlift (Barbell)', 1, '5']]),
  routine('p-chest', 'preset', 'Chest and Triceps', [['Bench Press (Barbell)', 4, '5-8'], ['Incline Bench Press (Dumbbell)', 3, '8-12'], ['Chest Fly', 3, '10-12'], ['Triceps Extension (Cable)', 3, '10-12']]),
  routine('p-back', 'preset', 'Back and Biceps', [['Pull Up', 3], ['T Bar Row', 3, '8-12'], ['Back Extension (Machine)', 3, '10-15'], ['Preacher Curl (Dumbbell)', 3, '8-12']]),
  routine('p-arms', 'preset', 'Shoulders and Arms', [['Shoulder Press (Plate Loaded)', 3, '6-10'], ['Lateral Raise (Machine)', 3, '10-15'], ['Hammer Curl (Cable)', 3, '8-12'], ['Triceps Extension (Machine)', 3, '8-12']]),
  routine('p-core', 'preset', 'Core', [['Cable Crunch', 3, '10-15'], ['Hanging Leg Raise', 3, '8-12'], ['Plank', 3]]),
  routine('p-body', 'preset', 'Bodyweight', [['Push Up', 3], ['Pull Up', 3], ['Air Squat', 3, '20'], ['Sit Up', 3, '20'], ['Plank', 3]]),
  routine('p-run', 'preset', 'Run', [['Running', 1]]),
  routine('p-cardio', 'preset', 'Bike and HIIT', [['Cycling', 1], ['HIIT', 1], ['Jump Rope', 3]]),
  routine('p-sport', 'preset', 'Sports or Class', [['Basketball', 1], ['Yoga', 1]]),
];
