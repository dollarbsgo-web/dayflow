import { useMemo, useState } from 'react';
import { FilePdf } from '@phosphor-icons/react';
import { getSettings, useData } from '../data/store';
import { completedIn, focusStats, habitStats, peaks, presetSpan, previousSpan, series, taskStats, trackedBy, trackedIn, type Preset, type Span } from '../data/stats';
import { addDays, addMonths, endOfMonth, startOfWeek, startOfMonth, today } from '../lib/date';
import { dayName, digits, fmtDate, fmtDur, fmtHour, fmtShort, monthName, num, t, weekdayName, k } from '../lib/i18n';
import { attempt, Badge, Bar, Empty, Hero, IconBtn, Ring, Section, Seg, Stat, toast } from '../ui/kit';
import { go, recall, remember } from '../ui/nav';
import { AreaChart, Columns, HBars } from '../ui/charts';
import { SpanPicker } from './SpanPicker';
import { reportPdf } from '../lib/pdf';
import { saveFile } from '../lib/platform';
import { MODULES } from './Home';

type Metric = 'focus' | 'tasks' | 'tracked';
const NAME: Record<Metric, string> = { focus: k('Focus time'), tasks: k('Tasks completed'), tracked: k('Tracked time') };
export const spanText = (s: Span) => (s.from === s.to ? fmtDate(s.from) : `${fmtDate(s.from)} – ${fmtDate(s.to)}`);

