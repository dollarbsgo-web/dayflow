import { dateOf, isDate, isTime } from '../lib/date';
import { commit, DEFAULT_SETTINGS, getData, uid } from './store';
import { SCHEMA_VERSION, TABLES, type Op } from './db';
import type { Settings, TableName } from './types';
import { cleanHtml } from '../lib/html';
import { k } from '../lib/i18n';

export type Backup = { app: 'dayflow'; version: number; createdAt: number; data: Record<string, any[]> };
/** Running timers, form history and the restore point belong to this device, not to a backup. */
const LOCAL_KV = ['timer', 'focus', 'restorePoint'];
export const USER_TABLES = TABLES.filter((t) => t !== 'kv' && t !== 'notices') as TableName[];

export function makeBackup(): Backup {
  const d = getData(), data: Backup['data'] = {};
  for (const t of USER_TABLES) data[t] = d[t];
  data.kv = d.kv.filter((k) => !LOCAL_KV.includes(k.id));
  return { app: 'dayflow', version: SCHEMA_VERSION, createdAt: Date.now(), data };
}

const S = (v: unknown) => typeof v === 'string', N = (v: unknown) => typeof v === 'number' && Number.isFinite(v), A = Array.isArray;
const nD = (v: unknown) => v == null || isDate(v), nT = (v: unknown) => v == null || isTime(v), nN = (v: unknown) => v == null || N(v);
const B = (v: unknown) => typeof v === 'boolean', color = (v: unknown) => S(v) && /^#[0-9a-f]{6}$/i.test(v as string);
const seg = (v: unknown) => A(v) && v.every((g: any) => g && N(g.s) && N(g.e) && g.e >= g.s);
const stamp = (v: unknown) => S(v) && isDate((v as string).slice(0, 10)) && (v as string)[10] === 'T' && isTime((v as string).slice(11));
const rule = (v: any) => v == null || (typeof v === 'object' && ['daily', 'weekly', 'monthly', 'yearly'].includes(v.freq) && N(v.interval) && v.interval >= 1 && nD(v.until) && (v.weekdays == null || (A(v.weekdays) && v.weekdays.every((n: any) => N(n) && n >= 0 && n < 7))));
const of = (...o: string[]) => (v: unknown) => o.includes(v as string);
const patch = (v: any) => v == null || (typeof v === 'object' && Object.entries(v).every(([k, x]) => (SHAPE.tasks[k] ?? SHAPE.events[k])?.(x) ?? false));

type Shape = Record<string, (v: any) => boolean>;
const SHAPE: Record<string, Shape> = {
  tasks: { title: S, description: S, dueDate: nD, startDate: nD, startTime: nT, endTime: nT, priority: of('high', 'medium', 'low'), categoryId: S, project: S, tags: (v) => A(v) && v.every(S), reminder: nN, rule, goalId: (v) => v == null || S(v), status: of('open', 'done'), createdAt: N, updatedAt: N, completedAt: nN, archivedAt: nN },
  subtasks: { taskId: S, title: S, done: B, order: N },
  overrides: { parentId: S, kind: of('task', 'event'), date: isDate, completedAt: nN, patch },
  categories: { name: S, color, icon: S },
  events: { title: S, description: S, start: stamp, end: stamp, allDay: B, location: S, color, reminder: nN, rule, createdAt: N, updatedAt: N },
  timeSessions: { activity: S, categoryId: S, project: S, start: N, end: N, segments: seg, duration: N, description: S, manual: B },
  focusSessions: { type: of('focus', 'short', 'long'), taskTitle: S, plannedMs: N, actualMs: N, start: N, end: N, segments: seg, status: of('completed', 'ended') },
  habits: { name: S, description: S, icon: S, color, frequency: of('daily', 'weekdays', 'weekly'), weekdays: A, dailyTarget: N, weeklyTarget: N, reminder: nT, createdAt: N },
  habitLogs: { habitId: S, date: isDate, count: N },
  goals: { title: S, description: S, type: S, startDate: isDate, deadline: nD, target: N, current: N, unit: S, categoryId: S, progressFrom: of('manual', 'tasks', 'milestones'), createdAt: N, updatedAt: N },
  milestones: { goalId: S, title: S, done: B, order: N },
  goalLogs: { goalId: S, at: N, value: N, delta: N },
  notes: { title: S, kind: of('text', 'checklist'), content: S, items: (v) => A(v) && v.every((i: any) => i && S(i.id) && S(i.text) && B(i.done)), category: S, pinned: B, archived: B, date: nD, createdAt: N, updatedAt: N },
  reflections: { id: isDate, accomplished: S, wentWell: S, improve: S, tomorrow: S },
  importantDates: { title: S, date: isDate, time: nT, icon: S, color, description: S, reminder: nN, yearly: B, createdAt: N },
  kv: {},
};
const PARENT: Partial<Record<TableName, [string, TableName]>> = { subtasks: ['taskId', 'tasks'], habitLogs: ['habitId', 'habits'], milestones: ['goalId', 'goals'], goalLogs: ['goalId', 'goals'] };

