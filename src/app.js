import * as C from './core.js';
import { load, save, erase, validate, fresh } from './storage.js';
import { EXTRA_EXERCISES } from './presets.js';
import * as Sync from './sync.js';
import * as F from './features.js';
import * as Swipe from './swipe.js';
import * as Timer from './timer.js';
import * as Week from './schedule.js';
import { SUPABASE_URL, SUPABASE_KEY } from './config.js';

let S = load();
let tab = 'start';
let sheet = null; // {kind:'workout'|'editor'|'exercise'|'picker'|'workoutView', ...}
const stack = [];
let timer = null, wakeLock = null; // {kind:'rest'|'ready'|'work', started, end, set?, name?, work?}
let month = new Date(), query = '';

const $ = s => document.querySelector(s);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const store = () => {
  try { save(S); } catch { alert('Could not save: phone storage is full. Export a backup from Profile.'); }
};
const persist = () => { store(); queueSync(); };

/* ---------- sync ---------- */
const cloud = SUPABASE_URL && SUPABASE_KEY ? Sync.createClient({ url: SUPABASE_URL, key: SUPABASE_KEY }) : null;
let syncNote = '', syncTimer = null, accountMode = 'signin', accountNote = '';

function queueSync(delay = 3000) {
  if (!cloud?.session()) return;
  clearTimeout(syncTimer);
  syncTimer = setTimeout(syncNow, delay);
}

async function syncNow() {
  if (!cloud?.session()) return;
  const defaults = fresh().routines.map(r => [`routine|${r.id}`, Sync.canonical(r)]);
  let changed = false;
  syncNote = 'Syncing…';
  showSync();
  try {
    const result = await cloud.sync(S, {
      save: store,
      untouched: new Map(defaults),
      confirmDeletes: n => confirm(`Sync is about to delete ${n} items from your account. Continue?`),
    });
    changed = result.pulled > 0;
    syncNote = '';
  } catch (err) {
    syncNote = navigator.onLine ? `Not synced: ${err.message}` : 'Offline. Changes will sync later.';
  }
  // Never redraw under an open screen: someone may be typing in it.
  if (changed && !sheet && accountMode !== 'password') render(); else showSync();
}

function syncStatus() {
  if (syncNote) return syncNote;
  const at = cloud.lastSync();
  return at ? `Last synced ${new Date(at).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}` : 'Not synced yet';
}
function showSync() {
  const el = $('#sync-status');
  if (el) el.textContent = syncStatus();
}

const field = (name, label, type, extra = '') => `<label>${label}<input name="${name}" type="${type}" required ${extra}></label>`;
function account() {
  if (!cloud) return '';
  const session = cloud.session();
  const note = `<p id="account-note" role="status">${esc(accountNote)}</p>`;
  if (!session) {
    const joining = accountMode === 'signup';
    return `<h3>${joining ? 'Create account' : 'Account'}</h3>
      <form id="${joining ? 'signup' : 'signin'}">
        ${field('email', 'Email', 'email', 'autocomplete="username"')}
        ${field('password', joining ? 'Password (8 or more characters)' : 'Password', 'password', joining ? 'autocomplete="new-password" minlength="8"' : 'autocomplete="current-password"')}
        ${joining ? field('invite', 'Invite code', 'text', 'autocapitalize="off" autocomplete="off"') + '<p>Whoever invited you runs the database and can see what you sync.</p>' : ''}
        <button class="wide primary">${joining ? 'Create account' : 'Sign in and sync'}</button>
      </form>
      ${note}${btn('account-mode', joining ? 'I already have an account' : 'Create account', 'text', `data-mode="${joining ? 'signin' : 'signup'}"`)}`;
  }
  return `<h3>Account</h3><p>${esc(session.email)}</p><p id="sync-status">${esc(syncStatus())}</p>
    ${btn('sync', 'Sync now', 'wide')}
    ${accountMode === 'password' ? `<form id="password">
      ${field('password', 'New password', 'password', 'autocomplete="new-password" minlength="8"')}
      ${field('again', 'New password again', 'password', 'autocomplete="new-password" minlength="8"')}
      <button class="wide primary">Save new password</button></form>` : ''}
    ${btn('account-mode', accountMode === 'password' ? 'Keep current password' : 'Change password', 'wide', `data-mode="${accountMode === 'password' ? 'signin' : 'password'}"`)}
    ${btn('sign-out', 'Sign out', 'wide')}${note}`;
}
function say(text) {
  accountNote = text;
  const el = $('#account-note');
  if (el) el.textContent = text;
}
const clock = s => {
  s = Math.max(0, Math.round(s));
  const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), ss = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
};
const shortDate = d => new Date(d.replace(' ', 'T')).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
const niceDate = d => new Date(d.replace(' ', 'T')).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
const num = n => Math.round(n * 100) / 100;

const allNames = () => [...new Set([
  ...EXTRA_EXERCISES,
  ...S.custom,
  ...S.routines.flatMap(r => r.exercises.map(e => e.name)),
  ...S.workouts.flatMap(w => w.exercises.map(e => e.name)),
])].sort((a, b) => a.localeCompare(b));
const typeOf = name => S.types[name] ?? C.guessType(name, C.previousSets(S.workouts, name));
const muscleOf = name => S.muscles[name] ?? F.guessMuscle(name);
const barOf = name => S.bars[name] ?? F.defaultBar(name);
let toastTimer = null;
function toast(text) {
  const el = $('#toast');
  el.textContent = text;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, 4000);
}
const isActivity = name => C.isActivity(name, typeOf(name));
// The boxes shown for an activity: [stored field, label].
const isHold = name => C.isHold(name, typeOf(name));
const columns = name => (isHold(name) ? ['sec'] : C.TYPES[typeOf(name)]);
const activityFields = name => [
  ['seconds', 'Duration (min)'],
  ...(typeOf(name) === 'cardio' ? [['distance', 'Distance (mi)']] : []),
  ...(C.isTreadmill(name, typeOf(name)) ? [['speed', 'Speed (mph)'], ['incline', 'Incline (%)']] : []),
];
const targetText = e => [e.duration && `${e.duration} min`, e.speed && `${e.speed} mph`, e.incline && `${e.incline}% incline`].filter(Boolean).join(', ');
// Planned time, speed and incline are filled in ready to check off.
function plannedSets(e) {
  if (!isActivity(e.name)) {
    const sets = newSets(Math.max(1, +e.sets || 1));
    if (isHold(e.name) && e.duration) sets.forEach(s => { s.seconds = String(e.duration); });
    return sets;
  }
  const set = { done: false };
  if (e.duration) set.seconds = String(e.duration);
  if (C.isTreadmill(e.name, typeOf(e.name))) for (const f of ['speed', 'incline']) if (e[f]) set[f] = String(e[f]);
  return [set];
}
const occurrence = (list, i) => list.slice(0, i).filter(e => e.name === list[i].name).length;

