import { useState } from 'react';
import { ArrowRight, Pause, PencilSimple, Play, Plus, Stop, Trash } from '@phosphor-icons/react';
import { commit, uid, useData, getSettings } from '../data/store';
import { deleteRow } from '../data/tasks';
import { discardTimer, elapsed, getTimer, pauseTimer, resumeTimer, running, startTimer, stopTimer, totalOf, updateTimer, within, type TimerInfo } from '../data/timers';
import { presetSpan, trackedBy, trackedIn, type Preset } from '../data/stats';
import { addDays, dateOf, isDate, isTime, timeOf, toTs, today } from '../lib/date';
import { clock, fmtDate, fmtDur, fmtTs, relDay, t } from '../lib/i18n';
import { attempt, Badge, CategorySelect, choose, confirm, Empty, Hero, IconBtn, Input, Area, Section, Seg, Select, SheetHead, Switch, toast, TopBar, useDraft, useNow, useOnce } from '../ui/kit';
import { go, open, recall, remember, useOverlay } from '../ui/nav';
import { HBars } from '../ui/charts';
import { SpanPicker } from './SpanPicker';
import type { TimeSession } from '../data/types';

/** Starts tracking. If something is already being timed, the person decides what happens to it. */
export async function beginTimer(info: TimerInfo) {
  const cur = getTimer();
  if (cur) {
    if (cur.taskId && cur.taskId === info.taskId) return go('tracker');
    const r = await choose(t('A timer is already running'), t('"{x}" is at {t}.', { x: cur.activity || t('Untitled activity'), t: clock(elapsed(cur)) }), [
      { label: t('Save it and start the new one'), value: 'save' as const, primary: true }, { label: t('Keep the current timer'), value: 'keep' as const }]);
    if (r !== 'save') return;
    if ((await attempt(async () => { await stopTimer(); return true; })) !== true) return;
  }
  if (await attempt(async () => { await startTimer(info); return true; }, t('Timer started'))) go('tracker');
}

