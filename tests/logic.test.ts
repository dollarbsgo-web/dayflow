import 'fake-indexeddb/auto';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { addDays, addMonths, startOfWeek, toTs, weekday } from '../src/lib/date';
import { nextOccurrence, occurrences } from '../src/lib/recur';
import { commit, DEFAULT_CATEGORIES, getData, getSettings, init, saveSettings } from '../src/data/store';
import { TABLES, readAll } from '../src/data/db';
import * as T from '../src/data/tasks';
import * as M from '../src/data/timers';
import { goalProgress, habitRate, setCount, streaks, tapHabit } from '../src/data/habits';
import { focusStats, habitStats, peaks, previousSpan, series, taskStats, trackedBy, trackedIn } from '../src/data/stats';
import { checkReminders, isQuiet, remindersBetween } from '../src/data/reminders';
import { exportCsv, makeBackup, mergeBackup, parseBackup, replaceWith } from '../src/data/backup';
import { bn } from '../src/lib/bn';
import { keys } from './keys';
import type { Goal, Habit } from '../src/data/types';

const at = (d: string, t = '10:00') => vi.setSystemTime(toTs(d, t));
const draft = (p: Partial<T.TaskDraft> = {}): T.TaskDraft => ({ title: 'Task', description: '', dueDate: '2026-03-10', startDate: null, startTime: null, endTime: null, priority: 'medium', categoryId: 'work', project: '', tags: [], reminder: null, rule: null, goalId: null, subs: [], ...p });
const habit = (p: Partial<Habit> = {}): Habit => ({ id: 'h', name: 'H', description: '', icon: 'star', color: '#8b3df5', frequency: 'daily', weekdays: [], dailyTarget: 1, weeklyTarget: 3, reminder: null, createdAt: toTs('2026-03-01'), ...p });
beforeAll(async () => { vi.useFakeTimers({ toFake: ['Date'] }); at('2026-03-10'); await init(); });
beforeEach(async () => { at('2026-03-10'); await commit(DEFAULT_CATEGORIES.map((c) => ({ t: 'categories', put: c })), [...TABLES]); });

