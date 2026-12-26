import { addDays, dayNum, diffDays, fromNum, mins, today, timeOf, toTs, weekday, type DateStr, type TimeStr } from '../lib/date';
import { nextOccurrence, occurrences, occurs } from '../lib/recur';
import { commit, getData, serial, uid, type Data } from './store';
import type { Op } from './db';
import type { CalEvent, ImportantDate, Override, Subtask, Task } from './types';

/** A task as it appears on screen: either a one-off task or a single date of a repeating one. */
export type TaskInst = Task & { key: string; occ: DateStr | null; day: DateStr | null; done: boolean; overdue: boolean };
export type EventInst = CalEvent & { key: string; occ: DateStr | null };

export const anchorOf = (t: Pick<Task, 'dueDate' | 'startDate'>) => t.dueDate ?? t.startDate;
/** The day a task's start and end times belong to. */
export const blockDay = (t: Pick<Task, 'dueDate' | 'startDate'>) => t.startDate ?? t.dueDate;
export const ovId = (parent: string, date: DateStr) => `${parent}@${date}`;

const isOverdue = (day: DateStr | null, done: boolean, endTime: TimeStr | null, t: DateStr, now: TimeStr) =>
  !done && !!day && (day < t || (day === t && !!endTime && endTime < now));

function single(t: Task): TaskInst {
  const done = t.status === 'done';
  return { ...t, key: t.id, occ: null, day: anchorOf(t), done, overdue: isOverdue(t.dueDate, done, t.endTime, today(), timeOf(Date.now())) };
}
function occurrence(t: Task, date: DateStr, ov?: Override): TaskInst {
  const shift = diffDays(anchorOf(t)!, date);
  const base: Task = {
    ...t, dueDate: t.dueDate && addDays(t.dueDate, shift), startDate: t.startDate && addDays(t.startDate, shift),
    ...(ov?.patch as Partial<Task>), completedAt: ov?.completedAt ?? null, status: ov?.completedAt ? 'done' : 'open',
  };
  const done = !!ov?.completedAt;
  return { ...base, key: ovId(t.id, date), occ: date, day: anchorOf(base), done, overdue: isOverdue(base.dueDate ?? base.startDate, done, base.endTime, today(), timeOf(Date.now())) };
}

function overridesOf(d: Data, kind: 'task' | 'event') {
  const m = new Map<string, Map<DateStr, Override>>();
  for (const o of d.overrides) if (o.kind === kind) {
    if (!m.has(o.parentId)) m.set(o.parentId, new Map());
    m.get(o.parentId)!.set(o.date, o);
  }
  return m;
}
/** Dates of one series that should show within the range, including ones moved into it. */
function seriesDates(rule: Task['rule'], anchor: DateStr, ovs: Map<DateStr, Override> | undefined, from: DateStr, to: DateStr) {
  const plain = occurrences(rule!, anchor, from, to).filter((x) => !ovs?.has(x));
  const special = [...(ovs?.values() ?? [])].filter((o) => !o.deleted && (o.completedAt || occurs(rule!, anchor, o.date)));
  return { plain, special };
}

/** Every dated task instance in the range (inclusive). Archived tasks are left out unless asked for. */
export function tasksBetween(d: Data, from: DateStr, to: DateStr, archived = false): TaskInst[] {
  const out: TaskInst[] = [];
  const ovs = overridesOf(d, 'task');
  for (const t of d.tasks) {
    if (!!t.archivedAt && !archived) continue;
    const a = anchorOf(t);
    if (!a) continue;
    if (!t.rule) { if (a >= from && a <= to) out.push(single(t)); continue; }
    const { plain, special } = seriesDates(t.rule, a, ovs.get(t.id), from, to);
    for (const x of plain) out.push(occurrence(t, x));
    for (const o of special) { const i = occurrence(t, o.date, o); if (i.day! >= from && i.day! <= to) out.push(i); }
  }
  return out.sort((x, y) => x.day!.localeCompare(y.day!));
}

/** Tasks for one day: due that day, or starting that day with a later due date. */
export function tasksOn(d: Data, day: DateStr): TaskInst[] {
  const span = Math.max(0, ...d.tasks.map((t) => (t.startDate && t.dueDate ? diffDays(t.startDate, t.dueDate) : 0)));
  return tasksBetween(d, day, addDays(day, Math.min(span, 366))).filter((t) => t.day === day || t.startDate === day).sort(byTime);
}

