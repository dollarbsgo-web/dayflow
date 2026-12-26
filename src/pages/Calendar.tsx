import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { CalendarPlus, CaretLeft, CaretRight, CheckSquare, Plus, Star, WarningCircle } from '@phosphor-icons/react';
import { getSettings, useData, type Data } from '../data/store';
import { conflicts, dayItems, getInst, overlapKeys, type DayItem } from '../data/tasks';
import { addDays, addMonths, mins, parts, range, startOfMonth, startOfWeek, timeOf, today, toTime, type DateStr } from '../lib/date';
import { dayName, digits, fmtDate, fmtHour, fmtShort, fmtTime, monthYear, relDay, t } from '../lib/i18n';
import { cx, Empty, Hero, IconBtn, Section, Seg, SheetHead, Tick, useNow } from '../ui/kit';
import { open, recall, remember, useOverlay } from '../ui/nav';
import { completeTask, newTask, openTask } from './TaskSheets';
import { newEvent, openEvent } from './EventSheets';
import { openDate } from './Dates';

export const openItem = (i: { kind: DayItem['kind']; key: string }) => (i.kind === 'task' ? openTask(i.key) : i.kind === 'event' ? openEvent(i.key) : openDate(i.key));
const KIND = { task: () => t('Task'), event: () => t('Event'), date: () => t('Important date') };
type View = 'month' | 'week' | 'day' | 'agenda';

