import { getSettings } from '../data/store';
import { addDays, parts, today, toTs, weekday, type DateStr, type TimeStr } from './date';
import { bn } from './bn';

export const lang = () => getSettings().language;
const locale = () => (lang() === 'bn' ? 'bn-BD' : 'en-GB');

/** Marks a string for translation where it is defined but not yet shown. */
export const k = <T extends string>(s: T) => s;
/** The English text is the key, so a missing translation still reads properly. */
export function t(s: string, vars?: Record<string, string | number>): string {
  let out = lang() === 'bn' ? bn[s] ?? s : s;
  if (vars) for (const [n, v] of Object.entries(vars)) out = out.replaceAll(`{${n}}`, typeof v === 'number' ? num(v) : v);
  return out;
}
export const num = (n: number, digits = 0) => new Intl.NumberFormat(locale(), { maximumFractionDigits: digits }).format(n);
export const digits = (s: string) => (lang() === 'bn' ? s.replace(/\d/g, (c) => '০১২৩৪৫৬৭৮৯'[+c]) : s);

const at = (d: DateStr) => { const [y, m, dd] = parts(d); return new Date(Date.UTC(y, m - 1, dd, 12)); };
const intl = (d: DateStr, o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(lang() === 'bn' ? 'bn-BD' : 'en-US', { ...o, timeZone: 'UTC', calendar: 'gregory' }).format(at(d));
export const fmtDate = (d: DateStr) => {
  const [y, m, dd] = d.split('-'), f = getSettings().dateFormat;
  if (f === 'long') return digits(lang() === 'bn' ? `${+dd} ${intl(d, { month: 'short' })} ${y}` : `${+dd} ${intl(d, { month: 'short' })} ${y}`);
  return digits(f === 'ymd' ? d : f === 'dmy' ? `${dd}/${m}/${y}` : `${m}/${dd}/${y}`);
};
export const fmtShort = (d: DateStr) => digits(`${+d.slice(8)} ${intl(d, { month: 'short' })}`);
export const monthName = (d: DateStr, short = false) => intl(d, { month: short ? 'short' : 'long' });
export const monthYear = (d: DateStr) => `${monthName(d)} ${digits(d.slice(0, 4))}`;
export const dayName = (d: DateStr, style: 'long' | 'short' | 'narrow' = 'long') => intl(d, { weekday: style });
/** 0 = Sunday. */
export const weekdayName = (n: number, style: 'long' | 'short' | 'narrow' = 'long') => dayName(addDays('2023-01-01', n), style);
export const relDay = (d: DateStr) => {
  const n = today();
  return d === n ? t('Today') : d === addDays(n, 1) ? t('Tomorrow') : d === addDays(n, -1) ? t('Yesterday') : fmtDate(d);
};
export const fmtTime = (x: TimeStr) => {
  if (getSettings().timeFormat === '24') return digits(x);
  const h = +x.slice(0, 2);
  return digits(`${h % 12 || 12}:${x.slice(3, 5)} ${h < 12 ? 'AM' : 'PM'}`);
};
export const fmtHour = (h: number) => (getSettings().timeFormat === '24' ? digits(`${String(h).padStart(2, '0')}:00`) : digits(`${h % 12 || 12} ${h < 12 ? 'AM' : 'PM'}`));
export const fmtTs = (ts: number) => { const d = new Date(ts); return fmtTime(`${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`); };
/** '2h 5m'. Anything above zero but under a minute reads as seconds, never as zero. */
export const fmtDur = (ms: number) => {
  if (ms > 0 && ms < 60000) return t('{n}s', { n: Math.max(1, Math.round(ms / 1000)) });
  const m = Math.floor(ms / 60000), h = Math.floor(m / 60);
  return h ? (m % 60 ? t('{h}h {m}m', { h, m: m % 60 }) : t('{h}h', { h })) : t('{m}m', { m });
};
export const clock = (ms: number, ceil = false) => {
  const s = ceil ? Math.ceil(ms / 1000) : Math.floor(ms / 1000), p = (n: number) => String(n).padStart(2, '0');
  const h = Math.floor(s / 3600);
  return digits(h ? `${p(h)}:${p(Math.floor(s / 60) % 60)}:${p(s % 60)}` : `${p(Math.floor(s / 60))}:${p(s % 60)}`);
};
export const greeting = () => { const h = new Date().getHours(); return h < 5 ? t('Good night') : h < 12 ? t('Good morning') : h < 17 ? t('Good afternoon') : h < 21 ? t('Good evening') : t('Good night'); };
export { toTs, weekday };
