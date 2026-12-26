import { useEffect, useRef, useState } from 'react';
import { CaretLeft, CaretRight, MagnifyingGlass, Trash } from '@phosphor-icons/react';
import { commit, getData, useData } from '../data/store';
import { deleteRow } from '../data/tasks';
import { addDays, isDate, today } from '../lib/date';
import { dayName, fmtDate, relDay, t, k } from '../lib/i18n';
import { attempt, Area, confirm, Empty, IconBtn, Section, toast, TopBar } from '../ui/kit';
import { recall, remember } from '../ui/nav';

const QS = [['accomplished', k('What did I accomplish today?')], ['wentWell', k('What went well today?')], ['improve', k('What could I improve?')], ['tomorrow', k('What should I focus on tomorrow?')]] as const;
type F = Record<(typeof QS)[number][0], string>;
const load = (day: string): F => { const r = getData().reflections.find((x) => x.id === day); return { accomplished: r?.accomplished ?? '', wentWell: r?.wentWell ?? '', improve: r?.improve ?? '', tomorrow: r?.tomorrow ?? '' }; };
export function Reflection() {
  const d = useData(), [day, setDay] = useState(recall('ref:day', today())), [q, setQ] = useState(''), top = useRef<HTMLDivElement>(null);
  const pick = (x: string) => { setDay(x); remember('ref:day', x); }, s = q.trim().toLowerCase();
  const list = [...d.reflections].sort((a, b) => b.id.localeCompare(a.id)).filter((r) => !s || QS.some(([key]) => r[key].toLowerCase().includes(s)));
  return (
    <div className="page" ref={top}>
      <TopBar title={t('Daily Reflection')} />
      <div className="cols"><div>
        <div className="wcard still"><div className="cal-title"><IconBtn icon={CaretLeft} label={t('Previous')} onClick={() => pick(addDays(day, -1))} /><strong>{relDay(day)}<small>{dayName(day)}, {fmtDate(day)}</small></strong><IconBtn icon={CaretRight} label={t('Next')} className={day >= today() ? 'off' : ''} onClick={() => day < today() && pick(addDays(day, 1))} /></div>
          <label className="jump">{t('Go to date')}<input type="date" max={today()} value={day} onChange={(e) => isDate(e.target.value) && e.target.value <= today() && pick(e.target.value)} /></label></div>
        <Editor key={day} day={day} />
      </div>
      <Section title={t('Past reflections')}>
        {d.reflections.length > 0 && <label className="search"><MagnifyingGlass size={18} weight="bold" /><input type="search" aria-label={t('Search reflections')} placeholder={t('Search reflections')} value={q} onChange={(e) => setQ(e.target.value)} /></label>}
        {list.length ? <ul className="list">{list.map((r) => <li key={r.id}><button className="card refl" onClick={() => { pick(r.id); top.current?.scrollIntoView({ behavior: 'smooth' }); }}><b>{fmtDate(r.id)}</b><p>{(QS.map(([key]) => r[key]).find((x) => x && (!s || x.toLowerCase().includes(s))) ?? '').slice(0, 160)}</p></button></li>)}</ul>
          : <Empty icon="moon" title={s ? t('No matches') : t('Nothing written yet')} body={s ? t('Try different words.') : t('Your reflections stay on this device.')} />}
      </Section></div>
    </div>
  );
}
function Editor({ day }: { day: string }) {
  const d = useData(), [f, setF] = useState(() => load(day)), [state, setS] = useState(''), cur = useRef(f), dirty = useRef(false), timer = useRef(0);
  const flush = async () => {
    clearTimeout(timer.current);
    if (!dirty.current) return;
    const old = getData().reflections.find((x) => x.id === day), now = Date.now();
    if (!old && !Object.values(cur.current).some((x) => x.trim())) return;
    dirty.current = false;
    try { await commit([{ t: 'reflections', put: { id: day, ...cur.current, createdAt: old?.createdAt ?? now, updatedAt: now } }]); if (!dirty.current) setS(t('Saved')); }
    catch (e) { console.error(e); dirty.current = true; setS(t('Not saved')); toast(t('This could not be saved. Your text is still here.'), { bad: true }); }
  };
  const set = (key: keyof F, v: string) => { cur.current = { ...cur.current, [key]: v }; setF(cur.current); dirty.current = true; setS(t('Saving…')); clearTimeout(timer.current); timer.current = window.setTimeout(() => void flush(), 500); };
  useEffect(() => { const h = () => { if (document.visibilityState === 'hidden') void flush(); }; document.addEventListener('visibilitychange', h); return () => { document.removeEventListener('visibilitychange', h); void flush(); }; }, []);
  return <div className="card form-card"><span className="save-state" role="status">{state}</span>{QS.map(([key, l]) => <Area key={key} label={t(l)} value={f[key]} onChange={(v) => set(key, v)} />)}
    {d.reflections.some((r) => r.id === day) && <button className="btn ghost red" onClick={async () => { if (!(await confirm(t('Delete this reflection?'), fmtDate(day), t('Delete')))) return; clearTimeout(timer.current); dirty.current = false; if (await attempt(() => deleteRow('reflections', day), t('Reflection deleted'), (u) => async () => { await u(); cur.current = load(day); setF(cur.current); })) { cur.current = { accomplished: '', wentWell: '', improve: '', tomorrow: '' }; setF(cur.current); setS(''); } }}><Trash size={18} weight="fill" />{t('Delete')}</button>}</div>;
}
