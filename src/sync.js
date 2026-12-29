// Login and sync. No DOM here, so it is all unit tested.
// The phone copy is the working copy; sync compares it with the cloud and with
// what both agreed on last time (the "base").

/** Same text for the same data, whatever order the keys come back in. */
export function canonical(v) {
  if (Array.isArray(v)) return `[${v.map(canonical).join(',')}]`;
  if (v && typeof v === 'object') {
    return `{${Object.keys(v).filter(k => v[k] !== undefined).sort().map(k => JSON.stringify(k) + ':' + canonical(v[k])).join(',')}}`;
  }
  return JSON.stringify(v ?? null);
}

const keyOf = (kind, id) => `${kind}|${id}`;

/** The syncable parts of the app state, keyed by "kind|id". */
export function toItems(state) {
  const items = new Map();
  const add = (kind, id, data) => items.set(keyOf(kind, id), { kind, id, data });
  for (const w of state.workouts) add('workout', w.id, w);
  for (const r of state.routines) add('routine', r.id, r);
  const muscles = state.muscles ?? {}, bars = state.bars ?? {};
  for (const name of new Set([...state.custom, ...Object.keys(state.types), ...Object.keys(muscles), ...Object.keys(bars)])) {
    add('exercise', name, { custom: state.custom.includes(name), type: state.types[name] ?? null, muscle: muscles[name], bar: bars[name] });
  }
  for (const b of state.bodyweight ?? []) add('bodyweight', b.id, b);
  return items;
}

/**
 * Three-way merge.
 * One side changed: that side wins. Both changed: this device wins, except that
 * an edit beats a delete. Never synced before: the cloud wins.
 */
export function plan(local, remoteRows, base, untouched = new Map()) {
  const remote = new Map(remoteRows.map(r => [keyOf(r.kind, r.id), r]));
  const push = [], pull = [], next = {};
  const firstSync = !Object.keys(base).length && remoteRows.length > 0;
  for (const key of new Set([...local.keys(), ...remote.keys(), ...Object.keys(base)])) {
    const mine = local.get(key), theirs = remote.get(key);
    const [kind, ...rest] = key.split('|');
    const id = rest.join('|');
    const l = mine ? canonical(mine.data) : null;
    const r = theirs && !theirs.deleted ? canonical(theirs.data) : null;
    const b = base[key] ?? null;

    // A new device's unedited starting template that the account no longer has.
    if (firstSync && mine && !theirs && untouched.get(key) === l) {
      pull.push({ kind, id, data: null });
      continue;
    }

    let winner; // 'mine' or 'theirs'
    if (l === r) winner = 'same';
    // Deleted earlier and since added again here (a restored preset).
    else if (b === null && theirs?.deleted && mine && Object.keys(base).length) winner = 'mine';
    else if (b === null) winner = theirs ? 'theirs' : 'mine';
    else if (!theirs) winner = 'mine';
    else if (l === b) winner = 'theirs';
    else if (r === b) winner = 'mine';
    else winner = l === null ? 'theirs' : 'mine';

    if (winner === 'mine') push.push({ kind, id, data: mine?.data ?? null, deleted: !mine });
    if (winner === 'theirs') pull.push({ kind, id, data: r === null ? null : theirs.data });
    const agreed = winner === 'theirs' ? r : l;
    if (agreed !== null) next[key] = agreed;
  }
  return { push, pull, base: next };
}

/** Writes pulled items into the state. */
export function apply(state, pull) {
  const upsert = (list, id, data) => {
    const i = list.findIndex(x => x.id === id);
    if (data === null) { if (i >= 0) list.splice(i, 1); }
    else if (i >= 0) list[i] = data;
    else list.push(data);
  };
  for (const { kind, id, data } of pull) {
    if (kind === 'workout') upsert(state.workouts, id, data);
    else if (kind === 'routine') upsert(state.routines, id, data);
    else if (kind === 'bodyweight') upsert(state.bodyweight ??= [], id, data);
    else if (kind === 'exercise') {
      delete (state.muscles ??= {})[id];
      delete (state.bars ??= {})[id];
      if (data?.muscle) state.muscles[id] = data.muscle;
      if (data?.bar !== undefined) state.bars[id] = data.bar;
      state.custom = state.custom.filter(n => n !== id);
      delete state.types[id];
      if (data?.custom) state.custom.push(id);
      if (data?.type) state.types[id] = data.type;
    }
  }
  state.workouts.sort((a, b) => a.date.localeCompare(b.date));
  state.bodyweight?.sort((a, b) => a.id.localeCompare(b.id));
}

