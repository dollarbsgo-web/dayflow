import { useState } from 'react';
import { CalendarDots, Flag, Minus, PencilSimple, Plus, Trash } from '@phosphor-icons/react';
import { commit, uid, useData } from '../data/store';
import { goalPeriod, goalProgress } from '../data/habits';
import { deleteGoal, taskView } from '../data/tasks';
import { dateOf, diffDays, today, isDate } from '../lib/date';
import { fmtDate, fmtTs, num, relDay, t, k } from '../lib/i18n';
import { Area, attempt, Badge, Bar, CategorySelect, Chips, confirm, cx, Empty, IconBtn, Input, LineEditor, Ring, Section, Seg, Select, SheetHead, Tick, toast, TopBar, useDraft, useOnce } from '../ui/kit';
import { open, recall, remember, useOverlay } from '../ui/nav';
import { newTask, TaskRow } from './TaskSheets';
import type { Goal } from '../data/types';
import type { Op } from '../data/db';

const TYPES: { v: Goal['type']; label: string }[] = [{ v: 'daily', label: k('Daily') }, { v: 'weekly', label: k('Weekly') }, { v: 'monthly', label: k('Monthly') }, { v: 'yearly', label: k('Yearly') }, { v: 'custom', label: k('Custom') }];
const left = (g: Goal, done: boolean) => {
  if (done) return t('Achieved');
  if (!g.deadline) return t('No deadline');
  const n = diffDays(today(), g.deadline);
  return n < 0 ? (n === -1 ? t('1 day overdue') : t('{n} days overdue', { n: -n })) : n === 0 ? t('Due today') : n === 1 ? t('1 day left') : t('{n} days left', { n });
};
const amount = (g: Goal, value: number, target: number) => `${num(value, 2)} / ${num(target, 2)} ${g.progressFrom === 'milestones' ? t('milestones') : g.progressFrom === 'tasks' ? t('tasks') : g.unit}`;

