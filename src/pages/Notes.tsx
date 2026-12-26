import { useEffect, useRef, useState } from 'react';
import { Archive, ListBullets, ListNumbers, MagnifyingGlass, Plus, PushPin, TextB, TextHTwo, TextItalic, TextStrikethrough, TextUnderline, Trash, CheckSquareOffset, X } from '@phosphor-icons/react';
import { commit, getData, uid, useData } from '../data/store';
import { deleteRow } from '../data/tasks';
import { cleanHtml, htmlText } from '../lib/html';
import { dateOf } from '../lib/date';
import { fmtDate, relDay, t } from '../lib/i18n';
import { attempt, Chips, confirm, cx, Empty, IconBtn, Input, Select, SheetHead, Tick, toast, TopBar } from '../ui/kit';
import { open, recall, remember, setGuard, useOverlay } from '../ui/nav';
import type { Note } from '../data/types';

export const noteText = (n: Note) => (n.kind === 'checklist' ? n.items.map((i) => i.text).join(' · ') : htmlText(n.content));
export function Notes() {
  const d = useData(), [q, setQ] = useState(''), [cat, setCat] = useState<string>(recall('notes:cat', '')), [arch, setArch] = useState(false);
  const cats = [...new Set(d.notes.map((n) => n.category).filter(Boolean))].sort(), s = q.trim().toLowerCase();
  const list = d.notes.filter((n) => n.archived === arch && (!cat || n.category === cat) && (!s || (n.title + ' ' + noteText(n) + ' ' + n.category).toLowerCase().includes(s))).sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.updatedAt - a.updatedAt);
  return (
    <div className="page">
      <TopBar title={arch ? t('Archived notes') : t('Notes')} actions={<><IconBtn icon={Archive} label={arch ? t('Back to notes') : t('Archived notes')} pressed={arch} onClick={() => setArch(!arch)} /><IconBtn icon={CheckSquareOffset} label={t('New checklist')} onClick={() => openNote(null, { kind: 'checklist' })} /><IconBtn icon={Plus} label={t('New note')} className="solid" onClick={() => openNote(null)} /></>} />
      <label className="search"><MagnifyingGlass size={18} weight="bold" /><input type="search" aria-label={t('Search notes')} placeholder={t('Search notes')} value={q} onChange={(e) => setQ(e.target.value)} /></label>
      {cats.length > 0 && <Chips label={t('Category')} value={cat} onChange={(v) => { setCat(v); remember('notes:cat', v); }} options={[{ v: '', label: t('All') }, ...cats.map((c) => ({ v: c, label: c }))]} />}
      <ul className="notes">{list.map((n) => { const task = d.tasks.find((x) => x.id === n.taskId); return (
        <li key={n.id} className="card"><button className="note" onClick={() => openNote(n.id)}><b>{n.title || t('Untitled note')}</b>
          {n.kind === 'checklist' ? <span className="checks">{n.items.slice(0, 5).map((i) => <span key={i.id} className={cx(i.done && 'struck')}>{i.text}</span>)}</span> : <p>{noteText(n).slice(0, 180)}</p>}
          <small>{relDay(dateOf(n.updatedAt))}{n.category && ` · ${n.category}`}{task && ` · ${task.title}`}{n.date && ` · ${fmtDate(n.date)}`}</small></button>
          <IconBtn icon={PushPin} size={18} weight={n.pinned ? 'fill' : 'regular'} label={n.pinned ? t('Unpin') : t('Pin')} pressed={n.pinned} onClick={() => void attempt(() => commit([{ t: 'notes', put: { ...n, pinned: !n.pinned } }]))} /></li>); })}</ul>
      {!list.length && (s || cat ? <Empty icon="folder" title={t('No matching notes')} body={t('Try different words.')} /> : arch ? <Empty icon="folder" title={t('The archive is empty')} /> : <Empty icon="idea" title={t('Catch your ideas')} body={t('Notes save themselves as you type.')} action={<button className="btn primary" onClick={() => openNote(null)}><Plus size={18} weight="bold" />{t('New note')}</button>} />)}
    </div>
  );
}
export function openNote(id: string | null, preset: Partial<Note> = {}) {
  const now = Date.now(), n = getData().notes.find((x) => x.id === id);
  open(<NoteEditor first={n ?? { id: uid(), title: '', kind: 'text', content: '', items: [], category: '', pinned: false, archived: false, taskId: null, date: null, createdAt: now, updatedAt: now, ...preset }} isNew={!n} />, { label: t('Note') });
}
const blank = (n: Note) => !n.title.trim() && !(n.kind === 'checklist' ? n.items.some((i) => i.text.trim()) : htmlText(n.content));