function setText(type, s) {
  if (!s) return '—';
  if (type === 'bodyweight') return `${s.reps} reps`;
  if (type === 'cardio') {
    return [s.seconds && clock(s.seconds), s.distance && `${num(s.distance)} mi`, s.speed && `${num(s.speed)} mph`, s.incline && `${num(s.incline)}% incline`]
      .filter(Boolean).join(', ') || '—';
  }
  if (type === 'timed') return clock(s.seconds);
  return `${num(s.weight)} lb${type === 'assisted' ? ' assist' : ''} × ${s.reps}`;
}

const btn = (act, label, cls = '', data = '') => `<button class="${cls}" data-act="${act}" ${data}>${label}</button>`;

/* ---------- tabs ---------- */
function row(r, color) {
  const last = C.routineStats(S.workouts, r.name).last;
  const n = r.exercises.length;
  return Swipe.row(`<button class="li" data-act="preview" data-id="${esc(r.id)}">
    <span><h2>${esc(r.name)}</h2><p>${r.days ? `${r.days.map(Week.shortDay).join(' and ')}, ` : ''}${n} exercise${n === 1 ? '' : 's'}${last ? `, last done ${shortDate(last)}` : ''}</p></span>
    <i class="go ${color}">›</i></button>`, { act: 'swipe-routine', data: `data-id="${esc(r.id)}"`, label: `Delete ${esc(r.name)}` });
}

function todayCard() {
  if (!Object.keys(Week.current(S.routines)).length) return btn('week', 'Set up your week', 'wide');
  const now = C.formatLocal(new Date()), day = new Date().getDay(), r = Week.routineFor(S.routines, day);
  const done = r && S.workouts.some(w => w.name === r.name && C.dayKey(w.date) === C.dayKey(now));
  return `<section class="today"><p>${Week.DAY_NAMES[day]}${done ? ', done today' : ''}</p>
    <h2>${esc(r?.name ?? 'Nothing planned')}</h2>
    ${r && !S.active ? btn('preview', done ? 'View workout' : "Start today's workout", 'wide primary', `data-id="${esc(r.id)}"`) : ''}
    ${btn('week', 'Edit week', 'text')}</section>`;
}

function weekSheet() {
  const options = [...S.routines].sort((a, b) => (a.group !== 'mine') - (b.group !== 'mine'));
  return `<header>${btn('close', 'Cancel', 'text')}<b>Weekly schedule</b>${btn('save-week', 'Save', 'text')}</header>
    ${Week.WEEK.map(d => `<label>${Week.DAY_NAMES[d]}<select data-day="${d}"><option value="">Nothing planned</option>${options.map(r => `<option value="${esc(r.id)}" ${sheet.plan[d] === r.id ? 'selected' : ''}>${esc(r.name)}</option>`).join('')}</select></label>`).join('')}`;
}

// Your own templates, in the order of the week.
const firstDay = r => (r.days ? Week.WEEK.indexOf(r.days[0]) : 7);

function startTab() {
  const mine = S.routines.filter(r => r.group === 'mine').sort((a, b) => firstDay(a) - firstDay(b));
  const presets = S.routines.filter(r => r.group === 'preset').length;
  return `<h1>Workout</h1>
    <div class="nums"><div><b>${S.workouts.length}</b>workouts logged</div><div><b>${C.weekStreaks(S.workouts).best}</b>best week streak</div></div>
    ${S.active ? btn('resume', `Resume ${esc(S.active.name)}`, 'wide primary') : ''}
    ${todayCard()}
    ${mine.map((r, i) => row(r, `c${i % 3}`)).join('')}
    <button class="li" data-act="presets"><span><h2>Presets</h2><p>${presets} more routines</p></span><i class="go plain">›</i></button>
    <div class="row">${btn('new-routine', 'New template', 'text')}${S.active ? '' : btn('empty', 'Start empty workout', 'text')}</div>`;
}

const missingPresets = () => fresh().routines.filter(d => d.group === 'preset' && !S.routines.some(r => r.id === d.id));

function presetsSheet() {
  return `<header>${btn('close', 'Back', 'text')}<b>Presets</b><span></span></header>
    ${S.routines.filter(r => r.group === 'preset').map(r => row(r, 'plain')).join('')}
    ${missingPresets().length ? btn('restore-presets', 'Restore deleted presets', 'wide') : ''}`;
}

function historyTab() {
  const list = [...S.workouts].reverse();
  return `<h1>History</h1>${list.length ? list.slice(0, 200).map(w => `
    <div class="card" data-act="view" data-id="${esc(w.id)}">
      <b>${esc(w.name)}</b><small>${niceDate(w.date)} · ${clock(w.duration)} · ${Math.round(C.volume(w)).toLocaleString()} lb</small>
      <p>${w.exercises.map(e => `${e.sets.length} × ${esc(e.name)}`).join('<br>')}</p>
    </div>`).join('') : '<p class="dim">No workouts yet. Import your history from Profile.</p>'}`;
}

function calendar() {
  const y = month.getFullYear(), m = month.getMonth();
  const done = new Set(S.workouts.map(w => C.dayKey(w.date)));
  const lead = (new Date(y, m, 1).getDay() + 6) % 7;
  const days = new Date(y, m + 1, 0).getDate();
  let cells = ['M', 'T', 'W', 'T', 'F', 'S', 'S'].map(d => `<i class="dim">${d}</i>`).join('') + '<i></i>'.repeat(lead);
  for (let d = 1; d <= days; d++) {
    const key = C.dayKey(C.formatLocal(new Date(y, m, d, 12)));
    cells += `<i class="${done.has(key) ? 'on' : ''}">${d}</i>`;
  }
  return `<div class="row">${btn('month', '‹', 'text', 'data-step="-1"')}<b>${month.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}</b>${btn('month', '›', 'text', 'data-step="1"')}</div><div class="cal">${cells}</div>`;
}

function muscleSection() {
  const data = F.weeklySets(S.workouts, muscleOf, typeOf, C.formatLocal(new Date()));
  const rows = F.MUSCLES.filter(m => data[m].week || data[m].average);
  const max = Math.max(1, ...rows.map(m => Math.max(data[m].week, data[m].average)));
  return `<h3>Sets per muscle this week</h3>${rows.length ? rows.map(m => `
    <div class="muscle"><span>${m}</span><div><i style="width:${data[m].week / max * 100}%"></i><em style="left:${data[m].average / max * 100}%"></em></div><b>${data[m].week}</b></div>`).join('')
    + '<p>The mark shows your weekly average over the 4 weeks before.</p>' : '<p>No sets in the last 5 weeks.</p>'}`;
}

function bodySection() {
  const list = S.bodyweight, last = list.at(-1);
  return `<h3>Body weight</h3>
    <form id="weigh" class="row"><input name="weight" inputmode="decimal" placeholder="${last ? `${last.weight} lb` : 'lb'}" aria-label="Today's weight in pounds" required><button class="primary-small">Save today</button></form>
    ${list.length > 1 ? chart(list.map(b => ({ date: b.id + ' 12:00:00', v: b.weight })), 'Trend (lb)') : ''}
    ${[...list].reverse().slice(0, 5).map(b => `<div class="row plan"><span>${niceDate(b.id + ' 12:00:00')}</span><span><b>${b.weight} lb</b> ${btn('delete-weight', '✕', 'text quiet', `data-id="${b.id}" aria-label="Delete entry"`)}</span></div>`).join('')}`;
}

