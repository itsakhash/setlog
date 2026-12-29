import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canonical, toItems, plan, apply, createClient } from '../src/sync.js';

const state = (workouts = [], routines = []) => ({ workouts, routines, custom: [], types: {}, active: null });
const w = (id, reps = 5) => ({ id, name: 'Push', date: '2026-01-0' + id, exercises: [{ name: 'Bench', sets: [{ reps }] }] });
const row = (data, extra = {}) => ({ kind: 'workout', id: data.id, data, deleted: false, ...extra });
const gone = id => ({ kind: 'workout', id, data: null, deleted: true });
const local = (...list) => toItems(state(list));
const base = (...list) => Object.fromEntries(list.map(x => ['workout|' + x.id, canonical(x)]));

test('key order does not count as a change', () => {
  assert.equal(canonical({ a: 1, b: [{ c: 2, d: 3 }] }), canonical({ b: [{ d: 3, c: 2 }], a: 1 }));
});

test('new items travel both ways', () => {
  const p = plan(local(w('1')), [row(w('2'))], {});
  assert.deepEqual(p.push.map(x => x.id), ['1']);
  assert.deepEqual(p.pull.map(x => x.id), ['2']);
});

test('the side that changed wins', () => {
  assert.equal(plan(local(w('1', 8)), [row(w('1'))], base(w('1'))).push[0].data.exercises[0].sets[0].reps, 8);
  assert.equal(plan(local(w('1')), [row(w('1', 9))], base(w('1'))).pull[0].data.exercises[0].sets[0].reps, 9);
  assert.equal(plan(local(w('1', 8)), [row(w('1', 9))], base(w('1'))).push.length, 1);
});

test('deletes travel, but an edit beats a delete', () => {
  assert.equal(plan(local(), [row(w('1'))], base(w('1'))).push[0].deleted, true);
  assert.equal(plan(local(w('1')), [gone('1')], base(w('1'))).pull[0].data, null);
  assert.equal(plan(local(w('1', 8)), [gone('1')], base(w('1'))).push[0].deleted, false);
  assert.equal(plan(local(), [row(w('1', 9))], base(w('1'))).pull.length, 1);
});

test('nothing changed means nothing to do', () => {
  const p = plan(local(w('1')), [row(w('1'))], base(w('1')));
  assert.equal(p.push.length + p.pull.length, 0);
});

test('a new device does not bring back a deleted starting template', () => {
  const starter = { id: 'p-run', name: 'Run', exercises: [] };
  const mine = toItems(state([], [starter]));
  const untouched = new Map([['routine|p-run', canonical(starter)]]);
  const p = plan(mine, [row(w('1'))], {}, untouched);
  assert.equal(p.push.length, 0);
  assert.ok(p.pull.some(x => x.id === 'p-run' && x.data === null));
  assert.equal(plan(mine, [], {}, untouched).push.length, 1, 'an empty account gets everything');
});

test('apply adds, replaces, removes and keeps workouts in date order', () => {
  const s = state([w('2')]);
  apply(s, [{ kind: 'workout', id: '1', data: w('1') }, { kind: 'exercise', id: 'Sled', data: { custom: true, type: 'timed' } }]);
  assert.deepEqual(s.workouts.map(x => x.id), ['1', '2']);
  assert.deepEqual([s.custom, s.types.Sled], [['Sled'], 'timed']);
  apply(s, [{ kind: 'workout', id: '2', data: null }]);
  assert.equal(s.workouts.length, 1);
});

/* A stand-in for Supabase. */
function server() {
  const rows = new Map();
  const reply = (status, body) => ({ ok: status < 300, status, text: async () => JSON.stringify(body) });
  const fetch = async (url, o) => {
    if (url.includes('/auth/')) {
      const b = JSON.parse(o.body);
      if (b.password === 'wrong') return reply(400, { msg: 'Invalid login credentials' });
      return reply(200, { access_token: 't', refresh_token: 'r', expires_in: 3600, user: { id: 'u1', email: 'a@b.c' } });
    }
    assert.equal(o.headers.Authorization, 'Bearer t');
    if (o.method === 'POST') for (const x of JSON.parse(o.body)) rows.set(x.kind + '|' + x.id, x);
    return reply(200, o.method === 'POST' ? null : [...rows.values()]);
  };
  return { fetch, rows };
}
const device = fetch => {
  const m = new Map();
  return createClient({ url: 'https://x.supabase.co/', key: 'k', fetch, store: { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) } });
};
const opts = { save: () => {}, confirmDeletes: () => false };