function NoteEditor({ first, isNew }: { first: Note; isNew: boolean }) {
  const d = useData(), { id: oid, close } = useOverlay();
  const [n, setN] = useState(first), [state, setState] = useState<'idle' | 'typing' | 'saved' | 'error'>('idle'), [item, setItem] = useState('');
  const cur = useRef(first), dirty = useRef(false), stored = useRef(!isNew), timer = useRef(0), gone = useRef(false), box = useRef<HTMLDivElement>(null);
  /** Saves now. Returns false when the write failed, so the sheet can stay open with the text in it. */
  const flush = async (): Promise<boolean> => {
    clearTimeout(timer.current);
    if (!dirty.current || gone.current || (blank(cur.current) && !stored.current)) return true;
    const rec = { ...cur.current, content: cleanHtml(cur.current.content), updatedAt: Date.now() };
    dirty.current = false;
    try { await commit([{ t: 'notes', put: rec }]); stored.current = true; if (!dirty.current) setState('saved'); return true; }
    catch (e) { console.error(e); dirty.current = true; setState('error'); toast(t('This note could not be saved. Your text is still here.'), { bad: true }); return false; }
  };
  const set = (p: Partial<Note>) => { cur.current = { ...cur.current, ...p }; setN(cur.current); dirty.current = true; setState('typing'); clearTimeout(timer.current); timer.current = window.setTimeout(() => void flush(), 400); };
  useEffect(() => {
    if (box.current) box.current.innerHTML = cleanHtml(first.content);
    setGuard(oid, flush);
    const hide = () => { if (document.visibilityState === 'hidden') void flush(); };
    document.addEventListener('visibilitychange', hide); addEventListener('pagehide', hide);
    return () => { document.removeEventListener('visibilitychange', hide); removeEventListener('pagehide', hide); void flush(); };
  }, []);
  const cmd = (c: string, v?: string) => { box.current?.focus(); document.execCommand(c, false, v); set({ content: box.current!.innerHTML }); };
  const tools: [string, typeof TextB, () => void][] = [[t('Bold'), TextB, () => cmd('bold')], [t('Italic'), TextItalic, () => cmd('italic')], [t('Underline'), TextUnderline, () => cmd('underline')], [t('Strikethrough'), TextStrikethrough, () => cmd('strikeThrough')],
    [t('Heading'), TextHTwo, () => cmd('formatBlock', document.queryCommandValue('formatBlock').toLowerCase() === 'h3' ? 'div' : 'h3')], [t('Bulleted list'), ListBullets, () => cmd('insertUnorderedList')], [t('Numbered list'), ListNumbers, () => cmd('insertOrderedList')]];
  const add = () => { if (item.trim()) { set({ items: [...cur.current.items, { id: uid(), text: item.trim(), done: false }] }); setItem(''); } };
  const cats = [...new Set(d.notes.map((x) => x.category).filter(Boolean))];
  return (
    <><SheetHead title={n.kind === 'checklist' ? t('Checklist') : t('Note')} actions={<><span className={cx('save-state', state === 'error' && 'late')} role="status">{state === 'typing' ? t('Saving…') : state === 'saved' ? t('Saved') : state === 'error' ? t('Not saved') : ''}</span>
      <IconBtn icon={PushPin} weight={n.pinned ? 'fill' : 'regular'} label={n.pinned ? t('Unpin') : t('Pin')} pressed={n.pinned} onClick={() => set({ pinned: !n.pinned })} /></>} />
      <div className="sheet-body editor">
        <input className="note-title" data-autofocus={isNew ? '' : undefined} aria-label={t('Title')} placeholder={t('Title')} maxLength={200} value={n.title} onChange={(e) => set({ title: e.target.value })} />
        {n.kind === 'text' ? <>
          <div className="tools" role="toolbar" aria-label={t('Formatting')}>{tools.map(([l, I, f]) => <button key={l} type="button" aria-label={l} title={l} onMouseDown={(e) => e.preventDefault()} onClick={f}><I size={20} weight="bold" /></button>)}</div>
          <div ref={box} className="rich" contentEditable suppressContentEditableWarning role="textbox" aria-multiline="true" aria-label={t('Note text')} data-ph={t('Start writing')} onInput={(e) => set({ content: e.currentTarget.innerHTML })}
            onPaste={(e) => { e.preventDefault(); document.execCommand('insertText', false, e.clipboardData.getData('text/plain')); }} />
        </> : <div className="lines">{n.items.map((i) => <div className="line" key={i.id}><Tick on={i.done} label={i.text} onChange={() => set({ items: n.items.map((x) => (x.id === i.id ? { ...x, done: !x.done } : x)) })} /><input className={cx(i.done && 'struck')} aria-label={t('Item')} value={i.text} onChange={(e) => set({ items: n.items.map((x) => (x.id === i.id ? { ...x, text: e.target.value } : x)) })} /><IconBtn icon={X} size={16} label={t('Delete')} onClick={() => set({ items: n.items.filter((x) => x.id !== i.id) })} /></div>)}
          <div className="line"><input aria-label={t('Add an item')} placeholder={t('Add an item')} value={item} onChange={(e) => setItem(e.target.value)} onBlur={add} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); add(); } }} /><IconBtn icon={Plus} label={t('Add')} onClick={add} /></div></div>}
        <div className="two"><Input label={t('Category')} list="ncats" maxLength={40} value={n.category} onChange={(category) => set({ category })} /><datalist id="ncats">{cats.map((c) => <option key={c} value={c} />)}</datalist><Input label={t('Date')} type="date" value={n.date ?? ''} onChange={(v) => set({ date: v || null })} /></div>
        <Select label={t('Linked task')} value={n.taskId ?? ''} onChange={(v) => set({ taskId: v || null })} options={[{ v: '', label: t('None') }, ...d.tasks.map((x) => ({ v: x.id, label: x.title }))]} />
        <div className="actions">
          <button onClick={async () => { if (blank(cur.current)) return toast(t('There is nothing to archive yet')); set({ archived: !n.archived }); if (await flush()) { toast(n.archived ? t('Note restored') : t('Note archived')); close(); } }}><Archive size={20} weight="fill" />{n.archived ? t('Unarchive') : t('Archive')}</button>
          <button className="danger" onClick={async () => { if (!stored.current && blank(cur.current)) { gone.current = true; return close(); } if (!(await confirm(t('Delete this note?'), n.title || t('Untitled note'), t('Delete')))) return; await flush(); gone.current = true; await attempt(() => deleteRow('notes', n.id), t('Note deleted'), (u) => u); close(); }}><Trash size={20} weight="fill" />{t('Delete')}</button>
        </div>
      </div></>
  );
}