function platesSheet() {
  const r = F.plates(sheet.total, sheet.bar);
  return `<header>${btn('close', 'Back', 'text')}<b>Plates</b><span></span></header>
    <h2>${esc(sheet.name)}</h2>
    <label>Total weight (lb)<input inputmode="decimal" data-plate="total" value="${sheet.total || ''}"></label>
    <label>Bar or empty sled (lb)<input inputmode="decimal" data-plate="bar" value="${sheet.bar}"></label>
    <div id="plate-result">${plateResult(r)}</div>`;
}
function plateResult(r) {
  if (!r) return '<p>Enter a total at least as heavy as the bar.</p>';
  return `<p>On each side</p><div class="plates">${r.list.map(p => `<i style="height:${34 + p * 1.6}px">${p}</i>`).join('') || '<p>Nothing, just the bar.</p>'}</div>
    ${r.left ? `<p>${r.left} lb per side cannot be made with these plates.</p>` : ''}`;
}

function summarySheet() {
  const r = sheet.summary;
  const change = (now, then) => (now === then ? 'same as last time' : `${now > then ? 'up' : 'down'} ${Math.abs(Math.round(now - then)).toLocaleString()} from last time`);
  return `<header><span></span>${btn('close', 'Done', 'text')}</header>
    <h1>${esc(sheet.name)} done</h1>
    <div class="stats"><div><b>${clock(r.duration)}</b>time</div><div><b>${r.sets}</b>sets</div><div><b>${Math.round(r.volume).toLocaleString()}</b>lb lifted</div></div>
    ${r.last ? `<p>Volume ${change(r.volume, r.last.volume)}, ${niceDate(r.last.date)}. Sets: ${r.sets} now, ${r.last.sets} then.</p>` : '<p>First time logging this one.</p>'}
    <h3>${r.records.length ? 'New records' : 'No new records this time'}</h3>
    ${r.records.map(x => `<div class="row plan"><span class="wrap">${esc(x.name)}<small>${x.label}</small></span><span class="gold">${setText(typeOf(x.name), x.set)}</span></div>`).join('')}
    ${healthButton(sheet.workout)}`;
}

function profileTab() {
  const s = C.weekStreaks(S.workouts);
  return `<h1>Profile</h1>
    <div class="stats"><div><b>${S.workouts.length}</b>workouts</div><div><b>${s.current}</b>week streak</div><div><b>${s.best}</b>best streak</div></div>
    ${calendar()}
    ${muscleSection()}
    ${bodySection()}
    ${account()}
    <h3>Your data</h3>
    <label class="wide button">Import Strong CSV<input type="file" id="csv" accept=".csv,text/csv" hidden></label>
    ${btn('export', 'Export backup', 'wide')}
    <label class="wide button">Restore backup<input type="file" id="restore" accept=".json,application/json" hidden></label>
    ${btn('erase', 'Erase all data', 'wide red')}
    <p class="dim">${cloud?.session() ? 'Saved on this device and synced to your account.' : 'Everything is stored only on this device.'} Export a backup now and then.</p>`;
}

function exercisesTab() {
  return `<div class="row"><h1>Exercises</h1>${btn('new-exercise', '+ New', 'text')}</div>
    <input id="search" type="search" placeholder="Search" value="${esc(query)}">
    <div id="list">${exerciseList('exercise')}</div>`;
}
function exerciseList(act) {
  const q = query.toLowerCase();
  return allNames().filter(n => n.toLowerCase().includes(q))
    .map(n => btn(act, `${esc(n)}<small>${typeOf(n)}</small>`, 'item', `data-name="${esc(n)}"`)).join('');
}

/* ---------- sheets ---------- */
// "Incline Bench Press (Smith Machine)" shows as a title plus its equipment.
const splitName = name => name.match(/^(.*?) \((.*)\)$/)?.slice(1) ?? [name, ''];

function activityBlock(i) {
  const a = S.active, ex = a.exercises[i];
  const prev = C.previousSets(S.workouts, ex.name, occurrence(a.exercises, i));
  const blocks = ex.sets.map((set, j) => {
    const data = `data-i="${i}" data-j="${j}"`;
    return Swipe.row(`<div class="activity ${set.done ? 'done' : ''}">
      <div class="fields">${activityFields(ex.name).map(([f, label]) => `<label>${label}<input inputmode="decimal" ${data} data-f="${f}" aria-label="${f} set ${j + 1}" placeholder="${esc(prev[j]?.[f] ? (f === 'seconds' ? clock(prev[j][f]) : num(prev[j][f])) : '')}" value="${esc(set[f] ?? '')}"></label>`).join('')}</div>
      ${set.done ? '' : btn('start-timer', '▶ Start timer', 'wide primary', data)}
      ${btn('check', set.done ? '✓ Done' : 'Mark done', 'wide mark', `${data} aria-label="Complete set ${j + 1}"`)}
    </div>`, { act: 'swipe-exercise', data, label: `Delete ${esc(ex.name)}`, complete: 'check' });
  }).join('');
  const heading = Swipe.row(`${btn('exercise', `<h2>${esc(ex.name)}</h2>`, 'title', `data-name="${esc(ex.name)}"`)}<p>${esc([ex.note, prev[0] ? `Last time: ${setText(typeOf(ex.name), prev[0])}` : ''].filter(Boolean).join('. '))}</p>`,
    { act: 'swipe-exercise', data: `data-i="${i}"`, label: `Delete ${esc(ex.name)}` });
  return `<section class="exercise">${heading}${blocks}</section>`;
}

