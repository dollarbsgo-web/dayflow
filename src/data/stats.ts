import { addDays, addMonths, dateOf, diffDays, endOfMonth, range, startOfMonth, startOfWeek, toTs, today, weekday, type DateStr } from '../lib/date';
import type { Data } from './store';
import { completions, tasksBetween } from './tasks';
import { perDay, within } from './timers';
import { doneDays, habitRate, streaks } from './habits';

export type Preset = 'today' | 'week' | 'month' | 'year' | 'custom';
export type Span = { from: DateStr; to: DateStr };
export function presetSpan(p: Preset, weekStart: number, custom: Span): Span {
  const t = today();
  if (p === 'today') return { from: t, to: t };
  if (p === 'week') { const w = startOfWeek(t, weekStart); return { from: w, to: addDays(w, 6) }; }
  if (p === 'month') return { from: startOfMonth(t), to: endOfMonth(t) };
  if (p === 'year') return { from: t.slice(0, 4) + '-01-01', to: t.slice(0, 4) + '-12-31' };
  return custom.from <= custom.to ? custom : { from: custom.to, to: custom.from };
}
/** The equally long stretch just before; weeks, months and years compare with the previous one. */
export function previousSpan(p: Preset, s: Span): Span {
  if (p === 'month') return { from: addMonths(s.from, -1), to: endOfMonth(addMonths(s.from, -1)) };
  if (p === 'year') { const y = +s.from.slice(0, 4) - 1; return { from: `${y}-01-01`, to: `${y}-12-31` }; }
  const n = diffDays(s.from, s.to) + 1;
  return { from: addDays(s.from, -n), to: addDays(s.from, -1) };
}
export type Bucket = { from: DateStr; to: DateStr };
/** Days for short ranges, weeks for medium ones, months for long ones. */
export function buckets(s: Span): Bucket[] {
  const n = diffDays(s.from, s.to) + 1;
  if (n <= 31) return range(s.from, s.to).map((d) => ({ from: d, to: d }));
  const out: Bucket[] = [];
  for (let a = s.from; a <= s.to;) {
    const e = n <= 120 ? addDays(a, 6) : endOfMonth(a), b = e < s.to ? e : s.to;
    out.push({ from: a, to: b });
    a = addDays(b, 1);
  }
  return out;
}
const inSpan = (s: Span) => { const a = toTs(s.from), b = toTs(addDays(s.to, 1)); return { a, b, has: (t: number) => t >= a && t < b }; };

export function taskStats(d: Data, s: Span) {
  const all = tasksBetween(d, s.from, s.to, true).filter((t) => !t.archivedAt || t.done);
  const done = all.filter((t) => t.done).length, overdue = all.filter((t) => t.overdue).length;
  return { total: all.length, done, overdue, pending: all.length - done, rate: all.length ? Math.round((done / all.length) * 100) : null };
}
export function completedIn(d: Data, s: Span) { const w = inSpan(s); return completions(d).filter((c) => w.has(c.at)); }
export function trackedIn(d: Data, s: Span) { const w = inSpan(s); return d.timeSessions.reduce((n, x) => n + within(x.segments, w.a, w.b), 0); }

export type Row = { key: string; label: string; ms: number };
export function trackedBy(d: Data, s: Span, by: 'category' | 'task' | 'project', none: string): Row[] {
  const w = inSpan(s), m = new Map<string, Row>();
  const cats = new Map(d.categories.map((c) => [c.id, c.name])), tasks = new Map(d.tasks.map((t) => [t.id, t.title]));
  for (const x of d.timeSessions) {
    const ms = within(x.segments, w.a, w.b);
    if (!ms) continue;
    const key = by === 'category' ? x.categoryId : by === 'task' ? x.taskId ?? '' : x.project;
    const label = by === 'category' ? cats.get(key) ?? 'Other' : by === 'task' ? tasks.get(key) ?? none : key || none;
    const r = m.get(key) ?? { key, label, ms: 0 };
    r.ms += ms; m.set(key, r);
  }
  return [...m.values()].sort((a, b) => b.ms - a.ms);
}
export function focusStats(d: Data, s: Span) {
  const w = inSpan(s), f = d.focusSessions.filter((x) => x.type === 'focus');
  const ms = f.reduce((n, x) => n + within(x.segments, w.a, w.b), 0);
  const ended = f.filter((x) => w.has(x.end)), completed = ended.filter((x) => x.status === 'completed').length;
  return { ms, completed, avg: ended.length ? ended.reduce((n, x) => n + x.actualMs, 0) / ended.length : null, count: ended.length };
}
export function focusByDay(d: Data) {
  const m = new Map<string, number>();
  for (const x of d.focusSessions) if (x.type === 'focus') for (const [k, v] of perDay(x.segments)) m.set(k, (m.get(k) ?? 0) + v);
  return m;
}
export const focusOn = (d: Data, day: DateStr) => focusStats(d, { from: day, to: day });
export function habitStats(d: Data, s: Span) {
  let done = 0, due = 0;
  const each = d.habits.map((h) => {
    const set = doneDays(d, h), r = habitRate(h, set, s.from, s.to);
    done += r.done; due += r.due;
    return { h, ...streaks(h, set), done: r.done, due: r.due };
  });
  // Consistency: of the days so far with a habit due, how many had at least one check-in.
  const sets = d.habits.map((h) => doneDays(d, h));
  const last = s.to < today() ? s.to : today();
  const began = d.habits.length ? [...d.habits.map((h) => dateOf(h.createdAt)), ...sets.flatMap((x) => [...x])].sort()[0] : last;
  const days = s.from <= last ? range(s.from > began ? s.from : began, last) : [];
  const active = days.filter((x) => sets.some((y) => y.has(x))).length;
  return { each, rate: due ? Math.round((done / due) * 100) : null, consistency: days.length && d.habits.length ? Math.round((active / days.length) * 100) : null,
    current: Math.max(0, ...each.map((e) => e.current)), best: Math.max(0, ...each.map((e) => e.best)) };
}
/** Weekday and hour with the most completed tasks; null until something is completed. Ties take the earliest. */
export function peaks(d: Data, s: Span) {
  const c = completedIn(d, s);
  if (!c.length) return null;
  const wd = Array(7).fill(0), hr = Array(24).fill(0);
  for (const x of c) { wd[weekday(dateOf(x.at))]++; hr[new Date(x.at).getHours()]++; }
  const dMax = Math.max(...wd), hMax = Math.max(...hr);
  return { day: wd.indexOf(dMax), dayCount: dMax, hour: hr.indexOf(hMax), hourCount: hMax };
}
export function series(d: Data, s: Span, metric: 'tasks' | 'focus' | 'tracked') {
  return buckets(s).map((b) => ({ ...b, value: metric === 'tasks' ? completedIn(d, b).length : metric === 'focus' ? focusStats(d, b).ms : trackedIn(d, b) }));
}
