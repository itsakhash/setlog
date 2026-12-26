import { test } from 'node:test';
import assert from 'node:assert/strict';
import { load, save, erase, validate } from '../src/storage.js';
import { MY_ROUTINES, PRESETS } from '../src/presets.js';

const fake = () => {
  const m = new Map();
  return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: k => m.delete(k), m };
};

test('at least 10 presets, with unique ids', () => {
  assert.ok(PRESETS.length >= 10);
  const ids = [...MY_ROUTINES, ...PRESETS].map(r => r.id);
  assert.equal(new Set(ids).size, ids.length);
});

test('template edits survive a reload, and erase restores defaults', () => {
  const store = fake();
  const state = load(store);
  state.routines[0].name = 'Changed';
  save(state, store);
  assert.equal(load(store).routines[0].name, 'Changed');
  erase(store);
  assert.equal(load(store).routines[0].name, 'Push');
});

test('damaged data is kept aside', () => {
  const store = fake();
  store.setItem('setlog.v1', '{oops');
  assert.equal(load(store).workouts.length, 0);
  assert.equal(store.m.get('setlog.v1.damaged'), '{oops');
});

test('restore rejects unrelated JSON', () => {
  assert.throws(() => validate({ hello: 1 }), /backup/);
});

test('starting templates match the old app', () => {
  const shape = name => MY_ROUTINES.find(r => r.name === name).exercises.map(e => e.sets);
  assert.deepEqual(shape('Push'), [3, 3, 3, 3, 3, 3]);
  assert.deepEqual(shape('pull'), [3, 3, 3, 3, 3, 3]);
  assert.deepEqual(shape('leg day'), [3, 3, 3, 3, 3, 3, 2, 2, 3]);
});
