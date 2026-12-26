import { useState } from 'react';
import { BellRinging, CalendarDots, PencilSimple, Plus, Trash } from '@phosphor-icons/react';
import { commit, uid, useData } from '../data/store';
import { deleteRow, isPast, nextDate } from '../data/tasks';
import { diffDays, isDate, parts, today, toTs, type DateStr } from '../lib/date';
import { fmtDate, fmtTime, num, t } from '../lib/i18n';
import { Area, attempt, Badge, Chips, ColorPick, confirm, Empty, IconBtn, IconPick, Input, REMINDERS, ReminderSelect, Section, SheetHead, Switch, toast, TopBar, useDraft, useNow, useOnce } from '../ui/kit';
import { open, useOverlay } from '../ui/nav';
import { DATE_ICONS } from '../ui/icons';
import { offerNotifications } from './TaskSheets';
import type { ImportantDate } from '../data/types';

/** Days, hours and minutes when a time is set; whole days otherwise. */
export function Countdown({ x, big }: { x: ImportantDate; big?: boolean }) {
  const now = useNow(big ? 1000 : 30000), day = nextDate(x);
  if (isPast(x, now)) { const n = diffDays(x.date, today()); return <em className="count past">{n === 0 ? t('Today') : n === 1 ? t('1 day ago') : t('{n} days ago', { n })}</em>; }
  if (x.time) {
    const m = Math.max(0, Math.ceil((toTs(day, x.time) - now) / 60000)), p = [Math.floor(m / 1440), Math.floor(m / 60) % 24, m % 60];
    return big ? <div className="count big">{([t('days'), t('hours'), t('minutes')] as const).map((l, i) => <span key={l}><b>{num(p[i])}</b>{l}</span>)}</div> : <em className="count">{p[0] ? t('{d}d {h}h {m}m', { d: p[0], h: p[1], m: p[2] }) : t('{h}h {m}m', { h: p[1], m: p[2] })}</em>;
  }
  const n = diffDays(today(), day);
  return big ? <div className="count big"><span><b>{num(n)}</b>{n === 0 ? t('It is today') : n === 1 ? t('day') : t('days')}</span></div> : <em className="count">{n === 0 ? t('Today') : n === 1 ? t('1 day') : t('{n} days', { n })}</em>;
}
export function Dates() {
  const d = useData(), now = useNow(60000), next = d.importantDates.filter((x) => !isPast(x, now)).sort((a, b) => (nextDate(a) + (a.time ?? '')).localeCompare(nextDate(b) + (b.time ?? ''))), past = d.importantDates.filter((x) => isPast(x, now)).sort((a, b) => b.date.localeCompare(a.date));
  const row = (x: ImportantDate) => <li key={x.id}><button className="card daterow" onClick={() => openDate(x.id)}><Badge icon={x.icon} color={x.color} size={48} /><span><b>{x.title}</b><small>{fmtDate(nextDate(x))}{x.time && ` · ${fmtTime(x.time)}`}{x.yearly && ` · ${t('Every year')}`}</small></span><Countdown x={x} /></button></li>;
  return (
    <div className="page"><TopBar title={t('Important Dates')} actions={<IconBtn icon={Plus} label={t('Add a date')} className="solid" onClick={() => openDate(null)} />} />
      {next[0] && <button className="wcard still nextup" onClick={() => openDate(next[0].id)}><span className="wt">{t('Next up')}</span><strong>{next[0].title}</strong><Countdown x={next[0]} big /><span className="wf">{fmtDate(nextDate(next[0]))}</span></button>}
      {next.length > 0 && <Section title={t('Upcoming')}><ul className="list">{next.map(row)}</ul></Section>}{past.length > 0 && <Section title={t('Past')}><ul className="list faded">{past.map(row)}</ul></Section>}
      {!d.importantDates.length && <Empty icon="cake" title={t('Nothing to count down to')} body={t('Birthdays, exams, trips and deadlines all fit here.')} action={<button className="btn primary" onClick={() => openDate(null)}><Plus size={18} weight="bold" />{t('Add a date')}</button>} />}
    </div>
  );
}
export function openDate(id: string | null, day?: DateStr) { id ? open(<DateDetail id={id} />, { label: t('Important date') }) : open(<DateForm day={day} />, { label: t('New important date') }); }
function DateDetail({ id }: { id: string }) {
  const d = useData(), { close } = useOverlay(), x = d.importantDates.find((y) => y.id === id);
  if (!x) return <><SheetHead title={t('Important date')} /><div className="sheet-body"><p className="muted">{t('This date no longer exists.')}</p></div></>;
  const day = nextDate(x), turns = x.yearly && x.icon === 'cake' ? parts(day)[0] - parts(x.date)[0] : 0;
  return <><SheetHead title={t('Important date')} actions={<IconBtn icon={PencilSimple} label={t('Edit')} onClick={() => open(<DateForm x={x} />, { label: t('Edit important date') })} />} /><div className="sheet-body detail">
    <div className="date-top"><Badge icon={x.icon} color={x.color} size={72} /><h3>{x.title}</h3>{turns > 0 && <p>{t('Turning {n}', { n: turns })}</p>}<Countdown x={x} big /></div>{x.description && <p className="prose">{x.description}</p>}
    <ul className="facts"><li><CalendarDots size={20} weight="fill" /><span>{fmtDate(day)}{x.time && ` · ${fmtTime(x.time)}`}{x.yearly && <small>{t('Every year')}</small>}</span></li>{x.reminder != null && <li><BellRinging size={20} weight="fill" /><span>{t(REMINDERS.find((r) => r[0] === x.reminder)?.[1] ?? '')}</span></li>}</ul>
    <button className="btn ghost red" onClick={async () => { if (await confirm(t('Delete this date?'), x.title, t('Delete'))) { await attempt(() => deleteRow('importantDates', id), t('Date deleted'), (u) => u); close(); } }}><Trash size={18} weight="fill" />{t('Delete')}</button></div></>;
}
function DateForm({ x, day }: { x?: ImportantDate; day?: DateStr }) {
  const { close } = useOverlay(), once = useOnce(), [touched, setT] = useState(false);
  const { form: f, set, clear } = useDraft(x ? 'date:' + x.id : 'date:new', { title: x?.title ?? '', date: x?.date ?? day ?? today(), time: x?.time ?? (null as string | null), icon: x?.icon ?? 'cake', color: x?.color ?? '#d946a6', description: x?.description ?? '', reminder: x ? x.reminder : (1440 as number | null), yearly: x?.yearly ?? false });
  const KINDS = [{ v: 'cake', label: t('Birthday'), y: true }, { v: 'exam', label: t('Exam') }, { v: 'plane', label: t('Travel') }, { v: 'heart', label: t('Anniversary'), y: true }, { v: 'briefcase', label: t('Project Deadline') }, { v: 'star', label: t('Other') }];
  const errs = { title: !f.title.trim() && t('Give the date a title'), date: !isDate(f.date) && t('Pick a date') };
  const save = () => once.run(async () => { setT(true); if (errs.title || errs.date) return; if (await attempt(async () => { await commit([{ t: 'importantDates', put: { ...f, title: f.title.trim(), id: x?.id ?? uid(), createdAt: Date.now() } }]); return true; }, t('Date saved'))) { clear(); close(); if (f.reminder != null) offerNotifications(); } });
  return <form className="form" noValidate onSubmit={(e) => { e.preventDefault(); void save(); }}><SheetHead title={x ? t('Edit important date') : t('New important date')} /><div className="sheet-body">
    <Input label={t('Title')} data-autofocus={x ? undefined : ''} value={f.title} maxLength={120} onChange={(title) => set({ title })} error={touched && errs.title} />
    {!x && <Chips wrap label={t('Kind')} value={f.icon} onChange={(icon) => set({ icon, yearly: !!KINDS.find((q) => q.v === icon)?.y })} options={KINDS} />}
    <div className="two"><Input label={t('Date')} type="date" value={f.date} onChange={(date) => set({ date })} error={errs.date} /><Input label={t('Time (optional)')} type="time" value={f.time ?? ''} onChange={(v) => set({ time: v || null })} /></div>
    <Switch label={t('Repeats every year')} on={f.yearly} onChange={(yearly) => set({ yearly })} /><ReminderSelect value={f.reminder} timed={!!f.time} onChange={(reminder) => set({ reminder })} />
    <IconPick value={f.icon} icons={DATE_ICONS} color={f.color} onChange={(icon) => set({ icon })} /><ColorPick value={f.color} onChange={(color) => set({ color })} /><Area label={t('Description')} value={f.description} onChange={(description) => set({ description })} />
  </div><footer className="sheet-foot"><button className="btn primary wide" disabled={once.busy}>{t('Save')}</button></footer></form>;
}
export { toast };