const RANK = { high: 0, medium: 1, low: 2 };
export const byTime = (a: TaskInst, b: TaskInst) =>
  Number(a.done) - Number(b.done) || (a.startTime ?? '99').localeCompare(b.startTime ?? '99') || RANK[a.priority] - RANK[b.priority] || a.createdAt - b.createdAt;
export const byDay = (a: TaskInst, b: TaskInst) => (a.day ?? '9999').localeCompare(b.day ?? '9999') || byTime(a, b);
export const byPriority = (a: TaskInst, b: TaskInst) => RANK[a.priority] - RANK[b.priority] || byDay(a, b);

export type TaskView = 'all' | 'today' | 'upcoming' | 'overdue' | 'completed' | 'archived';
/**
 * Lists for the Tasks page. A repeating task shows once in "all" and "upcoming" (its next open date)
 * and once in "overdue" (its latest missed date), so it never floods a list.
 */
export function taskView(d: Data, view: TaskView): TaskInst[] {
  const t0 = today();
  if (view === 'today') return tasksOn(d, t0);
  const ovs = overridesOf(d, 'task');
  const out: TaskInst[] = [];
  for (const t of d.tasks) {
    if (!!t.archivedAt !== (view === 'archived')) continue;
    const a = anchorOf(t);
    if (!t.rule || !a) {
      const i = single(t);
      if (view === 'all' || view === 'archived' || (view === 'upcoming' && !i.done && i.day && i.day > t0) || (view === 'overdue' && i.overdue) || (view === 'completed' && i.done)) out.push(i);
      continue;
    }
    const mine = ovs.get(t.id);
    const closed = (x: DateStr) => { const o = mine?.get(x); return !!o && (!!o.deleted || !!o.completedAt); };
    if (view === 'completed') { for (const o of mine?.values() ?? []) if (o.completedAt && !o.deleted) out.push(occurrence(t, o.date, o)); continue; }
    if (view === 'overdue') {
      for (let x = t0; x >= a && diffDays(x, t0) < 60; x = addDays(x, -1)) if (occurs(t.rule, a, x) && !mine?.get(x)?.deleted) {
        const i = occurrence(t, x, mine?.get(x));
        if (i.overdue) { out.push(i); break; }
        if (i.done && x < t0) break;
      }
      continue;
    }
    const nx = nextOccurrence(t.rule, a, view === 'upcoming' ? addDays(t0, 1) : t0, closed);
    if (nx) out.push(occurrence(t, nx, mine?.get(nx)));
    else if (view !== 'upcoming') out.push({ ...occurrence(t, a, mine?.get(a)), overdue: false });
  }
  return view === 'completed' ? out.sort((x, y) => (y.completedAt ?? 0) - (x.completedAt ?? 0)) : out.sort((x, y) => Number(x.done) - Number(y.done) || byDay(x, y));
}

export function getInst(d: Data, key: string): TaskInst | null {
  const [id, occ] = key.split('@');
  const t = d.tasks.find((x) => x.id === id);
  if (!t) return null;
  if (!t.rule || !anchorOf(t)) return single(t);
  const date = occ ?? nextOccurrence(t.rule, anchorOf(t)!, today()) ?? anchorOf(t)!;
  const ov = d.overrides.find((o) => o.id === ovId(id, date));
  return ov?.deleted ? null : occurrence(t, date, ov);
}

/** Completions counted by when they happened. */
export function completions(d: Data): { at: number; task: Task }[] {
  const byId = new Map(d.tasks.map((t) => [t.id, t]));
  const out: { at: number; task: Task }[] = [];
  for (const t of d.tasks) if (!t.rule && t.completedAt) out.push({ at: t.completedAt, task: t });
  for (const o of d.overrides) if (o.kind === 'task' && o.completedAt && byId.has(o.parentId)) out.push({ at: o.completedAt, task: byId.get(o.parentId)! });
  return out;
}

