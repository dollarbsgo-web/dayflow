import { addDays, addMonths, dateOf, isBetween, range, startOfWeek, today, weekday, type DateStr } from '../lib/date';
import { commit, getData, getSettings, serial, type Data } from './store';
import type { Goal, Habit } from './types';
import { completions } from './tasks';

export const logId = (h: string, d: DateStr) => `${h}@${d}`;
export const countOn = (d: Data, h: Habit, day: DateStr) => d.habitLogs.find((l) => l.id === logId(h.id, day))?.count ?? 0;
export const isScheduled = (h: Habit, day: DateStr) => h.frequency !== 'weekdays' || h.weekdays.includes(weekday(day));
export const doneDays = (d: Data, h: Habit) => new Set(d.habitLogs.filter((l) => l.habitId === h.id && l.count >= h.dailyTarget).map((l) => l.date));

export function setCount(h: Habit, day: DateStr, count: number) {
  const id = logId(h.id, day);
  return commit([count <= 0 ? { t: 'habitLogs', del: id } : { t: 'habitLogs', put: { id, habitId: h.id, date: day, count, completedAt: Date.now() } }]);
}
/** One tap adds one towards the daily target; a tap on a finished day clears it. */
export const tapHabit = (h: Habit, day: DateStr) => serial(async () => { const n = countOn(getData(), h, day); return setCount(h, day, n >= h.dailyTarget ? 0 : n + 1); });

/**
 * Streaks follow the habit's own schedule: unscheduled days are skipped, and today (or this week)
 * doesn't break a streak while there is still time. Weekly habits count weeks that met their target.
 */
export function streaks(h: Habit, done: Set<DateStr>, weekStart = getSettings().weekStart, now = today()): { current: number; best: number } {
  if (!done.size) return { current: 0, best: 0 };
  const first = [...done].sort()[0];
  let best = 0, run = 0, current = 0;
  if (h.frequency === 'weekly') {
    const thisWeek = startOfWeek(now, weekStart);
    for (let w = startOfWeek(first, weekStart); w <= thisWeek; w = addDays(w, 7)) {
      const n = range(w, addDays(w, 6)).filter((x) => done.has(x)).length;
      if (n >= h.weeklyTarget) run++;
      else if (w !== thisWeek) run = 0;
      best = Math.max(best, run);
    }
    return { current: run, best };
  }
  for (let x = first; x <= now; x = addDays(x, 1)) {
    if (!isScheduled(h, x)) continue;
    if (done.has(x)) run++;
    else if (x !== now) run = 0;
    best = Math.max(best, run);
  }
  current = run;
  return { current, best };
}
/** Share of expected check-ins that happened. Counting starts on the day the habit began. */
export function habitRate(h: Habit, done: Set<DateStr>, from: DateStr, to: DateStr): { done: number; due: number } {
  const first = [...done].sort()[0], made = dateOf(h.createdAt);
  const a = [from, first && first < made ? first : made].sort()[1], b = to < today() ? to : today();
  if (a > b) return { done: 0, due: 0 };
  const days = range(a, b);
  if (h.frequency === 'weekly') {
    const weeks = new Map<string, { hit: number; days: number }>();
    for (const x of days) { const k = startOfWeek(x, getSettings().weekStart), w = weeks.get(k) ?? { hit: 0, days: 0 }; w.days++; if (done.has(x)) w.hit++; weeks.set(k, w); }
    let n = 0, due = 0;
    for (const w of weeks.values()) { const t = Math.min(h.weeklyTarget, w.days); due += t; n += Math.min(w.hit, t); }
    return { done: n, due };
  }
  const due = days.filter((x) => isScheduled(h, x));
  return { done: due.filter((x) => done.has(x)).length, due: due.length };
}
export const habitsFor = (d: Data, day: DateStr) => d.habits.filter((h) => isScheduled(h, day)).sort((a, b) => a.createdAt - b.createdAt);
export const habitDone = (d: Data, h: Habit, day: DateStr) => countOn(d, h, day) >= h.dailyTarget;

// ---- goals ----
export function goalProgress(d: Data, g: Goal): { value: number; target: number; pct: number; done: boolean } {
  let value = g.current, target = g.target;
  if (g.progressFrom === 'milestones') { const m = d.milestones.filter((x) => x.goalId === g.id); value = m.filter((x) => x.done).length; target = m.length; }
  if (g.progressFrom === 'tasks') value = completions(d).filter((c) => c.task.goalId === g.id).length;
  const pct = target > 0 ? Math.min(100, Math.max(0, Math.round((value / target) * 100))) : 0;
  return { value, target, pct, done: target > 0 && value >= target };
}
export function goalPeriod(type: Goal['type'], start: DateStr): DateStr | null {
  const [y] = start.split('-');
  switch (type) {
    case 'daily': return start;
    case 'weekly': return addDays(start, 6);
    case 'monthly': return addDays(addMonths(start, 1), -1);
    case 'yearly': return `${y}-12-31`;
    default: return null;
  }
}
export { isBetween };
