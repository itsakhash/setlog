// Weekly schedule. Each template carries the weekdays it is planned on
// (0 = Sunday, like Date.getDay), so it syncs along with the template.

export const WEEK = [1, 2, 3, 4, 5, 6, 0]; // Monday first
export const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export const shortDay = d => DAY_NAMES[d].slice(0, 3);

export const routineFor = (routines, day) => routines.find(r => r.days?.includes(day)) ?? null;

/** {day: routineId} for the days that have a template. */
export function current(routines) {
  const plan = {};
  for (const day of WEEK) {
    const r = routineFor(routines, day);
    if (r) plan[day] = r.id;
  }
  return plan;
}

/** A first guess from template names such as "Monday Push" or "Legs (Sun)". */
export function guess(routines) {
  const plan = {};
  for (const day of WEEK) {
    const full = DAY_NAMES[day], short = full.slice(0, 3);
    const pattern = new RegExp(`\\b(${full}|${short}|${day === 2 ? 'Tues' : day === 4 ? 'Thurs|Thur' : short})\\b`, 'i');
    const r = routines.find(x => x.group === 'mine' && pattern.test(x.name));
    if (r) plan[day] = r.id;
  }
  return plan;
}

/** Writes the plan onto the templates. Only templates whose days change are touched. */
export function apply(routines, plan) {
  for (const r of routines) {
    const days = WEEK.filter(d => plan[d] === r.id);
    if ((r.days ?? []).join() === days.join()) continue;
    if (days.length) r.days = days;
    else delete r.days;
  }
}
