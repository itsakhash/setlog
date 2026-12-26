// Pure logic: no DOM and no storage, so every function here is unit tested.
// A workout: {id, name, date:"YYYY-MM-DD HH:MM:SS", duration (seconds), exercises:[{name, note, sets:[{weight,reps,distance,seconds}]}]}

export const TYPES = {
  weight: ['lbs', 'reps'],
  bodyweight: ['reps'],
  assisted: ['assist lbs', 'reps'],
  cardio: ['miles', 'min'],
  timed: ['min'],
};
export const FIELDS = {
  weight: ['weight', 'reps'],
  bodyweight: ['reps'],
  assisted: ['weight', 'reps'],
  cardio: ['distance', 'seconds'],
  timed: ['seconds'],
};

export function uid() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

const CARDIO = /\b(run(ning)?|walk(ing)?|jog(ging)?|sprints?|treadmill|cycling|bike|rowing|swim(ming)?|elliptical|stair ?(master|climber)|hik(e|ing))\b/i;

/** Done once for a length of time, not in sets. Holds like planks still use sets. */
export const isActivity = (name, type) => type === 'cardio' || (type === 'timed' && !/plank|\bhold\b|\bhang\b|wall sit|balance|stretch|jump rope/i.test(name));

/** Timed in seconds, over several sets. */
export const isHold = (name, type) => type === 'timed' && !isActivity(name, type);

/** "1:30" is 90 seconds. A plain number is seconds for holds and minutes otherwise. */
export function toSeconds(text, plainIsSeconds) {
  const t = String(text ?? '').trim().replace(',', '.');
  if (!t) return 0;
  const parts = t.split(':');
  const total = parts.length > 1 ? (+parts[0] || 0) * 60 + (+parts[1] || 0) : (+t || 0) * (plainIsSeconds ? 1 : 60);
  return Math.max(0, Math.round(total));
}

/** Gets speed and incline boxes. */
export const isTreadmill = (name, type) => type === 'cardio' && /treadmill|\b(run(ning)?|walk(ing)?|jog(ging)?|sprints?)\b/i.test(name);

export function guessType(name, sets = []) {
  if (/assisted/i.test(name)) return 'assisted';
  if (CARDIO.test(name) && !/lunge|carry/i.test(name)) return 'cardio';
  if (/\b(plank|wall sit|balance|hold|hang|stretch(ing)?|yoga|basketball|soccer|tennis|climbing|boxing|class|hiit|jump rope|volleyball)\b/i.test(name)) return 'timed';
  if (sets.length && sets.every(s => !s.weight && !s.distance && s.reps)) return 'bodyweight';
  if (/hanging|push.?up|pull.?up|chin.?up|sit.?up|burpee|air squat|dip$|lunge \(bodyweight\)/i.test(name)) return 'bodyweight';
  return 'weight';
}

export function parseCSV(text) {
  const rows = [];
  let row = [], field = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c !== '"') field += c;
      else if (text[i + 1] === '"') { field += '"'; i++; }
      else quoted = false;
    } else if (c === '"') quoted = true;
    else if (c === ',') { row.push(field); field = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(field); field = '';
      rows.push(row); row = [];
    } else field += c;
  }
  if (field || row.length) { row.push(field); rows.push(row); }
  return rows.filter(r => r.length > 1);
}

export function parseDuration(s) {
  let total = 0;
  for (const [, n, unit] of String(s).matchAll(/(\d+)\s*([hms])/g)) total += n * { h: 3600, m: 60, s: 1 }[unit];
  return total;
}

export function importStrongCSV(text) {
  const [head, ...rows] = parseCSV(text.replace(/^\uFEFF/, ''));
  const col = n => head.indexOf(n);
  for (const n of ['Date', 'Workout Name', 'Exercise Name', 'Set Order', 'Weight', 'Reps']) {
    if (col(n) < 0) throw new Error(`Not a Strong export: missing "${n}" column`);
  }
  const workouts = new Map();
  for (const r of rows) {
    const get = n => r[col(n)] ?? '';
    const order = get('Set Order');
    if (order === 'Rest Timer' || order === 'Note') continue;
    const key = get('Date') + '|' + get('Workout Name');
    let w = workouts.get(key);
    if (!w) {
      w = { id: 'csv:' + key, name: get('Workout Name'), date: get('Date'), duration: parseDuration(get('Duration')), exercises: [] };
      workouts.set(key, w);
    }
    const name = get('Exercise Name');
    let ex = w.exercises.at(-1);
    // A set number of 1 starts a new block, even for the same exercise twice in a row.
    if (!ex || ex.name !== name || (order === '1' && ex.sets.length)) {
      ex = { name, note: get('Notes').trim(), sets: [] };
      w.exercises.push(ex);
    }
    ex.sets.push({ weight: +get('Weight') || 0, reps: +get('Reps') || 0, distance: +get('Distance') || 0, seconds: +get('Seconds') || 0 });
  }
  return [...workouts.values()];
}

