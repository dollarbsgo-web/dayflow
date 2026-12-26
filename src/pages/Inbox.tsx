import { useEffect } from 'react';
import { BellRinging, CalendarDots, CheckSquare, ClockCountdown, Moon, Repeat, Star, Sun, Target, X } from '@phosphor-icons/react';
import { commit, getSettings, useData } from '../data/store';
import { remindersBetween } from '../data/reminders';
import { getEvent, getInst } from '../data/tasks';
import { dateOf } from '../lib/date';
import { fmtTs, relDay, t } from '../lib/i18n';
import { attempt, Empty, IconBtn, Section, TopBar, toast, useNow } from '../ui/kit';
import { go, type Page } from '../ui/nav';
import { openTask } from './TaskSheets';
import { openEvent } from './EventSheets';
import { openHabit } from './Habits';
import { openGoal } from './Goals';
import { openDate } from './Dates';
import { getData } from '../data/store';
import type { Notice } from '../data/types';

const ICON = { task: CheckSquare, event: CalendarDots, habit: Repeat, goal: Target, focus: ClockCountdown, planning: Sun, review: Moon, date: Star };
export function openLink(link: string) {
  const at = link.indexOf(':'), kind = link.slice(0, at), id = link.slice(at + 1), d = getData(), has = (l: { id: string }[]) => l.some((x) => x.id === id);
  if (kind === 'page') return go(id as Page);
  if (kind === 'task' && getInst(d, id)) return void openTask(id);
  if (kind === 'event' && getEvent(d, id)) return void openEvent(id);
  if (kind === 'habit' && has(d.habits)) return void openHabit(id);
  if (kind === 'goal' && has(d.goals)) return void openGoal(id);
  if (kind === 'date' && has(d.importantDates)) return void openDate(id);
  toast(t('That item was deleted'));
}
export function Inbox() {
  const d = useData(), now = useNow(30000), s = getSettings(), list = d.notices.filter((n) => !n.cleared).sort((a, b) => b.at - a.at), next = remindersBetween(d, s, now, now + 2 * 864e5).slice(0, 12);
  useEffect(() => { const fresh = d.notices.filter((n) => !n.read); if (fresh.length) { const i = setTimeout(() => void commit(fresh.map((n) => ({ t: 'notices', put: { ...n, read: true } }))).catch(() => {}), 1500); return () => clearTimeout(i); } }, [d.notices]);
  const row = (n: Notice, past: boolean) => { const I = ICON[n.type]; return <li key={n.id} className={past && !n.read ? 'row-card unread' : 'row-card'}><i className="round tint"><I size={20} weight="fill" /></i><button className="row-main" onClick={() => openLink(n.link)}><b>{n.title}</b><span className="meta">{relDay(dateOf(n.at))} · {fmtTs(n.at)}<span>{n.body}</span></span></button>{past && <IconBtn icon={X} size={16} label={t('Clear')} onClick={() => void attempt(() => commit([{ t: 'notices', put: { ...n, read: true, cleared: true } }]))} />}</li>; };
  return (
    <div className="page"><TopBar title={t('Reminders')} actions={<IconBtn icon={BellRinging} weight="fill" label={t('Notification settings')} onClick={() => go('preferences')} />} />
      {list.length > 0 && <Section title={t('Recent')} action={t('Clear all')} onAction={() => void attempt(() => commit(list.map((n) => ({ t: 'notices', put: { ...n, read: true, cleared: true } }))))}><ul className="list">{list.map((n) => row(n, true))}</ul></Section>}
      <Section title={t('Next two days')}>{next.length ? <ul className="list">{next.map((n) => row(n, false))}</ul> : <Empty icon="bell" title={t('No reminders ahead')} body={t('Add a reminder to a task, event, habit or date and it shows up here.')} />}</Section>
    </div>
  );
}
