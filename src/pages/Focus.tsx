import { useEffect, useState } from 'react';
import { ArrowCounterClockwise, ArrowsIn, ArrowsOut, GearSix, Pause, Play, Stop } from '@phosphor-icons/react';
import { getSettings, saveSettings, useData } from '../data/store';
import { elapsed, endFocus, focusDoneToday, getFocus, nextFocusType, pauseFocus, plannedFor, remaining, restartFocus, resumeFocus, running, startFocus } from '../data/timers';
import { deleteRow, tasksOn } from '../data/tasks';
import { focusOn } from '../data/stats';
import { dateOf, today } from '../lib/date';
import { clock, fmtDur, fmtTs, num, relDay, t, k } from '../lib/i18n';
import { attempt, Bar, choose, confirm, cx, Empty, Hero, IconBtn, Input, Ring, Section, Seg, Select, SheetHead, Stat, toast, useNow } from '../ui/kit';
import { open, recall, remember, useOverlay } from '../ui/nav';
import type { FocusSession, FocusType } from '../data/types';

export const TYPE: Record<FocusType, string> = { focus: k('Focus'), short: k('Short Break'), long: k('Long Break') };

export function Focus() {
  const d = useData(), s = getSettings(), f = getFocus();
  const [type, setType] = useState<FocusType>(recall('focus:type', 'focus')), [task, setTask] = useState(recall('focus:task', '')), [calm, setCalm] = useState(false);
  const on = !!f && running(f), now = useNow(250, on);
  const cur = f?.type ?? type, plan = f?.plannedMs ?? plannedFor(type), left = f ? remaining(f, now) : plan;
  const st = focusOn(d, today()), doneN = focusDoneToday(), inCycle = doneN % s.longEvery;
  const todays = tasksOn(d, today()).filter((x) => !x.done), others = d.tasks.filter((x) => !x.archivedAt && (x.status === 'open' || x.rule) && !todays.some((y) => y.id === x.id));
  const linked = d.tasks.find((x) => x.id === f?.taskId);
  const hist = [...d.focusSessions].sort((a, b) => b.start - a.start);
  const [all, setAll] = useState(false);
  useEffect(() => { document.body.classList.toggle('calm', calm); return () => document.body.classList.remove('calm'); }, [calm]);
  useEffect(() => { if (!calm) return; const h = (e: KeyboardEvent) => { if (e.key === 'Escape') setCalm(false); }; addEventListener('keydown', h); return () => removeEventListener('keydown', h); }, [calm]);
  const start = () => { const tk = d.tasks.find((x) => x.id === task); void attempt(() => startFocus(type, type === 'focus' ? tk : null)); };
  const end = async () => {
    if (!f) return;
    if (elapsed(f) >= 60000 && !(await confirm(t('End this session early?'), t('The {x} so far will be saved, but it won\'t count as a completed session.', { x: fmtDur(elapsed(f)) }), t('End Session'), false))) return;
    const r = await attempt(async () => ({ rec: await endFocus() }));
    if (r) toast(r.rec ? t('Saved {x}', { x: fmtDur(r.rec.actualMs) }) : t('Ended. Under a minute is not recorded.'));
  };
  return (
    <div className="page has-hero focus">
      <Hero className="focus-hero">
        <div className="hero-bar"><IconBtn icon={calm ? ArrowsIn : ArrowsOut} label={calm ? t('Leave calm view') : t('Calm view')} pressed={calm} onClick={() => setCalm(!calm)} /><h1>{t('Focus')}</h1><IconBtn icon={GearSix} weight="fill" label={t('Focus settings')} onClick={() => open(<FocusSettings />, { label: t('Focus settings') })} /></div>
        {!f && <Seg label={t('Session type')} value={type} onChange={(v) => { setType(v); remember('focus:type', v); }} options={(['focus', 'short', 'long'] as const).map((v) => ({ v, label: t(TYPE[v]) }))} />}
        <Ring size={250} stroke={13} value={left / plan} color="#fff" track="rgba(255,255,255,.2)" label={t('{x} left', { x: clock(left, true) })}>
          <span className="state">{f ? (on ? t(TYPE[cur]) : t('Paused')) : t('{n} minutes', { n: plan / 60000 })}</span>
          <strong className="big-time" role="timer">{clock(left, true)}</strong>
          <span className="cycle" aria-label={t('{a} of {b} sessions before a long break', { a: inCycle, b: s.longEvery })}>{Array.from({ length: s.longEvery }, (_, i) => <i key={i} className={cx(i < inCycle && 'on')} />)}</span>
        </Ring>
        {f ? <p className="center-line"><b>{linked?.title ?? (f.taskTitle || (f.type === 'focus' ? t('No task chosen') : t('Rest your eyes and move a little')))}</b></p>
          : type === 'focus' ? <div className="on-purple"><Select label={t('Working on')} value={task} onChange={(v) => { setTask(v); remember('focus:task', v); }} options={[{ v: '', label: t('No task') }, ...todays.map((x) => ({ v: x.id, label: x.title })), ...others.map((x) => ({ v: x.id, label: x.title }))]} /></div>
          : <p className="center-line">{t('Rest your eyes and move a little')}</p>}
        <div className="focus-ctl">
          {f ? <>
            <IconBtn icon={ArrowCounterClockwise} label={t('Restart')} className="glass big" size={24} onClick={async () => { if (elapsed(f) < 60000 || (await confirm(t('Restart this session?'), t('The time so far will not be saved.'), t('Restart')))) void attempt(restartFocus); }} />
            <button className="play" aria-label={on ? t('Pause') : t('Resume')} onClick={() => void attempt(on ? pauseFocus : resumeFocus)}>{on ? <Pause size={34} weight="fill" /> : <Play size={34} weight="fill" />}</button>
            <IconBtn icon={Stop} weight="fill" label={t('End Session')} className="glass big" size={24} onClick={() => void end()} />
          </> : <button className="btn white start" onClick={start}><Play size={22} weight="fill" />{type === 'focus' ? t('Start Focus') : t('Start Break')}</button>}
        </div>
      </Hero>
      <div className="lift hide-calm">
        <section className="card"><div className="stats3"><Stat label={t('Focus time today')} value={fmtDur(st.ms)} /><Stat label={t('Sessions Completed')} value={num(st.completed)} /><Stat label={t('Daily goal')} value={fmtDur(s.dailyFocusTarget * 60000)} /></div><Bar value={s.dailyFocusTarget ? (st.ms / 60000 / s.dailyFocusTarget) * 100 : 0} /></section>
        <Section title={t('Recent sessions')}>
          {hist.length ? <><ul className="panel">{hist.slice(0, all ? 200 : 6).map((x) => <li key={x.id}><button onClick={async () => { if (await choose(t(TYPE[x.type]), `${x.taskTitle ? x.taskTitle + ' · ' : ''}${relDay(dateOf(x.start))}, ${fmtTs(x.start)} – ${fmtTs(x.end)} · ${fmtDur(x.actualMs)}`, [{ label: t('Delete this session'), value: true, danger: true }])) void attempt(() => deleteRow('focusSessions', x.id), t('Session deleted'), (u) => u); }}>
            <i className="round">{x.type === 'focus' ? <Play size={18} weight="fill" /> : <Pause size={18} weight="fill" />}</i><span><b>{x.taskTitle || t(TYPE[x.type])}</b><small>{relDay(dateOf(x.start))} · {fmtTs(x.start)} · {x.status === 'completed' ? t('Completed') : t('Ended early')}</small></span><strong>{fmtDur(x.actualMs)}</strong></button></li>)}</ul>
            {hist.length > 6 && <button className="link" onClick={() => setAll(!all)}>{all ? t('Show less') : t('Show more')}</button>}</>
            : <Empty icon="brain" title={t('No sessions yet')} body={t('Pick something to work on and press start.')} />}
        </Section>
      </div>
    </div>
  );
}
const LIMIT = { focusMin: [1, 240], shortMin: [1, 60], longMin: [1, 120], longEvery: [1, 12], dailyFocusTarget: [5, 960] } as const;
/** A number setting that is saved once it is valid, and says what is allowed when it isn't. */
export function NumSetting({ id, label, unit }: { id: keyof typeof LIMIT | 'dailyTaskTarget'; label: string; unit?: string }) {
  const [a, b] = id === 'dailyTaskTarget' ? [1, 50] : LIMIT[id], [v, set] = useState(String(getSettings()[id]));
  const ok = /^\d+$/.test(v) && +v >= a && +v <= b;
  return <Input label={unit ? `${label} (${unit})` : label} type="number" inputMode="numeric" min={a} max={b} value={v} error={!ok && t('Enter a number from {a} to {b}', { a, b })} onChange={(x) => { set(x); if (/^\d+$/.test(x) && +x >= a && +x <= b) void attempt(() => saveSettings({ [id]: +x })); }} />;
}
function FocusSettings() {
  const { close } = useOverlay();
  return <><SheetHead title={t('Focus settings')} /><div className="sheet-body">
    <NumSetting id="focusMin" label={t('Focus')} unit={t('minutes')} /><div className="two"><NumSetting id="shortMin" label={t('Short Break')} unit={t('minutes')} /><NumSetting id="longMin" label={t('Long Break')} unit={t('minutes')} /></div>
    <NumSetting id="longEvery" label={t('Focus sessions before a long break')} /><NumSetting id="dailyFocusTarget" label={t('Daily focus goal')} unit={t('minutes')} />
    <p className="hint">{t('A session that is already running keeps its length.')}</p><button className="btn primary wide" onClick={close}>{t('Done')}</button></div></>;
}
/** Shown on any page when a session runs out. */
export function focusDone(rec: FocusSession) {
  const next = nextFocusType(rec.type), late = Date.now() - rec.end > 120000;
  open(<FocusDone rec={rec} next={next} late={late} />, { center: true, label: t('Session complete') });
}
function FocusDone({ rec, next, late }: { rec: FocusSession; next: FocusType; late: boolean }) {
  const d = useData(), { close } = useOverlay();
  const tk = d.tasks.find((x) => x.id === rec.taskId);
  return (
    <div className="ask cheer"><Ring size={110} stroke={10} value={1} label={t('Session complete')}><b>{fmtDur(rec.actualMs)}</b></Ring>
      <h2>{rec.type === 'focus' ? t('Session complete') : t('Break is over')}</h2>
      <p className="ask-body">{late ? t('It finished at {x}, while the app was closed.', { x: fmtTs(rec.end) }) : rec.type === 'focus' ? t('{x} today. Time for a break?', { x: fmtDur(focusOn(d, today()).ms) }) : t('Ready for the next round?')}</p>
      <div className="ask-btns"><button className="btn primary" onClick={() => void attempt(() => startFocus(next, next === 'focus' ? tk : null)).then(close)}><Play size={18} weight="fill" />{next === 'focus' ? t('Start Focus') : next === 'long' ? t('Start a long break') : t('Start a short break')}</button><button className="btn ghost" data-autofocus="" onClick={close}>{t('Not now')}</button></div></div>
  );
}
