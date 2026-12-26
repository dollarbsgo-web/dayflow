import { useState } from 'react';
import { Archive, BellRinging, CalendarDots, CaretDown, CaretUp, Copy, Flag, NotePencil, PencilSimple, Play, Plus, Repeat, Tag, Target, Timer, Trash, WarningCircle } from '@phosphor-icons/react';
import { useData, getData, getSettings, uid } from '../data/store';
import { addSub, conflicts, createTask, deleteTask, duplicateTask, getInst, masterTask, quickPatch, setArchived, setDone, subtasksOf, toggleSub, updateTask, type TaskDraft, type TaskInst } from '../data/tasks';
import { getFocus, startFocus } from '../data/timers';
import { today, addDays, type DateStr } from '../lib/date';
import { fmtDate, fmtTime, fmtDur, num, relDay, t, k } from '../lib/i18n';
import { Area, attempt, Bar, CategorySelect, choose, confirm, cx, Field, IconBtn, Input, LineEditor, REMINDERS, ReminderSelect, Seg, Select, SheetHead, Tick, toast, useDraft, useOnce } from '../ui/kit';
import { close, go, open, useOverlay } from '../ui/nav';
import { badRule, cleanRule, RepeatField, ruleText } from './RepeatField';
import { askPermission, permission } from '../lib/platform';
import { saveSettings } from '../data/store';
import { beginTimer } from './Tracker';
import { openNote } from './Notes';
import type { Priority } from '../data/types';

export const PRIORITY: Record<Priority, { label: string; color: string }> = { high: { label: k('High'), color: 'var(--red)' }, medium: { label: k('Medium'), color: 'var(--amber)' }, low: { label: k('Low'), color: 'var(--green)' } };

/** Offers system notifications the first time a reminder is actually set. */
export function offerNotifications() {
  if (permission() === 'default' && !getSettings().notify) toast(t('Want reminders as phone notifications too?'), { action: { label: t('Allow'), run: async () => { if ((await askPermission()) === 'granted') { await saveSettings({ notify: true }); toast(t('Notifications are on')); } } } });
}

export async function completeTask(i: TaskInst) {
  const to = !i.done;
  await attempt(() => setDone(i, to), to ? t('Task completed') : t('Task reopened'), () => () => setDone({ ...i, done: to }, !to));
}

export const newTask = (p: Partial<TaskDraft> = {}) => open(<TaskForm preset={p} />, { label: t('New task') });
export async function editTask(i: TaskInst) {
  if (!i.occ) return void open(<TaskForm inst={i} scope="series" />, { label: t('Edit task') });
  const s = await choose(t('Edit repeating task'), i.title, [{ label: t('Only {d}', { d: fmtDate(i.occ) }), value: 'one' as const, primary: true }, { label: t('The whole series'), value: 'series' as const }]);
  if (s) open(<TaskForm inst={s === 'one' ? i : masterTask(getData(), i.id)!} scope={s} />, { label: t('Edit task') });
}
export async function removeTask(i: TaskInst): Promise<boolean> {
  let scope: 'one' | 'series' | null = 'series';
  if (i.occ) scope = await choose(t('Delete repeating task'), i.title, [{ label: t('Only {d}', { d: fmtDate(i.occ) }), value: 'one' as const, danger: true }, { label: t('The whole series'), value: 'series' as const, danger: true }]);
  else if (!(await confirm(t('Delete this task?'), t('"{x}" and its subtasks will be removed. Tracked time and notes are kept.', { x: i.title }), t('Delete')))) scope = null;
  if (!scope) return false;
  await attempt(() => deleteTask(i, scope!), t('Task deleted'), (u) => u);
  return true;
}

