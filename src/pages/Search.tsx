import { useMemo, useState } from 'react';
import { ArrowCounterClockwise, FunnelSimple, MagnifyingGlass, X } from '@phosphor-icons/react';
import { getData, kvGet, kvSet, useData } from '../data/store';
import { getInst, nextDate } from '../data/tasks';
import { goalProgress } from '../data/habits';
import { dateOf, type DateStr } from '../lib/date';
import { fmtDate, num, t } from '../lib/i18n';
import { attempt, Badge, Chips, cx, Empty, IconBtn, Input, Select, TopBar } from '../ui/kit';
import { recall, remember } from '../ui/nav';
import { openTask, PRIORITY } from './TaskSheets';
import { openEvent } from './EventSheets';
import { noteText, openNote } from './Notes';
import { openHabit } from './Habits';
import { openGoal } from './Goals';
import { openDate } from './Dates';
import type { Priority } from '../data/types';

type Kind = 'task' | 'event' | 'note' | 'habit' | 'goal' | 'date';
type Hit = { id: string; kind: Kind; title: string; body: string; extra: string; day: DateStr | null; done: boolean | null; prio?: Priority; icon: string; color: string; run: () => void };
export function Search() {
  const d = useData(), [q, setQ] = useState<string>(recall('s:q', '')), [f, setF] = useState(recall('s:f', { kind: '' as '' | Kind, from: '', to: '', prio: '' as '' | Priority, done: '' as '' | 'open' | 'done' })), [more, setMore] = useState(false);
  const recent = kvGet<string[]>('recent') ?? [];
  const KINDS: Record<Kind, string> = { task: t('Tasks'), event: t('Events'), note: t('Notes'), habit: t('Habits'), goal: t('Goals'), date: t('Important Dates') };
  const index = useMemo<Hit[]>(() => {
    const cat = new Map(d.categories.map((c) => [c.id, c]));
    return [
      ...d.tasks.map((x): Hit => { const i = getInst(d, x.id), c = cat.get(x.categoryId); return { id: x.id, kind: 'task', title: x.title, body: [x.description, x.project, ...x.tags, ...d.subtasks.filter((s) => s.taskId === x.id).map((s) => s.title)].join(' '), extra: t(c?.name ?? 'Other'), day: i?.day ?? x.dueDate, done: i ? i.done : x.status === 'done', prio: x.priority, icon: c?.icon ?? 'folder', color: c?.color ?? '#7a7f96', run: () => openTask(x.id) }; }),
      ...d.events.map((x): Hit => ({ id: x.id, kind: 'event', title: x.title, body: x.description + ' ' + x.location, extra: x.location, day: x.start.slice(0, 10), done: null, icon: 'users', color: x.color, run: () => openEvent(x.id) })),
      ...d.notes.map((x): Hit => ({ id: x.id, kind: 'note', title: x.title || t('Untitled note'), body: noteText(x) + ' ' + x.category, extra: noteText(x).slice(0, 60), day: x.date ?? dateOf(x.updatedAt), done: null, icon: 'pen', color: '#e08a00', run: () => openNote(x.id) })),
      ...d.habits.map((x): Hit => ({ id: x.id, kind: 'habit', title: x.name, body: x.description, extra: x.description, day: null, done: null, icon: x.icon, color: x.color, run: () => openHabit(x.id) })),
      ...d.goals.map((x): Hit => ({ id: x.id, kind: 'goal', title: x.title, body: x.description + ' ' + d.milestones.filter((m) => m.goalId === x.id).map((m) => m.title).join(' '), extra: x.description, day: x.deadline, done: goalProgress(d, x).done, icon: 'target', color: '#ef4760', run: () => openGoal(x.id) })),
      ...d.importantDates.map((x): Hit => ({ id: x.id, kind: 'date', title: x.title, body: x.description, extra: x.description, day: nextDate(x), done: null, icon: x.icon, color: x.color, run: () => openDate(x.id) })),
    ];
  }, [d]);
  const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean), filtering = !!(f.kind || f.from || f.to || f.prio || f.done);
  const hits = words.length || filtering ? index.filter((h) => { const x = (h.title + ' ' + h.body).toLowerCase(); return words.every((w) => x.includes(w)) && (!f.kind || h.kind === f.kind) && (!f.from || (!!h.day && h.day >= f.from)) && (!f.to || (!!h.day && h.day <= f.to)) && (!f.prio || h.prio === f.prio) && (!f.done || (h.done != null && h.done === (f.done === 'done'))); }).sort((a, b) => Number(b.title.toLowerCase().includes(words[0] ?? '')) - Number(a.title.toLowerCase().includes(words[0] ?? ''))) : [];
  const set = (p: Partial<typeof f>) => { const n = { ...f, ...p }; setF(n); remember('s:f', n); }, type = (x: string) => { setQ(x); remember('s:q', x); };
  const visit = (h: Hit) => { const x = q.trim(); if (x) void kvSet('recent', [x, ...(getData().kv.find((r) => r.id === 'recent')?.value ?? []).filter((y: string) => y !== x)].slice(0, 8)).catch(() => {}); h.run(); };
  return (
    <div className="page"><TopBar title={t('Search')} />
      <div className="find"><label className="search"><MagnifyingGlass size={18} weight="bold" /><input autoFocus type="search" aria-label={t('Search everything')} placeholder={t('Search everything')} value={q} onChange={(e) => type(e.target.value)} />{q && <IconBtn icon={X} size={16} label={t('Clear Search')} onClick={() => type('')} />}</label><IconBtn icon={FunnelSimple} label={t('Filters')} className={cx('soft', (f.from || f.to || f.prio || f.done) && 'solid')} pressed={more} onClick={() => setMore(!more)} /></div>
      <Chips label={t('Type')} value={f.kind} onChange={(kind) => set({ kind })} options={[{ v: '' as const, label: t('All') }, ...(Object.keys(KINDS) as Kind[]).map((v) => ({ v, label: KINDS[v] }))]} />
      {more && <div className="card two"><Input label={t('From')} type="date" value={f.from} onChange={(from) => set({ from })} /><Input label={t('To')} type="date" value={f.to} onChange={(to) => set({ to })} /><Select label={t('Priority')} value={f.prio} onChange={(prio) => set({ prio })} options={[{ v: '', label: t('Any') }, ...(['high', 'medium', 'low'] as const).map((v) => ({ v, label: t(PRIORITY[v].label) }))]} /><Select label={t('Status')} value={f.done} onChange={(done) => set({ done })} options={[{ v: '', label: t('Any') }, { v: 'open', label: t('Open') }, { v: 'done', label: t('Completed') }]} /></div>}
      {filtering && <button className="link clear" onClick={() => set({ kind: '', from: '', to: '', prio: '', done: '' })}><X size={14} weight="bold" />{t('Clear filters')}</button>}
      {!words.length && !filtering && (recent.length ? <section className="section"><div className="section-head"><h2>{t('Recent searches')}</h2><button className="link" onClick={() => void attempt(() => kvSet('recent', null))}>{t('Clear')}</button></div><div className="chips wrap">{recent.map((r) => <button className="chip" key={r} onClick={() => type(r)}><ArrowCounterClockwise size={14} weight="bold" />{r}</button>)}</div></section> : <Empty icon="idea" title={t('Find anything')} body={t('Tasks, events, notes, habits, goals and dates.')} />)}
      {hits.length > 0 && <><p className="muted" role="status">{hits.length === 1 ? t('1 result') : t('{n} results', { n: hits.length })}</p><ul className="list">{hits.slice(0, 100).map((h) => <li key={h.kind + h.id}><button className="card daterow" onClick={() => visit(h)}><Badge icon={h.icon} color={h.color} size={42} /><span><b className={cx(h.done && 'struck')}>{h.title}</b><small>{KINDS[h.kind]}{h.day && h.kind !== 'note' && ` · ${fmtDate(h.day)}`}{h.extra && ` · ${h.extra}`}</small></span></button></li>)}</ul></>}
      {(words.length > 0 || filtering) && !hits.length && <Empty icon="folder" title={t('No results')} body={filtering ? t('Nothing matches with these filters.') : t('Check the spelling or try fewer words.')} action={filtering && <button className="btn soft" onClick={() => set({ kind: '', from: '', to: '', prio: '', done: '' })}>{t('Clear filters')}</button>} />}
    </div>
  );
}
export { num };
