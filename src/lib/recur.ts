import { dayNum, dim, parts, startOfWeek, weekday, addDays, type DateStr } from './date';

export type Rule = {
  freq: 'daily' | 'weekly' | 'monthly' | 'yearly';
  interval: number;
  weekdays?: number[];
  until?: DateStr | null;
};

/**
 * Does the series that starts on `anchor` fall on day `d`?
 * Occurrences are answered by this question rather than stored as rows, so a series can never
 * produce duplicates. Months without the anchor's day use their last day (31 Jan, 28 Feb, 31 Mar).
 */
export function occurs(rule: Rule, anchor: DateStr, d: DateStr): boolean {
  if (d < anchor || (rule.until && d > rule.until)) return false;
  const n = Math.max(1, Math.floor(rule.interval || 1));
  const [ay, am, ad] = parts(anchor), [y, m, day] = parts(d);
  switch (rule.freq) {
    case 'daily': return (dayNum(d) - dayNum(anchor)) % n === 0;
    case 'weekly': {
      const wds = rule.weekdays?.length ? rule.weekdays : [weekday(anchor)];
      if (!wds.includes(weekday(d))) return false;
      return ((dayNum(startOfWeek(d, 1)) - dayNum(startOfWeek(anchor, 1))) / 7) % n === 0;
    }
    case 'monthly': return ((y - ay) * 12 + m - am) % n === 0 && day === Math.min(ad, dim(y, m));
    case 'yearly': return (y - ay) % n === 0 && m === am && day === Math.min(ad, dim(y, m));
  }
}

export function occurrences(rule: Rule, anchor: DateStr, from: DateStr, to: DateStr): DateStr[] {
  const out: DateStr[] = [];
  const end = rule.until && rule.until < to ? rule.until : to;
  for (let d = from > anchor ? from : anchor; d <= end; d = addDays(d, 1)) if (occurs(rule, anchor, d)) out.push(d);
  return out;
}

/** First occurrence on or after `from`, or null when the series has ended. */
export function nextOccurrence(rule: Rule, anchor: DateStr, from: DateStr, skip?: (d: DateStr) => boolean): DateStr | null {
  let d = from > anchor ? from : anchor;
  const limit = 370 * Math.max(1, rule.interval) + 400;
  for (let i = 0; i < limit; i++, d = addDays(d, 1)) {
    if (rule.until && d > rule.until) return null;
    if (occurs(rule, anchor, d) && !skip?.(d)) return d;
  }
  return null;
}