const cleanSettings = (v: any): Partial<Settings> => Object.fromEntries(Object.entries(DEFAULT_SETTINGS).filter(([k, def]) => {
  const x = v?.[k];
  if (k === 'defaultReminder') return nN(x) && x !== undefined;
  if (k === 'sections') return A(x) && x.length === DEFAULT_SETTINGS.sections.length && DEFAULT_SETTINGS.sections.every((a) => x.some((b: any) => b?.id === a.id && B(b.on)));
  if (/Time$|^quiet(From|To)$/.test(k)) return isTime(x);
  if (k === 'avatar') return x === '' || /^data:image\/(jpeg|png);base64,/.test(x);
  return typeof x === typeof def && (typeof x !== 'number' || (x >= 0 && Number.isFinite(x)));
}).map(([k]) => [k, v[k]]));

export type Parsed = { backup: Backup; total: number; dropped: number; fresh: number; existing: number; counts: Partial<Record<TableName, number>> };
/** Reads a backup file and checks every record. Broken records are counted and left out. */
export function parseBackup(text: string): Parsed {
  let raw: any;
  try { raw = JSON.parse(text); } catch { throw new Error(k('This file is not a DAYFLOW backup')); }
  if (raw?.app !== 'dayflow' || !raw.data || typeof raw.data !== 'object') throw new Error(k('This file is not a DAYFLOW backup'));
  if (!(raw.version >= 1 && raw.version <= SCHEMA_VERSION)) throw new Error(k('This backup was made by a newer version of DAYFLOW'));
  const data: Backup['data'] = {}, counts: Parsed['counts'] = {};
  let dropped = 0, total = 0, fresh = 0, existing = 0;
  for (const t of [...USER_TABLES, 'kv'] as TableName[]) {
    const seen = new Set<string>(), rows = A(raw.data[t]) ? raw.data[t] : [];
    data[t] = rows.filter((r: any) => {
      const ok = r && S(r.id) && r.id && !seen.has(r.id) && Object.entries(SHAPE[t]).every(([k, f]) => f(r[k])) && (t !== 'kv' || r.id === 'settings' || r.id === 'recent');
      if (!ok) { dropped++; return false; }
      seen.add(r.id);
      return true;
    }).map((r: any) => (t === 'notes' ? { ...r, content: cleanHtml(r.content) } : r.id === 'settings' && t === 'kv' ? { id: r.id, value: cleanSettings(r.value) } : r));
  }
  for (const [t, [key, parent]] of Object.entries(PARENT)) {
    const ids = new Set(data[parent].map((r) => r.id)), was = data[t].length;
    data[t] = data[t].filter((r) => ids.has(r[key]));
    dropped += was - data[t].length;
  }
  for (const t of USER_TABLES) {
    const have = new Set((getData()[t] as any[]).map((r) => r.id));
    counts[t] = data[t].length; total += data[t].length;
    for (const r of data[t]) have.has(r.id) ? existing++ : fresh++;
  }
  return { backup: { app: 'dayflow', version: raw.version, createdAt: N(raw.createdAt) ? raw.createdAt : 0, data }, total, dropped, fresh, existing, counts };
}
/** Adds only records this device doesn't have. Nothing already here is changed. */
export async function mergeBackup(b: Backup): Promise<number> {
  const ops: Op[] = [];
  for (const t of USER_TABLES) {
    const have = new Set((getData()[t] as any[]).map((r) => r.id));
    for (const r of b.data[t]) if (!have.has(r.id)) ops.push({ t, put: r } as Op);
  }
  await commit(ops);
  return ops.length;
}
/** Swaps everything for the backup in one step, keeping today's data as a restore point. */
export async function replaceWith(b: Backup, keepPoint = true) {
  const point = keepPoint ? makeBackup() : null;
  const ops: Op[] = [];
  for (const t of [...USER_TABLES, 'kv'] as TableName[]) for (const r of b.data[t] ?? []) ops.push({ t, put: r } as Op);
  // A running timer carries on through a restore.
  const tasks = new Set(b.data.tasks.map((x) => x.id));
  for (const x of getData().kv) if (x.id === 'timer' || x.id === 'focus') ops.push({ t: 'kv', put: { id: x.id, value: { ...x.value, taskId: tasks.has(x.value.taskId) ? x.value.taskId : null } } });
  if (point) ops.push({ t: 'kv', put: { id: 'restorePoint', value: point } });
  await commit(ops, [...TABLES]);
}

