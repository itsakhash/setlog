import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as F from '../src/features.js';

const s = (weight, reps) => ({ weight, reps });

test('suggests more weight only when every working set tops the range', () => {
  assert.deepEqual(F.suggest([s(130, 8), s(130, 8), s(130, 8)], '5-8', 'weight'), { weight: 135, reps: 8 });
  assert.equal(F.suggest([s(130, 5), s(130, 8), s(130, 5)], '5-8', 'weight'), null);
  assert.equal(F.suggest([s(45, 5), s(130, 8), s(130, 8)], '5-8', 'weight').weight, 135, 'warm-up ignored');
  assert.equal(F.suggest([s(20, 12), s(20, 12)], '8-12', 'weight').weight, 22.5);
  assert.equal(F.suggest([s(70, 8), s(70, 8)], '8', 'assisted').weight, 65);
  assert.equal(F.suggest([s(130, 8), s(130, 8)], '', 'weight'), null);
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
