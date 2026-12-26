import { useMemo, useState, type CSSProperties } from 'react';
import { FunnelSimple, MagnifyingGlass, PencilSimple, Plus, X } from '@phosphor-icons/react';
import { commit, uid, useData } from '../data/store';
import { byDay, byPriority, deleteCategory, taskView, type TaskInst, type TaskView } from '../data/tasks';
import { today } from '../lib/date';
import { fmtDate, num, t, k } from '../lib/i18n';
import { attempt, Badge, Chips, ColorPick, confirm, cx, Empty, IconBtn, IconPick, Input, Section, Select, SheetHead, TopBar } from '../ui/kit';
import { go, open, recall, remember, useOverlay } from '../ui/nav';
import { CAT_ICONS } from '../ui/icons';
import { newTask, PRIORITY, TaskRow } from './TaskSheets';
import type { Category, Priority } from '../data/types';

const VIEWS: { v: TaskView; label: string }[] = [{ v: 'all', label: k('All') }, { v: 'today', label: k('Today') }, { v: 'upcoming', label: k('Upcoming') }, { v: 'overdue', label: k('Overdue') }, { v: 'completed', label: k('Completed') }, { v: 'archived', label: k('Archived') }];
type Sort = 'date' | 'priority' | 'title' | 'created';
type Filter = { q: string; cat: string; prio: '' | Priority; tag: string; sort: Sort };