function TaskForm({ inst, scope = 'series', preset }: { inst?: TaskInst; scope?: 'one' | 'series'; preset?: Partial<TaskDraft> }) {
  const d = useData(), { close: done } = useOverlay(), once = useOnce();
  const [touched, setTouched] = useState(false);
  const { form: f, set, clear } = useDraft<TaskDraft>(inst ? `task:${inst.key}:${scope}` : 'task:new', inst
    ? { title: inst.title, description: inst.description, dueDate: inst.dueDate, startDate: inst.startDate, startTime: inst.startTime, endTime: inst.endTime, priority: inst.priority, categoryId: inst.categoryId, project: inst.project, tags: inst.tags, reminder: inst.reminder, rule: inst.rule, goalId: inst.goalId, subs: subtasksOf(d, inst).map((s) => ({ id: s.id, title: s.title })) }
    : { title: '', description: '', dueDate: today(), startDate: null, startTime: null, endTime: null, priority: 'medium', categoryId: 'personal', project: '', tags: [], reminder: getSettings().defaultReminder, rule: null, goalId: null, subs: [], ...preset });
  const [more, setMore] = useState(!!inst && !!(inst.description || inst.project || inst.tags.length || inst.goalId || inst.startDate));
  const [tags, setTags] = useState(f.tags.join(', '));
  const anchor = f.dueDate ?? f.startDate;
  const block = f.startDate ?? f.dueDate;
  const errs = {
    title: !f.title.trim() && t('Give the task a title'),
    start: !!f.startDate && !!f.dueDate && f.startDate > f.dueDate && t('The start date is after the due date'),
    date: !anchor && (f.startTime ? t('Pick a date for this time') : f.rule ? t('A repeating task needs a date') : f.reminder != null ? t('A reminder needs a date') : false),
    end: !!f.endTime && (!f.startTime ? t('Add a start time first') : f.endTime <= f.startTime && t('The end must be after the start')),
    rule: !!anchor && badRule(f.rule, anchor),
  };
  const clash = block && f.startTime && !errs.end ? conflicts(d, block, f.startTime, f.endTime, inst?.id) : [];
  const save = () => once.run(async () => {
    setTouched(true);
    if (Object.values(errs).some(Boolean)) { toast(t('Please fix the marked fields'), { bad: true }); if (errs.start) setMore(true); return; }
    const draft: TaskDraft = { ...f, rule: cleanRule(f.rule), tags: [...new Set(tags.split(',').map((x) => x.trim().replace(/^#/, '')).filter(Boolean))], project: f.project.trim() };
    const r = await attempt(async () => { inst ? await updateTask(inst, draft, scope) : await createTask(draft); return true; }, inst ? t('Task updated') : t('Task created'));
    if (!r) return;
    clear(); done();
    if (draft.reminder != null) offerNotifications();
  });
  const projects = [...new Set([...d.tasks.map((x) => x.project), ...d.timeSessions.map((x) => x.project)].filter(Boolean))];
  const quick: [string, DateStr | null][] = [[t('Today'), today()], [t('Tomorrow'), addDays(today(), 1)], [t('Next week'), addDays(today(), 7)], [t('No date'), null]];
  return (
    <form className="form" noValidate onSubmit={(e) => { e.preventDefault(); void save(); }}>
      <SheetHead title={inst ? (inst.occ ? t('Edit {d}', { d: fmtDate(inst.occ) }) : inst.rule ? t('Edit series') : t('Edit task')) : t('New task')} />
      <div className="sheet-body">
        <Input label={t('Title')} data-autofocus={inst ? undefined : ''} value={f.title} maxLength={200} placeholder={t('What needs to be done?')} onChange={(title) => set({ title })} error={touched && errs.title} />
        <Field label={t('Due date')} error={touched && errs.date}>{(id, a) => <>
          <div className="chips wrap">{quick.map(([l, v]) => <button type="button" className="chip" key={l} aria-pressed={f.dueDate === v} onClick={() => set({ dueDate: v })}>{l}</button>)}</div>
          <input id={id} type="date" value={f.dueDate ?? ''} onChange={(e) => set({ dueDate: e.target.value || null })} {...a} />
        </>}</Field>
        <div className="two">
          <Input label={t('Start time')} type="time" value={f.startTime ?? ''} onChange={(v) => set({ startTime: v || null })} />
          <Input label={t('End time')} type="time" value={f.endTime ?? ''} onChange={(v) => set({ endTime: v || null })} error={errs.end} />
        </div>
        {clash.length > 0 && <p className="warn"><WarningCircle size={18} weight="fill" /><span>{t('Overlaps with {x}. You can still save it.', { x: clash.map((c) => c.title).join(', ') })}</span></p>}
        <div className="field"><span className="label">{t('Priority')}</span><Seg light label={t('Priority')} value={f.priority} onChange={(priority) => set({ priority })} options={(['high', 'medium', 'low'] as const).map((v) => ({ v, label: t(PRIORITY[v].label) }))} /></div>
        <CategorySelect value={f.categoryId} onChange={(categoryId) => set({ categoryId })} />
        <LineEditor label={t('Subtasks')} add={t('Add a subtask')} items={f.subs} onChange={(subs) => set({ subs })} />
        <ReminderSelect value={f.reminder} timed={!!f.startTime} onChange={(reminder) => set({ reminder })} />
        {!inst?.occ && <RepeatField rule={f.rule} anchor={anchor ?? today()} onChange={(rule) => set({ rule })} />}
        <button type="button" className="link more" aria-expanded={more} onClick={() => setMore(!more)}>{more ? <CaretUp size={16} weight="bold" /> : <CaretDown size={16} weight="bold" />}{t('More details')}</button>
        {more && <>
          <Area label={t('Description')} value={f.description} onChange={(description) => set({ description })} />
          <Input label={t('Start date')} type="date" hint={t('For work that begins before the day it is due.')} value={f.startDate ?? ''} onChange={(v) => set({ startDate: v || null })} error={errs.start} />
          <Input label={t('Project')} list="projects" value={f.project} maxLength={80} onChange={(project) => set({ project })} />
          <datalist id="projects">{projects.map((p) => <option key={p} value={p} />)}</datalist>
          <Input label={t('Tags')} placeholder={t('Separate with commas')} value={tags} onChange={(v) => { setTags(v); set({ tags: v.split(',') }); }} />
          {!inst?.occ && d.goals.length > 0 && <Select label={t('Goal')} value={f.goalId ?? ''} onChange={(v) => set({ goalId: v || null })} options={[{ v: '', label: t('None') }, ...d.goals.map((g) => ({ v: g.id, label: g.title }))]} />}
        </>}
      </div>
      <footer className="sheet-foot"><button className="btn primary wide" disabled={once.busy}>{inst ? t('Save changes') : t('Create task')}</button></footer>
    </form>
  );
}

export const openTask = (key: string) => open(<TaskDetail k0={key} />, { label: t('Task details') });
function TaskDetail({ k0 }: { k0: string }) {
  const d = useData(), { id: oid, close: done } = useOverlay();
  const [sub, setSub] = useState('');
  const i = getInst(d, k0);
  if (!i) return <><SheetHead title={t('Task')} /><div className="sheet-body"><p className="muted">{t('This task no longer exists.')}</p></div></>;
  const subs = subtasksOf(d, i), checked = subs.filter((s) => s.checked).length;
  const cat = d.categories.find((c) => c.id === i.categoryId), goal = d.goals.find((g) => g.id === i.goalId);
  const tracked = d.timeSessions.filter((s) => s.taskId === i.id).reduce((n, s) => n + s.duration, 0);
  const notes = d.notes.filter((n) => n.taskId === i.id);
  const focus = async () => {
    if (getFocus()) toast(t('A focus session is already running'));
    else await attempt(() => startFocus('focus', { id: i.id, title: i.title }));
    go('focus');
  };
  const add = () => { if (sub.trim()) { void attempt(() => addSub(i.id, sub)); setSub(''); } };
  return (
    <>
      <SheetHead title={t('Task details')} actions={<IconBtn icon={PencilSimple} label={t('Edit')} onClick={() => void editTask(i)} />} />
      <div className="sheet-body detail">
        <div className="detail-title"><Tick on={i.done} color={cat?.color} label={i.done ? t('Reopen task') : t('Mark complete')} onChange={() => void completeTask(i)} /><h3 className={cx(i.done && 'struck')}>{i.title}</h3></div>
        {i.description && <p className="prose">{i.description}</p>}
        <ul className="facts">
          <li><CalendarDots size={20} weight="fill" /><span>{i.day ? relDay(i.day) : t('No date')}{i.startTime && ` · ${fmtTime(i.startTime)}${i.endTime ? ' – ' + fmtTime(i.endTime) : ''}`}{i.startDate && i.dueDate && i.startDate !== i.dueDate && <small>{t('Starts {d}', { d: fmtDate(i.startDate) })}</small>}</span>{i.overdue && <em className="pill red">{t('Overdue')}</em>}</li>
          {i.rule && <li><Repeat size={20} weight="bold" /><span>{ruleText(i.rule)}</span></li>}
          {i.reminder != null && <li><BellRinging size={20} weight="fill" /><span>{t(REMINDERS.find((r) => r[0] === i.reminder)?.[1] ?? '')}</span></li>}
          <li><Tag size={20} weight="fill" /><span>{t(cat?.name ?? 'Other')}{i.project && ` · ${i.project}`}{i.tags.length > 0 && <small>{i.tags.map((x) => '#' + x).join(' ')}</small>}</span></li>
          {goal && <li><Target size={20} weight="fill" /><span>{goal.title}</span></li>}
          {tracked > 0 && <li><Timer size={20} weight="fill" /><span>{t('{x} tracked', { x: fmtDur(tracked) })}</span></li>}
        </ul>
        <div className="two">
          <button className="btn primary" onClick={() => void beginTimer({ activity: i.title, taskId: i.id, categoryId: i.categoryId, project: i.project, description: '' })}><Play size={18} weight="fill" />{t('Start timer')}</button>
          <button className="btn soft" onClick={() => void focus()}><Timer size={18} weight="fill" />{t('Start focus')}</button>
        </div>
        <div className="field"><span className="label"><Flag size={16} weight="fill" /> {t('Priority')}</span><Seg light label={t('Priority')} value={i.priority} onChange={(priority) => void attempt(() => quickPatch(i, { priority }))} options={(['high', 'medium', 'low'] as const).map((v) => ({ v, label: t(PRIORITY[v].label) }))} /></div>
        <Input label={i.occ ? t('Move this date to') : t('Due date')} type="date" value={i.dueDate ?? ''} onChange={(v) => { if (v || !i.occ) void attempt(() => quickPatch(i, { dueDate: v || null, ...(i.startDate && v && i.startDate > v ? { startDate: v } : {}), ...(!v && !i.startDate ? { startTime: null, endTime: null, reminder: null } : {}) })); }} />
        <div className="field"><span className="label">{t('Subtasks')}{subs.length > 0 && <b className="muted"> {t('{p}% done', { p: Math.round((checked / subs.length) * 100) })}</b>}</span>
          {subs.length > 0 && <Bar value={(checked / subs.length) * 100} />}
          <ul className="subs">{subs.map((s) => <li key={s.id}><Tick on={s.checked} label={s.title} onChange={() => void attempt(() => toggleSub(i, s))} /><span className={cx(s.checked && 'struck')}>{s.title}</span></li>)}</ul>
          <div className="line"><input aria-label={t('Add a subtask')} placeholder={t('Add a subtask')} value={sub} onChange={(e) => setSub(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') add(); }} /><IconBtn icon={Plus} label={t('Add')} onClick={add} /></div>
        </div>
        <div className="field"><span className="label">{t('Linked notes')}</span>
          {notes.map((n) => <button key={n.id} className="mini-row" onClick={() => openNote(n.id)}><NotePencil size={18} weight="fill" />{n.title || t('Untitled note')}</button>)}
          <button className="link" onClick={() => openNote(null, { taskId: i.id })}>{t('Add a note')}</button>
        </div>
        <div className="actions">
          <button onClick={() => void attempt(() => duplicateTask(i, t('(copy)')), t('Task duplicated'))}><Copy size={20} weight="fill" />{t('Duplicate')}</button>
          <button onClick={() => void attempt(() => setArchived(i.id, !i.archivedAt), i.archivedAt ? t('Task restored') : t('Task archived'), () => () => setArchived(i.id, !!i.archivedAt)).then(done)}><Archive size={20} weight="fill" />{i.archivedAt ? t('Unarchive') : t('Archive')}</button>
          <button className="danger" onClick={() => void removeTask(i).then((x) => { if (x) close(oid); })}><Trash size={20} weight="fill" />{t('Delete')}</button>
        </div>
      </div>
    </>
  );
}

export function TaskRow({ i, showDay }: { i: TaskInst; showDay?: boolean }) {
  const d = useData(), cat = d.categories.find((c) => c.id === i.categoryId), subs = subtasksOf(d, i);
  const when = [showDay && i.day ? relDay(i.day) : '', i.startTime ? fmtTime(i.startTime) : ''].filter(Boolean).join(' · ');
  return (
    <li className={cx('row-card', i.done && 'is-done')}>
      <Tick on={i.done} color={cat?.color} label={(i.done ? t('Reopen: {x}', { x: i.title }) : t('Complete: {x}', { x: i.title }))} onChange={() => void completeTask(i)} />
      <button className="row-main" onClick={() => openTask(i.key)}>
        <b>{i.title}</b>
        <span className="meta">
          <i className="dot" style={{ background: cat?.color }} />{t(cat?.name ?? 'Other')}
          {when && <span className={cx(i.overdue && 'late')}>{when}</span>}
          {i.occ && <Repeat size={14} weight="bold" aria-label={t('Repeats')} />}
          {subs.length > 0 && <span>{num(subs.filter((s) => s.checked).length)}/{num(subs.length)}</span>}
        </span>
      </button>
      <span className="prio" style={{ color: PRIORITY[i.priority].color }} title={t(PRIORITY[i.priority].label)}><Flag size={16} weight="fill" aria-label={t('{p} priority', { p: t(PRIORITY[i.priority].label) })} /></span>
      <IconBtn icon={PencilSimple} size={18} weight="regular" label={t('Edit: {x}', { x: i.title })} onClick={() => void editTask(i)} />
    </li>
  );
}
export { uid };