// ---- subtasks ----
export type SubInst = Subtask & { checked: boolean };
export function subtasksOf(d: Data, inst: Pick<TaskInst, 'id' | 'occ'>): SubInst[] {
  const done = inst.occ ? d.overrides.find((o) => o.id === ovId(inst.id, inst.occ!))?.subDone ?? [] : null;
  return d.subtasks.filter((s) => s.taskId === inst.id).sort((a, b) => a.order - b.order).map((s) => ({ ...s, checked: done ? done.includes(s.id) : s.done }));
}
const patchOv = (i: { id: string; occ: DateStr | null }, patch: Partial<Override>): Op => {
  const id = ovId(i.id, i.occ!);
  const cur = getData().overrides.find((o) => o.id === id) ?? { id, parentId: i.id, kind: 'task' as const, date: i.occ! };
  return { t: 'overrides', put: { ...cur, ...patch } };
};
export function toggleSub(i: TaskInst, s: SubInst) {
  return serial(async () => {
    if (!i.occ) return commit([{ t: 'subtasks', put: { ...strip(s), done: !s.checked, completedAt: s.checked ? null : Date.now() } }]);
    const cur = subtasksOf(getData(), i).filter((x) => x.checked).map((x) => x.id);
    return commit([patchOv(i, { subDone: s.checked ? cur.filter((x) => x !== s.id) : [...cur, s.id] })]);
  });
}
const strip = ({ checked: _c, ...s }: SubInst): Subtask => s;
export const addSub = (taskId: string, title: string) =>
  commit([{ t: 'subtasks', put: { id: uid(), taskId, title: title.trim(), done: false, order: Date.now(), createdAt: Date.now(), completedAt: null } }]);

// ---- task actions ----
const toTask = (i: TaskInst): Task => { const { key: _k, occ: _o, day: _d, done: _x, overdue: _v, ...t } = i; return t; };

export function setDone(i: TaskInst, done: boolean) {
  return serial(async () => {
    const at = done ? Date.now() : null;
    if (i.occ) return commit([patchOv(i, { completedAt: at })]);
    const t = getData().tasks.find((x) => x.id === i.id);
    return t ? commit([{ t: 'tasks', put: { ...t, status: done ? 'done' : 'open', completedAt: at, updatedAt: Date.now() } }]) : Promise.resolve();
  });
}

export type TaskDraft = Omit<Task, 'id' | 'createdAt' | 'updatedAt' | 'completedAt' | 'archivedAt' | 'status'> & { subs: { id: string; title: string }[] };