export function Stats() {
  const d = useData(), ws = getSettings().weekStart, goal = getSettings().dailyFocusTarget;
  const [preset, setP] = useState<Preset>(recall('st:p', 'week')), [custom, setC] = useState<Span>(recall('st:c', { from: addDays(today(), -29), to: today() })), [m, setM] = useState<Metric>(recall('st:m', 'tasks'));
  const span = presetSpan(preset, ws, custom), prev = previousSpan(preset, span), f = (v: number) => (m === 'tasks' ? num(v) : fmtDur(v));
  const v = useMemo(() => {
    const total = (s: Span) => (m === 'tasks' ? completedIn(d, s).length : m === 'focus' ? focusStats(d, s).ms : trackedIn(d, s));
    // Today has a single bar of data, so its chart shows the week leading up to it.
    const chart = preset === 'today' ? { from: addDays(today(), -6), to: today() } : span;
    const w0 = startOfWeek(today(), ws), mo = startOfMonth(today());
    const pts = (xs: Span[], label: (s: Span) => string) => xs.map((s) => ({ label: label(s), long: spanText(s), value: total(s) }));
    return { now: total(span), before: total(prev), chart, line: series(d, chart, m), task: taskStats(d, span), focus: focusStats(d, span), habit: habitStats(d, span), peak: peaks(d, span), cat: trackedBy(d, span, 'category', ''), byTask: trackedBy(d, span, 'task', t('No task')), byProject: trackedBy(d, span, 'project', t('No project')), tracked: trackedIn(d, span),
      weeks: pts(Array.from({ length: 6 }, (_, i) => { const a = addDays(w0, -7 * (5 - i)); return { from: a, to: addDays(a, 6) }; }), (s) => fmtShort(s.from)),
      months: pts(Array.from({ length: 6 }, (_, i) => { const a = addMonths(mo, i - 5); return { from: a, to: endOfMonth(a) }; }), (s) => monthName(s.from, true)) };
  }, [d, m, preset, custom, ws, today()]);
  const change = v.before ? Math.round(((v.now - v.before) / v.before) * 100) : null;
  const n = v.line.length, startI = Math.max(0, v.line.findIndex((b) => b.from <= today() && b.to >= today()));
  const label = (b: Span) => (n <= 7 ? dayName(b.from, 'short') : b.from === b.to ? digits(String(+b.from.slice(8))) : n > 12 || b.from.slice(0, 7) === b.to.slice(0, 7) && +b.from.slice(8) === 1 && b.to === endOfMonth(b.from) ? monthName(b.from, true) : fmtShort(b.from));
  const days = Math.round((Date.parse(span.to) - Date.parse(span.from)) / 864e5) + 1, has = d.tasks.length + d.focusSessions.length + d.timeSessions.length + d.habitLogs.length > 0;
  const pdf = async () => { toast(t('Preparing the report')); await attempt(async () => saveFile(`dayflow-report-${span.from}-${span.to}.pdf`, await reportPdf(d, span)), t('Report ready')); };
  return (
    <div className="page has-hero stats">
      <Hero className="stat-hero"><div className="hero-bar"><span style={{ width: 44 }} /><h1>{t(NAME[m])}</h1><IconBtn icon={FilePdf} weight="fill" label={t('Export report (PDF)')} onClick={() => void pdf()} /></div><strong className="hero-num">{f(v.now)}</strong><span className="hero-sub">{spanText(span)}</span></Hero>
      <div className="lift">
        <Seg<Metric> label={t('Measure')} value={m} onChange={(x) => { setM(x); remember('st:m', x); }} options={[{ v: 'tasks', label: t('Tasks') }, { v: 'focus', label: t('Focus') }, { v: 'tracked', label: t('Tracked') }]} />
        <SpanPicker year preset={preset} custom={custom} onChange={(p, c) => { setP(p); setC(c); remember('st:p', p); remember('st:c', c); }} />
        {!has ? <Empty icon="star" title={t('Your numbers start with you')} body={t('Complete a task, run a focus session or track some time, and the charts fill in.')} action={<button className="btn primary" onClick={() => go('tasks')}>{t('Go to tasks')}</button>} /> : <div className="cols">
          <div>
            <div className="card chart"><h2>{preset === 'today' ? t('Last 7 days') : t('Trend')}</h2><AreaChart key={m + preset + span.from + span.to} name={t(NAME[m])} format={f} start={v.line.findIndex((b) => b.from <= today() && b.to >= today()) < 0 ? n - 1 : startI} data={v.line.map((b) => ({ label: label(b), long: b.from === b.to ? `${dayName(b.from, 'short')}, ${fmtShort(b.from)}` : `${fmtShort(b.from)} – ${fmtShort(b.to)}`, value: b.value }))} />
              <div className="versus"><div><b>{t('Compared with before')}</b><small>{v.before === 0 ? (v.now ? t('Nothing recorded in the period before') : t('Nothing recorded in either period')) : change === 0 ? t('Same as the period before') : change! > 0 ? t('{p}% more than the period before', { p: change! }) : t('{p}% less than the period before', { p: -change! })}</small></div><Ring size={68} stroke={6} value={v.before ? Math.min(1, v.now / v.before) : v.now ? 1 : 0} label={`${f(v.now)} / ${f(v.before)}`}><b>{f(v.now)}</b></Ring></div></div>
            <Section title={t('Tasks')}><div className="card"><div className="task-stat"><Ring size={104} stroke={10} value={(v.task.rate ?? 0) / 100} label={t('Completion Rate')}><strong>{v.task.rate == null ? '–' : num(v.task.rate) + '%'}</strong></Ring><div className="stats2"><Stat label={t('Total')} value={num(v.task.total)} /><Stat label={t('Completed')} value={num(v.task.done)} /><Stat label={t('Pending')} value={num(v.task.pending)} /><Stat label={t('Overdue')} value={num(v.task.overdue)} color={v.task.overdue ? 'var(--red)' : undefined} /></div></div><p className="hint">{t('Counts tasks dated in this period. The trend above counts tasks by the day you finished them.')}</p></div></Section>
            <Section title={t('When you get things done')}><div className="card">{v.peak ? <div className="stats2 wide"><Stat label={t('Most Productive Day')} value={weekdayName(v.peak.day)} hint={t('{n} tasks completed', { n: v.peak.dayCount })} /><Stat label={t('Most Productive Time')} value={`${fmtHour(v.peak.hour)} – ${fmtHour((v.peak.hour + 1) % 24)}`} hint={t('{n} tasks completed', { n: v.peak.hourCount })} /></div> : <p className="muted">{t('Complete a task in this period to see this.')}</p>}</div></Section>
          </div>
          <div>
            <Section title={t('Focus')}><div className="card"><div className="stats2 wide"><Stat label={t('Total focus')} value={fmtDur(v.focus.ms)} /><Stat label={t('Sessions Completed')} value={num(v.focus.completed)} /><Stat label={t('Average Session Length')} value={v.focus.avg == null ? '–' : fmtDur(v.focus.avg)} /><Stat label={t('Daily average')} value={fmtDur(v.focus.ms / days)} hint={t('Goal: {x} a day', { x: fmtDur(goal * 60000) })} /></div><Bar value={(v.focus.ms / days / 60000 / goal) * 100} /></div></Section>
            <Section title={t('Tracked time')} action={t('Details')} onAction={() => go('tracker')}><div className="card">{v.tracked ? <><div className="headline"><strong>{fmtDur(v.tracked)}</strong><span>{t('tracked in this period')}</span></div><h3>{t('By category')}</h3><HBars rows={v.cat.map((r) => ({ label: t(r.label), value: r.ms, text: fmtDur(r.ms), color: d.categories.find((c) => c.id === r.key)?.color }))} /><h3>{t('By task')}</h3><HBars limit={4} rows={v.byTask.map((r) => ({ label: r.label, value: r.ms, text: fmtDur(r.ms) }))} /><h3>{t('By project')}</h3><HBars limit={4} rows={v.byProject.map((r) => ({ label: r.label, value: r.ms, text: fmtDur(r.ms) }))} /></> : <p className="muted">{t('Nothing tracked in this period.')}</p>}</div></Section>
            <Section title={t('Habits')} action={t('Details')} onAction={() => go('habits')}><div className="card">{d.habits.length ? <><div className="stats2 wide"><Stat label={t('Completion Rate')} value={v.habit.rate == null ? '–' : num(v.habit.rate) + '%'} /><Stat label={t('Consistency')} value={v.habit.consistency == null ? '–' : num(v.habit.consistency) + '%'} hint={t('days with at least one habit done')} /><Stat label={t('Current Streak')} value={num(v.habit.current)} /><Stat label={t('Best Streak')} value={num(v.habit.best)} /></div><ul className="hrows">{v.habit.each.map((e) => <li key={e.h.id}><Badge icon={e.h.icon} color={e.h.color} size={34} /><span>{e.h.name}<Bar color={e.h.color} value={e.due ? (e.done / e.due) * 100 : 0} /></span><b>{num(e.done)}/{num(e.due)}</b></li>)}</ul></> : <p className="muted">{t('No habits yet.')}</p>}</div></Section>
          </div>
          <Section title={t('Weekly Comparison')}><div className="card"><Columns name={t('Weekly Comparison')} data={v.weeks} now={5} format={f} /></div></Section>
          <Section title={t('Monthly Comparison')}><div className="card"><Columns name={t('Monthly Comparison')} data={v.months} now={5} format={f} /></div></Section>
        </div>}
        <Section title={t('Explore')}><div className="solid-tiles">{MODULES.slice(0, 4).map((x) => <button key={x.id} onClick={() => go(x.id)}><x.icon size={30} weight="fill" /><span>{t(x.label)}</span></button>)}</div></Section>
      </div>
    </div>
  );
}
