import { useState, type CSSProperties } from 'react';
import { ArrowDown, ArrowUp, Bell, BookOpenText, CalendarDots, CalendarPlus, CheckSquare, ClockCountdown, GearSix, Heart, Lightning, ListChecks, MagnifyingGlass, NotePencil, Play, Plus, Repeat, Rows, SlidersHorizontal, SquaresFour, Target, Timer, type Icon } from '@phosphor-icons/react';
import { DEFAULT_SETTINGS, getSettings, saveSettings, useData } from '../data/store';
import { dayItems, isPast, nextDate, tasksOn, taskView } from '../data/tasks';
import { focusOn } from '../data/stats';
import { doneDays, habitDone, habitsFor, streaks } from '../data/habits';
import { getFocus, startFocus } from '../data/timers';
import { addDays, dateOf, diffDays, mins, timeOf, today, toTime, type DateStr } from '../lib/date';
import { digits, dayName, fmtDate, fmtDur, fmtTime, greeting, num, relDay, t, k } from '../lib/i18n';
import { attempt, Badge, Bar, Empty, Hero, IconBtn, Ring, Section, SheetHead, Switch, useNow } from '../ui/kit';
import { go, open, type Page } from '../ui/nav';
import { newTask, TaskRow } from './TaskSheets';
import { newEvent } from './EventSheets';
import { openItem } from './Calendar';
import { editHabit, HabitButton } from './Habits';
import { openDate, Countdown } from './Dates';
import { openNote } from './Notes';
import { capture } from './Capture';
import type { SectionId } from '../data/types';

export const MODULES: { id: Page; label: string; icon: Icon; color: string }[] = [
  { id: 'tracker', label: k('Time Tracker'), icon: Timer, color: '#3b6cf6' }, { id: 'habits', label: k('Habits'), icon: Repeat, color: '#4fa52a' },
  { id: 'goals', label: k('Goals'), icon: Target, color: '#ef4760' }, { id: 'notes', label: k('Notes'), icon: NotePencil, color: '#e08a00' },
  { id: 'timeline', label: k('Timeline'), icon: Rows, color: '#0e9f8e' }, { id: 'reflection', label: k('Reflection'), icon: BookOpenText, color: '#8b3df5' },
  { id: 'dates', label: k('Countdowns'), icon: Heart, color: '#d946a6' }, { id: 'search', label: k('Search'), icon: MagnifyingGlass, color: '#2b8fe0' },
];
const SECTIONS: Record<SectionId, string> = { modules: k('Shortcuts'), tasks: k("Today's Tasks"), schedule: k('Upcoming Schedule'), focus: k('Focus Summary'), habits: k('Habits today'), dates: k('Important Dates') };

