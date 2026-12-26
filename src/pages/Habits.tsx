import { useState, type CSSProperties } from 'react';
import { CaretLeft, CaretRight, Fire, Minus, PencilSimple, Plus, Trash } from '@phosphor-icons/react';
import { commit, getSettings, uid, useData } from '../data/store';
import { countOn, doneDays, habitDone, habitRate, habitsFor, isScheduled, setCount, streaks, tapHabit } from '../data/habits';
import { deleteHabit } from '../data/tasks';
import { addDays, addMonths, endOfMonth, range, startOfMonth, startOfWeek, today, weekday, type DateStr } from '../lib/date';
import { dayName, digits, fmtDate, monthYear, num, relDay, t, weekdayName, fmtTime, k } from '../lib/i18n';
import { Area, attempt, Badge, Bar, ColorPick, confirm, cx, Empty, Glyph, IconBtn, IconPick, Input, Section, Seg, SheetHead, Stat, toast, TopBar, useDraft, useOnce, WeekdayPick } from '../ui/kit';
import { open, useOverlay } from '../ui/nav';
import { HABIT_ICONS } from '../ui/icons';
import { offerNotifications } from './TaskSheets';
import type { Habit } from '../data/types';

const IDEAS: { name: string; icon: string; color: string; dailyTarget?: number }[] = [
  { name: k('Read Books'), icon: 'book', color: '#8b3df5' }, { name: k('Exercise'), icon: 'barbell', color: '#ef4760' }, { name: k('Drink Water'), icon: 'drop', color: '#3b6cf6', dailyTarget: 8 },
  { name: k('Learn Something'), icon: 'brain', color: '#f59e0b' }, { name: k('Meditation'), icon: 'leaf', color: '#4fa52a' }, { name: k('Sleep on Time'), icon: 'moon', color: '#0e9f8e' }];

const tap = (h: Habit, day: DateStr) => void attempt(() => tapHabit(h, day));
export function HabitButton({ h, day }: { h: Habit; day: DateStr }) {
  const d = useData(), n = countOn(d, h, day), done = n >= h.dailyTarget;
  return (
    <button className={cx('habit-btn', done && 'on')} style={{ '--c': h.color, '--v': `${Math.min(100, (n / h.dailyTarget) * 100)}%` } as CSSProperties} aria-pressed={done} aria-label={`${h.name}${h.dailyTarget > 1 ? `, ${num(n)}/${num(h.dailyTarget)}` : ''}`} onClick={() => tap(h, day)}>
      <i><Glyph name={h.icon} size={24} /></i><span>{h.name}</span>{h.dailyTarget > 1 && <small>{num(n)}/{num(h.dailyTarget)}</small>}
    </button>
  );
}
const freqText = (h: Habit) => (h.frequency === 'daily' ? t('Every day') : h.frequency === 'weekly' ? t('{n} times a week', { n: h.weeklyTarget }) : h.weekdays.map((x) => weekdayName(x, 'short')).join(', '));
const streakText = (h: Habit, n: number) => (h.frequency === 'weekly' ? (n === 1 ? t('1 week') : t('{n} weeks', { n })) : n === 1 ? t('1 day') : t('{n} days', { n }));