/** Adds imported workouts, skipping any already present, and returns them oldest first. */
export function mergeWorkouts(existing, incoming) {
  const key = w => w.date + '|' + w.name;
  const seen = new Set(existing.map(key));
  return [...existing, ...incoming.filter(w => !seen.has(key(w)))].sort((a, b) => a.date.localeCompare(b.date));
}

/** Estimated one-rep max (Brzycki). */
export function oneRM(weight, reps) {
  if (!weight || reps < 1 || reps > 36) return 0;
  return weight * 36 / (37 - reps);
}
export function predicted(max, reps) {
  return max * (37 - reps) / 36;
}

/** Every time an exercise was done, oldest first. Assumes workouts are sorted. */
export function exerciseHistory(workouts, name) {
  const out = [];
  for (const w of workouts) {
    const sets = w.exercises.filter(e => e.name === name).flatMap(e => e.sets);
    if (sets.length) out.push({ workout: w, date: w.date, sets });
  }
  return out;
}

/** Sets from the latest time. `occurrence` handles one exercise listed twice in a routine. */
export function previousSets(workouts, name, occurrence = 0) {
  for (let i = workouts.length - 1; i >= 0; i--) {
    const blocks = workouts[i].exercises.filter(e => e.name === name);
    if (blocks.length) return (blocks[occurrence] ?? blocks[0]).sets;
  }
  return [];
}

export function records(workouts, name, type = 'weight') {
  const all = exerciseHistory(workouts, name).flatMap(h => h.sets.map(s => ({ ...s, date: h.date })));
  const best = (score, list = all) => list.reduce((b, s) => (score(s) > 0 && (!b || score(s) >= score(b)) ? s : b), null); // ties go to the latest
  if (type === 'bodyweight') return { maxReps: best(s => s.reps) };
  if (type === 'cardio') return {
    longest: best(s => s.distance),
    longestTime: best(s => s.seconds),
    bestPace: best(s => (s.distance && s.seconds ? s.distance / s.seconds : 0)),
  };
  if (type === 'timed') return { longestTime: best(s => s.seconds) };
  if (type === 'assisted') {
    // Less assistance is better.
    const done = all.filter(s => s.reps > 0);
    return { leastAssist: done.sort((a, b) => a.weight - b.weight || b.reps - a.reps)[0] ?? null, maxReps: best(s => s.reps) };
  }
  const maxWeight = best(s => s.weight * 1000 + s.reps, all.filter(s => s.reps > 0));
  const top = best(s => oneRM(s.weight, s.reps));
  const byReps = [];
  for (let reps = 1; reps <= 12; reps++) {
    const set = best(s => s.weight * 1000 + s.reps, all.filter(s => s.reps >= reps));
    if (set) byReps.push({ reps, set, predicted: top ? predicted(oneRM(top.weight, top.reps), reps) : 0 });
  }
  return { oneRM: top ? oneRM(top.weight, top.reps) : 0, maxWeight, maxVolume: best(s => s.weight * s.reps), byReps };
}

export function volume(workout) {
  return workout.exercises.reduce((t, e) =>
    t + (guessType(e.name) === 'assisted' ? 0 : e.sets.reduce((v, s) => v + s.weight * s.reps, 0)), 0);
}

/** Records for one routine (matched by workout name). */
export function routineStats(workouts, name) {
  const done = workouts.filter(w => w.name.trim().toLowerCase() === name.trim().toLowerCase());
  return {
    count: done.length,
    last: done.at(-1)?.date ?? null,
    bestVolume: done.reduce((b, w) => Math.max(b, volume(w)), 0),
    mostSets: done.reduce((b, w) => Math.max(b, w.exercises.reduce((n, e) => n + e.sets.length, 0)), 0),
  };
}

export const dayKey = date => date.slice(0, 10);
export function formatLocal(d) {
  const p = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}

// Weeks start Monday. UTC math on the calendar date avoids daylight saving errors.
export function weekIndex(key) {
  const [y, m, d] = key.split('-').map(Number);
  const day = Date.UTC(y, m - 1, d) / 86400000; // day 0 was a Thursday
  return Math.floor((day + 3) / 7);
}

/** Consecutive weeks with at least one workout. */
export function weekStreaks(workouts, today = formatLocal(new Date())) {
  const weeks = [...new Set(workouts.map(w => weekIndex(dayKey(w.date))))].sort((a, b) => a - b);
  let best = 0, run = 0, prev = null;
  for (const w of weeks) {
    run = prev !== null && w === prev + 1 ? run + 1 : 1;
    best = Math.max(best, run);
    prev = w;
  }
  const current = prev !== null && weekIndex(dayKey(today)) - prev <= 1 ? run : 0;
  return { current, best };
}