const csvCell = (v: unknown) => {
  let s = v == null ? '' : String(v);
  if (/^[=+\-@\t\r]/.test(s) && typeof v !== 'number') s = "'" + s; // spreadsheets would run it as a formula
  return /[",\n\r]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
};
const csv = (head: string[], rows: unknown[][]) => '\ufeff' + [head, ...rows].map((r) => r.map(csvCell).join(',')).join('\r\n');
const iso = (ts: number | null) => (ts ? new Date(ts).toISOString() : '');
export function exportCsv(what: 'tasks' | 'events' | 'time' | 'focus' | 'habits'): string {
  const d = getData(), cat = new Map(d.categories.map((c) => [c.id, c.name]));
  if (what === 'tasks') return csv(['Title', 'Description', 'Start date', 'Due date', 'Start', 'End', 'Priority', 'Category', 'Project', 'Tags', 'Repeats', 'Status', 'Completed at'],
    d.tasks.flatMap((t) => [
      [t.title, t.description, t.startDate, t.dueDate, t.startTime, t.endTime, t.priority, cat.get(t.categoryId), t.project, t.tags.join('; '), t.rule?.freq, t.archivedAt ? 'archived' : t.rule ? 'repeating' : t.status, iso(t.completedAt)],
      ...d.overrides.filter((o) => o.parentId === t.id && o.completedAt).map((o) => [t.title, t.description, '', o.date, t.startTime, t.endTime, t.priority, cat.get(t.categoryId), t.project, t.tags.join('; '), t.rule?.freq, 'done', iso(o.completedAt!)]),
    ]));
  if (what === 'events') return csv(['Title', 'Description', 'Start', 'End', 'All day', 'Location', 'Repeats'], d.events.map((e) => [e.title, e.description, e.start, e.end, e.allDay ? 'yes' : 'no', e.location, e.rule?.freq]));
  if (what === 'time') return csv(['Activity', 'Date', 'Start', 'End', 'Minutes', 'Category', 'Project', 'Description'], d.timeSessions.map((s) => [s.activity, dateOf(s.start), iso(s.start), iso(s.end), Math.round(s.duration / 6000) / 10, cat.get(s.categoryId), s.project, s.description]));
  if (what === 'focus') return csv(['Type', 'Task', 'Start', 'End', 'Planned minutes', 'Actual minutes', 'Status'], d.focusSessions.map((s) => [s.type, s.taskTitle, iso(s.start), iso(s.end), s.plannedMs / 60000, Math.round(s.actualMs / 6000) / 10, s.status]));
  const h = new Map(d.habits.map((x) => [x.id, x]));
  return csv(['Habit', 'Date', 'Count', 'Daily target'], [...d.habitLogs].sort((a, b) => a.date.localeCompare(b.date)).map((l) => [h.get(l.habitId)?.name, l.date, l.count, h.get(l.habitId)?.dailyTarget]));
}
export { uid };
