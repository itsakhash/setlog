import { test } from 'node:test';
import assert from 'node:assert/strict';
import { position, release, row, OPEN, COMPLETE } from '../src/swipe.js';

test('rows only move right when they can be completed', () => {
  assert.equal(position(0, 200, false), 0);
  assert.equal(position(0, 200, true), COMPLETE + 24);
  assert.equal(position(0, -500, true), OPEN - 16);
  assert.equal(position(OPEN, 84, false), 0);
});

test('release opens, completes or closes', () => {
  assert.equal(release(-60, true), 'open');
  assert.equal(release(-20, true), 'close');
  assert.equal(release(COMPLETE, true), 'complete');
  assert.equal(release(COMPLETE - 1, true), 'close');
  assert.equal(release(COMPLETE, false), 'close');
});

test('a row carries its delete action', () => {
  const html = row('x', { act: 'del', data: 'data-i="1"', label: 'Delete set', complete: 'check' });
  assert.match(html, /data-complete="check" data-i="1"/);
  assert.match(html, /data-act="del" data-i="1"/);
  assert.doesNotMatch(row('x', { act: 'del', data: '', label: 'd' }), /data-complete/);
});