export function Tracker() {
  const d = useData(), cur = getTimer();
  const [name, setName] = useState(recall('trk:name', '')), [cat, setCat] = useState(recall('trk:cat', 'work')), [task, setTask] = useState('');
  const [preset, setPreset] = useState<Preset>(recall('trk:preset', 'today'));
  const [custom, setCustom] = useState(recall('trk:custom', { from: addDays(today(), -6), to: today() }));
  const [by, setBy] = useState<'category' | 'task' | 'project'>(recall('trk:by', 'category'));
  const span = presetSpan(preset, getSettings().weekStart, custom);
  const rows = trackedBy(d, span, by, by === 'task' ? t('No task') : t('No project'));
  const a = toTs(span.from), b = toTs(addDays(span.to, 1));
  const list = d.timeSessions.filter((s) => within(s.segments, a, b) > 0).sort((x, y) => y.start - x.start);
  const openTasks = d.tasks.filter((x) => !x.archivedAt && (x.status === 'open' || x.rule));
  const start = () => {
    const tk = d.tasks.find((x) => x.id === task);
    void beginTimer({ activity: name.trim() || tk?.title || t('Untitled activity'), taskId: tk?.id ?? null, categoryId: tk?.categoryId ?? cat, project: tk?.project ?? '', description: '' });
    setName(''); remember('trk:name', ''); setTask('');
  };
  return (
    <div className="page">
      <TopBar title={t('Time Tracker')} actions={<button className="btn soft small" onClick={() => editSession()}><Plus size={16} weight="bold" />{t('Add manually')}</button>} />
      <div className="cols">
        <div>
          <div className="timer-card">
            {cur ? <Running /> : <>
              <div className="big-time dim">{clock(0)}</div>
              <div className="on-purple">
                <Input label={t('What are you working on?')} value={name} maxLength={200} onChange={(v) => { setName(v); remember('trk:name', v); }} onKeyDown={(e) => { if (e.key === 'Enter') start(); }} />
                <div className="two">
                  <Select label={t('Task')} value={task} onChange={setTask} options={[{ v: '', label: t('No task') }, ...openTasks.map((x) => ({ v: x.id, label: x.title }))]} />
                  {!task && <CategorySelect value={cat} onChange={(v) => { setCat(v); remember('trk:cat', v); }} />}
                </div>
              </div>
              <button className="btn white wide" onClick={start}><Play size={20} weight="fill" />{t('Start')}</button>
            </>}
          </div>
          <Section title={t('Report')}>
            <SpanPicker preset={preset} custom={custom} onChange={(p, c) => { setPreset(p); setCustom(c); remember('trk:preset', p); remember('trk:custom', c); }} />
            <div className="card">
              <div className="headline"><strong>{fmtDur(trackedIn(d, span))}</strong><span>{t('tracked in this period')}</span></div>
              <Seg light label={t('Group by')} value={by} onChange={(v) => { setBy(v); remember('trk:by', v); }} options={[{ v: 'category', label: t('Category') }, { v: 'task', label: t('Task') }, { v: 'project', label: t('Project') }]} />
              {rows.length ? <HBars rows={rows.map((r) => ({ label: by === 'category' ? t(r.label) : r.label, value: r.ms, text: fmtDur(r.ms), color: by === 'category' ? d.categories.find((c) => c.id === r.key)?.color : undefined }))} /> : <p className="muted pad">{t('Nothing tracked in this period.')}</p>}
            </div>
          </Section>
        </div>
        <Section title={t('Sessions')}>
          {list.length ? (
            <ul className="panel">
              {list.slice(0, 200).map((s) => {
                const c = d.categories.find((x) => x.id === s.categoryId);
                return <li key={s.id}><button onClick={() => editSession(s)}><Badge icon={c?.icon ?? 'folder'} color={c?.color ?? '#7a7f96'} /><span><b>{s.activity}</b><small>{relDay(dateOf(s.start))} · {fmtTs(s.start)} – {fmtTs(s.end)}</small></span><strong>{fmtDur(s.duration)}</strong></button></li>;
              })}
            </ul>
          ) : <Empty icon="alarm" title={t('No sessions yet')} body={t('Start the timer, or add time you already spent.')} />}
        </Section>
      </div>
    </div>
  );
}
function Running() {
  const d = useData(), c = getTimer()!, on = running(c), now = useNow(500, on), once = useOnce(), [activity, setActivity] = useState(c.activity);
  const task = d.tasks.find((x) => x.id === c.taskId), cat = d.categories.find((x) => x.id === c.categoryId);
  return (
    <>
      <span className="state">{on ? t('Tracking') : t('Paused')}</span>
      <div className="big-time" role="timer" aria-label={t('Elapsed time')}>{clock(elapsed(c, now))}</div>
      <div className="on-purple">
        <Input label={t('Activity')} value={activity} maxLength={200} onChange={(v) => { setActivity(v); void attempt(() => updateTimer({ activity: v })); }} />
        <p className="center-line">{task && <><b>{task.title}</b> · </>}{t(cat?.name ?? 'Other')}</p>
      </div>
      <div className="two">
        {on ? <button className="btn glass" onClick={() => void attempt(pauseTimer)}><Pause size={20} weight="fill" />{t('Pause')}</button> : <button className="btn glass" onClick={() => void attempt(resumeTimer)}><Play size={20} weight="fill" />{t('Resume')}</button>}
        <button className="btn white" disabled={once.busy} onClick={() => void once.run(async () => { const r = await attempt(stopTimer); if (r) toast(t('Saved {x}', { x: fmtDur(r.duration) })); })}><Stop size={20} weight="fill" />{t('Stop and save')}</button>
      </div>
      <button className="link on-dark" onClick={async () => { if (await confirm(t('Discard this timer?'), t('The time will not be saved.'), t('Discard'))) void attempt(discardTimer); }}>{t('Discard')}</button>
    </>
  );
}
export const editSession = (s?: TimeSession) => open(<SessionForm s={s} />, { label: s ? t('Edit session') : t('Add time') });
function SessionForm({ s }: { s?: TimeSession }) {
  const d = useData(), { close } = useOverlay(), once = useOnce();
  const [touched, setTouched] = useState(false);
  const { form: f, set, dirty, clear } = useDraft(s ? 'time:' + s.id : 'time:new', {
    activity: s?.activity ?? '', date: dateOf(s?.start ?? Date.now()), start: s ? timeOf(s.start) : '09:00', end: s ? timeOf(s.end) : '10:00',
    overnight: s ? dateOf(s.end) > dateOf(s.start) : false, categoryId: s?.categoryId ?? 'work', taskId: s?.taskId ?? '', project: s?.project ?? '', description: s?.description ?? '',
  });
  const ok = isDate(f.date) && isTime(f.start) && isTime(f.end);
  const from = ok ? toTs(f.date, f.start) : 0, to = ok ? toTs(f.overnight ? addDays(f.date, 1) : f.date, f.end) : 0;
  const timesChanged = !s || f.date !== dateOf(s.start) || f.start !== timeOf(s.start) || f.end !== timeOf(s.end) || f.overnight !== dateOf(s.end) > dateOf(s.start);
  const errs = {
    activity: !f.activity.trim() && t('Say what you did'), date: !isDate(f.date) && t('Pick a date'),
    end: ok ? timesChanged && (to <= from ? (f.overnight ? t('The end must be after the start') : t('The end is before the start. Turn on "Ends the next day" if it ran past midnight.')) : to - from > 864e5 ? t('A session can be at most 24 hours') : to > Date.now() + 60000 && t('This ends in the future')) : t('Pick a time'),
  };
  const save = () => once.run(async () => {
    setTouched(true);
    if (Object.values(errs).some(Boolean)) return toast(t('Please fix the marked fields'), { bad: true });
    const seg = timesChanged ? { start: from, end: to, segments: [{ s: from, e: to }], pausedMs: 0, duration: to - from } : {};
    const base: TimeSession = s ?? { id: uid(), start: from, end: to, segments: [], pausedMs: 0, duration: 0, manual: true, createdAt: Date.now(), activity: '', categoryId: '', taskId: null, project: '', description: '' };
    const rec: TimeSession = { ...base, ...seg, activity: f.activity.trim(), categoryId: f.categoryId, taskId: f.taskId || null, project: f.project.trim(), description: f.description };
    if (await attempt(async () => { await commit([{ t: 'timeSessions', put: rec }]); return true; }, t('Time saved'))) { clear(); close(); }
  });
  return (
    <form className="form" noValidate onSubmit={(e) => { e.preventDefault(); void save(); }}>
      <SheetHead title={s ? t('Edit session') : t('Add time')} actions={s && <IconBtn icon={Trash} label={t('Delete')} onClick={async () => { if (await confirm(t('Delete this session?'), `${s.activity} · ${fmtDur(s.duration)}`, t('Delete'))) { await attempt(() => deleteRow('timeSessions', s.id), t('Session deleted'), (u) => u); clear(); close(); } }} />} />
      <div className="sheet-body">
        <Input label={t('Activity')} data-autofocus={s ? undefined : ''} value={f.activity} maxLength={200} onChange={(activity) => set({ activity })} error={touched && errs.activity} />
        <Input label={t('Date')} type="date" max={today()} value={f.date} onChange={(date) => set({ date })} error={errs.date} />
        <div className="two"><Input label={t('Start time')} type="time" value={f.start} onChange={(start) => set({ start })} /><Input label={t('End time')} type="time" value={f.end} onChange={(end) => set({ end })} error={errs.end} /></div>
        <Switch label={t('Ends the next day')} on={f.overnight} onChange={(overnight) => set({ overnight })} />
        {s && s.pausedMs >= 1000 && <p className="hint">{t('{x} of breaks are left out. Changing the times counts the whole stretch.', { x: fmtDur(s.pausedMs) })}</p>}
        {ok && !errs.end && <p className="hint">{t('Duration: {x}', { x: fmtDur(timesChanged ? to - from : totalOf(s!.segments)) })}</p>}
        <Select label={t('Task')} value={f.taskId} onChange={(taskId) => { const tk = d.tasks.find((x) => x.id === taskId); set({ taskId, ...(tk ? { categoryId: tk.categoryId, project: tk.project || f.project, activity: f.activity || tk.title } : {}) }); }} options={[{ v: '', label: t('No task') }, ...d.tasks.map((x) => ({ v: x.id, label: x.title }))]} />
        <CategorySelect value={f.categoryId} onChange={(categoryId) => set({ categoryId })} />
        <Input label={t('Project')} value={f.project} maxLength={80} onChange={(project) => set({ project })} />
        <Area label={t('Description')} value={f.description} onChange={(description) => set({ description })} />
      </div>
      <footer className="sheet-foot"><button className="btn primary wide" disabled={once.busy || (!!s && !dirty)}><PencilSimple size={18} weight="fill" />{t('Save time')}</button></footer>
    </form>
  );
}
export { ArrowRight, Hero, fmtDate };