export function Habits() {
  const d = useData(), [day, setDay] = useState(today()), ws = startOfWeek(today(), getSettings().weekStart);
  const due = habitsFor(d, day), rest = d.habits.filter((h) => !isScheduled(h, day)), done = due.filter((h) => habitDone(d, h, day)).length;
  const strip = range(addDays(today(), -6), today());
  return (
    <div className="page">
      <TopBar title={t('Habits')} actions={<IconBtn icon={Plus} label={t('Add Habit')} className="solid" onClick={() => editHabit()} />} />
      {d.habits.length > 0 && <div className="wcard still"><span className="wt">{relDay(day)}</span><strong>{t('{a} of {b}', { a: done, b: due.length })}</strong><span className="ws">{due.length && done === due.length ? t('Everything done') : t('habits done')}</span>
        <div className="strip7">{strip.map((x) => { const hs = habitsFor(d, x), n = hs.filter((h) => habitDone(d, h, x)).length; return <button key={x} aria-pressed={x === day} aria-label={fmtDate(x)} onClick={() => setDay(x)}><small>{dayName(x, 'narrow')}</small><b>{digits(String(+x.slice(8)))}</b><i style={{ opacity: hs.length ? 0.25 + (0.75 * n) / hs.length : 0.15 }} /></button>; })}</div></div>}
      {due.length > 0 && <ul className="list habits">{due.map((h) => <HabitRow key={h.id} h={h} day={day} ws={ws} />)}</ul>}
      {rest.length > 0 && <Section title={t('Not scheduled this day')}><ul className="list habits">{rest.map((h) => <HabitRow key={h.id} h={h} day={day} ws={ws} />)}</ul></Section>}
      {!d.habits.length && <Empty icon="leaf" title={t('Build a routine')} body={t('Pick one of these to start, or make your own.')} action={<button className="btn primary" onClick={() => editHabit()}><Plus size={18} weight="bold" />{t('Add Habit')}</button>} />}
      {d.habits.length < 3 && <Section title={t('Ideas')}><div className="ideas">{IDEAS.filter((i) => !d.habits.some((h) => h.name === t(i.name))).map((i) => <button key={i.name} onClick={() => editHabit(undefined, { ...i, name: t(i.name) })}><Badge icon={i.icon} color={i.color} size={38} />{t(i.name)}<Plus size={16} weight="bold" /></button>)}</div></Section>}
    </div>
  );
}
function HabitRow({ h, day, ws }: { h: Habit; day: DateStr; ws: DateStr }) {
  const d = useData(), set = doneDays(d, h), s = streaks(h, set), n = countOn(d, h, day), done = n >= h.dailyTarget;
  return (
    <li className="card habit" style={{ '--c': h.color } as CSSProperties}>
      <button className="row-main" onClick={() => openHabit(h.id)}><Badge icon={h.icon} color={h.color} /><span><b>{h.name}</b><span className="meta">{freqText(h)}{s.current > 0 && <span className="fire"><Fire size={14} weight="fill" />{streakText(h, s.current)}</span>}</span></span></button>
      <div className="step">{h.dailyTarget > 1 && n > 0 && <IconBtn icon={Minus} size={16} label={t('One less')} onClick={() => void attempt(() => setCount(h, day, n - 1))} />}
        <button className={cx('do', done && 'on')} aria-pressed={done} aria-label={done ? t('Undo: {x}', { x: h.name }) : t('Complete: {x}', { x: h.name })} onClick={() => tap(h, day)}>{h.dailyTarget > 1 ? `${num(n)}/${num(h.dailyTarget)}` : done ? t('Done') : t('Mark')}</button></div>
      <div className="week7">{range(ws, addDays(ws, 6)).map((x) => <span key={x} className={cx(set.has(x) && 'on', !isScheduled(h, x) && 'skip', x === today() && 'now')}><i />{dayName(x, 'narrow')}</span>)}</div>
    </li>
  );
}
export const openHabit = (id: string) => open(<HabitDetail id={id} />, { label: t('Habit') });
function HabitDetail({ id }: { id: string }) {
  const d = useData(), { close } = useOverlay(), h = d.habits.find((x) => x.id === id), [m, setM] = useState(startOfMonth(today()));
  if (!h) return <><SheetHead title={t('Habit')} /><div className="sheet-body"><p className="muted">{t('This habit no longer exists.')}</p></div></>;
  const set = doneDays(d, h), s = streaks(h, set), ws0 = getSettings().weekStart, ws = startOfWeek(today(), ws0);
  const wk = habitRate(h, set, ws, addDays(ws, 6)), mo = habitRate(h, set, m, endOfMonth(m)), pad = (weekday(m) - ws0 + 7) % 7;
  const hist = d.habitLogs.filter((l) => l.habitId === id).sort((a, b) => b.date.localeCompare(a.date));
  return (
    <><SheetHead title={h.name} actions={<IconBtn icon={PencilSimple} label={t('Edit')} onClick={() => editHabit(h)} />} /><div className="sheet-body detail" style={{ '--c': h.color } as CSSProperties}>
      <div className="habit-top"><Badge icon={h.icon} color={h.color} size={56} /><div><b>{freqText(h)}</b><small>{h.dailyTarget > 1 && t('{n} a day', { n: h.dailyTarget })}{h.reminder && ` · ${fmtTime(h.reminder)}`}</small>{h.description && <p>{h.description}</p>}</div></div>
      <div className="stats3 card"><Stat label={t('Current Streak')} value={streakText(h, s.current)} /><Stat label={t('Best Streak')} value={streakText(h, s.best)} /><Stat label={t('Total')} value={num(set.size)} /></div>
      <div className="two rates"><div><span>{t('This Week')}</span><b>{num(wk.done)}/{num(h.frequency === 'weekly' ? h.weeklyTarget : wk.due)}</b><Bar color={h.color} value={(wk.done / Math.max(1, h.frequency === 'weekly' ? h.weeklyTarget : wk.due)) * 100} /></div><div><span>{monthYear(m)}</span><b>{num(mo.done)}/{num(mo.due)}</b><Bar color={h.color} value={(mo.done / Math.max(1, mo.due)) * 100} /></div></div>
      <div className="hcal"><div className="cal-title"><IconBtn icon={CaretLeft} label={t('Previous')} onClick={() => setM(addMonths(m, -1))} /><strong>{monthYear(m)}</strong><IconBtn icon={CaretRight} label={t('Next')} className={m >= startOfMonth(today()) ? 'off' : ''} onClick={() => m < startOfMonth(today()) && setM(addMonths(m, 1))} /></div>
        <div className="grid">{Array.from({ length: pad }, (_, i) => <span key={i} />)}{range(m, endOfMonth(m)).map((x) => <button key={x} disabled={x > today()} className={cx(set.has(x) && 'on', !isScheduled(h, x) && 'skip', x === today() && 'now')} aria-pressed={set.has(x)} aria-label={fmtDate(x)} onClick={() => tap(h, x)}>{digits(String(+x.slice(8)))}</button>)}</div>
        <p className="hint">{t('Tap a past day to correct it.')}</p></div>
      {hist.length > 0 && <div className="field"><span className="label">{t('History')}</span><ul className="hist">{hist.slice(0, 20).map((l) => <li key={l.id}><span>{relDay(l.date)}</span><b>{l.count >= h.dailyTarget ? t('Completed') : `${num(l.count)}/${num(h.dailyTarget)}`}</b></li>)}</ul></div>}
      <button className="btn ghost red" onClick={async () => { if (await confirm(t('Delete this habit?'), t('"{x}" and its whole history will be removed.', { x: h.name }), t('Delete'))) { await attempt(() => deleteHabit(id), t('Habit deleted'), (u) => u); close(); } }}><Trash size={18} weight="fill" />{t('Delete habit')}</button>
    </div></>
  );
}
export const editHabit = (h?: Habit, preset?: Partial<Habit>) => open(<HabitForm h={h} preset={preset} />, { label: h ? t('Edit habit') : t('New habit') });
function HabitForm({ h, preset }: { h?: Habit; preset?: Partial<Habit> }) {
  const { close } = useOverlay(), once = useOnce(), [touched, setT] = useState(false);
  const { form: f, set, clear } = useDraft(h ? 'habit:' + h.id : preset ? 'habit:idea:' + preset.icon : 'habit:new', { name: '', description: '', icon: 'star', color: '#8b3df5', frequency: 'daily' as Habit['frequency'], weekdays: [1, 2, 3, 4, 5], dailyTarget: 1, weeklyTarget: 3, reminder: null as string | null, ...h, ...preset });
  const errs = { name: !f.name.trim() && t('Give the habit a name'), days: f.frequency === 'weekdays' && !f.weekdays.length && t('Choose at least one day'), dt: !(f.dailyTarget >= 1 && f.dailyTarget <= 100) && t('Enter a number from {a} to {b}', { a: 1, b: 100 }), wt: f.frequency === 'weekly' && !(f.weeklyTarget >= 1 && f.weeklyTarget <= 7) && t('Enter a number from {a} to {b}', { a: 1, b: 7 }) };
  const save = () => once.run(async () => {
    setT(true);
    if (Object.values(errs).some(Boolean)) return toast(t('Please fix the marked fields'), { bad: true });
    if (await attempt(async () => { await commit([{ t: 'habits', put: { ...f, name: f.name.trim(), id: h?.id ?? uid(), createdAt: h?.createdAt ?? Date.now() } }]); return true; }, h ? t('Habit updated') : t('Habit added'))) { clear(); close(); if (f.reminder) offerNotifications(); }
  });
  return (
    <form className="form" noValidate onSubmit={(e) => { e.preventDefault(); void save(); }}><SheetHead title={h ? t('Edit habit') : t('New habit')} /><div className="sheet-body">
      <Input label={t('Name')} data-autofocus={h ? undefined : ''} value={f.name} maxLength={80} onChange={(name) => set({ name })} error={touched && errs.name} />
      <div className="field"><span className="label">{t('How often')}</span><Seg light label={t('How often')} value={f.frequency} onChange={(frequency) => set({ frequency })} options={[{ v: 'daily', label: t('Every day') }, { v: 'weekdays', label: t('Chosen days') }, { v: 'weekly', label: t('Weekly target') }]} /></div>
      {f.frequency === 'weekdays' && <div className={cx('field', touched && errs.days && 'invalid')}><WeekdayPick value={f.weekdays} onChange={(weekdays) => set({ weekdays })} />{touched && errs.days && <p className="err">{errs.days}</p>}</div>}
      {f.frequency === 'weekly' && <Input label={t('Days per week')} type="number" inputMode="numeric" min={1} max={7} value={f.weeklyTarget || ''} onChange={(v) => set({ weeklyTarget: Math.floor(+v) })} error={errs.wt} />}
      <Input label={t('Times per day')} type="number" inputMode="numeric" min={1} max={100} hint={t('For example 8 glasses of water.')} value={f.dailyTarget || ''} onChange={(v) => set({ dailyTarget: Math.floor(+v) })} error={errs.dt} />
      <Input label={t('Reminder time (optional)')} type="time" value={f.reminder ?? ''} onChange={(v) => set({ reminder: v || null })} />
      <IconPick value={f.icon} icons={HABIT_ICONS} color={f.color} onChange={(icon) => set({ icon })} /><ColorPick value={f.color} onChange={(color) => set({ color })} />
      <Area label={t('Description')} value={f.description} onChange={(description) => set({ description })} />
    </div><footer className="sheet-foot"><button className="btn primary wide" disabled={once.busy}>{h ? t('Save changes') : t('Add Habit')}</button></footer></form>
  );
}