export function Tasks() {
  const d = useData();
  const [view, setView] = useState<TaskView>(recall('tasks:view', 'today'));
  const [f, setF] = useState<Filter>(recall('tasks:f', { q: '', cat: '', prio: '', tag: '', sort: 'date' }));
  const [showF, setShowF] = useState(false), [limit, setLimit] = useState(100);
  const set = (p: Partial<Filter>) => { const n = { ...f, ...p }; setF(n); remember('tasks:f', n); setLimit(100); };
  const show = (v: TaskView) => { setView(v); remember('tasks:view', v); setLimit(100); };
  const lists = useMemo(() => Object.fromEntries(VIEWS.map((v) => [v.v, taskView(d, v.v)])) as Record<TaskView, TaskInst[]>, [d]);
  const q = f.q.trim().toLowerCase();
  let list = lists[view].filter((i) => (!f.cat || i.categoryId === f.cat) && (!f.prio || i.priority === f.prio) && (!f.tag || i.tags.includes(f.tag)) && (!q || [i.title, i.description, i.project, ...i.tags].some((x) => x.toLowerCase().includes(q))));
  if (f.sort !== 'date' || view !== 'completed') list = [...list].sort((a, b) => Number(a.done) - Number(b.done) || (f.sort === 'priority' ? byPriority(a, b) : f.sort === 'title' ? a.title.localeCompare(b.title) : f.sort === 'created' ? b.createdAt - a.createdAt : byDay(a, b)));
  const tags = [...new Set(d.tasks.flatMap((x) => x.tags))].sort();
  const td = lists.today, done = td.filter((x) => x.done).length;
  const filtered = !!(f.cat || f.prio || f.tag || q);
  const cards = [
    { v: 'today' as const, n: td.length - done, sub: td.length ? t('{a} of {b} done', { a: done, b: td.length }) : t('Nothing due today'), foot: fmtDate(today()) },
    { v: 'overdue' as const, n: lists.overdue.length, sub: lists.overdue.length ? t('Past their due date') : t('You are up to date'), foot: '' },
    { v: 'upcoming' as const, n: lists.upcoming.length, sub: t('After today'), foot: '' },
  ];
  return (
    <div className="page">
      <TopBar backTo={false} title={t('My Tasks')} actions={<><IconBtn icon={MagnifyingGlass} label={t('Search everything')} onClick={() => go('search')} /><IconBtn icon={Plus} label={t('New task')} className="solid" onClick={() => newTask(view === 'upcoming' ? {} : {})} /></>} />
      <div className="wallet" tabIndex={0} role="group" aria-label={t('Task overview')}>
        {cards.map((c) => (
          <button key={c.v} className={cx('wcard', c.v)} aria-pressed={view === c.v} onClick={(e) => { show(c.v); e.currentTarget.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' }); }}>
            <span className="wt">{t(VIEWS.find((v) => v.v === c.v)!.label)}</span><strong>{num(c.n)}</strong><span className="ws">{c.sub}</span><span className="wf">{c.foot}</span>
          </button>
        ))}
      </div>
      <Section title={t('Categories')} action={t('Manage')} onAction={() => open(<Categories />, { label: t('Categories') })}>
        <div className="tiles">
          {d.categories.map((c) => { const n = lists.all.filter((i) => i.categoryId === c.id && !i.done).length; return (
            <button key={c.id} aria-pressed={f.cat === c.id} onClick={() => set({ cat: f.cat === c.id ? '' : c.id })}><Badge icon={c.icon} color={c.color} size={34} /><span>{t(c.name)}</span><small>{num(n)}</small></button>); })}
        </div>
      </Section>
      <Section title={t('Tasks')}>
        <Chips label={t('Show')} value={view} onChange={show} options={VIEWS.map((v) => ({ v: v.v, label: t(v.label), n: v.v === 'today' ? td.length - done : v.v === 'all' ? lists.all.filter((x) => !x.done).length : lists[v.v].length }))} />
        <div className="find">
          <label className="search"><MagnifyingGlass size={18} weight="bold" /><input type="search" aria-label={t('Search tasks')} placeholder={t('Search tasks')} value={f.q} onChange={(e) => set({ q: e.target.value })} /></label>
          <IconBtn icon={FunnelSimple} label={t('Filter and sort')} className={cx('soft', (f.prio || f.tag || f.sort !== 'date') && 'solid')} pressed={showF} onClick={() => setShowF(!showF)} />
        </div>
        {showF && <div className="card two">
          <Select label={t('Priority')} value={f.prio} onChange={(prio) => set({ prio })} options={[{ v: '', label: t('Any') }, ...(['high', 'medium', 'low'] as const).map((v) => ({ v, label: t(PRIORITY[v].label) }))]} />
          <Select label={t('Sort by')} value={f.sort} onChange={(sort) => set({ sort })} options={[{ v: 'date', label: t('Date') }, { v: 'priority', label: t('Priority') }, { v: 'title', label: t('Title') }, { v: 'created', label: t('Newest first') }]} />
          {tags.length > 0 && <Select label={t('Tag')} value={f.tag} onChange={(tag) => set({ tag })} options={[{ v: '', label: t('Any') }, ...tags.map((x) => ({ v: x, label: '#' + x }))]} />}
        </div>}
        {filtered && <button className="link clear" onClick={() => set({ q: '', cat: '', prio: '', tag: '' })}><X size={14} weight="bold" />{t('Clear filters')}</button>}
        {list.length ? <ul className="list tasks">{list.slice(0, limit).map((i) => <TaskRow key={i.key} i={i} showDay={view !== 'today'} />)}</ul>
          : filtered ? <Empty icon="folder" title={t('No matching tasks')} body={t('Try different words or clear the filters.')} />
          : <Empty icon={view === 'overdue' ? 'star' : 'flag'} title={{ all: t('No tasks yet'), today: t('Nothing due today'), upcoming: t('Nothing coming up'), overdue: t('Nothing overdue'), completed: t('No completed tasks yet'), archived: t('The archive is empty') }[view]}
              body={view === 'archived' ? t('Archived tasks wait here until you need them.') : undefined}
              action={['all', 'today', 'upcoming'].includes(view) && <button className="btn primary" onClick={() => newTask()}><Plus size={18} weight="bold" />{d.tasks.length ? t('New task') : t('Create Your First Task')}</button>} />}
        {list.length > limit && <button className="btn soft wide" onClick={() => setLimit(limit + 100)}>{t('Show more')}</button>}
      </Section>
    </div>
  );
}
function Categories() {
  const d = useData();
  return <><SheetHead title={t('Categories')} actions={<IconBtn icon={Plus} label={t('New category')} onClick={() => open(<CategoryForm />, { label: t('New category') })} />} /><div className="sheet-body">
    <ul className="list flat">{d.categories.map((c) => <li key={c.id}><button className="mini-row" onClick={() => open(<CategoryForm c={c} />, { label: t('Edit category') })}><Badge icon={c.icon} color={c.color} size={38} /><span>{t(c.name)}</span><PencilSimple size={18} /></button></li>)}</ul></div></>;
}
function CategoryForm({ c }: { c?: Category }) {
  const d = useData(), { close } = useOverlay();
  const [f, set] = useState({ name: c ? t(c.name) : '', color: c?.color ?? '#8b3df5', icon: c?.icon ?? 'folder' }), [touched, setT] = useState(false);
  const dup = d.categories.some((x) => x.id !== c?.id && t(x.name).toLowerCase() === f.name.trim().toLowerCase());
  const err = !f.name.trim() ? t('Give the category a name') : dup && t('You already have a category with this name');
  const save = async () => {
    setT(true);
    if (err) return;
    const name = c && t(c.name) === f.name.trim() ? c.name : f.name.trim();
    if (await attempt(async () => { await commit([{ t: 'categories', put: { id: c?.id ?? uid(), createdAt: c?.createdAt ?? Date.now(), ...f, name } }]); return true; }, t('Category saved'))) close();
  };
  return (
    <form className="form" noValidate onSubmit={(e) => { e.preventDefault(); void save(); }}><SheetHead title={c ? t('Edit category') : t('New category')} /><div className="sheet-body">
      <Input label={t('Name')} data-autofocus="" value={f.name} maxLength={40} onChange={(name) => set({ ...f, name })} error={touched && err} />
      <ColorPick value={f.color} onChange={(color) => set({ ...f, color })} /><IconPick value={f.icon} icons={CAT_ICONS} color={f.color} onChange={(icon) => set({ ...f, icon })} />
      {c && c.id !== 'other' && <button type="button" className="btn ghost red" onClick={async () => { if (await confirm(t('Delete this category?'), t('Its tasks and tracked time move to "Other".'), t('Delete'))) { await attempt(() => deleteCategory(c.id), t('Category deleted'), (u) => u); close(); } }}>{t('Delete category')}</button>}
    </div><footer className="sheet-foot"><button className="btn primary wide">{t('Save')}</button></footer></form>
  );
}
export type { CSSProperties };
