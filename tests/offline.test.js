import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');

test('every file saved for offline use exists', () => {
  const list = read('sw.js').match(/const FILES = \[(.*)\]/)[1];
  const files = [...list.matchAll(/'([^']+)'/g)].map(m => m[1]);
  for (const f of files) assert.ok(existsSync(new URL('../' + f, import.meta.url)), f + ' is missing');
});

test('every font in the stylesheet is saved for offline use', () => {
  const sw = read('sw.js');
  for (const [, font] of read('styles.css').matchAll(/url\((fonts\/[^)]+)\)/g)) assert.ok(sw.includes(`'${font}'`), font);
});