describe('dates and recurrence', () => {
  it('handles month ends, leap years and weekdays', () => {
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
    expect(addDays('2026-03-28', 2)).toBe('2026-03-30'); // across a clock change in many zones
    expect(addMonths('2026-01-31', 1)).toBe('2026-02-28');
    expect(weekday('2026-03-10')).toBe(2);
    expect(startOfWeek('2026-03-10', 1)).toBe('2026-03-09');
    expect(startOfWeek('2026-03-10', 6)).toBe('2026-03-07');
  });
  it('keeps the 31st anchored', () => expect(occurrences({ freq: 'monthly', interval: 1 }, '2026-01-31', '2026-01-01', '2026-05-31')).toEqual(['2026-01-31', '2026-02-28', '2026-03-31', '2026-04-30', '2026-05-31']));
  it('keeps 29 February', () => expect(occurrences({ freq: 'yearly', interval: 1 }, '2024-02-29', '2024-01-01', '2028-12-31')).toEqual(['2024-02-29', '2025-02-28', '2026-02-28', '2027-02-28', '2028-02-29']));
  it('does intervals, weekdays and end dates', () => {
    expect(occurrences({ freq: 'daily', interval: 3 }, '2026-03-01', '2026-03-05', '2026-03-12')).toEqual(['2026-03-07', '2026-03-10']);
    expect(occurrences({ freq: 'weekly', interval: 2, weekdays: [1, 5] }, '2026-03-02', '2026-03-01', '2026-03-31')).toEqual(['2026-03-02', '2026-03-06', '2026-03-16', '2026-03-20', '2026-03-30']);
    expect(nextOccurrence({ freq: 'daily', interval: 1, until: '2026-03-05' }, '2026-03-01', '2026-03-06')).toBeNull();
  });
});
describe('tasks', () => {
  it('creates, completes, reopens, edits and deletes with undo', async () => {
    const id = await T.createTask(draft({ subs: [{ id: 's1', title: 'a' }] }));
    let i = T.getInst(getData(), id)!;
    await T.setDone(i, true); expect(T.getInst(getData(), id)!.done).toBe(true);
    await T.setDone(i, false); i = T.getInst(getData(), id)!; expect(i.done).toBe(false);
    await T.updateTask(i, draft({ title: 'New', dueDate: '2026-03-12' }), 'series');
    expect(T.getInst(getData(), id)).toMatchObject({ title: 'New', day: '2026-03-12' }); expect(getData().subtasks).toHaveLength(0);
    const undo = await T.deleteTask(T.getInst(getData(), id)!, 'series'); expect(getData().tasks).toHaveLength(0);
    await undo(); expect(getData().tasks).toHaveLength(1);
    expect((await readAll()).tasks).toHaveLength(1); // really on disk
  });
  it('completes one date of a series only, and never duplicates', async () => {
    await T.createTask(draft({ rule: { freq: 'daily', interval: 1 }, subs: [{ id: 's', title: 'x' }] }));
    const [a, b] = T.tasksBetween(getData(), '2026-03-10', '2026-03-11');
    await T.setDone(a, true); await T.toggleSub(a, T.subtasksOf(getData(), a)[0]);
    const now = T.tasksBetween(getData(), '2026-03-10', '2026-03-12');
    expect(now.map((x) => x.done)).toEqual([true, false, false]); expect(new Set(now.map((x) => x.key)).size).toBe(3);
    expect(T.subtasksOf(getData(), b)[0].checked).toBe(false);
    expect(T.taskView(getData(), 'all').map((x) => x.occ)).toEqual(['2026-03-11']);
  });
  it('edits, moves and deletes a single date', async () => {
    await T.createTask(draft({ rule: { freq: 'weekly', interval: 1 } }));
    const i = T.tasksBetween(getData(), '2026-03-17', '2026-03-17')[0];
    await T.updateTask(i, draft({ title: 'Moved', dueDate: '2026-03-19' }), 'one');
    expect(T.tasksBetween(getData(), '2026-03-15', '2026-03-25').map((x) => [x.day, x.title])).toEqual(expect.arrayContaining([['2026-03-24', 'Task'], ['2026-03-19', 'Moved']]));
    expect(T.tasksBetween(getData(), '2026-03-17', '2026-03-17')).toHaveLength(0);
    await T.deleteTask(T.tasksBetween(getData(), '2026-03-24', '2026-03-24')[0], 'one');
    expect(T.tasksBetween(getData(), '2026-03-20', '2026-03-31').map((x) => x.day)).toEqual(['2026-03-31']);
  });
  it('keeps finished dates when a series stops repeating', async () => {
    const id = await T.createTask(draft({ rule: { freq: 'daily', interval: 1 } }));
    await T.setDone(T.getInst(getData(), id + '@2026-03-10')!, true);
    await T.updateTask(T.masterTask(getData(), id)!, draft({ dueDate: '2026-03-20' }), 'series');
    expect(T.completions(getData())).toHaveLength(1); expect(getData().overrides).toHaveLength(0); expect(getData().tasks).toHaveLength(2);
  });
  it('sorts tasks into views and flags overdue', async () => {
    await T.createTask(draft({ title: 'late', dueDate: '2026-03-08' })); await T.createTask(draft({ title: 'now' })); await T.createTask(draft({ title: 'next', dueDate: '2026-03-15' }));
    await T.createTask(draft({ title: 'rep', dueDate: '2026-03-01', rule: { freq: 'daily', interval: 1 } })); await T.createTask(draft({ title: 'none', dueDate: null }));
    const v = (x: T.TaskView) => T.taskView(getData(), x).map((i) => i.title).sort();
    expect(v('today')).toEqual(['now', 'rep']); expect(v('overdue')).toEqual(['late', 'rep']); expect(v('upcoming')).toEqual(['next', 'rep']); expect(v('all')).toHaveLength(5);
  });
  it('shows multi-day tasks at both ends and warns about overlaps', async () => {
    await T.createTask(draft({ startDate: '2026-03-10', dueDate: '2026-03-14', startTime: '09:00', endTime: '10:00' }));
    expect(['2026-03-10', '2026-03-12', '2026-03-14'].map((d) => T.tasksOn(getData(), d).length)).toEqual([1, 0, 1]);
    expect(T.conflicts(getData(), '2026-03-10', '09:30', '11:00')).toHaveLength(1); expect(T.conflicts(getData(), '2026-03-10', '10:00', '11:00')).toHaveLength(0); expect(T.conflicts(getData(), '2026-03-14', '09:30', '11:00')).toHaveLength(0);
  });
  it('unlinks instead of losing related records', async () => {
    const id = await T.createTask(draft());
    await M.startTimer({ activity: 'x', taskId: id, categoryId: 'work', project: '', description: '' }); at('2026-03-10', '10:05'); await M.stopTimer();
    await T.deleteTask(T.getInst(getData(), id)!, 'series'); expect(getData().timeSessions[0].taskId).toBeNull();
    await T.deleteCategory('work'); expect(getData().timeSessions[0].categoryId).toBe('other');
  });
});
describe('events', () => {
  const ev = (p: Partial<T.EventDraft> = {}): T.EventDraft => ({ title: 'E', description: '', start: '2026-03-10T22:00', end: '2026-03-11T01:00', allDay: false, location: '', color: '#3b6cf6', reminder: null, rule: null, ...p });
  it('spans midnight on both days', async () => {
    await T.saveEvent(ev());
    expect(T.dayItems(getData(), '2026-03-10')[0]).toMatchObject({ start: 1320, end: 1440 }); expect(T.dayItems(getData(), '2026-03-11')[0]).toMatchObject({ start: 0, end: 60 });
  });
  it('repeats, edits one, deletes one', async () => {
    await T.saveEvent(ev({ start: '2026-03-10T09:00', end: '2026-03-10T10:00', rule: { freq: 'daily', interval: 1 } }));
    const e = T.eventsBetween(getData(), '2026-03-10', '2026-03-12'); expect(e).toHaveLength(3);
    await T.saveEvent(ev({ title: 'One', start: '2026-03-11T15:00', end: '2026-03-11T16:00' }), e[1], 'one'); await T.deleteEvent(e[2], 'one');
    expect(T.eventsBetween(getData(), '2026-03-10', '2026-03-13').map((x) => x.title)).toEqual(['E', 'One', 'E']);
  });
});
describe('timers', () => {
  const info = { activity: 'Write', taskId: null, categoryId: 'work', project: 'Book', description: '' };
  it('counts from timestamps through pause, resume and reload', async () => {
    await M.startTimer(info); at('2026-03-10', '10:20'); await M.pauseTimer(); at('2026-03-10', '10:50');
    await init(); expect(M.elapsed(M.getTimer()!)).toBe(20 * 60000);
    await M.resumeTimer(); at('2026-03-10', '11:00'); await expect(M.startTimer(info)).rejects.toThrow();
    const s = (await M.stopTimer())!; expect([s.duration, s.pausedMs]).toEqual([30 * 60000, 30 * 60000]); expect(M.getTimer()).toBeNull();
    const day = { from: '2026-03-10', to: '2026-03-10' }; expect(trackedIn(getData(), day)).toBe(30 * 60000); expect(trackedBy(getData(), day, 'project', '')[0].key).toBe('Book');
  });
  it('splits at midnight', async () => {
    at('2026-03-10', '23:30'); await M.startTimer(info); at('2026-03-11', '00:45'); await M.stopTimer();
    expect(trackedIn(getData(), { from: '2026-03-10', to: '2026-03-10' })).toBe(30 * 60000); expect(trackedIn(getData(), { from: '2026-03-11', to: '2026-03-11' })).toBe(45 * 60000);
  });
  it('finishes focus at the right moment even if the app was closed', async () => {
    await M.startFocus('focus'); at('2026-03-10', '10:10'); await M.pauseFocus(); at('2026-03-10', '10:20'); await M.resumeFocus(); at('2026-03-10', '10:30');
    expect(await M.finishDueFocus()).toBeNull(); at('2026-03-10', '14:00');
    const [a, b] = await Promise.all([M.finishDueFocus(), M.finishDueFocus()]); expect([a, b].filter(Boolean)).toHaveLength(1);
    expect(getData().focusSessions).toHaveLength(1); expect(getData().focusSessions[0]).toMatchObject({ actualMs: 25 * 60000, end: toTs('2026-03-10', '10:35'), status: 'completed' });
    expect(focusStats(getData(), { from: '2026-03-10', to: '2026-03-10' })).toMatchObject({ ms: 25 * 60000, completed: 1 }); expect(M.nextFocusType('focus')).toBe('short');
  });
  it('records an early end but not as completed', async () => {
    await M.startFocus('focus'); at('2026-03-10', '10:07'); await M.endFocus();
    expect(focusStats(getData(), { from: '2026-03-10', to: '2026-03-10' })).toMatchObject({ ms: 7 * 60000, completed: 0 });
  });
});
describe('habits and goals', () => {
  const set = (...x: string[]) => new Set(x);
  it('streaks follow the schedule', () => {
    expect(streaks(habit(), set('2026-03-07', '2026-03-08', '2026-03-09'), 0, '2026-03-10')).toEqual({ current: 3, best: 3 }); // today is still open
    expect(streaks(habit(), set('2026-03-01', '2026-03-02', '2026-03-03', '2026-03-08'), 0, '2026-03-10')).toEqual({ current: 0, best: 3 });
    const mwf = habit({ frequency: 'weekdays', weekdays: [1, 3, 5] }); expect(streaks(mwf, set('2026-03-04', '2026-03-06', '2026-03-09'), 0, '2026-03-10').current).toBe(3);
    const wk = habit({ frequency: 'weekly', weeklyTarget: 2 }); expect(streaks(wk, set('2026-02-23', '2026-02-25', '2026-03-02', '2026-03-05', '2026-03-09'), 1, '2026-03-10')).toEqual({ current: 2, best: 2 });
  });
  it('counts towards a daily target, undoes, and rates fairly', async () => {
    const h = habit({ dailyTarget: 2 }); await commit([{ t: 'habits', put: h }]);
    await tapHabit(h, '2026-03-10'); expect(habitStats(getData(), { from: '2026-03-10', to: '2026-03-10' }).rate).toBe(0);
    await tapHabit(h, '2026-03-10'); expect(habitStats(getData(), { from: '2026-03-10', to: '2026-03-10' })).toMatchObject({ rate: 100, current: 1, consistency: 100 });
    await tapHabit(h, '2026-03-10'); expect(getData().habitLogs).toHaveLength(0);
    await setCount(h, '2026-03-05', 2); expect(habitRate(h, set('2026-03-05'), '2026-02-01', '2026-03-31')).toEqual({ done: 1, due: 10 }); // from 1 March to today
  });
  it('measures goals by the chosen source', async () => {
    const g: Goal = { id: 'g', title: 'G', description: '', type: 'custom', startDate: '2026-03-01', deadline: null, target: 4, current: 1, unit: '', categoryId: 'work', progressFrom: 'manual', createdAt: 0, updatedAt: 0 };
    await commit([{ t: 'goals', put: g }, { t: 'milestones', put: { id: 'm', goalId: 'g', title: 'm', done: true, order: 0, completedAt: 1 } }, { t: 'milestones', put: { id: 'n', goalId: 'g', title: 'n', done: false, order: 1, completedAt: null } }]);
    const id = await T.createTask(draft({ goalId: 'g' })); await T.setDone(T.getInst(getData(), id)!, true); const id2 = await T.createTask(draft({ goalId: 'g' })); await T.setDone(T.getInst(getData(), id2)!, true);
    expect(goalProgress(getData(), g).pct).toBe(25); expect(goalProgress(getData(), { ...g, progressFrom: 'tasks' }).pct).toBe(50); expect(goalProgress(getData(), { ...g, progressFrom: 'milestones', target: 1 })).toMatchObject({ pct: 50, target: 2 });
  });
});
describe('analytics', () => {
  it('counts real records and copes with none', async () => {
    const s = { from: '2026-03-08', to: '2026-03-14' };
    expect(taskStats(getData(), s)).toEqual({ total: 0, done: 0, overdue: 0, pending: 0, rate: null }); expect(peaks(getData(), s)).toBeNull();
    const a = await T.createTask(draft()); await T.createTask(draft({ dueDate: '2026-03-09' })); await T.createTask(draft({ dueDate: '2026-03-20' })); await T.setDone(T.getInst(getData(), a)!, true);
    expect(taskStats(getData(), s)).toEqual({ total: 2, done: 1, overdue: 1, pending: 1, rate: 50 }); expect(peaks(getData(), s)).toEqual({ day: 2, dayCount: 1, hour: 10, hourCount: 1 });
    expect(series(getData(), s, 'tasks').map((x) => x.value)).toEqual([0, 0, 1, 0, 0, 0, 0]);
    expect(previousSpan('month', { from: '2026-03-01', to: '2026-03-31' })).toEqual({ from: '2026-02-01', to: '2026-02-28' });
  });
});
it('keeps every change when several arrive at once', async () => {
  const h = habit({ dailyTarget: 5 });
  await Promise.all([saveSettings({ name: 'A' }), saveSettings({ theme: 'dark' }), saveSettings({ language: 'bn' }), tapHabit(h, '2026-03-10'), tapHabit(h, '2026-03-10')]);
  expect(getSettings()).toMatchObject({ name: 'A', theme: 'dark', language: 'bn' }); expect(getData().habitLogs[0].count).toBe(2);
});
describe('reminders', () => {
  it('fires once, cancels with its record, and skips what is done', async () => {
    const id = await T.createTask(draft({ startTime: '11:00', reminder: 30 }));
    expect(await checkReminders()).toHaveLength(0); at('2026-03-10', '10:30'); expect(await checkReminders()).toHaveLength(1); expect(await checkReminders()).toHaveLength(0);
    const b = await T.createTask(draft({ startTime: '12:00', reminder: 0 })); await T.deleteTask(T.getInst(getData(), b)!, 'series'); await T.setDone(T.getInst(getData(), id)!, true);
    at('2026-03-10', '12:01'); expect(await checkReminders()).toHaveLength(0); expect(getData().notices).toHaveLength(1);
  });
  it('reaches a week ahead and respects quiet hours', async () => {
    await T.createTask(draft({ dueDate: '2026-03-18', reminder: 10080 }));
    const n = Date.now(); expect(remindersBetween(getData(), (await saveSettings({ quiet: true }), { ...getSettings() }), n, n + 2 * 864e5)).toHaveLength(1);
    const s = { ...getSettings(), quiet: true }; expect([isQuiet(s, '23:00'), isQuiet(s, '06:59'), isQuiet(s, '07:00')]).toEqual([true, true, false]);
  });
});
describe('backup', () => {
  it('round-trips, merges without duplicates, drops damage, replaces and undoes', async () => {
    await T.createTask(draft({ rule: { freq: 'daily', interval: 1 } })); await T.setDone(T.tasksOn(getData(), '2026-03-10')[0], true); await saveSettings({ name: 'Mira' });
    const text = JSON.stringify(makeBackup()), p = parseBackup(text); expect(p.fresh).toBe(0); expect(p.dropped).toBe(0); expect(await mergeBackup(p.backup)).toBe(0);
    await T.createTask(draft({ title: 'extra' })); const bad = JSON.parse(text); bad.data.tasks.push({ id: 'x', title: 5 }, bad.data.tasks[0]); expect(parseBackup(JSON.stringify(bad)).dropped).toBe(2);
    await replaceWith(p.backup); expect(getData().tasks).toHaveLength(1); expect(T.tasksOn(getData(), '2026-03-10')[0].done).toBe(true);
    await replaceWith(getData().kv.find((k) => k.id === 'restorePoint')!.value, false); expect(getData().tasks).toHaveLength(2);
    expect(() => parseBackup('{}')).toThrow(); expect(() => parseBackup('nope')).toThrow();
  });
  it('makes safe CSV', async () => { await T.createTask(draft({ title: '=SUM(1,2)' })); expect(exportCsv('tasks')).toContain(`"'=SUM(1,2)"`); });
});
it('has Bangla for every string', () => { expect(keys().filter((k) => !(k in bn))).toEqual([]); for (const [a, b] of Object.entries(bn)) expect((b.match(/\{\w+\}/g) ?? []).sort(), a).toEqual((a.match(/\{\w+\}/g) ?? []).sort()); });
