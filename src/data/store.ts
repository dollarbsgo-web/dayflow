import { useSyncExternalStore } from 'react';
import { openDb, readAll, write, TABLES, type Op } from './db';
import type { Category, Settings, TableName, Tables } from './types';

export type Data = { [K in TableName]: Tables[K][] };
const empty = () => Object.fromEntries(TABLES.map((t) => [t, []])) as unknown as Data;

/** The one in-memory copy of the database. Every screen reads this; only `commit` changes it. */
let data: Data = empty();
let persistent = true;
const subs = new Set<() => void>();
const channel = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('dayflow') : null;
const emit = () => subs.forEach((f) => f());

export const getData = () => data;
export const isPersistent = () => persistent;
export const subscribe = (f: () => void) => (subs.add(f), () => void subs.delete(f));
export const useData = () => useSyncExternalStore(subscribe, getData);

export const uid = () => crypto.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;

const sortCats = (c: Category[]) => c.sort((a, b) => a.createdAt - b.createdAt);
async function load() {
  const d = await readAll();
  sortCats(d.categories);
  return d;
}

function apply(ops: Op[], clear: TableName[] = []) {
  const next: any = { ...data };
  for (const t of clear) next[t] = [];
  const byTable = new Map<TableName, Op[]>();
  for (const o of ops) byTable.set(o.t, [...(byTable.get(o.t) ?? []), o]);
  for (const [t, list] of byTable) {
    const m = new Map(next[t].map((r: any) => [r.id, r]));
    for (const o of list) 'put' in o ? m.set(o.put.id, o.put) : m.delete(o.del);
    next[t] = t === 'categories' ? sortCats([...m.values()] as Category[]) : [...m.values()];
  }
  data = next;
  emit();
}

/** Writes to disk first; the screen changes only once the write is safe. Rejects when it isn't. */
export async function commit(ops: Op[], clear: TableName[] = []) {
  if (persistent) await write(ops, clear);
  apply(ops, clear);
  channel?.postMessage('changed');
}
let queue: Promise<unknown> = Promise.resolve();
/** Runs changes that build on the current value one after another, so quick taps can't overwrite each other. */
export function serial<T>(work: () => Promise<T>): Promise<T> {
  const run = queue.then(work, work);
  queue = run.catch(() => {});
  return run;
}
export const put = <K extends TableName>(t: K, rec: Tables[K]) => commit([{ t, put: rec } as Op]);
export const kvGet = <T,>(id: string): T | null => (data.kv.find((k) => k.id === id)?.value ?? null) as T | null;
export const kvSet = (id: string, value: unknown) => commit([value == null ? { t: 'kv', del: id } : { t: 'kv', put: { id, value } }]);

export const DEFAULT_CATEGORIES: Category[] = [
  ['personal', 'Personal', '#8b3df5', 'user'], ['work', 'Work', '#3b6cf6', 'briefcase'], ['study', 'Study', '#f59e0b', 'book'],
  ['business', 'Business', '#0e9f8e', 'storefront'], ['health', 'Health', '#ef4760', 'heart'], ['other', 'Other', '#7a7f96', 'folder'],
].map(([id, name, color, icon], i) => ({ id, name, color, icon, createdAt: i }));

export const DEFAULT_SETTINGS: Settings = {
  name: '', avatar: '', onboarded: false, theme: 'system', accent: 'violet', language: 'en', timeFormat: '12', dateFormat: 'long', weekStart: 0,
  dailyTaskTarget: 5, dailyFocusTarget: 100, focusMin: 25, shortMin: 5, longMin: 15, longEvery: 4, defaultReminder: null,
  notify: false, notifyTasks: true, notifyEvents: true, notifyHabits: true, notifyGoals: true, notifyFocus: true,
  planning: false, planningTime: '08:00', review: false, reviewTime: '21:00', sound: true, quiet: false, quietFrom: '22:00', quietTo: '07:00',
  sections: [
    { id: 'modules', on: true }, { id: 'tasks', on: true }, { id: 'focus', on: true },
    { id: 'schedule', on: true }, { id: 'habits', on: true }, { id: 'dates', on: true },
  ],
};
let sCache: { src: unknown; val: Settings } | null = null;
export const getSettings = (): Settings => {
  const src = data.kv.find((k) => k.id === 'settings')?.value;
  if (!sCache || sCache.src !== src) sCache = { src, val: { ...DEFAULT_SETTINGS, ...src } };
  return sCache.val;
};
export const saveSettings = (patch: Partial<Settings>) => serial(() => kvSet('settings', { ...getSettings(), ...patch }));

export async function init() {
  try {
    await openDb();
    data = await load();
  } catch (e) {
    console.error('Local database unavailable', e);
    persistent = false;
  }
  if (!data.categories.length) await commit(DEFAULT_CATEGORIES.map((c) => ({ t: 'categories' as const, put: c })));
  if (channel) channel.onmessage = async () => {
    if (persistent) { data = await load(); emit(); }
  };
  try { void navigator.storage?.persist?.(); } catch { /* the browser decides */ }
  emit();
}
