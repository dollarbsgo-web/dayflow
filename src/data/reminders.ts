import { addDays, isBetween, mins, timeOf, today, toTs, type DateStr } from '../lib/date';
import { chime, systemNotify } from '../lib/platform';
import { fmtDate, fmtTime, t } from '../lib/i18n';
import { commit, getData, getSettings, type Data } from './store';
import { blockDay, eventsBetween, dateOccurs, tasksBetween } from './tasks';
import { goalProgress, habitDone, habitsFor } from './habits';
import type { Notice, Settings } from './types';

/** Without a time of day, a reminder is counted back from 9 in the morning. */
const MORNING = '09:00';
const DAY = 864e5;

/**
 * Reminders are worked out from the live records each time, never queued. Deleting, finishing or
 * moving something therefore cancels its reminder by itself, and each id can only fire once.
 */
export function remindersBetween(d: Data, s: Settings, from: number, to: number): Notice[] {
  const out: Notice[] = [];
  const add = (n: Omit<Notice, 'read'>, since = 0) => { if (n.at > from && n.at <= to && n.at >= since) out.push({ ...n, read: false }); };
  const a = addDays(dateOfTs(from), -1), b = addDays(dateOfTs(to), 8);
  if (s.notifyTasks) for (const i of tasksBetween(d, a, addDays(b, 30))) if (i.reminder != null && !i.done) {
    const day = (i.startTime ? blockDay(i) : i.day)!, at = toTs(day, i.startTime ?? MORNING) - i.reminder * 60000;
    add({ id: `task:${i.key}:${at}`, type: 'task', title: i.title, body: `${fmtDate(day)}${i.startTime ? ' · ' + fmtTime(i.startTime) : ''}`, at, link: `task:${i.key}` }, i.updatedAt - 60000);
  }
  if (s.notifyEvents) {
    for (const e of eventsBetween(d, a, b)) if (e.reminder != null) {
      const at = toTs(e.start.slice(0, 10), e.allDay ? MORNING : e.start.slice(11)) - e.reminder * 60000;
      add({ id: `event:${e.key}:${at}`, type: 'event', title: e.title, body: e.allDay ? fmtDate(e.start.slice(0, 10)) : fmtTime(e.start.slice(11)) + (e.location ? ' · ' + e.location : ''), at, link: `event:${e.key}` }, e.updatedAt - 60000);
    }
    for (const x of d.importantDates) if (x.reminder != null) for (const day of dateOccurs(x, a, b)) {
      const at = toTs(day, x.time ?? MORNING) - x.reminder * 60000;
      add({ id: `date:${x.id}:${at}`, type: 'date', title: x.title, body: fmtDate(day), at, link: `date:${x.id}` }, x.createdAt - 60000);
    }
  }
  for (let day = dateOfTs(from); day <= dateOfTs(to); day = addDays(day, 1)) {
    if (s.notifyHabits) for (const h of habitsFor(d, day)) if (h.reminder && !habitDone(d, h, day))
      add({ id: `habit:${h.id}:${day}`, type: 'habit', title: h.name, body: t('Time for your habit'), at: toTs(day, h.reminder), link: `habit:${h.id}` }, h.createdAt);
    if (s.notifyGoals) for (const g of d.goals) if (g.deadline && !goalProgress(d, g).done) {
      const left = g.deadline === day ? 0 : g.deadline === addDays(day, 1) ? 1 : -1;
      if (left >= 0) add({ id: `goal:${g.id}:${day}`, type: 'goal', title: g.title, body: left ? t('Goal deadline is tomorrow') : t('Goal deadline is today'), at: toTs(day, MORNING), link: `goal:${g.id}` }, g.updatedAt);
    }
    if (s.planning) add({ id: `planning:${day}`, type: 'planning', title: t('Plan your day'), body: t('Choose what matters most today'), at: toTs(day, s.planningTime), link: 'page:tasks' });
    if (s.review) add({ id: `review:${day}`, type: 'review', title: t('Review your day'), body: t('Take a moment to reflect'), at: toTs(day, s.reviewTime), link: 'page:reflection' });
  }
  return out.sort((x, y) => x.at - y.at);
}
const dateOfTs = (ts: number): DateStr => { const d = new Date(ts); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

export function isQuiet(s: Settings, now = timeOf(Date.now())) {
  if (!s.quiet || s.quietFrom === s.quietTo) return false;
  const n = mins(now), a = mins(s.quietFrom), b = mins(s.quietTo);
  return a < b ? n >= a && n < b : n >= a || n < b;
}
/** System notification and sound, unless switched off or inside quiet hours. */
export function alertUser(n: Pick<Notice, 'id' | 'title' | 'body'>) {
  const s = getSettings();
  if (isQuiet(s)) return;
  if (s.sound) chime();
  if (s.notify) void systemNotify(n.title, n.body, n.id);
}
let busy = false;
/** Files anything that came due in the last day, and returns it so the screen can show it. */
export async function checkReminders(now = Date.now()): Promise<Notice[]> {
  if (busy) return [];
  busy = true;
  try {
    const d = getData(), known = new Set(d.notices.map((n) => n.id));
    const due = remindersBetween(d, getSettings(), now - DAY, now).filter((n) => !known.has(n.id));
    const stale = d.notices.filter((n) => n.at < now - 30 * DAY);
    if (due.length || stale.length) await commit([...due.map((n) => ({ t: 'notices' as const, put: n })), ...stale.map((n) => ({ t: 'notices' as const, del: n.id }))]);
    const fresh = due.filter((n) => n.at > now - 90000);
    fresh.forEach(alertUser);
    return fresh;
  } finally { busy = false; }
}
export { isBetween, today };