export function Goals() {
  const d = useData(), [tab, setTab] = useState<'active' | 'done'>(recall('goals:tab', 'active')), [type, setType] = useState<'' | Goal['type']>('');
  const all = d.goals.map((g) => ({ g, p: goalProgress(d, g) })), show = all.filter((x) => x.p.done === (tab === 'done') && (!type || x.g.type === type)).sort((a, b) => (a.g.deadline ?? '9').localeCompare(b.g.deadline ?? '9'));
  return (
    <div className="page">
      <TopBar title={t('Goals')} actions={<IconBtn icon={Plus} label={t('New goal')} className="solid" onClick={() => editGoal()} />} />
      {d.goals.length > 0 && <><Seg label={t('Show')} value={tab} onChange={(v) => { setTab(v); remember('goals:tab', v); }} options={[{ v: 'active', label: t('In progress') }, { v: 'done', label: t('Achieved') }]} />
        <Chips label={t('Goal type')} value={type} onChange={setType} options={[{ v: '' as const, label: t('All') }, ...TYPES.map((x) => ({ v: x.v, label: t(x.label) }))]} /></>}
      <ul className="list goals">{show.map(({ g, p }) => { const c = d.categories.find((x) => x.id === g.categoryId); return (
        <li key={g.id}><button className="card goal" onClick={() => openGoal(g.id)}><Badge icon={c?.icon ?? 'target'} color={c?.color ?? '#8b3df5'} /><span><b>{g.title}</b><small>{amount(g, p.value, p.target)}</small><Bar value={p.pct} color={c?.color} /><small className={cx(!p.done && g.deadline && g.deadline < today() && 'late')}>{t(TYPES.find((x) => x.v === g.type)!.label)} · {left(g, p.done)}</small></span><strong>{num(p.pct)}%</strong></button></li>); })}</ul>
      {!show.length && <Empty icon="target" title={d.goals.length ? (tab === 'done' ? t('No achieved goals yet') : t('No goals here')) : t('Aim for something')} body={d.goals.length ? undefined : t('Set a target and watch it get closer.')} action={<button className="btn primary" onClick={() => editGoal()}><Plus size={18} weight="bold" />{t('New goal')}</button>} />}
    </div>
  );
}
export const openGoal = (id: string) => open(<GoalDetail id={id} />, { label: t('Goal') });
function GoalDetail({ id }: { id: string }) {
  const d = useData(), { close } = useOverlay(), g = d.goals.find((x) => x.id === id), [step, setStep] = useState('1'), [ms, setMs] = useState('');
  if (!g) return <><SheetHead title={t('Goal')} /><div className="sheet-body"><p className="muted">{t('This goal no longer exists.')}</p></div></>;
  const p = goalProgress(d, g), miles = d.milestones.filter((m) => m.goalId === id).sort((a, b) => a.order - b.order), logs = d.goalLogs.filter((l) => l.goalId === id).sort((a, b) => b.at - a.at);
  const tasks = [...taskView(d, 'all'), ...taskView(d, 'completed').filter((x) => x.occ)].filter((x) => x.goalId === id);
  const n = Number(step), bad = !(Number.isFinite(n) && n > 0);
  const bump = (sign: 1 | -1) => {
    if (bad) return;
    const value = Math.max(0, Math.round((g.current + sign * n) * 100) / 100), now = Date.now();
    if (value === g.current) return;
    void attempt(() => commit([{ t: 'goals', put: { ...g, current: value, updatedAt: now } }, { t: 'goalLogs', put: { id: uid(), goalId: id, at: now, value, delta: Math.round((value - g.current) * 100) / 100 } }]), value >= g.target && g.current < g.target ? t('Goal achieved') : t('Progress updated'));
  };
  const toggle = (m: (typeof miles)[number]) => {
    const now = Date.now(), done = miles.filter((x) => x.done).length + (m.done ? -1 : 1);
    const ops: Op[] = [{ t: 'milestones', put: { ...m, done: !m.done, completedAt: m.done ? null : now } }];
    if (g.progressFrom === 'milestones') ops.push({ t: 'goalLogs', put: { id: uid(), goalId: id, at: now, value: done, delta: m.done ? -1 : 1 } });
    void attempt(() => commit(ops));
  };
  const add = () => { if (ms.trim()) { void attempt(() => commit([{ t: 'milestones', put: { id: uid(), goalId: id, title: ms.trim(), done: false, order: Date.now(), completedAt: null } }])); setMs(''); } };
  return (
    <><SheetHead title={t('Goal')} actions={<IconBtn icon={PencilSimple} label={t('Edit')} onClick={() => editGoal(g)} />} /><div className="sheet-body detail">
      <div className="goal-top"><Ring size={120} stroke={11} value={p.pct / 100} label={`${p.pct}%`}><strong>{num(p.pct)}%</strong></Ring><div><h3>{g.title}</h3><p>{amount(g, p.value, p.target)}</p><small className={cx(!p.done && g.deadline && g.deadline < today() && 'late')}>{left(g, p.done)}</small></div></div>
      {g.description && <p className="prose">{g.description}</p>}
      <ul className="facts"><li><CalendarDots size={20} weight="fill" /><span>{fmtDate(g.startDate)}{g.deadline && ` – ${fmtDate(g.deadline)}`}</span></li><li><Flag size={20} weight="fill" /><span>{g.progressFrom === 'manual' ? t('You update the progress') : g.progressFrom === 'tasks' ? t('Each completed linked task counts as one') : t('Each completed milestone counts as one')}</span></li></ul>
      {g.progressFrom === 'manual' && <div className="bump"><IconBtn icon={Minus} label={t('Take away')} className="soft" onClick={() => bump(-1)} /><Input label={t('Amount')} type="number" inputMode="decimal" min={0} step="any" value={step} onChange={setStep} error={bad && t('Enter a number above 0')} /><button className="btn primary" disabled={bad} onClick={() => bump(1)}><Plus size={18} weight="bold" />{t('Add progress')}</button></div>}
      <div className="field"><span className="label">{t('Milestones')}</span><ul className="subs">{miles.map((m) => <li key={m.id}><Tick on={m.done} label={m.title} onChange={() => toggle(m)} /><span className={cx(m.done && 'struck')}>{m.title}</span>{m.completedAt && <small>{relDay(dateOf(m.completedAt))}</small>}</li>)}</ul>
        <div className="line"><input aria-label={t('Add a milestone')} placeholder={t('Add a milestone')} value={ms} onChange={(e) => setMs(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') add(); }} /><IconBtn icon={Plus} label={t('Add')} onClick={add} /></div></div>
      <Section title={t('Linked tasks')} action={t('New task')} onAction={() => newTask({ goalId: id })}>{tasks.length ? <ul className="list">{tasks.map((x) => <TaskRow key={x.key} i={x} showDay />)}</ul> : <p className="muted">{t('Link a task from its "More details" section, or add one here.')}</p>}</Section>
      {logs.length > 0 && <div className="field"><span className="label">{t('History')}</span><ul className="hist">{logs.slice(0, 30).map((l) => <li key={l.id}><span>{relDay(dateOf(l.at))} · {fmtTs(l.at)}</span><b>{l.delta > 0 ? '+' : ''}{num(l.delta, 2)} → {num(l.value, 2)}</b></li>)}</ul></div>}
      <button className="btn ghost red" onClick={async () => { if (await confirm(t('Delete this goal?'), t('"{x}", its milestones and history will be removed. Linked tasks are kept.', { x: g.title }), t('Delete'))) { await attempt(() => deleteGoal(id), t('Goal deleted'), (u) => u); close(); } }}><Trash size={18} weight="fill" />{t('Delete goal')}</button>
    </div></>
  );
}
export const editGoal = (g?: Goal) => open(<GoalForm g={g} />, { label: g ? t('Edit goal') : t('New goal') });
function GoalForm({ g }: { g?: Goal }) {
  const d = useData(), { close } = useOverlay(), once = useOnce(), [touched, setT] = useState(false);
  const { form: f, set, clear } = useDraft(g ? 'goal:' + g.id : 'goal:new', { title: g?.title ?? '', description: g?.description ?? '', type: g?.type ?? ('monthly' as Goal['type']), startDate: g?.startDate ?? today(), deadline: g ? g.deadline : goalPeriod('monthly', today()), target: String(g?.target ?? 10), current: String(g?.current ?? 0), unit: g?.unit ?? '', categoryId: g?.categoryId ?? 'personal', progressFrom: g?.progressFrom ?? ('manual' as Goal['progressFrom']), miles: g ? d.milestones.filter((m) => m.goalId === g.id).sort((a, b) => a.order - b.order).map((m) => ({ id: m.id, title: m.title })) : [] });
  const errs = { title: !f.title.trim() && t('Give the goal a title'), start: !isDate(f.startDate) && t('Pick a date'), deadline: !!f.deadline && f.deadline < f.startDate && t('The deadline is before the start'), target: f.progressFrom !== 'milestones' && !(+f.target > 0) && t('Enter a number above 0'), current: f.progressFrom === 'manual' && (f.current === '' || !(+f.current >= 0)) && t('Enter 0 or more') };
  const save = () => once.run(async () => {
    setT(true);
    if (Object.values(errs).some(Boolean)) return toast(t('Please fix the marked fields'), { bad: true });
    const now = Date.now(), id = g?.id ?? uid(), { miles, ...r } = f, old = d.milestones.filter((m) => m.goalId === id), current = +f.current || 0;
    const ops: Op[] = [{ t: 'goals', put: { ...r, title: f.title.trim(), unit: f.unit.trim(), target: +f.target || 1, current, id, createdAt: g?.createdAt ?? now, updatedAt: now } },
      ...old.filter((o) => !miles.some((m) => m.id === o.id)).map((o): Op => ({ t: 'milestones', del: o.id })), ...miles.filter((m) => m.title.trim()).map((m, i): Op => ({ t: 'milestones', put: { ...(old.find((o) => o.id === m.id) ?? { id: m.id, goalId: id, done: false, completedAt: null }), title: m.title.trim(), order: i } }))];
    if (g && current !== g.current) ops.push({ t: 'goalLogs', put: { id: uid(), goalId: id, at: now, value: current, delta: current - g.current } });
    if (await attempt(async () => { await commit(ops); return true; }, g ? t('Goal updated') : t('Goal created'))) { clear(); close(); }
  });
  return (
    <form className="form" noValidate onSubmit={(e) => { e.preventDefault(); void save(); }}><SheetHead title={g ? t('Edit goal') : t('New goal')} /><div className="sheet-body">
      <Input label={t('Title')} data-autofocus={g ? undefined : ''} value={f.title} maxLength={200} onChange={(title) => set({ title })} error={touched && errs.title} />
      <Chips wrap label={t('Goal type')} value={f.type} onChange={(type) => set({ type, deadline: goalPeriod(type, f.startDate) ?? f.deadline })} options={TYPES.map((x) => ({ v: x.v, label: t(x.label) }))} />
      <div className="two"><Input label={t('Start date')} type="date" value={f.startDate} onChange={(startDate) => set({ startDate, ...(isDate(startDate) && f.type !== 'custom' ? { deadline: goalPeriod(f.type, startDate) } : {}) })} error={errs.start} /><Input label={t('Deadline')} type="date" value={f.deadline ?? ''} onChange={(v) => set({ deadline: v || null })} error={errs.deadline} /></div>
      <Select label={t('Progress comes from')} value={f.progressFrom} onChange={(progressFrom) => set({ progressFrom })} options={[{ v: 'manual', label: t('Numbers I enter') }, { v: 'tasks', label: t('Completed linked tasks') }, { v: 'milestones', label: t('Completed milestones') }]} />
      {f.progressFrom !== 'milestones' && <div className="two"><Input label={f.progressFrom === 'tasks' ? t('Tasks to complete') : t('Target')} type="number" inputMode="decimal" min={0} step="any" value={f.target} onChange={(target) => set({ target })} error={errs.target} />{f.progressFrom === 'manual' && <Input label={t('Unit')} placeholder={t('pages, km, books')} maxLength={20} value={f.unit} onChange={(unit) => set({ unit })} />}</div>}
      {f.progressFrom === 'manual' && <Input label={t('Progress so far')} type="number" inputMode="decimal" min={0} step="any" value={f.current} onChange={(current) => set({ current })} error={errs.current} />}
      <LineEditor label={t('Milestones')} add={t('Add a milestone')} items={f.miles} onChange={(miles) => set({ miles })} />
      <CategorySelect value={f.categoryId} onChange={(categoryId) => set({ categoryId })} /><Area label={t('Description')} value={f.description} onChange={(description) => set({ description })} />
    </div><footer className="sheet-foot"><button className="btn primary wide" disabled={once.busy}>{g ? t('Save changes') : t('Create goal')}</button></footer></form>
  );
}
