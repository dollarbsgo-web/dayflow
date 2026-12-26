import type { TableName, Tables } from './types';

export const TABLES: TableName[] = [
  'tasks', 'subtasks', 'overrides', 'categories', 'events', 'timeSessions', 'focusSessions', 'habits', 'habitLogs',
  'goals', 'milestones', 'goalLogs', 'notes', 'reflections', 'importantDates', 'notices', 'kv',
];
export type Op = { [K in TableName]: { t: K; put: Tables[K] } | { t: K; del: string } }[TableName];

/** Append a step to change the schema; each runs once, in order, on existing installs. */
const MIGRATIONS: ((db: IDBDatabase, tx: IDBTransaction) => void)[] = [
  (db) => {
    const index: Partial<Record<TableName, string[]>> = {
      tasks: ['dueDate', 'categoryId', 'status', 'goalId'], subtasks: ['taskId'], overrides: ['parentId', 'date'],
      events: ['start'], timeSessions: ['start', 'taskId'], focusSessions: ['start', 'taskId'],
      habitLogs: ['habitId', 'date'], milestones: ['goalId'], goalLogs: ['goalId'], notes: ['updatedAt', 'taskId'],
      importantDates: ['date'], notices: ['at'],
    };
    for (const t of TABLES) {
      const store = db.createObjectStore(t, { keyPath: 'id' });
      for (const i of index[t] ?? []) store.createIndex(i, i);
    }
  },
];
export const SCHEMA_VERSION = MIGRATIONS.length;

let db: IDBDatabase | null = null;

export function openDb(name = 'dayflow'): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(name, SCHEMA_VERSION);
    req.onupgradeneeded = (e) => {
      for (let v = e.oldVersion; v < SCHEMA_VERSION; v++) MIGRATIONS[v](req.result, req.transaction!);
    };
    req.onblocked = () => reject(new Error('Another DAYFLOW tab is blocking a database upgrade'));
    req.onerror = () => reject(req.error);
    req.onsuccess = () => {
      db = req.result;
      db.onversionchange = () => { db?.close(); db = null; };
      resolve(db);
    };
  });
}

export function readAll(): Promise<{ [K in TableName]: Tables[K][] }> {
  return new Promise((resolve, reject) => {
    if (!db) return reject(new Error('Database is not open'));
    const tx = db.transaction(TABLES, 'readonly');
    const out: any = {};
    for (const t of TABLES) tx.objectStore(t).getAll().onsuccess = function () { out[t] = this.result; };
    tx.oncomplete = () => resolve(out);
    tx.onerror = tx.onabort = () => reject(tx.error);
  });
}

/** All operations succeed together or none do. `clear` empties tables first, in the same transaction. */
export function write(ops: Op[], clear: TableName[] = []): Promise<void> {
  return new Promise((resolve, reject) => {
    if (!db) return reject(new Error('Database is not open'));
    const names = [...new Set([...ops.map((o) => o.t), ...clear])];
    if (!names.length) return resolve();
    const tx = db.transaction(names, 'readwrite');
    tx.oncomplete = () => resolve();
    tx.onerror = tx.onabort = () => reject(tx.error ?? new Error('Write failed'));
    for (const t of clear) tx.objectStore(t).clear();
    for (const o of ops) 'put' in o ? tx.objectStore(o.t).put(o.put) : tx.objectStore(o.t).delete(o.del);
  });
}
