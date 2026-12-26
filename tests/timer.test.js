import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startTimer, secondsLeft, secondsDone, adjust, ding, go, afterReady, READY_SECONDS } from '../src/timer.js';

test('counts down from the clock and never below zero', () => {
  const t = startTimer(45, 1000, { kind: 'work' });
  assert.equal(secondsLeft(t, 1000), 45);
  assert.equal(secondsLeft(t, 11000), 35);
  assert.equal(secondsLeft(t, 99000), 0);
  assert.equal(t.kind, 'work');
});

test('stopping early keeps the time done', () => {
  const t = startTimer(45, 0);
  assert.equal(secondsDone(t, 20400), 20);
  assert.equal(secondsDone(t, 90000), 45);
  assert.equal(secondsDone(adjust(t, 15), 90000), 60);
});

test('ding is silent, not an error, before any tap', () => {
  assert.doesNotThrow(ding);
});

test('the exercise timer starts when get ready ends', () => {
  const ready = startTimer(READY_SECONDS, 0, { kind: 'ready', work: 45, name: 'Wall Sit' });
  assert.equal(secondsLeft(ready, 0), 5);
  const work = afterReady(ready);
  assert.deepEqual([work.kind, work.name, work.started, secondsLeft(work, 5000)], ['work', 'Wall Sit', 5000, 45]);
  assert.doesNotThrow(go);
});