function exerciseBlock(i) {
  if (isActivity(S.active.exercises[i].name)) return activityBlock(i);
  const a = S.active, ex = a.exercises[i], type = typeOf(ex.name), fields = C.FIELDS[type];
  const prev = C.previousSets(S.workouts, ex.name, occurrence(a.exercises, i));
  const [title, gear] = splitName(ex.name);
  const about = [gear, ex.reps ? `${ex.reps} reps` : '', ex.note, `${clock(ex.rest)} rest`].filter(Boolean).join(', ');
  const hold = isHold(ex.name);
  const cols = `grid-template-columns:34px 1fr ${fields.map(() => '66px').join(' ')}${hold ? ' 42px' : ''} 42px`;
  const rows = ex.sets.map((set, j) => {
    const data = `data-i="${i}" data-j="${j}"`;
    return Swipe.row(`<div class="set ${set.done ? 'done' : ''}" style="${cols}">
      ${btn('del-set', j + 1, 'num', `${data} aria-label="Delete set ${j + 1}"`)}
      <span class="prev">${setText(type, prev[j])}</span>
      ${fields.map(f => `<input inputmode="decimal" ${data} data-f="${f}" aria-label="${f} set ${j + 1}" value="${esc(set[f] ?? '')}">`).join('')}
      ${hold ? btn('start-timer', '▶', 'play', `${data} aria-label="Start timer for set ${j + 1}"`) : ''}
      ${btn('check', '✓', 'check', `${data} aria-label="Complete set ${j + 1}"`)}
    </div>`, { act: 'swipe-set', data, label: `Delete set ${j + 1}`, complete: 'check' });
  }).join('');
  const heading = Swipe.row(`${btn('exercise', `<h2>${esc(title)}</h2>`, 'title', `data-name="${esc(ex.name)}"`)}<p>${esc(about)}</p>`,
    { act: 'swipe-exercise', data: `data-i="${i}"`, label: `Delete ${esc(ex.name)}` });
  return `<section class="exercise">${heading}
    ${suggestion(i, type, prev)}
    <div class="set head" style="${cols}"><span>Set</span><span>Last time</span>${columns(ex.name).map(t => `<span>${t}</span>`).join('')}${hold ? '<span></span>' : ''}<span></span></div>
    ${rows}
    <div class="row">${btn('add-set', 'Add set', 'text', `data-i="${i}"`)}${F.platesApply(ex.name) ? btn('plates', 'Plates', 'text', `data-i="${i}"`) : ''}</div>
  </section>`;
}

const suggestionKind = name => (isHold(name) ? 'hold' : typeOf(name));
function nextStep(i, prev) {
  const ex = S.active.exercises[i];
  return F.suggest(prev, { kind: suggestionKind(ex.name), reps: ex.reps, seconds: ex.duration, planned: ex.planned });
}

function suggestion(i, type, prev) {
  const ex = S.active.exercises[i], s = !ex.raised && nextStep(i, prev);
  if (!s) return '';
  const [title, why] = s.seconds ? [`Try ${s.seconds} sec`, `You reached ${s.goal} sec on every set last time.`]
    : s.reps ? [`Try ${s.reps} reps`, `You reached ${s.goal} reps on every set last time.`]
    : [`Try ${num(s.weight)} lb${type === 'assisted' ? ' assist' : ''}`, `You reached ${s.goal} reps on every set at ${num(s.from)} lb last time.`];
  return `<div class="tip row"><div><b>${title}</b><small>${why}</small></div>${btn('use-suggestion', 'Use', 'primary-small', `data-i="${i}"`)}</div>`;
}

function workoutSheet() {
  const a = S.active;
  return `<header>${btn('close', `${esc(a.name)}, <span id="elapsed">${clock((Date.now() - a.startedAt) / 1000)}</span>`, 'minimize', 'aria-label="Minimize workout"')}${btn('finish', 'Finish', 'text')}</header>
    ${a.exercises.length ? a.exercises.map((_, i) => exerciseBlock(i)).join('') : '<p>No exercises yet.</p>'}
    <div class="more">
      ${btn('pick', 'Add exercise', 'text', 'data-target="active"')}
      ${btn('cancel', 'Cancel workout', 'text red')}
    </div>`;
}

// Sets and reps for lifting; duration, speed and incline for cardio.
function targetBoxes(e, i) {
  const box = (field, label, mode = 'decimal') => `<label>${label}<input inputmode="${mode}" data-i="${i}" data-r="${field}" value="${esc(e[field] ?? '')}"></label>`;
  if (isActivity(e.name)) {
    const treadmill = C.isTreadmill(e.name, typeOf(e.name));
    return `<div class="three">${box('duration', 'Duration (min)')}${treadmill ? box('speed', 'Speed (mph)') + box('incline', 'Incline (%)') : ''}</div>`;
  }
  const timed = typeOf(e.name) === 'timed';
  return `<div class="three">${box('sets', 'Sets', 'numeric')}${timed ? box('duration', 'Seconds each') : box('reps', 'Reps', 'text')}${box('rest', 'Rest (sec)', 'numeric')}</div>`;
}

function editorSheet() {
  const r = sheet.draft, st = C.routineStats(S.workouts, r.name);
  return `<header>${btn('close', 'Cancel', 'text')}<b>Edit template</b>${btn('save-routine', 'Save', 'text')}</header>
    <label>Name<input data-r="name" value="${esc(r.name)}"></label>
    ${st.count ? `<div class="stats"><div><b>${st.count}</b>times done</div><div><b>${Math.round(st.bestVolume).toLocaleString()}</b>best volume (lb)</div><div><b>${st.mostSets}</b>most sets</div></div>` : ''}
    ${r.exercises.map((e, i) => Swipe.row(`<section class="card">
      <div class="row"><b>${esc(e.name)}</b><span>
        ${btn('move', '↑', 'text', `data-i="${i}" data-step="-1" aria-label="Move up"`)}
        ${btn('move', '↓', 'text', `data-i="${i}" data-step="1" aria-label="Move down"`)}
        ${btn('remove-routine-ex', '✕', 'text', `data-i="${i}" aria-label="Remove"`)}</span></div>
      ${targetBoxes(e, i)}
      <label>Note<input data-i="${i}" data-r="note" value="${esc(e.note)}"></label>
    </section>`, { act: 'remove-routine-ex', data: `data-i="${i}"`, label: `Delete ${esc(e.name)}` })).join('')}
    ${btn('pick', '+ Add exercise', 'wide', 'data-target="routine"')}
    ${btn('duplicate', 'Duplicate template', 'wide')}
    ${btn('delete-routine', 'Delete template', 'wide red')}`;
}

function pickerSheet() {
  return `<header>${btn('close', 'Back', 'text')}<b>Add exercise</b>${btn('new-exercise', '+ New', 'text')}</header>
    <input id="search" type="search" placeholder="Search" value="${esc(query)}">
    <div id="list">${exerciseList('choose')}</div>`;
}

function chart(points, label) {
  if (points.length < 2) return `<p>${label}: log this twice to see a chart.</p>`;
  const max = Math.max(...points.map(p => p.v)), min = Math.min(...points.map(p => p.v));
  const at = points.map((p, i) => [10 + i * 300 / (points.length - 1), 110 - (p.v - min) / (max - min || 1) * 100]);
  const line = at.map(p => p.map(n => n.toFixed(1)).join(',')).join(' ');
  const [x, y] = at.at(-1);
  return `<h3>${label}</h3><svg viewBox="0 0 320 120" role="img" aria-label="${label}"><polygon points="10,118 ${line} 310,118"/><polyline points="${line}"/><circle cx="${x}" cy="${y}" r="4.5"/></svg>
    <div class="row"><small>${niceDate(points[0].date)}</small><small>low ${Math.round(min)}, high ${Math.round(max)}</small><small>${niceDate(points.at(-1).date)}</small></div>`;
}

const series = (name, score) => C.exerciseHistory(S.workouts, name)
  .map(h => ({ date: h.date, v: Math.round(Math.max(...h.sets.map(score)) * 100) / 100 })).filter(p => p.v > 0);

