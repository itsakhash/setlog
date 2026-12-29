import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as W from '../src/schedule.js';

const list = () => [
  { id: 'a', group: 'mine', name: 'Monday Push' },
  { id: 'b', group: 'mine', name: 'Pull (Tues)' },
  { id: 'c', group: 'mine', name: 'Legs' },
  { id: 'p', group: 'preset', name: 'Sunday Run' },
];

test('guesses days from your template names only', () => {
  assert.deepEqual(W.guess(list()), { 1: 'a', 2: 'b' });
});

test('one template can cover two days, and a day can be cleared', () => {
  const r = list();
  W.apply(r, { 1: 'a', 5: 'a', 3: 'c' });
  assert.deepEqual(r[0].days, [1, 5]);
  assert.equal(W.routineFor(r, 5).id, 'a');
  assert.equal(W.routineFor(r, 0), null);
  W.apply(r, { 1: 'c' });
  assert.equal(r[0].days, undefined);
  assert.deepEqual(W.current(r), { 1: 'c' });
});