export function createClient({ url, key, store = globalThis.localStorage, fetch = (...a) => globalThis.fetch(...a) }) {
  const KEY = 'setlog.sync';
  const root = url.replace(/\/+$/, '');
  const read = () => { try { return JSON.parse(store.getItem(KEY)) ?? {}; } catch { return {}; } };
  const write = v => store.setItem(KEY, JSON.stringify(v));

  async function call(path, { method = 'GET', body, token, headers = {} } = {}) {
    const res = await fetch(root + path, {
      method,
      cache: 'no-store',
      headers: { apikey: key, 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }), ...headers },
      ...(body && { body: JSON.stringify(body) }),
    });
    const text = await res.text();
    let json = null;
    try { json = text ? JSON.parse(text) : null; } catch { /* not JSON */ }
    if (!res.ok) throw Object.assign(new Error(json?.msg || json?.error_description || json?.message || `Server error ${res.status}`), { status: res.status });
    return json;
  }

  function keep(auth) {
    const old = read();
    const session = { access: auth.access_token, refresh: auth.refresh_token, expires: Date.now() + auth.expires_in * 1000, user: auth.user.id, email: auth.user.email };
    // The base belongs to one account.
    const same = old.owner === session.user;
    write({ session, owner: session.user, base: same ? old.base ?? {} : {}, at: same ? old.at : null });
    return session;
  }

  async function token() {
    const { session } = read();
    if (!session) throw new Error('Signed out');
    if (session.expires - Date.now() > 60000) return session.access;
    try {
      return keep(await call('/auth/v1/token?grant_type=refresh_token', { method: 'POST', body: { refresh_token: session.refresh } })).access;
    } catch (err) {
      if (err.status === 400 || err.status === 401) write({ ...read(), session: null });
      throw err;
    }
  }

  async function download(t) {
    const rows = [];
    for (;;) {
      const page = await call(`/rest/v1/items?select=kind,id,data,deleted&order=kind,id&limit=1000&offset=${rows.length}`, { token: t });
      rows.push(...page);
      if (page.length < 1000) return rows;
    }
  }

  let running = null;
  async function run(state, { save, untouched, confirmDeletes }) {
    const t = await token();
    const rows = await download(t);
    // No awaits from here to save(), so nothing can edit the state in between.
    const meta = read();
    const result = plan(toItems(state), rows, meta.base ?? {}, untouched);
    const deletes = result.push.filter(i => i.deleted).length;
    if (deletes > 10 && !confirmDeletes(deletes)) throw new Error('Sync stopped. Nothing was deleted.');
    apply(state, result.pull);
    save(state);
    const now = new Date().toISOString();
    const send = async list => {
      for (let i = 0; i < list.length; i += 200) {
        await call('/rest/v1/items?on_conflict=user_id,kind,id', {
          method: 'POST', token: t, headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
          body: list.slice(i, i + 200).map(x => ({ user_id: meta.session.user, ...x, deleted: !!x.deleted, updated_at: now })),
        });
      }
    };
    await send(result.push.filter(x => x.kind !== 'bodyweight'));
    const weights = result.push.filter(x => x.kind === 'bodyweight');
    let failed = null;
    try {
      await send(weights);
    } catch (err) {
      failed = new Error('Body weight needs supabase/update-1.sql run once. Everything else synced.', { cause: err });
      for (const x of weights) delete result.base[keyOf(x.kind, x.id)];
    }
    if (read().session) write({ ...read(), base: result.base, at: Date.now() });
    if (failed) throw failed;
    return { pulled: result.pull.length, pushed: result.push.length };
  }

  return {
    session: () => read().session ?? null,
    lastSync: () => read().at ?? null,
    async signIn(email, password) {
      return keep(await call('/auth/v1/token?grant_type=password', { method: 'POST', body: { email, password } }));
    },
    /** The invite code is checked by the database (supabase/invites.sql), not here. */
    async signUp(email, password, invite) {
      const auth = await call('/auth/v1/signup', { method: 'POST', body: { email, password, data: { invite_code: invite } } });
      if (!auth.access_token) throw new Error('Account created. Confirm it from your email, then sign in.');
      return keep(auth);
    },
    async changePassword(password) {
      await call('/auth/v1/user', { method: 'PUT', token: await token(), body: { password } });
    },
    /** Whose data this device last synced, so that switching accounts can be undone. */
    snapshot: () => read(),
    restore: meta => write({ ...meta, session: null }),
    signOut() { write({ ...read(), session: null }); },
    /** Forget what was synced, so that restoring or erasing never deletes cloud data. */
    forget() { write({ ...read(), base: {} }); },
    sync(state, opts) {
      running ??= run(state, opts).finally(() => { running = null; });
      return running;
    },
  };
}