// The charts for the open exercise, limited to the chosen time frame.
function charts() {
  const { name, view } = sheet, type = typeOf(name);
  const months = F.RANGES[sheet.range?.[view] ?? F.RANGES.length - 1][1];
  const draw = (score, label) => {
    const all = series(name, score), shown = F.since(all, months, C.formatLocal(new Date()));
    if (shown.length >= 2 || all.length < 2) return chart(shown, label);
    return `<h3>${label}</h3><p>${shown.length ? 'Only one workout' : 'No workouts'} in this time frame. Try a longer one.</p>`;
  };
  const oneRM = s => C.oneRM(s.weight, s.reps);
  if (view === 'Records') return draw(oneRM, 'Progress');
  if (type === 'weight') return draw(oneRM, 'Estimated 1RM (lb)') + draw(s => s.weight, 'Top weight (lb)') + draw(s => s.weight * s.reps, 'Best set volume (lb)');
  if (type === 'bodyweight') return draw(s => s.reps, 'Most reps');
  if (type === 'assisted') return draw(s => s.weight, 'Assistance (lb, lower is better)');
  if (isHold(name)) return draw(s => s.seconds, 'Longest hold (sec)');
  return (type === 'cardio' ? draw(s => s.distance, 'Distance (mi)') : '') + draw(s => s.seconds / 60, 'Time (min)');
}

function rangedCharts() {
  const at = sheet.range?.[sheet.view] ?? F.RANGES.length - 1;
  return `<div class="range"><input type="range" min="0" max="${F.RANGES.length - 1}" step="1" value="${at}" data-range aria-label="Chart time frame" aria-valuetext="${F.RANGES[at][0]}">
    <div>${F.RANGES.map(([label], i) => btn('range', label, i === at ? 'sel' : '', `data-i="${i}"`)).join('')}</div></div>
    <div id="charts">${charts()}</div>`;
}

function setRange(i) {
  (sheet.range ??= {})[sheet.view] = i;
  const slider = $('[data-range]');
  slider.value = i;
  slider.setAttribute('aria-valuetext', F.RANGES[i][0]);
  document.querySelectorAll('.range button').forEach((b, j) => b.classList.toggle('sel', j === i));
  $('#charts').innerHTML = charts(); // only the charts, so a drag is not interrupted
}

function healthButton(workout) {
  const url = F.healthLink(workout, typeOf);
  return url ? `<a class="button wide" href="${esc(url)}">Add to Health</a>` : '';
}

