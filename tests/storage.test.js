import { test } from 'node:test';
import assert from 'node:assert/strict';
import { load, save, erase, validate } from '../src/storage.js';
import { PRESETS } from '../src/presets.js';

const fake = () => {
  const m = new Map();
  return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: k => m.delete(k), m };
};

test('at least 10 presets, with unique ids', () => {
  assert.ok(PRESETS.length >= 10);
  const ids = PRESETS.map(r => r.id);
  assert.equal(new Set(ids).size, ids.length);
});

test('template edits survive a reload, and erase restores defaults', () => {
  const store = fake();
  const state = load(store);
  state.routines[0].name = 'Changed';
  save(state, store);
  assert.equal(load(store).routines[0].name, 'Changed');
  erase(store);
  assert.equal(load(store).routines[0].name, 'Full Body A');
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

test('a new user starts with presets only', () => {
  assert.ok(load(fake()).routines.every(r => r.group === 'preset'));
});