test('two devices end up the same', async () => {
  const s = server(), a = device(s.fetch), b = device(s.fetch);
  await a.signIn('a@b.c', 'pw');
  await b.signIn('a@b.c', 'pw');
  const one = state([w('1')]), two = state();
  await a.sync(one, opts);
  await b.sync(two, opts);
  assert.equal(two.workouts.length, 1);
  two.workouts = [];
  await b.sync(two, opts);
  await a.sync(one, opts);
  assert.equal(one.workouts.length, 0);
});

test('a large delete needs a yes', async () => {
  const s = server(), a = device(s.fetch);
  await a.signIn('a@b.c', 'pw');
  const one = state(Array.from({ length: 12 }, (_, i) => ({ ...w('1'), id: 'n' + i })));
  await a.sync(one, opts);
  one.workouts = [];
  await assert.rejects(a.sync(one, opts), /Nothing was deleted/);
  assert.ok([...s.rows.values()].every(r => !r.deleted));
  a.forget(); // what restore and erase do
  await a.sync(one, opts);
  assert.equal(one.workouts.length, 12);
});

test('a wrong password is reported', async () => {
  await assert.rejects(device(server().fetch).signIn('a@b.c', 'wrong'), /Invalid login/);
});

test('body weight and exercise settings sync', async () => {
  const s = server(), a = device(s.fetch), b = device(s.fetch);
  await a.signIn('a@b.c', 'pw');
  await b.signIn('a@b.c', 'pw');
  const one = { ...state(), muscles: { Sled: 'Legs' }, bars: { Sled: 0 }, bodyweight: [{ id: '2026-01-02', weight: 170 }] };
  const two = { ...state(), muscles: {}, bars: {}, bodyweight: [] };
  await a.sync(one, opts);
  await b.sync(two, opts);
  assert.deepEqual([two.muscles.Sled, two.bars.Sled, two.bodyweight[0].weight], ['Legs', 0, 170]);
});

test('a database without the body weight update still syncs the rest', async () => {
  const s = server();
  const strict = (url, o) => (o.method === 'POST' && url.includes('/rest/') && o.body.includes('"bodyweight"')
    ? Promise.resolve({ ok: false, status: 400, text: async () => '{"message":"check constraint"}' }) : s.fetch(url, o));
  const a = device(strict);
  await a.signIn('a@b.c', 'pw');
  const one = { ...state([w('1')]), bodyweight: [{ id: '2026-01-02', weight: 170 }] };
  await assert.rejects(a.sync(one, opts), /update-1/);
  assert.equal(s.rows.size, 1);
  assert.equal(one.bodyweight.length, 1);
});

test('a deleted preset that is restored stays restored', () => {
  const run = { id: 'p-run', name: 'Run', exercises: [] };
  const tombstone = { kind: 'routine', id: 'p-run', data: null, deleted: true };
  const p = plan(toItems(state([w('1')], [run])), [tombstone, row(w('1'))], base(w('1')));
  assert.deepEqual(p.push.map(x => [x.id, x.deleted]), [['p-run', false]]);
});

test('creating an account sends the invite code and signs in', async () => {
  let sent;
  const a = device(async (url, o) => {
    sent = { url, body: JSON.parse(o.body) };
    return { ok: true, status: 200, text: async () => JSON.stringify({ access_token: 't', refresh_token: 'r', expires_in: 3600, user: { id: 'u2', email: 'f@b.c' } }) };
  });
  await a.signUp('f@b.c', 'longpassword', 'lift-club-1');
  assert.match(sent.url, /\/auth\/v1\/signup$/);
  assert.equal(sent.body.data.invite_code, 'lift-club-1');
  assert.equal(a.session().email, 'f@b.c');
});

test('a refused invite leaves you signed out', async () => {
  const a = device(async () => ({ ok: false, status: 403, text: async () => '{"msg":"That invite code is not valid."}' }));
  await assert.rejects(a.signUp('f@b.c', 'longpassword', 'nope'), /invite code/);
  assert.equal(a.session(), null);
});

test('change password and switching accounts back', async () => {
  const calls = [];
  const a = device(async (url, o) => {
    calls.push([o.method, url.split('/auth/v1/')[1]]);
    return { ok: true, status: 200, text: async () => JSON.stringify({ access_token: 't', refresh_token: 'r', expires_in: 3600, user: { id: 'u1', email: 'a@b.c' } }) };
  });
  await a.signIn('a@b.c', 'pw');
  await a.changePassword('newpassword');
  assert.deepEqual(calls.at(-1), ['PUT', 'user']);
  const before = a.snapshot();
  a.restore(before);
  assert.equal(a.session(), null);
  assert.equal(a.snapshot().owner, 'u1');
});
