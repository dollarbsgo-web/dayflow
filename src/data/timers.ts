import { commit, getData, getSettings, kvGet, kvSet, serial, uid } from './store';
import type { ActiveFocus, ActiveTimer, FocusSession, FocusType, Segment, TimeSession } from './types';
import type { Op } from './db';
import { dateOf, toTs, addDays } from '../lib/date';

type Live = { segments: { s: number; e: number | null }[] };
/** Elapsed time comes from stored timestamps only, so closing the app never loses or adds time. */
export const elapsed = (a: Live, now = Date.now()) => a.segments.reduce((n, g) => n + Math.max(0, (g.e ?? now) - g.s), 0);
export const running = (a: Live) => a.segments.at(-1)?.e == null;
const close = <T extends Live>(a: T, at: number): T => ({ ...a, segments: a.segments.map((g) => (g.e == null ? { ...g, e: Math.max(g.s, at) } : g)) });
const reopen = <T extends Live>(a: T): T => (running(a) ? a : { ...a, segments: [...a.segments, { s: Date.now(), e: null }] });
export const totalOf = (g: Segment[]) => g.reduce((n, x) => n + x.e - x.s, 0);

/** Splits work across midnights so each calendar day only counts its own minutes. */
export function perDay(segments: Segment[]): Map<string, number> {
  const m = new Map<string, number>();
  for (const { s, e } of segments) {
    for (let a = s; a < e;) {
      const d = dateOf(a), b = Math.min(e, toTs(addDays(d, 1)));
      m.set(d, (m.get(d) ?? 0) + b - a);
      a = b;
    }
  }
  return m;
}
/** Time that falls between two moments. */
export const within = (segments: Segment[], from: number, to: number) => segments.reduce((n, g) => n + Math.max(0, Math.min(g.e, to) - Math.max(g.s, from)), 0);

// ---- time tracker ----
export const getTimer = () => kvGet<ActiveTimer>('timer');
export type TimerInfo = Pick<ActiveTimer, 'activity' | 'taskId' | 'categoryId' | 'project' | 'description'>;
export async function startTimer(info: TimerInfo) {
  if (getTimer()) throw new Error('A timer is already running');
  await kvSet('timer', { ...info, id: uid(), startedAt: Date.now(), segments: [{ s: Date.now(), e: null }] } satisfies ActiveTimer);
}
export const pauseTimer = () => serial(async () => { const t = getTimer(); if (t) await kvSet('timer', close(t, Date.now())); });
export const resumeTimer = () => serial(async () => { const t = getTimer(); if (t) await kvSet('timer', reopen(t)); });
export const updateTimer = (p: Partial<TimerInfo>) => serial(async () => { const t = getTimer(); if (t) await kvSet('timer', { ...t, ...p }); });
export const discardTimer = () => kvSet('timer', null);
export async function stopTimer(): Promise<TimeSession | null> {
  const t0 = getTimer();
  if (!t0) return null;
  const now = Date.now(), t = close(t0, now);
  const segments = (t.segments as Segment[]).filter((g) => g.e > g.s);
  const duration = totalOf(segments);
  if (duration < 1000) { await discardTimer(); return null; }
  const end = segments.at(-1)!.e;
  const rec: TimeSession = {
    id: t.id, taskId: t.taskId, activity: t.activity, categoryId: t.categoryId, project: t.project, start: t.startedAt, end, segments,
    duration, pausedMs: Math.max(0, end - t.startedAt - duration), description: t.description, manual: false, createdAt: now,
  };
  // Saving the session and clearing the running timer happen together, so neither can be lost or doubled.
  await commit([{ t: 'timeSessions', put: rec }, { t: 'kv', del: 'timer' }]);
  return rec;
}

// ---- focus ----
export const getFocus = () => kvGet<ActiveFocus>('focus');
export const plannedFor = (type: FocusType) => { const s = getSettings(); return (type === 'focus' ? s.focusMin : type === 'short' ? s.shortMin : s.longMin) * 60000; };
export const remaining = (f: ActiveFocus, now = Date.now()) => Math.max(0, f.plannedMs - elapsed(f, now));
export async function startFocus(type: FocusType, task?: { id: string; title: string } | null) {
  if (getFocus()) throw new Error('A focus session is already running');
  const now = Date.now();
  await kvSet('focus', { id: uid(), type, plannedMs: plannedFor(type), taskId: task?.id ?? null, taskTitle: task?.title ?? '', startedAt: now, segments: [{ s: now, e: null }] } satisfies ActiveFocus);
}
export const pauseFocus = () => serial(async () => { const f = getFocus(); if (f) await kvSet('focus', close(f, Date.now())); });
export const resumeFocus = () => serial(async () => { const f = getFocus(); if (f) await kvSet('focus', reopen(f)); });
export const restartFocus = () => serial(async () => { const f = getFocus(); if (f) await kvSet('focus', { ...f, startedAt: Date.now(), segments: [{ s: Date.now(), e: null }] }); });

const focusRecord = (f: ActiveFocus, segments: Segment[], status: FocusSession['status']): FocusSession => ({
  id: f.id, taskId: f.taskId, taskTitle: f.taskTitle, type: f.type, plannedMs: f.plannedMs, actualMs: totalOf(segments),
  start: f.startedAt, end: segments.at(-1)?.e ?? f.startedAt, segments, status,
});
/** Ends early. Under a minute isn't recorded. */
export async function endFocus(): Promise<FocusSession | null> {
  const f = getFocus();
  if (!f) return null;
  const segs = (close(f, Date.now()).segments as Segment[]).filter((g) => g.e > g.s);
  const rec = focusRecord(f, segs, 'ended');
  const save = rec.actualMs >= 60000;
  await commit([...(save ? [{ t: 'focusSessions', put: rec } as Op] : []), { t: 'kv', del: 'focus' }]);
  return save ? rec : null;
}
let finishing = '';
/** Records a session whose time is up, at the exact moment it ran out, even if the app was closed then. */
export async function finishDueFocus(now = Date.now()): Promise<FocusSession | null> {
  const f = getFocus();
  if (!f || elapsed(f, now) < f.plannedMs || finishing === f.id) return null;
  finishing = f.id;
  try {
    let left = f.plannedMs;
    const segs: Segment[] = [];
    for (const g of f.segments) {
      if (left <= 0) break;
      const len = Math.min(left, (g.e ?? now) - g.s);
      if (len > 0) segs.push({ s: g.s, e: g.s + len });
      left -= len;
    }
    const rec = focusRecord(f, segs, 'completed');
    await commit([{ t: 'focusSessions', put: rec }, { t: 'kv', del: 'focus' }]);
    return rec;
  } finally { finishing = ''; }
}
export const focusDoneToday = (day = dateOf(Date.now())) => getData().focusSessions.filter((s) => s.type === 'focus' && s.status === 'completed' && dateOf(s.end) === day).length;
export const nextFocusType = (after: FocusType): FocusType => (after !== 'focus' ? 'focus' : focusDoneToday() % Math.max(1, getSettings().longEvery) === 0 ? 'long' : 'short');
