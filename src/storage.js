import { MY_ROUTINES, PRESETS } from './presets.js';

const KEY = 'setlog.v1';
export const fresh = () => ({ workouts: [], routines: structuredClone([...MY_ROUTINES, ...PRESETS]), types: {}, muscles: {}, bars: {}, bodyweight: [], custom: [], active: null });

/** Throws if the data is not a Setlog backup. */
export function validate(data) {
  if (!data || !Array.isArray(data.workouts) || !Array.isArray(data.routines)) throw new Error('Not a Setlog backup file');
  return { ...fresh(), ...data };
}

export function load(store = globalThis.localStorage) {
  const raw = store.getItem(KEY);
  if (!raw) return fresh();
  try {
    return validate(JSON.parse(raw));
  } catch {
    store.setItem(KEY + '.damaged', raw); // keep it rather than overwrite it
    store.removeItem('setlog.sync'); // or sync would delete everything in the cloud
    return fresh();
  }
}

export function save(state, store = globalThis.localStorage) {
  store.setItem(KEY, JSON.stringify(state));
}

export function erase(store = globalThis.localStorage) {
  store.removeItem(KEY);
}
