import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as F from '../src/features.js';

const s = (weight, reps) => ({ weight, reps });

const lift = (reps, planned = 3) => ({ kind: 'weight', reps, planned });
const three = (weight, a, b, c) => [s(weight, a), s(weight, b), s(weight, c)];

test('more weight only after the top of the range on every set at one weight', () => {
  assert.deepEqual(F.suggest(three(195, 8, 8, 8), lift('5-8')), { weight: 200, goal: 8, from: 195 });
  assert.equal(F.suggest(three(195, 8, 8, 7), lift('5-8')), null);
  assert.equal(F.suggest([s(155, 8), s(195, 8), s(195, 8)], lift('5-8')), null, 'mixed weights');
  assert.equal(F.suggest([s(195, 8), s(195, 8)], lift('5-8')), null, 'a set is missing');
  assert.equal(F.suggest(three(20, 12, 12, 12), lift('8-12')).weight, 25);
  assert.equal(F.suggest(three(70, 8, 8, 8), { kind: 'assisted', reps: '8', planned: 3 }).weight, 65);
  assert.equal(F.suggest(three(195, 8, 8, 8), lift('')), null, 'no goal');
});

test('bodyweight goes up 2 reps and holds 5 seconds, cardio never', () => {
  assert.deepEqual(F.suggest(three(0, 20, 20, 20), { kind: 'bodyweight', reps: '20', planned: 3 }), { reps: 22, goal: 20 });
  assert.equal(F.suggest(three(0, 20, 20, 19), { kind: 'bodyweight', reps: '20', planned: 3 }), null);
  const holds = [{ seconds: 45 }, { seconds: 50 }];
  assert.deepEqual(F.suggest(holds, { kind: 'hold', seconds: '45', planned: 2 }), { seconds: 50, goal: 45 });
  assert.equal(F.suggest(holds, { kind: 'hold', seconds: '50', planned: 2 }), null);
  assert.equal(F.suggest([{ seconds: 1800 }], { kind: 'cardio', reps: '', planned: 1 }), null);
  assert.equal(F.raiseReps('8-12', 14), '10-14');
  assert.equal(F.raiseReps('20', 22), '22');
});

test('records', () => {
  const before = [s(140, 3), s(130, 8)];
  assert.equal(F.recordBroken(before, s(145, 1), 'weight'), 'Heaviest yet');
  assert.equal(F.recordBroken(before, s(135, 8), 'weight'), 'Best estimated 1RM');
  assert.equal(F.recordBroken(before, s(130, 8), 'weight'), null);
  assert.equal(F.recordBroken([], s(500, 1), 'weight'), null);
  assert.equal(F.recordBroken([s(0, 5)], s(0, 6), 'bodyweight'), 'Most reps yet');
});

test('workout summary', () => {
  const w = (date, weight) => ({ name: 'Push', date, duration: 60, exercises: [{ name: 'Bench', sets: [s(weight, 5), s(weight + 5, 5)] }] });
  const r = F.summarize([w('2026-01-01', 100)], w('2026-01-08', 110), () => 'weight');
  assert.equal(r.volume, 1125);
  assert.equal(r.last.volume, 1025);
  assert.equal(r.records.length, 1);
  assert.equal(r.records[0].set.weight, 115);
});

test('muscle guesses for your exercises', () => {
  const expected = {
    'Incline Bench Press (Smith Machine)': 'Chest', 'Chest Fly': 'Chest', 'Reverse Fly (Machine)': 'Shoulders',
    'Lat Pulldown (Cable)': 'Back', 'Seated Row (Machine)': 'Back', 'Triceps Extension': 'Arms', 'Hammer Curl (Cable)': 'Arms',
    'Lying Leg Curl (Machine)': 'Legs', 'Leg Extension (Machine)': 'Legs', 'Calf Press on Seated Leg Press': 'Legs',
    'Deadlift (Barbell)': 'Legs', 'Hanging Leg Raise': 'Core', 'Cable Crunch': 'Core', 'Back Extension (Machine)': 'Back',
  };
  for (const [name, muscle] of Object.entries(expected)) assert.equal(F.guessMuscle(name), muscle, name);
});

test('weekly sets', () => {
  const at = date => ({ date: date + ' 10:00:00', exercises: [{ name: 'Chest Fly', sets: [1, 2, 3, 4] }] });
  const r = F.weeklySets([at('2026-12-21'), at('2026-12-15'), at('2026-10-01')], F.guessMuscle, () => 'weight', '2026-12-26 00:00:00');
  assert.deepEqual(r.Chest, { week: 4, average: 1 });
});

test('plates', () => {
  assert.deepEqual(F.plates(225, 45), { list: [45, 45], left: 0 });
  assert.deepEqual(F.plates(130, 0), { list: [45, 10, 10], left: 0 });
  assert.equal(F.plates(47, 45).left, 1);
  assert.equal(F.plates(20, 45), null);
});

test('chart time frames', () => {
  const points = ['2023-01-01', '2025-12-25', '2025-12-26', '2026-09-30', '2026-12-01'].map(d => ({ date: d + ' 10:00:00' }));
  const count = months => F.since(points, months, '2026-12-26 09:00:00').length;
  assert.deepEqual(F.RANGES.map(r => count(r[1])), [1, 2, 2, 3, 4, 5]);
  assert.equal(F.since([{ date: '2026-02-28' }, { date: '2026-02-27' }], 1, '2026-03-31').length, 1);
});

test('Health link carries start time and minutes', () => {
  const w = { date: '2026-12-26 06:00:00', duration: 3725, exercises: [{ name: 'Bench' }] };
  const url = new URL(F.healthLink(w, () => 'weight'));
  assert.equal(url.searchParams.get('name'), 'Setlog to Health');
  assert.deepEqual(JSON.parse(url.searchParams.get('text')), { start: '2026-12-26 06:00:00', minutes: 62 });
  assert.equal(F.healthLink(w, () => 'cardio'), null);
  assert.equal(F.healthLink({ ...w, duration: 250000 }, () => 'weight'), null);
});
