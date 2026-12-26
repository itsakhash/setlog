// Pure logic for suggestions, records, muscles and plates. Unit tested.
import { oneRM, weekIndex, dayKey, guessType } from './core.js';

const topOf = range => Number(String(range ?? '').match(/(\d+)\s*$/)?.[1]) || 0;

/**
 * What to try next, only when every planned set reached the goal last time.
 * kind: 'weight', 'assisted', 'bodyweight' or 'hold'. Cardio gets no suggestion.
 */
export function suggest(previous, { kind, reps, seconds, planned = 1 }) {
  if (!previous.length || previous.length < planned) return null;
  const least = field => Math.min(...previous.map(s => s[field] || 0));
  if (kind === 'hold') {
    const goal = Number(seconds) || 0;
    return goal && least('seconds') >= goal ? { seconds: least('seconds') + 5, goal } : null;
  }
  const goal = topOf(reps);
  if (!goal || least('reps') < goal) return null;
  if (kind === 'bodyweight') return { reps: least('reps') + 2, goal };
  // Every set has to be at the same weight.
  const weight = previous[0].weight;
  if (previous.some(s => s.weight !== weight) || !(weight > 0)) return null;
  if (kind === 'weight') return { weight: weight + 5, goal, from: weight };
  return kind === 'assisted' ? { weight: Math.max(0, weight - 5), goal, from: weight } : null;
}

/** A rep goal moved up to `top`: "8-12" becomes "10-14", "20" becomes "22". */
export function raiseReps(range, top) {
  const low = Number(String(range).match(/^\s*(\d+)\s*-/)?.[1]);
  return low ? `${low + top - topOf(range)}-${top}` : String(top);
}

/** What record a set breaks, compared with earlier sets. No history means no record. */
export function recordBroken(earlier, set, type) {
  const done = earlier.filter(s => s.reps > 0);
  if (!done.length || !(set.reps > 0)) return null;
  const max = f => Math.max(0, ...done.map(f));
  if (type === 'bodyweight') return set.reps > max(s => s.reps) ? 'Most reps yet' : null;
  if (type !== 'weight') return null;
  if (set.weight > max(s => s.weight)) return 'Heaviest yet';
  if (oneRM(set.weight, set.reps) > max(s => oneRM(s.weight, s.reps)) + 0.01) return 'Best estimated 1RM';
  return null;
}

const setsOf = (workouts, name) => workouts.flatMap(w => w.exercises.filter(e => e.name === name).flatMap(e => e.sets));

/** Summary of a finished workout against the ones before it. */
export function summarize(earlier, workout, typeOf) {
  const volumeOf = w => w.exercises.reduce((t, e) => t + (typeOf(e.name) === 'weight' ? e.sets.reduce((v, s) => v + s.weight * s.reps, 0) : 0), 0);
  const count = w => w.exercises.reduce((n, e) => n + e.sets.length, 0);
  const last = [...earlier].reverse().find(w => w.name.toLowerCase() === workout.name.toLowerCase());
  const records = [];
  for (const name of new Set(workout.exercises.map(e => e.name))) {
    const before = setsOf(earlier, name), type = typeOf(name);
    // Report the single best set for each exercise.
    const score = s => (type === 'bodyweight' ? s.reps : s.weight * 1e6 + oneRM(s.weight, s.reps));
    const broke = setsOf([workout], name).filter(s => recordBroken(before, s, type)).sort((a, b) => score(b) - score(a))[0];
    if (broke) records.push({ name, set: broke, label: recordBroken(before, broke, type) });
  }
  return {
    volume: volumeOf(workout), sets: count(workout), duration: workout.duration, records,
    last: last ? { date: last.date, volume: volumeOf(last), sets: count(last) } : null,
  };
}

export const MUSCLES = ['Chest', 'Back', 'Shoulders', 'Arms', 'Legs', 'Core', 'Other'];
const RULES = [
  ['Core', /crunch|plank|sit.?up|leg raise|\bab\b/i],
  ['Shoulders', /shoulder|overhead press|lateral raise|front raise|reverse fly|face pull/i],
  ['Legs', /wall sit|squat|\bleg\b|\bhip\b|lunge|calf|thrust|deadlift|glute/i],
  ['Arms', /curl|tricep|pushdown|skull/i],
  ['Chest', /bench|chest|\bfly\b|push.?up|\bdip/i],
  ['Back', /\brow\b|pulldown|pull.?up|chin.?up|back extension|shrug/i],
];
export const guessMuscle = name => RULES.find(([, re]) => re.test(name))?.[0] ?? 'Other';

/** Sets per muscle for this week and the average of the four weeks before. */
export function weeklySets(workouts, muscleOf, typeOf, today) {
  const now = weekIndex(dayKey(today));
  const out = Object.fromEntries(MUSCLES.map(m => [m, { week: 0, average: 0 }]));
  for (const w of workouts) {
    const ago = now - weekIndex(dayKey(w.date));
    if (ago < 0 || ago > 4) continue;
    for (const e of w.exercises) {
      if (['cardio', 'timed'].includes(typeOf(e.name))) continue;
      const row = out[muscleOf(e.name)] ?? out.Other;
      if (ago === 0) row.week += e.sets.length;
      else row.average += e.sets.length / 4;
    }
  }
  return out;
}

export const PLATES = [45, 35, 25, 10, 5, 2.5];
/** Plates for each side. `left` is weight per side that these plates cannot make. */
export function plates(total, bar) {
  let side = (total - bar) / 2;
  if (!(side >= 0)) return null;
  const list = [];
  for (const p of PLATES) while (side >= p - 1e-9) { list.push(p); side -= p; }
  return { list, left: Math.round(side * 100) / 100 };
}

export const platesApply = name => /barbell|smith|plate loaded|hack squat|leg press/i.test(name) && guessType(name) === 'weight';
export const defaultBar = name => (/barbell/i.test(name) ? 45 : 0);

export const RANGES = [['1M', 1], ['3M', 3], ['6M', 6], ['1Y', 12], ['3Y', 36], ['All', 0]];

/** Points from the last `months` months (0 = all). `today` is "YYYY-MM-DD ...". */
export function since(points, months, today) {
  if (!months) return points;
  const [y, m, d] = dayKey(today).split('-').map(Number);
  // Mar 31 minus one month is Feb 28, not Mar 3.
  const lastDay = new Date(Date.UTC(y, m - months, 0)).getUTCDate();
  const from = new Date(Date.UTC(y, m - 1 - months, Math.min(d, lastDay))).toISOString().slice(0, 10);
  return points.filter(p => dayKey(p.date) >= from);
}

export const SHORTCUT = 'Setlog to Health';
/** Opens the Shortcut that saves a strength workout to Apple Health, or null if it should not be offered. */
export function healthLink(workout, typeOf) {
  const strength = workout.exercises.some(e => ['weight', 'bodyweight', 'assisted'].includes(typeOf(e.name)));
  if (!strength || workout.duration > 12 * 3600) return null;
  const text = JSON.stringify({ start: workout.date, minutes: Math.max(1, Math.round(workout.duration / 60)) });
  return `shortcuts://run-shortcut?name=${encodeURIComponent(SHORTCUT)}&input=text&text=${encodeURIComponent(text)}`;
}