function subOps(taskId: string, subs: TaskDraft['subs']): Op[] {
  const old = getData().subtasks.filter((s) => s.taskId === taskId);
  const keep = subs.filter((s) => s.title.trim());
  return [
    ...old.filter((o) => !keep.some((s) => s.id === o.id)).map((o): Op => ({ t: 'subtasks', del: o.id })),
    ...keep.map((s, n): Op => {
      const was = old.find((o) => o.id === s.id);
      return { t: 'subtasks', put: { ...(was ?? { id: s.id, taskId, done: false, createdAt: Date.now(), completedAt: null }), title: s.title.trim(), order: n } };
    }),
  ];
}
export async function createTask(draft: TaskDraft): Promise<string> {
  const { subs, ...f } = draft;
  const id = uid(), now = Date.now();
  await commit([{ t: 'tasks', put: { ...f, title: f.title.trim(), id, status: 'open', createdAt: now, updatedAt: now, completedAt: null, archivedAt: null } }, ...subOps(id, subs)]);
  return id;
}
/** The series itself, for editing every date at once. */
export const masterTask = (d: Data, id: string) => { const t = d.tasks.find((x) => x.id === id); return t ? single(t) : null; };
export const masterEvent = (d: Data, id: string): EventInst | null => { const e = d.events.find((x) => x.id === id); return e ? { ...e, key: id, occ: null } : null; };
/** With 'one', `i` is a single date of a repeating task; with 'series' it is the master from `masterTask`. */
export function updateTask(i: TaskInst, draft: TaskDraft, scope: 'one' | 'series') {
  const { subs, ...f } = draft;
  f.title = f.title.trim();
  if (i.occ && scope === 'one') {
    const { rule: _r, goalId: _g, ...patch } = f;
    return commit([patchOv(i, { patch }), ...subOps(i.id, subs)]);
  }
  const t = getData().tasks.find((x) => x.id === i.id)!;
  const next = { ...t, ...f, updatedAt: Date.now() };
  const ops: Op[] = [...subOps(i.id, subs)];
  if (t.rule && !next.rule) {
    // No longer repeating: dates already completed stay on record as finished tasks of their own.
    for (const o of getData().overrides) if (o.parentId === t.id) {
      ops.push({ t: 'overrides', del: o.id });
      if (o.completedAt && !o.deleted) {
        const { key: _k, occ: _o, day: _d, done: _x, overdue: _v, ...rec } = occurrence(t, o.date, o);
        ops.push({ t: 'tasks', put: { ...rec, id: uid(), rule: null } });
      }
    }
  } else if (!t.rule && next.rule && t.completedAt) {
    ops.push({ t: 'overrides', put: { id: ovId(t.id, anchorOf(next)!), parentId: t.id, kind: 'task', date: anchorOf(next)!, completedAt: t.completedAt } });
    next.status = 'open'; next.completedAt = null;
  }
  return commit([{ t: 'tasks', put: next }, ...ops]);
}
/** Change a few fields in place: this date only for a repeating task. */
export function quickPatch(i: TaskInst, patch: Partial<Task>) {
  return serial(async () => {
    if (i.occ) {
      const cur = getData().overrides.find((o) => o.id === ovId(i.id, i.occ!));
      return commit([patchOv(i, { patch: { ...cur?.patch, ...patch } })]);
    }
    const t = getData().tasks.find((x) => x.id === i.id)!;
    return commit([{ t: 'tasks', put: { ...t, ...patch, updatedAt: Date.now() } }]);
  });
}
export function duplicateTask(i: TaskInst, suffix: string) {
  const src = i.occ ? getData().tasks.find((x) => x.id === i.id)! : toTask(i);
  const id = uid(), now = Date.now();
  return commit([
    { t: 'tasks', put: { ...src, id, title: `${src.title} ${suffix}`, status: 'open', createdAt: now, updatedAt: now, completedAt: null, archivedAt: null } },
    ...getData().subtasks.filter((s) => s.taskId === i.id).map((s): Op => ({ t: 'subtasks', put: { ...s, id: uid(), taskId: id, done: false, completedAt: null } })),
  ]);
}
export function setArchived(id: string, on: boolean) {
  const t = getData().tasks.find((x) => x.id === id)!;
  return commit([{ t: 'tasks', put: { ...t, archivedAt: on ? Date.now() : null, updatedAt: Date.now() } }]);
}

/** Runs the delete and hands back a function that puts every touched record back. */
async function undoable(ops: Op[]): Promise<() => Promise<void>> {
  const before: Op[] = [];
  for (const o of ops) {
    const id = 'put' in o ? o.put.id : o.del;
    const was = (getData()[o.t] as any[]).find((r) => r.id === id);
    before.push(was ? ({ t: o.t, put: was } as Op) : ({ t: o.t, del: id } as Op));
  }
  await commit(ops);
  return () => commit(before);
}
export function deleteTask(i: TaskInst, scope: 'one' | 'series') {
  if (i.occ && scope === 'one') return undoable([patchOv(i, { deleted: true, completedAt: null })]);
  const d = getData(), id = i.id;
  return undoable([
    { t: 'tasks', del: id },
    ...d.subtasks.filter((s) => s.taskId === id).map((s): Op => ({ t: 'subtasks', del: s.id })),
    ...d.overrides.filter((o) => o.parentId === id).map((o): Op => ({ t: 'overrides', del: o.id })),
    // Tracked time, focus history and notes outlive the task; they only lose the link.
    ...d.timeSessions.filter((s) => s.taskId === id).map((s): Op => ({ t: 'timeSessions', put: { ...s, taskId: null } })),
    ...d.focusSessions.filter((s) => s.taskId === id).map((s): Op => ({ t: 'focusSessions', put: { ...s, taskId: null } })),
    ...d.notes.filter((s) => s.taskId === id).map((s): Op => ({ t: 'notes', put: { ...s, taskId: null } })),
    ...detachRunning(d, id),
  ]);
}
function detachRunning(d: Data, id: string): Op[] {
  return d.kv.filter((k) => (k.id === 'timer' || k.id === 'focus') && k.value?.taskId === id).map((k): Op => ({ t: 'kv', put: { id: k.id, value: { ...k.value, taskId: null } } }));
}
export const deleteCategory = (id: string) => {
  const d = getData();
  const move = (t: 'tasks' | 'timeSessions' | 'goals') => (d[t] as any[]).filter((r) => r.categoryId === id).map((r) => ({ t, put: { ...r, categoryId: 'other' } }) as Op);
  return undoable([{ t: 'categories', del: id }, ...move('tasks'), ...move('timeSessions'), ...move('goals')]);
};
export const deleteHabit = (id: string) =>
  undoable([{ t: 'habits', del: id }, ...getData().habitLogs.filter((l) => l.habitId === id).map((l): Op => ({ t: 'habitLogs', del: l.id }))]);