export function Avatar({ size = 48 }: { size?: number }) {
  const s = getSettings();
  return s.avatar ? <img className="avatar" src={s.avatar} alt="" width={size} height={size} /> : <span className="avatar" style={{ width: size, height: size, fontSize: size * 0.42 }}>{(s.name.trim() || 'D').slice(0, 1).toUpperCase()}</span>;
}
/** The clock updates by itself so the rest of the page doesn't redraw every second. */
function Clock() {
  const now = new Date(useNow(1000)), s = String(now.getSeconds()).padStart(2, '0'), x = fmtTime(timeOf(now)).split(' ');
  return <time className="clock">{x[0]}<small>:{digits(s)}{x[1] && ' ' + x[1]}</small></time>;
}
export function Home() {
  const d = useData(), s = getSettings(), day = dateOf(useNow(20000));
  const list = tasksOn(d, day), done = list.filter((x) => x.done).length, overdue = taskView(d, 'overdue');
  const pct = list.length ? Math.round((done / list.length) * 100) : 0;
  const unread = d.notices.filter((n) => !n.read && !n.cleared).length;
  const quick: [string, Icon, () => void][] = [
    [t('Task'), CheckSquare, () => newTask()], [t('Event'), CalendarPlus, () => newEvent(day)],
    [t('Timer'), Play, () => go('tracker')], [t('Focus'), ClockCountdown, () => go('focus')],
    [t('Note'), NotePencil, () => openNote(null)], [t('Habit'), Repeat, () => editHabit()],
  ];
  const body: Record<SectionId, React.ReactNode> = {
    modules: <div className="mods" key="modules">{MODULES.map((m) => <button key={m.id} style={{ '--c': m.color } as CSSProperties} onClick={() => go(m.id)}><i><m.icon size={26} weight="fill" /></i><span>{t(m.label)}</span></button>)}</div>,
    tasks: <Section key="tasks" title={t("Today's Tasks")} action={t('View all')} onAction={() => go('tasks')}>
      {list.length ? <ul className="list">{list.slice(0, 5).map((i) => <TaskRow key={i.key} i={i} />)}</ul>
        : <Empty icon="flag" title={d.tasks.length ? t('Nothing due today') : t('A fresh start')} body={d.tasks.length ? t('Enjoy the space, or plan something small.') : t('Add one thing you want to get done today.')} action={<button className="btn primary" onClick={() => newTask()}><Plus size={18} weight="bold" />{d.tasks.length ? t('New task') : t('Create Your First Task')}</button>} />}
      {list.length > 5 && <button className="link" onClick={() => go('tasks')}>{t('{n} more', { n: list.length - 5 })}</button>}
    </Section>,
    schedule: <Schedule key="schedule" day={day} />,
    focus: <FocusBanner key="focus" day={day} />,
    habits: <HabitsToday key="habits" day={day} />,
    dates: <DatesSoon key="dates" />,
  };
  return (
    <div className="page has-hero home">
      <Hero>
        <div className="hero-bar me">
          <button className="who" onClick={() => go('preferences')} aria-label={t('Profile and settings')}><Avatar /><span><b>{greeting()}{s.name && `, ${s.name}`}</b><small>{dayName(day)}, {fmtDate(day)}</small></span></button>
          <div className="row">
            <span className="bell"><IconBtn icon={Bell} weight="fill" size={22} label={unread ? t('Reminders, {n} new', { n: unread }) : t('Reminders')} onClick={() => go('inbox')} />{unread > 0 && <i>{num(Math.min(99, unread))}</i>}</span>
            <IconBtn icon={GearSix} weight="fill" size={22} label={t('Settings')} onClick={() => go('preferences')} />
          </div>
        </div>
        <Clock />
      </Hero>
      <div className="lift">
        <section className="card balance" aria-label={t('Daily Overview')}>
          <div className="progress">
            <Ring size={104} stroke={10} value={pct / 100} label={list.length ? t('{p}% of today done', { p: pct }) : t('No tasks today')}><strong>{num(pct)}%</strong></Ring>
            <div>
              <h2>{t('Daily Progress')}</h2>
              <p>{list.length ? t('{a} of {b} done', { a: done, b: list.length }) : t('No tasks today')}</p>
              <Bar value={(done / Math.max(1, s.dailyTaskTarget)) * 100} />
              <small>{done >= s.dailyTaskTarget ? t('Daily target of {n} reached', { n: s.dailyTaskTarget }) : t('{a} of your daily target of {b}', { a: done, b: s.dailyTaskTarget })}</small>
            </div>
          </div>
          <div className="quads">
            <button onClick={() => go('tasks')}><b>{num(list.length)}</b><span>{t('Total')}</span></button><button onClick={() => go('tasks')}><b>{num(done)}</b><span>{t('Completed')}</span></button>
            <button onClick={() => go('tasks')}><b>{num(list.length - done)}</b><span>{t('Remaining')}</span></button><button onClick={() => go('tasks')} className={overdue.length ? 'late' : ''}><b>{num(overdue.length)}</b><span>{t('Overdue')}</span></button>
          </div>
        </section>
        <div className="quick" role="group" aria-label={t('Quick Actions')}>{quick.map(([l, I, f]) => <button key={l} onClick={f}><i><I size={22} weight="fill" /></i><span>{l}</span></button>)}</div>
        <button className="capture-bar" onClick={() => capture()}><Lightning size={20} weight="fill" /><span>{t('Capture a thought or task')}</span><Plus size={18} weight="bold" /></button>
        <div className="home-grid">{s.sections.filter((x) => x.on).map((x) => body[x.id])}</div>
        <button className="btn ghost wide" onClick={() => open(<Customize />, { label: t('Customize home') })}><SlidersHorizontal size={18} weight="bold" />{t('Customize home')}</button>
      </div>
    </div>
  );
}
function Schedule({ day }: { day: DateStr }) {
  const d = useData(), now = mins(timeOf(Date.now()));
  const next: { day: DateStr; i: ReturnType<typeof dayItems>[number] }[] = [];
  for (let n = 0; n < 14 && next.length < 4; n++) for (const i of dayItems(d, addDays(day, n))) if (!i.done && i.kind !== 'date' && next.length < 4 && (n > 0 ? i.kind === 'event' || i.start != null : i.start == null ? i.kind === 'event' : i.end! > now)) next.push({ day: addDays(day, n), i });
  return (
    <Section title={t('Upcoming Schedule')} action={t('Calendar')} onAction={() => go('calendar')}>
      {next.length ? <ul className="panel">{next.map(({ day: x, i }) => (
        <li key={i.kind + i.key + x}><button onClick={() => openItem(i)}><Badge icon={i.kind === 'event' ? 'users' : 'flag'} color={i.color} /><span><b>{i.title}</b><small>{relDay(x)} · {i.kind === 'event' ? t('Event') : t('Task')}</small></span>
          <strong>{i.start == null ? t('All day') : x === day && i.start <= now ? t('Now') : fmtTime(toTime(i.start))}<small>{x === day && i.start != null && i.start > now ? t('in {x}', { x: fmtDur((i.start - now) * 60000) }) : ''}</small></strong></button></li>))}</ul>
        : <Empty icon="sun" title={t('Nothing scheduled')} body={t('Events and timed tasks for the next two weeks appear here.')} action={<button className="btn soft" onClick={() => newEvent(day)}><CalendarPlus size={18} weight="fill" />{t('Create Event')}</button>} />}
    </Section>
  );
}
function FocusBanner({ day }: { day: DateStr }) {
  const d = useData(), f = focusOn(d, day), goal = getSettings().dailyFocusTarget, live = getFocus();
  const pct = goal ? Math.min(1, f.ms / 60000 / goal) : 0;
  return (
    <Section title={t('Focus Summary')} action={t('See All')} onAction={() => go('stats')}>
      <div className="promo">
        <Ring size={76} stroke={7} value={pct} color="#fff" track="rgba(255,255,255,.25)" label={t('{p}% of your focus goal', { p: Math.round(pct * 100) })}><b>{num(Math.round(pct * 100))}%</b></Ring>
        <div><h3>{fmtDur(f.ms)}</h3><p>{t('of {x} goal', { x: fmtDur(goal * 60000) })}<br />{f.completed === 1 ? t('1 session') : t('{n} sessions', { n: f.completed })}</p></div>
        <button className="btn white" onClick={async () => { if (!live) await attempt(() => startFocus('focus')); go('focus'); }}><Play size={16} weight="fill" />{live ? t('Open') : t('Start Focus')}</button>
      </div>
    </Section>
  );
}
function HabitsToday({ day }: { day: DateStr }) {
  const d = useData(), hs = habitsFor(d, day), done = hs.filter((h) => habitDone(d, h, day)).length;
  const best = hs.reduce((n, h) => Math.max(n, streaks(h, doneDays(d, h)).current), 0);
  return (
    <Section title={t('Habits today')} action={t('See All')} onAction={() => go('habits')}>
      {hs.length ? <div className="card"><p className="summary"><b>{t('{a} of {b} done', { a: done, b: hs.length })}</b>{best > 1 && <span>{t('Longest running streak: {n}', { n: best })}</span>}</p><Bar value={(done / hs.length) * 100} /><div className="habit-strip">{hs.map((h) => <HabitButton key={h.id} h={h} day={day} />)}</div></div>
        : <Empty icon="leaf" title={t('No habits for today')} body={t('Small things, done often, add up.')} action={<button className="btn soft" onClick={() => editHabit()}><Plus size={18} weight="bold" />{t('Add Habit')}</button>} />}
    </Section>
  );
}
function DatesSoon() {
  const d = useData(), now = useNow(60000);
  const xs = d.importantDates.filter((x) => !isPast(x, now)).sort((a, b) => nextDate(a).localeCompare(nextDate(b))).slice(0, 4);
  return (
    <Section title={t('Important Dates')} action={t('See All')} onAction={() => go('dates')}>
      {xs.length ? <div className="date-strip">{xs.map((x) => <button key={x.id} className="card" onClick={() => openDate(x.id)}><Badge icon={x.icon} color={x.color} size={40} /><b>{x.title}</b><small>{fmtDate(nextDate(x))}</small><Countdown x={x} /></button>)}</div>
        : <Empty icon="cake" title={t('Nothing to count down to')} body={t('Add a birthday, exam or trip.')} action={<button className="btn soft" onClick={() => openDate(null)}><Plus size={18} weight="bold" />{t('Add a date')}</button>} />}
    </Section>
  );
}
function Customize() {
  useData();
  const [list, set] = [getSettings().sections, (sections: typeof DEFAULT_SETTINGS.sections) => void attempt(() => saveSettings({ sections }))];
  const move = (i: number, n: number) => { const a = [...list]; const [x] = a.splice(i, 1); a.splice(i + n, 0, x); set(a); };
  return <><SheetHead title={t('Customize home')} /><div className="sheet-body"><p className="muted">{t('Choose what appears and in which order.')}</p>
    <ul className="reorder">{list.map((x, i) => <li key={x.id}><Switch label={t(SECTIONS[x.id])} on={x.on} onChange={(on) => set(list.map((y) => (y.id === x.id ? { ...y, on } : y)))} />
      <IconBtn icon={ArrowUp} size={18} label={t('Move up')} onClick={() => i > 0 && move(i, -1)} className={i === 0 ? 'off' : ''} /><IconBtn icon={ArrowDown} size={18} label={t('Move down')} onClick={() => i < list.length - 1 && move(i, 1)} className={i === list.length - 1 ? 'off' : ''} /></li>)}</ul>
    <button className="btn ghost" onClick={() => set(DEFAULT_SETTINGS.sections)}>{t('Back to the default layout')}</button></div></>;
}
export { CalendarDots, ListChecks, SquaresFour, diffDays, today, useState };