function exerciseSheet() {
  const { name, view } = sheet, type = typeOf(name);
  const hist = C.exerciseHistory(S.workouts, name);
  let body = '';
  if (view === 'About') {
    body = `<label>Muscle group<select data-muscle="${esc(name)}">${F.MUSCLES.map(m => `<option ${m === muscleOf(name) ? 'selected' : ''}>${m}</option>`).join('')}</select></label>
      <label>Tracked as<select data-type="${esc(name)}">${Object.keys(C.TYPES).map(t => `<option ${t === type ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
      <p class="dim">Done in ${hist.length} workouts.</p>`;
  } else if (view === 'History') {
    body = [...hist].reverse().map(h => `<div class="card"><b>${esc(h.workout.name)}</b><small>${niceDate(h.date)}</small><p>${h.sets.map(s => setText(type, s)).join('<br>')}</p></div>`).join('') || '<p class="dim">No history yet.</p>';
  } else if (view === 'Charts') {
    body = rangedCharts();
  } else {
    const r = C.records(S.workouts, name, type);
    const line = (label, value) => `<div class="row rec"><b>${label}</b><span>${value}</span></div>`;
    const dated = s => (s ? `${setText(type, s)}<small>${niceDate(s.date)}</small>` : '—');
    if (type === 'weight') {
      body = `<div class="big">${r.oneRM ? Math.round(r.oneRM) : '—'}</div><p>lb estimated one-rep max</p>` +
        rangedCharts() +
        line('Heaviest set', dated(r.maxWeight)) +
        line('Most volume in a set', r.maxVolume ? `${num(r.maxVolume.weight * r.maxVolume.reps).toLocaleString()} lb` : '—') +
        r.byReps.map(x => line(`Best ${x.reps} rep${x.reps === 1 ? '' : 's'}<small>predicted ${Math.round(x.predicted)} lb</small>`, dated(x.set))).join('');
    } else {
      const labels = { maxReps: 'Most reps', longest: 'Longest distance', longestTime: 'Longest time', bestPace: 'Best pace', leastAssist: 'Least assistance' };
      body = Object.entries(r).map(([k, s]) => line(labels[k], dated(s))).join('');
    }
  }
  return `<header>${btn('close', 'Back', 'text')}<span></span></header><h2>${esc(name)}</h2>
    <nav class="seg">${['About', 'History', 'Charts', 'Records'].map(v => btn('view-tab', v, v === view ? 'sel' : '', `data-view="${v}"`)).join('')}</nav>${body}`;
}

function workoutViewSheet() {
  const w = S.workouts.find(x => x.id === sheet.id);
  return `<header>${btn('close', '✕', 'text', 'aria-label="Close"')}<b>${esc(w.name)}</b><span></span></header>
    <p class="dim">${niceDate(w.date)} · ${clock(w.duration)}</p>
    ${w.exercises.map(e => `<div class="card">${btn('exercise', esc(e.name), 'link', `data-name="${esc(e.name)}"`)}<p>${e.sets.map(s => setText(typeOf(e.name), s)).join('<br>')}</p></div>`).join('')}
    ${healthButton(w)}
    ${btn('save-as-routine', 'Save as template', 'wide')}
    ${btn('delete-workout', 'Delete workout', 'wide red')}`;
}

function previewSheet() {
  const r = S.routines.find(x => x.id === sheet.id);
  const last = C.routineStats(S.workouts, r.name).last;
  return `<header>${btn('close', '✕', 'text', 'aria-label="Close"')}<b>${esc(r.name)}</b>${btn('edit', 'Edit', 'text', `data-id="${esc(r.id)}"`)}</header>
    ${last ? `<p>Last Performed: ${niceDate(last)}</p>` : ''}
    ${r.exercises.map(e => `<div class="row plan"><b class="wrap">${isActivity(e.name) ? `${esc(e.name)}<small>${esc(targetText(e))}</small>` : `${esc(e.sets)} × ${esc(e.name)}${isHold(e.name) && e.duration ? `<small>${esc(e.duration)} sec each</small>` : ''}`}</b>${btn('exercise', '?', 'text', `data-name="${esc(e.name)}" aria-label="About ${esc(e.name)}"`)}</div>`).join('')}
    ${btn('start', 'Start Workout', 'wide primary', `data-id="${esc(r.id)}"`)}`;
}

/* ---------- render ---------- */
function render() {
  const main = $('main'), box = $('#sheet');
  main.innerHTML = { start: startTab, history: historyTab, profile: profileTab, exercises: exercisesTab }[tab]();
  const top = box.scrollTop, sameKind = box.dataset.kind === sheet?.kind;
  box.hidden = !sheet;
  box.dataset.kind = sheet?.kind ?? '';
  const gone = (sheet?.kind === 'preview' && !S.routines.some(r => r.id === sheet.id))
    || (sheet?.kind === 'workoutView' && !S.workouts.some(w => w.id === sheet.id));
  if (gone) return closeAll();
  box.innerHTML = sheet ? { workout: workoutSheet, editor: editorSheet, picker: pickerSheet, exercise: exerciseSheet, workoutView: workoutViewSheet, preview: previewSheet, presets: presetsSheet, plates: platesSheet, summary: summarySheet, week: weekSheet }[sheet.kind]() : '';
  box.scrollTop = sameKind ? top : 0;
  document.querySelectorAll('footer button').forEach(b => b.classList.toggle('sel', b.dataset.tab === tab));
  tick();
}
const open = s => { if (sheet) stack.push(sheet); sheet = s; query = ''; render(); };
const close = () => { $('#toast').hidden = true; sheet = stack.pop() ?? null; query = ''; render(); };
const closeAll = () => { $('#toast').hidden = true; stack.length = 0; sheet = null; render(); };

/* ---------- workout ---------- */
function newSets(n) { return Array.from({ length: n }, () => ({ done: false })); }
function startWorkout(r) {
  if (S.active) { alert('Finish or cancel your current workout first.'); return open({ kind: 'workout' }); }
  S.active = {
    name: r?.name ?? 'Workout', routineId: r?.id ?? null, date: C.formatLocal(new Date()), startedAt: Date.now(),
    exercises: (r?.exercises ?? []).map(e => ({ ...e, planned: isActivity(e.name) ? 1 : +e.sets || 1, sets: plannedSets(e) })),
  };
  persist();
  open({ kind: 'workout' });
}

// Inputs hold text. Stored sets hold numbers, with time in seconds (typed as minutes or m:ss).
function toNumber(field, text, name) {
  if (field === 'seconds') return C.toSeconds(text, !!name && isHold(name));
  const t = String(text ?? '').trim().replace(',', '.');
  return Math.max(0, +t || 0);
}

function check(i, j) {
  const ex = S.active.exercises[i], set = ex.sets[j];
  if (set.done) { set.done = false; if (timer?.kind === 'rest') setTimer(null); return; }
  const type = typeOf(ex.name), activity = isActivity(ex.name);
  const fields = activity ? activityFields(ex.name).map(([f]) => f) : C.FIELDS[type];
  const prev = C.previousSets(S.workouts, ex.name, occurrence(S.active.exercises, i))[j];
  for (const f of fields) {
    if ((set[f] ?? '') === '' && prev?.[f] !== undefined) set[f] = f === 'seconds' && !isHold(ex.name) ? clock(prev[f]) : String(prev[f]);
  }
  const needed = type === 'cardio' ? ['seconds', 'distance'].some(f => toNumber(f, set[f], ex.name) > 0)
    : toNumber(fields.at(-1), set[fields.at(-1)], ex.name) > 0;
  if (!needed) return alert('Enter your numbers for this set first.');
  set.done = true;
  if (timer?.set === set) setTimer(null); // checked off by hand
  if (!activity) startRest(+ex.rest || 0);
  const value = s => ({ weight: toNumber('weight', s.weight), reps: toNumber('reps', s.reps) });
  const earlier = [
    ...C.exerciseHistory(S.workouts, ex.name).flatMap(h => h.sets),
    ...S.active.exercises.filter(e => e.name === ex.name).flatMap(e => e.sets).filter(s => s.done && s !== set).map(value),
  ];
  const record = F.recordBroken(earlier, value(set), type);
  if (record) toast(`${record}: ${setText(type, value(set))}`);
}

function finish() {
  const a = S.active;
  const exercises = a.exercises.map(ex => ({
    name: ex.name, note: ex.note ?? '',
    sets: ex.sets.filter(s => s.done).map(s => Object.fromEntries(['weight', 'reps', 'distance', 'seconds', 'speed', 'incline']
      .map(f => [f, toNumber(f, s[f], ex.name)]).filter(([f, v]) => v || !['speed', 'incline'].includes(f)))),
  })).filter(e => e.sets.length);
  if (!exercises.length) return alert('Check off at least one set, or cancel the workout.');
  const open_ = a.exercises.flatMap(e => e.sets).filter(s => !s.done).length;
  if (open_ && !confirm(`${open_} unchecked sets will not be saved. Finish?`)) return;
  const done = { id: C.uid(), name: a.name, date: a.date, duration: Math.round((Date.now() - a.startedAt) / 1000), exercises };
  const summary = F.summarize(S.workouts, done, typeOf);
  S.workouts = C.mergeWorkouts(S.workouts, [done]);
  const r = S.routines.find(x => x.id === a.routineId);
  if (r) {
    a.exercises.forEach((ex, i) => {
      if (!ex.raised) return;
      const same = r.exercises.filter(e => e.name === ex.name);
      const target = same[occurrence(a.exercises, i)] ?? same[0];
      if (target) Object.assign(target, { reps: ex.reps ?? '', ...(ex.duration && { duration: ex.duration }) });
    });
    const shape = list => JSON.stringify(list.map(e => [e.name, isActivity(e.name) ? 1 : +e.sets || e.sets.length]));
    const now = a.exercises.map(e => [e.name, e.sets.length]);
    if (shape(r.exercises) !== JSON.stringify(now) && confirm(`Update the "${r.name}" template to match the exercises and sets you just did?`)) {
      r.exercises = a.exercises.map(({ sets, planned, raised, reps = '', note = '', rest = 120, ...e }) => ({ ...e, reps, note, rest, sets: sets.length }));
    }
  }
  S.active = null;
  setTimer(null);
  persist();
  tab = 'history';
  closeAll();
  window.scrollTo(0, 0);
  open({ kind: 'summary', name: done.name, summary, workout: done });
}

/* ---------- rest timer ---------- */
// Keep the screen on while a timer runs; a locked phone cannot ding.
async function keepAwake(on) {
  if (!on) { wakeLock?.release().catch(() => {}); wakeLock = null; return; }
  try { wakeLock = await navigator.wakeLock?.request('screen'); } catch { /* not supported or low battery */ }
}
function setTimer(next) {
  timer = next;
  keepAwake(!!timer);
  tick();
}
function startRest(seconds) {
  // A running exercise timer is never replaced by a rest.
  if (timer?.kind === 'work' || timer?.kind === 'ready') return;
  Timer.unlockSound();
  setTimer(seconds ? Timer.startTimer(seconds, Date.now(), { kind: 'rest' }) : null);
}

// Where a set sits now, since rows can be deleted while its timer runs.
function findSet(set) {
  const i = S.active?.exercises.findIndex(e => e.sets.includes(set)) ?? -1;
  return i < 0 ? null : [i, S.active.exercises[i].sets.indexOf(set)];
}
const timeText = (seconds, name) => (isHold(name) ? String(seconds) : clock(seconds));

function startWork(i, j) {
  const ex = S.active.exercises[i], set = ex.sets[j];
  const last = C.previousSets(S.workouts, ex.name, occurrence(S.active.exercises, i))[j]?.seconds;
  const seconds = toNumber('seconds', set.seconds, ex.name) || last || 0;
  if (!seconds) return alert('Enter how long to time first.');
  set.seconds = timeText(seconds, ex.name);
  Timer.unlockSound();
  setTimer(Timer.startTimer(Timer.READY_SECONDS, Date.now(), { kind: 'ready', work: seconds, set, name: ex.name }));
  persist();
  render();
}

function timerDone() {
  const done = timer;
  if (done.kind === 'ready') {
    Timer.go();
    return setTimer(Timer.afterReady(done));
  }
  Timer.ding();
  setTimer(null);
  const at = done.kind === 'work' && findSet(done.set);
  if (!at) return;
  done.set.seconds = timeText(Timer.secondsDone(done, done.end), done.name);
  if (!done.set.done) check(...at); // also starts the rest
  persist();
  render();
}

// "Skip" on a rest, "Stop" on an exercise: stopping keeps the time done, unchecked.
function stopTimer() {
  const t = timer;
  setTimer(null);
  if (t?.kind !== 'work' || !findSet(t.set)) return;
  t.set.seconds = timeText(Timer.secondsDone(t, Date.now()), t.name);
  persist();
  render();
}

function tick() {
  const el = $('#elapsed');
  if (el && S.active) el.textContent = clock((Date.now() - S.active.startedAt) / 1000);
  if (timer && Date.now() >= timer.end) return timerDone();
  $('#timer').hidden = !timer;
  if (timer) {
    $('#left').textContent = clock(Timer.secondsLeft(timer, Date.now()));
    $('#timer-label').textContent = { rest: 'Rest', ready: 'Get ready', work: timer.name }[timer.kind];
    $('#timer-stop').textContent = timer.kind === 'rest' ? 'Skip' : 'Stop';
    $('#timer').classList.toggle('ready', timer.kind === 'ready');
  }
}

/* ---------- events ---------- */
const actions = {
  tab: d => { tab = d.tab; query = ''; closeAll(); window.scrollTo(0, 0); },
  close,
  preview: d => open({ kind: 'preview', id: d.id }),
  presets: () => open({ kind: 'presets' }),
  start: d => { stack.length = 0; sheet = null; startWorkout(S.routines.find(r => r.id === d.id)); },
  empty: () => startWorkout(null),
  resume: () => open({ kind: 'workout' }),
  edit: d => open({ kind: 'editor', draft: structuredClone(S.routines.find(r => r.id === d.id)) }),
  'new-routine': () => open({ kind: 'editor', draft: { id: C.uid(), group: 'mine', name: 'New template', exercises: [] } }),
  'save-routine': () => {
    const r = sheet.draft;
    r.name = r.name.trim() || 'Untitled';
    const i = S.routines.findIndex(x => x.id === r.id);
    if (i < 0) S.routines.push(r); else S.routines[i] = r;
    persist(); close();
  },
  duplicate: () => { S.routines.push({ ...structuredClone(sheet.draft), id: C.uid(), group: 'mine', name: sheet.draft.name + ' copy', days: undefined }); persist(); close(); },
  'delete-routine': () => { if (confirm(`Delete "${sheet.draft.name}"? Your history stays.`)) { S.routines = S.routines.filter(r => r.id !== sheet.draft.id); persist(); closeAll(); } },
  move: d => {
    const list = sheet.draft.exercises, i = +d.i, j = i + +d.step;
    if (j >= 0 && j < list.length) [list[i], list[j]] = [list[j], list[i]];
    render();
  },
  'remove-routine-ex': d => { sheet.draft.exercises.splice(+d.i, 1); render(); },
  pick: d => open({ kind: 'picker', target: d.target }),
  choose: d => {
    const target = sheet.target;
    const ex = { name: d.name, reps: '', note: '', rest: 120 };
    sheet = stack.pop();
    if (target === 'routine') sheet.draft.exercises.push({ ...ex, sets: 3 });
    else { S.active.exercises.push({ ...ex, planned: isActivity(d.name) ? 1 : 3, sets: isActivity(d.name) ? newSets(1) : newSets(3) }); persist(); }
    query = ''; render();
    if (target !== 'routine') document.querySelector('#sheet section:last-of-type')?.scrollIntoView({ block: 'center' });
  },
  'new-exercise': () => {
    const name = prompt('Exercise name')?.trim();
    if (!name) return;
    const type = prompt(`Track as: ${Object.keys(C.TYPES).join(', ')}`, C.guessType(name))?.trim().toLowerCase();
    if (!type) return;
    if (!C.TYPES[type]) return alert('Unknown type.');
    if (!allNames().includes(name)) S.custom.push(name);
    S.types[name] = type;
    query = name; persist(); render();
  },
  'add-set': d => { S.active.exercises[+d.i].sets.push({ done: false }); persist(); render(); },
  'del-set': d => { if (confirm(`Delete set ${+d.j + 1}?`)) { S.active.exercises[+d.i].sets.splice(+d.j, 1); persist(); render(); } },
  'swipe-set': d => { S.active.exercises[+d.i].sets.splice(+d.j, 1); persist(); render(); },
  'swipe-exercise': d => {
    const ex = S.active.exercises[+d.i];
    if (ex.sets.some(s => s.done) && !confirm(`Remove ${ex.name}? Its checked sets will be lost.`)) return;
    S.active.exercises.splice(+d.i, 1);
    persist(); render();
  },
  'swipe-routine': d => {
    const r = S.routines.find(x => x.id === d.id);
    if (!confirm(`Delete "${r.name}"? Your history stays.`)) return;
    S.routines = S.routines.filter(x => x !== r);
    persist(); render();
  },
  'restore-presets': () => { S.routines.push(...missingPresets()); persist(); render(); },
  check: d => { check(+d.i, +d.j); persist(); render(); },
  finish,
  cancel: () => { if (confirm('Cancel this workout? Nothing will be saved.')) { S.active = null; setTimer(null); persist(); closeAll(); } },
  'add-time': d => { if (timer) { timer = Timer.adjust(timer, +d.s); tick(); } },
  'stop-timer': stopTimer,
  'start-timer': d => startWork(+d.i, +d.j),
  exercise: d => open({ kind: 'exercise', name: d.name, view: 'Records' }),
  range: d => setRange(+d.i),
  'view-tab': d => { sheet.view = d.view; render(); },
  view: d => open({ kind: 'workoutView', id: d.id }),
  'delete-workout': () => { if (confirm('Delete this workout permanently?')) { S.workouts = S.workouts.filter(w => w.id !== sheet.id); persist(); close(); } },
  'save-as-routine': () => {
    const w = S.workouts.find(x => x.id === sheet.id);
    S.routines.push({ id: C.uid(), group: 'mine', name: w.name, exercises: w.exercises.map(e => ({ name: e.name, note: e.note ?? '', reps: '', rest: 120, sets: e.sets.length })) });
    persist(); tab = 'start'; closeAll();
  },
  month: d => { month = new Date(month.getFullYear(), month.getMonth() + +d.step, 1); render(); },
  sync: () => syncNow(),
  week: () => {
    const saved = Week.current(S.routines);
    open({ kind: 'week', plan: Object.keys(saved).length ? saved : Week.guess(S.routines) });
  },
  'save-week': () => { Week.apply(S.routines, sheet.plan); persist(); close(); },
  'account-mode': d => { accountMode = d.mode; accountNote = ''; render(); },
  'sign-out': () => { if (confirm('Sign out? Your data stays on this device.')) { cloud.signOut(); syncNote = ''; accountMode = 'signin'; accountNote = ''; render(); } },
  'use-suggestion': d => {
    const i = +d.i, ex = S.active.exercises[i];
    const step = nextStep(i, C.previousSets(S.workouts, ex.name, occurrence(S.active.exercises, i)));
    if (!step) return;
    const [field, value] = step.seconds ? ['seconds', step.seconds] : step.reps ? ['reps', step.reps] : ['weight', step.weight];
    for (const s of ex.sets) if (!s.done) s[field] = String(value);
    // Time and bodyweight goals move up too; finishing saves them to the template.
    if (step.seconds) { ex.duration = String(value); ex.raised = true; }
    if (step.reps) { ex.reps = F.raiseReps(ex.reps, value); ex.raised = true; }
    persist(); render();
  },
  plates: d => {
    const ex = S.active.exercises[+d.i];
    const next = ex.sets.find(s => !s.done) ?? ex.sets.at(-1);
    const prev = C.previousSets(S.workouts, ex.name, occurrence(S.active.exercises, +d.i));
    open({ kind: 'plates', name: ex.name, bar: barOf(ex.name), total: toNumber('weight', next?.weight) || prev[0]?.weight || 0 });
  },
  'delete-weight': d => { if (confirm('Delete this entry?')) { S.bodyweight = S.bodyweight.filter(b => b.id !== d.id); persist(); render(); } },
  export: async () => {
    const file = new File([JSON.stringify(S)], `setlog-backup-${C.dayKey(C.formatLocal(new Date()))}.json`, { type: 'application/json' });
    if (navigator.canShare?.({ files: [file] })) return navigator.share({ files: [file] }).catch(() => {});
    const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(file), download: file.name });
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  },
  erase: () => { if (confirm('Erase every workout and template on this device? Anything already synced stays in your account.')) { cloud?.signOut(); cloud?.forget(); erase(); S = load(); setTimer(null); closeAll(); } },
};

document.addEventListener('click', e => {
  const el = e.target.closest('[data-act]');
  if (el) actions[el.dataset.act](el.dataset);
});

// Swipe right on a set.
Swipe.attach(document.body, (act, d) => {
  if (!S.active.exercises[+d.i].sets[+d.j].done) actions[act](d);
});

document.addEventListener('input', e => {
  const t = e.target, d = t.dataset;
  if (t.id === 'search') { query = t.value; $('#list').innerHTML = exerciseList(sheet?.kind === 'picker' ? 'choose' : 'exercise'); }
  else if (d.range !== undefined) setRange(+t.value);
  else if (d.plate) {
    sheet[d.plate] = toNumber('weight', t.value);
    if (d.plate === 'bar') { S.bars[sheet.name] = sheet.bar; persist(); }
    $('#plate-result').innerHTML = plateResult(F.plates(sheet.total, sheet.bar));
  }
  else if (d.f) { S.active.exercises[+d.i].sets[+d.j][d.f] = t.value; persist(); }
  else if (d.r) {
    const obj = d.i === undefined ? sheet.draft : sheet.draft.exercises[+d.i];
    obj[d.r] = d.r === 'sets' || d.r === 'rest' ? Math.max(0, parseInt(t.value, 10) || 0) : t.value;
  }
});

document.addEventListener('change', async e => {
  const t = e.target;
  if (t.dataset.day) { sheet.plan[t.dataset.day] = t.value; return; }
  if (t.dataset.muscle) { S.muscles[t.dataset.muscle] = t.value; persist(); render(); return; }
  if (t.dataset.type) { S.types[t.dataset.type] = t.value; persist(); render(); return; }
  if (t.id !== 'csv' && t.id !== 'restore') return;
  const file = t.files[0];
  if (!file) return;
  try {
    const text = await file.text();
    if (t.id === 'csv') {
      const before = S.workouts.length;
      S.workouts = C.mergeWorkouts(S.workouts, C.importStrongCSV(text));
      alert(`Imported ${S.workouts.length - before} workouts.`);
    } else {
      const data = validate(JSON.parse(text));
      if (!confirm('Replace everything on this device with this backup?')) return;
      S = data;
      cloud?.forget();
    }
    persist(); render();
  } catch (err) {
    alert('Could not read that file: ' + err.message);
  }
});

document.addEventListener('submit', async e => {
  if (e.target.id === 'weigh') {
    e.preventDefault();
    const weight = toNumber('weight', new FormData(e.target).get('weight'));
    if (!weight) return alert('Enter your weight as a number.');
    const id = C.dayKey(C.formatLocal(new Date()));
    S.bodyweight = [...S.bodyweight.filter(b => b.id !== id), { id, weight }].sort((a, b) => a.id.localeCompare(b.id));
    persist(); render();
    return;
  }
  const id = e.target.id;
  if (!['signin', 'signup', 'password'].includes(id)) return;
  e.preventDefault();
  const form = new FormData(e.target), button = e.target.querySelector('button');
  if (button.disabled) return;
  if (id === 'password' && form.get('password') !== form.get('again')) return say('The two passwords do not match.');
  button.disabled = true;
  say('One moment…');
  try {
    if (id === 'password') {
      await cloud.changePassword(form.get('password'));
      accountMode = 'signin';
      accountNote = 'Password changed.';
      return render();
    }
    const before = cloud.snapshot(), email = form.get('email').trim();
    const session = id === 'signup'
      ? await cloud.signUp(email, form.get('password'), form.get('invite').trim())
      : await cloud.signIn(email, form.get('password'));
    if (before.owner && before.owner !== session.user
      && !confirm('This phone holds data from another account. Add it to this one?')) {
      cloud.restore(before);
      button.disabled = false;
      return say('Signed out. Nothing was copied.');
    }
  } catch (err) {
    button.disabled = false;
    return say(err.message);
  }
  accountMode = 'signin';
  accountNote = '';
  syncNote = '';
  render();
  await syncNow();
  render();
});

window.addEventListener('online', () => queueSync(0));
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible') return;
  if (!sheet && tab === 'start') render(); // the day may have changed
  queueSync(0);
});
queueSync(0);

setInterval(tick, 250);
render();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js');
navigator.storage?.persist?.();