export function Calendar() {
  const d = useData(), s = getSettings();
  const [view, setView] = useState<View>(recall('cal:view', 'month')), [sel, setSel] = useState<DateStr>(recall('cal:sel', today()));
  const pick = (x: DateStr) => { setSel(x); remember('cal:sel', x); };
  const move = (n: number) => pick(view === 'month' ? addMonths(sel, n) : addDays(sel, view === 'week' ? 7 * n : view === 'agenda' ? 14 * n : n));
  const wk = startOfWeek(sel, s.weekStart);
  const title = view === 'week' ? `${fmtShort(wk)} – ${fmtShort(addDays(wk, 6))}` : view === 'day' ? relDay(sel) : monthYear(sel);
  const items = useMemo(() => dayItems(d, sel), [d, sel]);
  return (
    <div className="page has-hero">
      <Hero className="cal-hero">
        <div className="hero-bar"><button className="btn glass small" onClick={() => pick(today())}>{t('Today')}</button><h1 className="sr">{t('Calendar')}</h1><IconBtn icon={Plus} label={t('Add')} className="glass" onClick={() => open(<AddOn day={sel} />, { label: t('Add') })} /></div>
        <div className="cal-title"><IconBtn icon={CaretLeft} label={t('Previous')} onClick={() => move(-1)} /><strong aria-live="polite">{title}</strong><IconBtn icon={CaretRight} label={t('Next')} onClick={() => move(1)} /></div>
      </Hero>
      <div className="lift">
        <Seg<View> label={t('Calendar view')} value={view} onChange={(v) => { setView(v); remember('cal:view', v); }} options={[{ v: 'month', label: t('Month') }, { v: 'week', label: t('Week') }, { v: 'day', label: t('Day') }, { v: 'agenda', label: t('Agenda') }]} />
        {view === 'month' && <div className="cols">
          <Month d={d} sel={sel} onPick={pick} />
          <Section title={relDay(sel)} action={t('Open day')} onAction={() => { setView('day'); remember('cal:view', 'day'); }}><DayList items={items} day={sel} /></Section>
        </div>}
        {view === 'week' && <TimeGrid d={d} days={range(wk, addDays(wk, 6))} sel={sel} onPick={(x) => { pick(x); setView('day'); }} />}
        {view === 'day' && <><div className="day-label">{dayName(sel)}, {fmtDate(sel)}</div><TimeGrid d={d} days={[sel]} sel={sel} /></>}
        {view === 'agenda' && <Agenda d={d} from={sel} />}
      </div>
    </div>
  );
}
function AddOn({ day }: { day: DateStr }) {
  const { close } = useOverlay();
  return <><SheetHead title={t('Add to {d}', { d: relDay(day) })} /><div className="sheet-body pick-list">
    <button onClick={() => { close(); newEvent(day); }}><CalendarPlus size={24} weight="fill" /><span><b>{t('Event')}</b><small>{t('Something at a set time')}</small></span></button>
    <button onClick={() => { close(); newTask({ dueDate: day }); }}><CheckSquare size={24} weight="fill" /><span><b>{t('Task')}</b><small>{t('Something to get done')}</small></span></button>
    <button onClick={() => { close(); openDate(null, day); }}><Star size={24} weight="fill" /><span><b>{t('Important date')}</b><small>{t('A birthday, exam or trip to count down to')}</small></span></button>
  </div></>;
}
export function Month({ d, sel, onPick }: { d: Data; sel: DateStr; onPick: (x: DateStr) => void }) {
  const ws = getSettings().weekStart, first = startOfWeek(startOfMonth(sel), ws), days = range(first, addDays(first, 41));
  const map = useMemo(() => new Map(days.map((x) => [x, dayItems(d, x)])), [d, first]);
  const key = (e: React.KeyboardEvent) => {
    const n = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key];
    if (!n) return;
    e.preventDefault();
    const x = addDays(sel, n);
    onPick(x);
    requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-day="${x}"]`)?.focus());
  };
  return (
    <div className="card month" onKeyDown={key}>
      <div className="wd" aria-hidden>{days.slice(0, 7).map((x) => <span key={x}>{dayName(x, 'short').slice(0, 5)}</span>)}</div>
      <div className="grid">
        {days.map((x) => {
          const it = map.get(x)!, dots = [...new Map(it.filter((i) => !i.done).map((i) => [i.color + i.kind, i])).values()].slice(0, 3);
          return (
            <button key={x} data-day={x} tabIndex={x === sel ? 0 : -1} className={cx(x.slice(0, 7) !== sel.slice(0, 7) && 'out', x === today() && 'now')} aria-pressed={x === sel}
              aria-label={`${dayName(x)}, ${fmtDate(x)}${it.length ? ', ' + t('{n} items', { n: it.length }) : ''}`} onClick={() => onPick(x)}>
              <span>{digits(String(parts(x)[2]))}</span>
              <i className="dots">{dots.map((i) => <i key={i.kind + i.key} className={i.kind} style={{ background: i.color }} />)}{!dots.length && it.length > 0 && <i className="alldone" />}</i>
            </button>
          );
        })}
      </div>
      <div className="legend"><span><i className="task" />{t('Task')}</span><span><i className="event" />{t('Event')}</span><span><i className="date" />{t('Important date')}</span></div>
    </div>
  );
}
export function DayList({ items, day }: { items: DayItem[]; day: DateStr }) {
  const over = overlapKeys(items);
  if (!items.length) return <Empty icon="sun" title={t('Nothing planned')} body={t('This day is free.')} action={<button className="btn soft" onClick={() => open(<AddOn day={day} />, { label: t('Add') })}><Plus size={18} weight="bold" />{t('Add something')}</button>} />;
  return <ul className="list">{items.map((i) => <ItemRow key={i.kind + i.key} i={i} clash={over.has(i.key)} />)}</ul>;
}
function ItemRow({ i, clash }: { i: DayItem; clash?: boolean }) {
  const d = useData();
  return (
    <li className={cx('row-card', i.done && 'is-done')}>
      {i.kind === 'task' ? <Tick on={i.done} color={i.color} label={i.done ? t('Reopen: {x}', { x: i.title }) : t('Complete: {x}', { x: i.title })} onChange={() => { const x = getInst(d, i.key); if (x) void completeTask(x); }} /> : <i className={cx('kind', i.kind)} style={{ background: i.color }} />}
      <button className="row-main" onClick={() => openItem(i)}><b>{i.title}</b><span className="meta">{KIND[i.kind]()}<span>{i.start == null ? (i.kind === 'task' ? t('Any time') : t('All day')) : `${fmtTime(toTime(i.start))}${i.kind !== 'date' ? ' – ' + fmtTime(toTime(i.end!)) : ''}`}</span>{clash && <span className="late"><WarningCircle size={14} weight="fill" /> {t('Overlaps')}</span>}</span></button>
    </li>
  );
}
function Agenda({ d, from }: { d: Data; from: DateStr }) {
  const [n, setN] = useState(30);
  const days = useMemo(() => range(from, addDays(from, n - 1)).map((x) => [x, dayItems(d, x)] as const).filter(([, i]) => i.length), [d, from, n]);
  return (
    <div className="agenda">
      {days.map(([x, i]) => <section key={x}><h2>{relDay(x)}<small>{dayName(x)}</small></h2><DayList items={i} day={x} /></section>)}
      {!days.length && <Empty icon="sun" title={t('Nothing coming up')} body={t('No plans in the {n} days from {d}.', { n, d: fmtDate(from) })} />}
      <button className="btn soft wide" onClick={() => setN(n + 30)}>{t('Look further ahead')}</button>
    </div>
  );
}

const HOUR = 56;
/** Places overlapping blocks side by side. */
function lanes(items: DayItem[]) {
  const out: { i: DayItem; lane: number; of: number }[] = [];
  let group: typeof out = [], ends: number[] = [], until = -1;
  const flush = () => { group.forEach((g) => (g.of = ends.length)); out.push(...group); group = []; ends = []; };
  for (const i of items.filter((x) => x.start != null)) {
    if (i.start! >= until) flush();
    const end = Math.max(i.end!, i.start! + 24);
    let l = ends.findIndex((e) => e <= i.start!);
    if (l < 0) { l = ends.length; ends.push(end); } else ends[l] = end;
    group.push({ i, lane: l, of: 1 });
    until = Math.max(until, end);
  }
  flush();
  return out;
}
function TimeGrid({ d, days, sel, onPick }: { d: Data; days: DateStr[]; sel: DateStr; onPick?: (x: DateStr) => void }) {
  const box = useRef<HTMLDivElement>(null), now = useNow(60000), n0 = today();
  const all = useMemo(() => days.map((x) => dayItems(d, x)), [d, days.join()]);
  useEffect(() => { box.current?.scrollTo({ top: Math.max(0, Math.min(...all.flatMap((a) => a.filter((i) => i.start != null).map((i) => i.start!)), days.includes(n0) ? mins(timeOf(Date.now())) : 480, 480) / 60 - 0.5) * HOUR }); }, [days[0], days.length]);
  const week = days.length > 1;
  const clash = all.some((a) => overlapKeys(a).size);
  return (
    <div className={cx('card tg', week && 'week')} style={{ '--n': days.length } as CSSProperties}>
      {clash && <p className="warn"><WarningCircle size={18} weight="fill" /><span>{t('Some of these times overlap.')}</span></p>}
      {week && <div className="tg-head"><span />{days.map((x) => <button key={x} className={cx(x === n0 && 'now')} aria-current={x === sel ? 'date' : undefined} aria-label={fmtDate(x)} onClick={() => onPick?.(x)}><small>{dayName(x, 'short')}</small><b>{digits(String(+x.slice(8)))}</b></button>)}</div>}
      {all.some((a) => a.some((i) => i.start == null)) && <div className="tg-all"><span>{t('Any time')}</span>{all.map((a, k) => <div key={k}>{a.filter((i) => i.start == null).map((i) => <button key={i.kind + i.key} className={cx('blk', i.done && 'done')} style={{ '--c': i.color } as CSSProperties} onClick={() => openItem(i)}>{i.title}</button>)}</div>)}</div>}
      <div className="tg-scroll" ref={box} tabIndex={0} role="region" aria-label={t('Hours of the day')}>
        <div className="tg-body" style={{ height: 24 * HOUR }}>
          {Array.from({ length: 24 }, (_, h) => <span key={h} className="hr" style={{ top: h * HOUR }}><em>{h ? fmtHour(h) : ''}</em></span>)}
          <div className="tg-cols">{days.map((x, k) => (
            <div key={x} onClick={(e) => { if (e.target === e.currentTarget) newEvent(x, toTime(Math.min(1380, Math.floor(e.nativeEvent.offsetY / HOUR) * 60))); }}>
              {lanes(all[k]).map(({ i, lane, of }) => (
                <button key={i.kind + i.key} className={cx('blk', i.done && 'done', of > 1 && 'clash')} onClick={() => openItem(i)} aria-label={`${i.title}, ${fmtTime(toTime(i.start!))}`}
                  style={{ '--c': i.color, top: (i.start! / 60) * HOUR + 1, height: Math.max(24, ((i.end! - i.start!) / 60) * HOUR - 2), left: `${(lane / of) * 100}%`, width: `calc(${100 / of}% - 3px)` } as CSSProperties}>
                  <b>{i.title}</b>{!week && i.end! - i.start! >= 45 && <small>{fmtTime(toTime(i.start!))} – {fmtTime(toTime(i.end!))}</small>}
                </button>))}
              {x === n0 && <i className="nowline" style={{ top: (mins(timeOf(now)) / 60) * HOUR }} />}
            </div>))}
          </div>
        </div>
      </div>
    </div>
  );
}
export { conflicts };
