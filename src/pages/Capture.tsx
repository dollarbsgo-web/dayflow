import { useState } from 'react';
import { CalendarPlus, CheckSquare, ClockCountdown, NotePencil, Play, Repeat } from '@phosphor-icons/react';
import { commit, getSettings, uid } from '../data/store';
import { createTask } from '../data/tasks';
import { today } from '../lib/date';
import { t } from '../lib/i18n';
import { attempt, Seg, SheetHead, toast, useDraft, useOnce } from '../ui/kit';
import { go, open, useOverlay } from '../ui/nav';
import { newTask } from './TaskSheets';
import { newEvent } from './EventSheets';
import { openNote } from './Notes';
import { editHabit } from './Habits';

export const capture = () => open(<Capture />, { label: t('Quick capture') });
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
function Capture() {
  const { close } = useOverlay(), once = useOnce(), [touched, setT] = useState(false);
  const { form: f, set, clear } = useDraft('capture', { text: '', as: 'task' as 'task' | 'note' });
  const save = () => once.run(async () => {
    setT(true);
    const [first, ...rest] = f.text.trim().split('\n');
    if (!first) return;
    const now = Date.now();
    const ok = await attempt(async () => {
      if (f.as === 'task') await createTask({ title: first.slice(0, 200), description: rest.join('\n').trim(), dueDate: today(), startDate: null, startTime: null, endTime: null, priority: 'medium', categoryId: 'personal', project: '', tags: [], reminder: getSettings().defaultReminder, rule: null, goalId: null, subs: [] });
      else await commit([{ t: 'notes', put: { id: uid(), title: first.slice(0, 200), kind: 'text', content: rest.map((l) => `<div>${esc(l) || '<br>'}</div>`).join(''), items: [], category: '', pinned: false, archived: false, taskId: null, date: null, createdAt: now, updatedAt: now } }]);
      return true;
    });
    if (ok) { toast(f.as === 'task' ? t('Added to today') : t('Note saved')); clear(); close(); }
  });
  const then = (fn: () => void) => () => { clear(); close(); fn(); };
  return (
    <form className="form" onSubmit={(e) => { e.preventDefault(); void save(); }}>
      <SheetHead title={t('Quick capture')} />
      <div className="sheet-body">
        <Seg light label={t('Save as')} value={f.as} onChange={(as) => set({ as })} options={[{ v: 'task', label: t('Task for today') }, { v: 'note', label: t('Note') }]} />
        <div className={touched && !f.text.trim() ? 'field invalid' : 'field'}><textarea data-autofocus="" rows={4} aria-label={t('Your thought')} placeholder={t('Type anything. The first line becomes the title.')} value={f.text} onChange={(e) => set({ text: e.target.value })} onKeyDown={(e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) void save(); }} />{touched && !f.text.trim() && <p className="err" role="alert">{t('Write something first')}</p>}</div>
        <button className="btn primary wide" disabled={once.busy}>{t('Save')}</button>
        <div className="quick in-sheet" role="group" aria-label={t('Create something else')}>
          <button type="button" onClick={then(() => newTask())}><i><CheckSquare size={22} weight="fill" /></i><span>{t('Task')}</span></button><button type="button" onClick={then(() => newEvent())}><i><CalendarPlus size={22} weight="fill" /></i><span>{t('Event')}</span></button>
          <button type="button" onClick={then(() => go('tracker'))}><i><Play size={22} weight="fill" /></i><span>{t('Timer')}</span></button><button type="button" onClick={then(() => go('focus'))}><i><ClockCountdown size={22} weight="fill" /></i><span>{t('Focus')}</span></button>
          <button type="button" onClick={then(() => openNote(null))}><i><NotePencil size={22} weight="fill" /></i><span>{t('Note')}</span></button><button type="button" onClick={then(() => editHabit())}><i><Repeat size={22} weight="fill" /></i><span>{t('Habit')}</span></button>
        </div>
      </div>
    </form>
  );
}