export const deleteGoal = (id: string) => {
  const d = getData();
  return undoable([
    { t: 'goals', del: id }, ...d.milestones.filter((m) => m.goalId === id).map((m): Op => ({ t: 'milestones', del: m.id })),
    ...d.goalLogs.filter((m) => m.goalId === id).map((m): Op => ({ t: 'goalLogs', del: m.id })),
    ...d.tasks.filter((t) => t.goalId === id).map((t): Op => ({ t: 'tasks', put: { ...t, goalId: null } })),
  ]);
};
export const deleteRow = (t: 'notes' | 'importantDates' | 'timeSessions' | 'focusSessions' | 'reflections', id: string) => undoable([{ t, del: id } as Op]);

// ---- events ----
const eventOcc = (e: CalEvent, date: DateStr, ov?: Override): EventInst => {
  const sh = diffDays(e.start.slice(0, 10), date);
  const mv = (s: string) => addDays(s.slice(0, 10), sh) + s.slice(10);
  return { ...e, start: mv(e.start), end: mv(e.end), ...(ov?.patch as Partial<CalEvent>), key: ovId(e.id, date), occ: date };
};
export function eventsBetween(d: Data, from: DateStr, to: DateStr): EventInst[] {
  const out: EventInst[] = [];
  const ovs = overridesOf(d, 'event');
  const hits = (e: { start: string; end: string }) => e.start.slice(0, 10) <= to && e.end.slice(0, 10) >= from;
  for (const e of d.events) {
    if (!e.rule) { if (hits(e)) out.push({ ...e, key: e.id, occ: null }); continue; }
    const len = diffDays(e.start.slice(0, 10), e.end.slice(0, 10));
    const { plain, special } = seriesDates(e.rule, e.start.slice(0, 10), ovs.get(e.id), addDays(from, -len), to);
    for (const x of plain) out.push(eventOcc(e, x));
    for (const o of special) { const i = eventOcc(e, o.date, o); if (hits(i)) out.push(i); }
  }
  return out.sort((a, b) => Number(b.allDay) - Number(a.allDay) || a.start.localeCompare(b.start));
}
export function getEvent(d: Data, key: string): EventInst | null {
  const [id, occ] = key.split('@');
  const e = d.events.find((x) => x.id === id);
  if (!e) return null;
  if (!e.rule) return { ...e, key: id, occ: null };
  const date = occ ?? nextOccurrence(e.rule, e.start.slice(0, 10), today()) ?? e.start.slice(0, 10);
  const ov = d.overrides.find((o) => o.id === ovId(id, date));
  return ov?.deleted ? null : eventOcc(e, date, ov);
}
export type EventDraft = Omit<CalEvent, 'id' | 'createdAt' | 'updatedAt'>;
export function saveEvent(draft: EventDraft, i?: EventInst, scope: 'one' | 'series' = 'series') {
  const now = Date.now(), f = { ...draft, title: draft.title.trim() };
  if (!i) return commit([{ t: 'events', put: { ...f, id: uid(), createdAt: now, updatedAt: now } }]);
  if (i.occ && scope === 'one') {
    const { rule: _r, ...patch } = f;
    return commit([{ t: 'overrides', put: { id: i.key, parentId: i.id, kind: 'event', date: i.occ, patch } }]);
  }
  const e = getData().events.find((x) => x.id === i.id)!;
  const ops: Op[] = [];
  if (e.rule && !f.rule) for (const o of getData().overrides) if (o.parentId === e.id) ops.push({ t: 'overrides', del: o.id });
  return commit([{ t: 'events', put: { ...e, ...f, updatedAt: now } }, ...ops]);
}
export function deleteEvent(i: EventInst, scope: 'one' | 'series') {
  if (i.occ && scope === 'one') return undoable([{ t: 'overrides', put: { id: i.key, parentId: i.id, kind: 'event', date: i.occ, deleted: true } }]);
  return undoable([{ t: 'events', del: i.id }, ...getData().overrides.filter((o) => o.parentId === i.id).map((o): Op => ({ t: 'overrides', del: o.id }))]);
}
export function duplicateEvent(i: EventInst, suffix: string) {
  const e = getData().events.find((x) => x.id === i.id)!;
  return commit([{ t: 'events', put: { ...e, id: uid(), title: `${e.title} ${suffix}`, createdAt: Date.now(), updatedAt: Date.now() } }]);
}

