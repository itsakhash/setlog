import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as C from '../src/core.js';

const HEAD = 'Date,Workout Name,Duration,Exercise Name,Set Order,Weight,Reps,Distance,Seconds,Notes,Workout Notes,RPE';
const row = (date, name, ex, order, w, reps, note = '') => `${date},"${name}",1h 5m,"${ex}",${order},${w},${reps},0,0.0,"${note}",,`;
const csv = [HEAD,
  row('2026-07-13 16:00:00', 'Push', 'Bench', 1, 140, 3),
  row('2026-08-25 17:00:00', 'Push', 'Bench', 1, 130, 8, '5-8 reps'),
  row('2026-08-25 17:00:00', 'Push', 'Bench', 'Rest Timer', 0, 0),
  row('2026-08-25 17:00:00', 'Push', 'Bench', 2, 115, 10),
  row('2026-08-25 17:00:00', 'Push', 'Bench', 1, 40, 12, 'close grip'),
].join('\r\n');
const workouts = C.mergeWorkouts([], C.importStrongCSV(csv));

test('CSV parser handles quotes, commas and newlines', () => {
  assert.deepEqual(C.parseCSV('a,"b,""c""\nd",e\n'), [['a', 'b,"c"\nd', 'e']]);
});

test('import skips rest rows and keeps a repeated exercise as its own block', () => {
  assert.equal(workouts.length, 2);
  assert.equal(workouts[1].duration, 3900);
  assert.deepEqual(workouts[1].exercises.map(e => e.sets.length), [2, 1]);
  assert.equal(workouts[1].exercises[1].note, 'close grip');
});

test('import rejects other files', () => {
  assert.throws(() => C.importStrongCSV('a,b\n1,2'), /Strong/);
});

test('importing twice adds nothing', () => {
  assert.equal(C.mergeWorkouts(workouts, C.importStrongCSV(csv)).length, 2);
});

test('records', () => {
  const r = C.records(workouts, 'Bench');
  assert.equal(Math.round(r.oneRM), 161);
  assert.equal(r.maxWeight.weight, 140);
  const later = { date: '2026-09-01 10:00:00', exercises: [{ name: 'Bench', sets: [{ weight: 140, reps: 3 }] }] };
  assert.equal(C.records([...workouts, later], 'Bench').maxWeight.date, later.date);
  assert.equal(r.maxVolume.weight * r.maxVolume.reps, 1150);
  assert.equal(r.byReps[2].set.weight, 140);
  assert.equal(r.byReps[3].set.weight, 130);
  assert.equal(Math.round(r.byReps[1].predicted), 157);
});

test('assisted and cardio records', () => {
  const w = [{ date: '2026-01-01 00:00:00', exercises: [
    { name: 'A', sets: [{ weight: 70, reps: 2 }, { weight: 50, reps: 1 }] },
    { name: 'R', sets: [{ distance: 1, seconds: 600 }, { distance: 3, seconds: 2400 }] },
  ] }];
  assert.equal(C.records(w, 'A', 'assisted').leastAssist.weight, 50);
  assert.equal(C.records(w, 'R', 'cardio').longest.distance, 3);
  assert.equal(C.records(w, 'R', 'cardio').bestPace.distance, 1);
});

test('previous sets follow the occurrence in the routine', () => {
  assert.equal(C.previousSets(workouts, 'Bench', 0)[0].weight, 130);
  assert.equal(C.previousSets(workouts, 'Bench', 1)[0].weight, 40);
  assert.deepEqual(C.previousSets(workouts, 'Nope'), []);
});

test('routine stats ignore letter case', () => {
  const s = C.routineStats(workouts, 'push');
  assert.equal(s.count, 2);
  assert.equal(s.bestVolume, 130 * 8 + 115 * 10 + 40 * 12);
});

test('weekly streaks', () => {
  const at = d => ({ date: d + ' 12:00:00' });
  const list = ['2026-03-02', '2026-03-08', '2026-03-09', '2026-03-16', '2026-04-06'].map(at);
  assert.deepEqual(C.weekStreaks(list, '2026-04-13 00:00:00'), { current: 1, best: 3 });
  assert.deepEqual(C.weekStreaks(list, '2026-05-01 00:00:00'), { current: 0, best: 3 });
  assert.deepEqual(C.weekStreaks([], '2026-05-01 00:00:00'), { current: 0, best: 0 });
});

test('type guessing', () => {
  assert.equal(C.guessType('Pull Up (Assisted)'), 'assisted');
  assert.equal(C.guessType('Running'), 'cardio');
  assert.equal(C.guessType('Yoga'), 'timed');
  assert.equal(C.guessType('Cable Crunch'), 'weight');
  assert.equal(C.guessType('Crunch (Machine)'), 'weight');
  assert.equal(C.guessType('Hanging Leg Raise'), 'bodyweight');
  assert.equal(C.guessType('Seated Row (Cable)'), 'weight');
  assert.equal(C.guessType('Lying Leg Curl (Machine)'), 'weight');
});

test('activities use a duration, holds and lifts use sets', () => {
  for (const name of ['Incline Walk', 'Running', 'Treadmill', 'Swimming', 'Jogging', 'Cycling']) {
    assert.equal(C.guessType(name), 'cardio', name);
    assert.ok(C.isActivity(name, C.guessType(name)), name);
  }
  assert.ok(C.isActivity('Yoga', 'timed'));
  assert.ok(!C.isActivity('Plank', 'timed'));
  assert.ok(!C.isActivity('Jump Rope', 'timed'));
  assert.equal(C.guessType('Walking Lunge (Dumbbell)'), 'weight');
});

test('speed and incline are for treadmill work', () => {
  for (const name of ['Incline Walk', 'Running', 'Treadmill', 'Sprints']) assert.ok(C.isTreadmill(name, 'cardio'), name);
  for (const name of ['Swimming', 'Cycling']) assert.ok(!C.isTreadmill(name, 'cardio'), name);
});

test('holds use sets timed in seconds', () => {
  for (const name of ['Wall Sit', 'Single Leg Balance', 'Side Plank', 'Plank']) {
    assert.equal(C.guessType(name), 'timed', name);
    assert.ok(C.isHold(name, 'timed'), name);
  }
  assert.ok(!C.isHold('Yoga', 'timed'));
  assert.equal(C.guessType('Hanging Leg Raise', [{ weight: 0, reps: 5 }]), 'bodyweight');
  assert.equal(C.toSeconds('45', true), 45);
  assert.equal(C.toSeconds('1:30', true), 90);
  assert.equal(C.toSeconds('30', false), 1800);
});
