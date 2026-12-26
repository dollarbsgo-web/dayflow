/**
 * Calendar dates are plain 'YYYY-MM-DD' strings and wall-clock times are 'HH:mm' strings.
 * They never pass through UTC, so a date can't shift with the timezone or daylight saving.
 * Precise moments (timers, completions) are epoch milliseconds.
 */
export type DateStr = string;
export type TimeStr = string;

const p2 = (n: number) => String(n).padStart(2, '0');
export const make = (y: number, m: number, d: number): DateStr => `${String(y).padStart(4, '0')}-${p2(m)}-${p2(d)}`;
export const parts = (s: DateStr): [number, number, number] => [+s.slice(0, 4), +s.slice(5, 7), +s.slice(8, 10)];
export const dateOf = (ts: number | Date): DateStr => {
  const d = new Date(ts);
  return make(d.getFullYear(), d.getMonth() + 1, d.getDate());
};
export const timeOf = (ts: number | Date): TimeStr => {
  const d = new Date(ts);
  return `${p2(d.getHours())}:${p2(d.getMinutes())}`;
};
export const today = () => dateOf(Date.now());
export const isDate = (s: unknown): s is DateStr => {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const [y, m, d] = parts(s);
  return m >= 1 && m <= 12 && d >= 1 && d <= dim(y, m);
};
export const isTime = (s: unknown): s is TimeStr => typeof s === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(s);

/** Days since epoch: a pure calendar number, no timezone involved. */
export const dayNum = (s: DateStr) => {
  const [y, m, d] = parts(s);
  return Math.round(Date.UTC(y, m - 1, d) / 864e5);
};
export const fromNum = (n: number): DateStr => {
  const d = new Date(n * 864e5);
  return make(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
};
export const addDays = (s: DateStr, n: number) => fromNum(dayNum(s) + n);
export const diffDays = (a: DateStr, b: DateStr) => dayNum(b) - dayNum(a);
export const weekday = (s: DateStr) => (((dayNum(s) + 4) % 7) + 7) % 7; // 0 = Sunday
export const dim = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();
export const addMonths = (s: DateStr, n: number): DateStr => {
  const [y, m, d] = parts(s);
  const k = y * 12 + (m - 1) + n;
  const ny = Math.floor(k / 12), nm = (k % 12) + 1;
  return make(ny, nm, Math.min(d, dim(ny, nm)));
};
export const startOfWeek = (s: DateStr, first = 0) => addDays(s, -((weekday(s) - first + 7) % 7));
export const startOfMonth = (s: DateStr) => s.slice(0, 8) + '01';
export const endOfMonth = (s: DateStr) => {
  const [y, m] = parts(s);
  return make(y, m, dim(y, m));
};
export const range = (a: DateStr, b: DateStr): DateStr[] => {
  const out: DateStr[] = [];
  for (let i = dayNum(a), e = dayNum(b); i <= e; i++) out.push(fromNum(i));
  return out;
};
export const mins = (t: TimeStr) => +t.slice(0, 2) * 60 + +t.slice(3, 5);
export const toTime = (m: number): TimeStr => {
  const x = Math.max(0, Math.min(1439, Math.round(m)));
  return `${p2(Math.floor(x / 60))}:${p2(x % 60)}`;
};
/** Local wall clock to an exact moment; the platform resolves daylight-saving gaps. */
export const toTs = (d: DateStr, t: TimeStr = '00:00') => {
  const [y, m, dd] = parts(d);
  return new Date(y, m - 1, dd, +t.slice(0, 2), +t.slice(3, 5)).getTime();
};
export const isBetween = (d: DateStr, a: DateStr, b: DateStr) => d >= a && d <= b;