// ---- important dates ----
export function dateOccurs(x: ImportantDate, from: DateStr, to: DateStr): DateStr[] {
  return x.yearly ? occurrences({ freq: 'yearly', interval: 1 }, x.date, from, to) : x.date >= from && x.date <= to ? [x.date] : [];
}
export const nextDate = (x: ImportantDate, from: DateStr = today()): DateStr =>
  x.yearly ? nextOccurrence({ freq: 'yearly', interval: 1 }, x.date, from) ?? x.date : x.date;
/** Past once its moment is over; a date-only entry lasts through the whole day. */
export const isPast = (x: ImportantDate, now: number) => {
  const d = nextDate(x);
  return x.time ? toTs(d, x.time) < now : d < today();
};

// ---- one list for calendar, timeline and conflict checks ----
export type DayItem = {
  key: string; kind: 'task' | 'event' | 'date'; title: string; color: string;
  start: number | null; end: number | null; done: boolean; allDay: boolean; priority?: Task['priority']; recurring: boolean;
};
export const DEFAULT_BLOCK = 30;
export function dayItems(d: Data, day: DateStr): DayItem[] {
  const cat = new Map(d.categories.map((c) => [c.id, c.color]));
  const out: DayItem[] = [];
  for (const x of d.importantDates) for (const _ of dateOccurs(x, day, day))
    out.push({ key: x.id, kind: 'date', title: x.title, color: x.color, start: x.time ? mins(x.time) : null, end: x.time ? mins(x.time) + DEFAULT_BLOCK : null, done: false, allDay: !x.time, recurring: x.yearly });
  for (const e of eventsBetween(d, day, day)) {
    const s = e.start.slice(0, 10) < day ? 0 : mins(e.start.slice(11)), en = e.end.slice(0, 10) > day ? 1440 : mins(e.end.slice(11));
    if (!e.allDay && en === 0 && e.start.slice(0, 10) < day) continue; // ended exactly at midnight
    out.push({ key: e.key, kind: 'event', title: e.title, color: e.color, start: e.allDay ? null : s, end: e.allDay ? null : Math.max(en, s), done: false, allDay: e.allDay, recurring: !!e.rule });
  }
  for (const t of tasksOn(d, day)) {
    const s = t.startTime && blockDay(t) === day ? mins(t.startTime) : null;
    out.push({ key: t.key, kind: 'task', title: t.title, color: cat.get(t.categoryId) ?? '#7a7f96', start: s, end: s == null ? null : t.endTime ? mins(t.endTime) : s + DEFAULT_BLOCK, done: t.done, allDay: s == null, priority: t.priority, recurring: !!t.occ });
  }
  return out.sort((a, b) => (a.start ?? -1) - (b.start ?? -1));
}
export function conflicts(d: Data, day: DateStr, start: TimeStr, end: TimeStr | null, except = ''): DayItem[] {
  const s = mins(start), e = end ? mins(end) : s + DEFAULT_BLOCK;
  return dayItems(d, day).filter((i) => i.kind !== 'date' && i.start != null && !i.done && i.key.split('@')[0] !== except && i.start < e && i.end! > s);
}
export function overlapKeys(items: DayItem[]): Set<string> {
  const t = items.filter((i) => i.start != null && i.kind !== 'date' && !i.done), out = new Set<string>();
  t.forEach((a, n) => t.slice(n + 1).forEach((b) => { if (a.start! < b.end! && b.start! < a.end!) { out.add(a.key); out.add(b.key); } }));
  return out;
}
export { weekday, dayNum, fromNum };
