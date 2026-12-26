import { useState } from 'react';
import { CalendarDots, CaretLeft, CaretRight, CheckCircle, ClockCountdown, Star, Timer, CheckSquare, WarningCircle } from '@phosphor-icons/react';
import { useData } from '../data/store';
import { completions, dayItems, overlapKeys } from '../data/tasks';
import { perDay } from '../data/timers';
import { addDays, dateOf, mins, timeOf, today, toTime, toTs } from '../lib/date';
import { dayName, fmtDate, fmtDur, fmtTime, relDay, t } from '../lib/i18n';
import { cx, Empty, IconBtn, TopBar, Section, Stat } from '../ui/kit';
import { recall, remember } from '../ui/nav';
import { openItem } from './Calendar';
import { openTask } from './TaskSheets';
import { editSession } from './Tracker';
import { TYPE } from './Focus';

type Row = { id: string; at: number; end: number | null; title: string; kind: string; color: string; actual: boolean; done?: boolean; clash?: boolean; icon: typeof Star; run?: () => void };
export function Timeline() {
  const d = useData(), [day, setD] = useState(recall('tl:day', today())), set = (x: string) => { setD(x); remember('tl:day', x); };
  const items = dayItems(d, day), over = overlapKeys(items), a = toTs(day), b = toTs(addDays(day, 1));
  const loose = items.filter((i) => i.start == null), rows: Row[] = [];
  for (const i of items) if (i.start != null) rows.push({ id: i.kind + i.key, at: i.start, end: i.kind === 'date' ? null : i.end, title: i.title, kind: i.kind === 'task' ? t('Planned task') : i.kind === 'event' ? t('Event') : t('Important date'), color: i.color, actual: false, done: i.done, clash: over.has(i.key), icon: i.kind === 'task' ? CheckSquare : i.kind === 'event' ? CalendarDots : Star, run: () => openItem(i) });
  const span = (segs: { s: number; e: number }[]) => { const x = segs.filter((g) => g.e > a && g.s < b); return x.length ? [Math.max(a, x[0].s), Math.min(b, x.at(-1)!.e)] : null; };
  const m = (ts: number) => (ts >= b ? 1439 : mins(timeOf(ts)));
  let tracked = 0, focused = 0;
  for (const s of d.timeSessions) { const x = span(s.segments); if (x) { const ms = perDay(s.segments).get(day) ?? 0; tracked += ms; rows.push({ id: s.id, at: m(x[0]), end: m(x[1]), title: s.activity, kind: t('Tracked {x}', { x: fmtDur(ms) }), color: d.categories.find((c) => c.id === s.categoryId)?.color ?? '#7a7f96', actual: true, icon: Timer, run: () => editSession(s) }); } }
  for (const s of d.focusSessions) { const x = span(s.segments); if (x) { const ms = perDay(s.segments).get(day) ?? 0; if (s.type === 'focus') focused += ms; rows.push({ id: s.id, at: m(x[0]), end: m(x[1]), title: s.taskTitle || t(TYPE[s.type]), kind: `${t(TYPE[s.type])} · ${fmtDur(ms)}`, color: '#8b3df5', actual: true, icon: ClockCountdown, run: s.taskId && d.tasks.some((k) => k.id === s.taskId) ? () => openTask(s.taskId!) : undefined }); } }
  for (const c of completions(d)) if (dateOf(c.at) === day) rows.push({ id: 'c' + c.task.id + c.at, at: m(c.at), end: null, title: c.task.title, kind: t('Task completed'), color: '#3f9b2f', actual: true, icon: CheckCircle, run: () => openTask(c.task.id) });
  rows.sort((x, y) => x.at - y.at || Number(x.actual) - Number(y.actual));
  const now = mins(timeOf(Date.now())), nowAt = day === today() ? rows.findIndex((r) => r.at > now) : -1;
  return (
    <div className="page">
      <TopBar title={t('My Day')} />
      <div className="wcard still tl-day"><div className="cal-title"><IconBtn icon={CaretLeft} label={t('Previous')} onClick={() => set(addDays(day, -1))} /><strong>{relDay(day)}<small>{dayName(day)}, {fmtDate(day)}</small></strong><IconBtn icon={CaretRight} label={t('Next')} onClick={() => set(addDays(day, 1))} /></div>
        <div className="stats3"><Stat label={t('Planned')} value={fmtDur(items.reduce((n, i) => n + (i.start != null && i.kind !== 'date' ? (i.end! - i.start) * 60000 : 0), 0))} /><Stat label={t('Tracked')} value={fmtDur(tracked)} /><Stat label={t('Focused')} value={fmtDur(focused)} /></div></div>
      <div className="legend"><span><i className="planned" />{t('Planned')}</span><span><i className="actual" />{t('Actually happened')}</span></div>
      {rows.length > 0 && <ol className="tl">{rows.map((r, n) => (
        <li key={r.id} className={cx(r.actual ? 'actual' : 'planned', r.done && 'is-done', n === nowAt && 'nownext')} style={{ '--c': r.color } as React.CSSProperties} data-now={n === nowAt ? `${t('Now')} · ${fmtTime(toTime(now))}` : undefined}>
          <time>{fmtTime(toTime(r.at))}</time><i className="node" />
          <button disabled={!r.run} onClick={r.run}><r.icon size={22} weight="fill" /><span><b>{r.title}</b><small>{r.kind}{r.end != null && r.end > r.at && ` · ${t('until {d}', { d: fmtTime(toTime(r.end)) })}`}</small>{r.clash && <small className="late"><WarningCircle size={14} weight="fill" /> {t('Overlaps')}</small>}</span></button></li>))}</ol>}
      {loose.length > 0 && <Section title={t('Any time')}><ul className="list">{loose.map((i) => <li key={i.kind + i.key} className={cx('row-card', i.done && 'is-done')}><i className={cx('kind', i.kind)} style={{ background: i.color }} /><button className="row-main" onClick={() => openItem(i)}><b>{i.title}</b><span className="meta">{i.done ? t('Completed') : i.kind === 'task' ? t('Not scheduled') : t('All day')}</span></button></li>)}</ul></Section>}
      {!rows.length && !loose.length && <Empty icon="sun" title={t('An empty page')} body={t('Plans, focus sessions and tracked time for this day line up here.')} />}
    </div>
  );
}
