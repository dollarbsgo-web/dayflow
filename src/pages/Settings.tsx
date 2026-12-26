import { useRef, useState, type ReactNode } from 'react';
import { ArrowCounterClockwise, BellRinging, Camera, Database, DownloadSimple, FileCsv, Info, PaintBrush, ShieldCheck, Sliders, Target, Trash, UploadSimple, User } from '@phosphor-icons/react';
import { commit, DEFAULT_CATEGORIES, getSettings, isPersistent, kvGet, saveSettings, useData } from '../data/store';
import { exportCsv, makeBackup, mergeBackup, parseBackup, replaceWith, type Backup, type Parsed } from '../data/backup';
import { TABLES, type Op } from '../data/db';
import { askPermission, canNotify, permission, saveFile, shrinkImage, inPreviewFrame } from '../lib/platform';
import { dateOf, today } from '../lib/date';
import { fmtDate, fmtTs, num, t, k } from '../lib/i18n';
import { attempt, choose, confirm, Input, ReminderSelect, Seg, Select, SheetHead, Switch, toast, TopBar, cx } from '../ui/kit';
import { open, useOverlay } from '../ui/nav';
import { Avatar } from './Home';
import { NumSetting } from './Focus';
import type { Settings as S, TableName } from '../data/types';

export const ACCENTS: Record<string, [string, string]> = { violet: ['#7b34f4', k('Violet')], indigo: ['#4f46e5', k('Indigo')], blue: ['#2563eb', k('Blue')], teal: ['#0b7f74', k('Teal')], rose: ['#d02668', k('Rose')] };
const Group = ({ icon: I, title, children, id }: { icon: typeof User; title: string; children: ReactNode; id?: string }) => <section className="card group" id={id}><h2><I size={20} weight="fill" />{title}</h2>{children}</section>;
const save = (p: Partial<S>) => void attempt(() => saveSettings(p));
const GROUPS: { id: string; label: string; tables: TableName[] }[] = [
  { id: 'tasks', label: k('Tasks and subtasks'), tables: ['tasks', 'subtasks'] }, { id: 'events', label: k('Events'), tables: ['events'] }, { id: 'time', label: k('Tracked time'), tables: ['timeSessions'] }, { id: 'focus', label: k('Focus sessions'), tables: ['focusSessions'] },
  { id: 'habits', label: k('Habits and their history'), tables: ['habits', 'habitLogs'] }, { id: 'goals', label: k('Goals and milestones'), tables: ['goals', 'milestones', 'goalLogs'] }, { id: 'notes', label: k('Notes'), tables: ['notes'] }, { id: 'reflections', label: k('Reflections'), tables: ['reflections'] }, { id: 'dates', label: k('Important Dates'), tables: ['importantDates'] }];

export function Settings() {
  const d = useData(), s = getSettings(), file = useRef<HTMLInputElement>(null), pic = useRef<HTMLInputElement>(null), perm = permission(), point = kvGet<Backup>('restorePoint');
  const [name, setName] = useState(s.name);
  const download = (fn: string, make: () => Blob) => void (async () => {
    try { await saveFile(fn, make()); toast(t('File ready: {x}', { x: fn })); }
    catch (e: any) { console.error(e); toast(e?.message === 'downloads-unavailable' ? t('Files cannot be saved in this view.') : t('The file was not saved.'), { bad: true }); }
  })();
  const backup = () => download(`dayflow-backup-${today()}.json`, () => new Blob([JSON.stringify(makeBackup())], { type: 'application/json' }));
  const read = async (f?: File) => {
    if (file.current) file.current.value = '';
    if (!f) return;
    try { const p = parseBackup(await f.text()); if (!p.total) return toast(t('This backup has no records in it'), { bad: true }); open(<Restore p={p} />, { label: t('Restore backup') }); }
    catch (e: any) { toast(t(e.message), { bad: true }); }
  };
  const csv = async () => { const w = await choose(t('Export as a spreadsheet'), t('Each file opens in Excel or Google Sheets.'), [{ label: t('Tasks'), value: 'tasks' as const }, { label: t('Events'), value: 'events' as const }, { label: t('Tracked time'), value: 'time' as const }, { label: t('Focus sessions'), value: 'focus' as const }, { label: t('Habits'), value: 'habits' as const }]); if (w) download(`dayflow-${w}-${today()}.csv`, () => new Blob([exportCsv(w)], { type: 'text/csv' })); };
  const toggleNotify = async (on: boolean) => { if (on && (await askPermission()) !== 'granted') return toast(t('Notifications are blocked. Allow them in your browser settings for this site.'), { bad: true }); save({ notify: on }); };
  return (
    <div className="page settings"><TopBar title={t('Settings')} />
      {!isPersistent() && <p className="warn">{t('This browser is not letting DAYFLOW store data. Anything you add is lost when you close it.')}</p>}
      <div className="masonry">
        <Group icon={User} title={t('Profile')}><div className="profile"><button className="pic" aria-label={t('Change picture')} onClick={() => pic.current?.click()}><Avatar size={72} /><i><Camera size={16} weight="fill" /></i></button><Input label={t('Your name')} value={name} maxLength={40} onChange={(v) => { setName(v); save({ name: v.trim() }); }} /></div>
          <input ref={pic} type="file" accept="image/*" hidden onChange={async (e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) try { save({ avatar: await shrinkImage(f) }); } catch { toast(t('That picture could not be opened'), { bad: true }); } }} />{s.avatar && <button className="link" onClick={() => save({ avatar: '' })}>{t('Remove picture')}</button>}</Group>
        <Group icon={PaintBrush} title={t('Appearance')}><Seg light label={t('Theme')} value={s.theme} onChange={(theme) => save({ theme })} options={[{ v: 'light', label: t('Light') }, { v: 'dark', label: t('Dark') }, { v: 'system', label: t('System') }]} />
          <div className="field"><span className="label">{t('Accent color')}</span><div className="swatches">{Object.entries(ACCENTS).map(([id, [c, l]]) => <button key={id} style={{ background: c }} aria-pressed={s.accent === id} aria-label={t(l)} title={t(l)} onClick={() => save({ accent: id })}>{s.accent === id && '✓'}</button>)}</div></div></Group>
        <Group icon={Sliders} title={t('Preferences')}><Select label={t('Language')} value={s.language} onChange={(language) => save({ language })} options={[{ v: 'en', label: 'English' }, { v: 'bn', label: 'বাংলা' }]} />
          <div className="field"><span className="label">{t('Time Format')}</span><Seg light label={t('Time Format')} value={s.timeFormat} onChange={(timeFormat) => save({ timeFormat })} options={[{ v: '12', label: t('12-hour') }, { v: '24', label: t('24-hour') }]} /></div>
          <Select label={t('Date Format')} value={s.dateFormat} onChange={(dateFormat) => save({ dateFormat })} options={[{ v: 'long', label: '31 Dec 2026' }, { v: 'dmy', label: '31/12/2026' }, { v: 'mdy', label: '12/31/2026' }, { v: 'ymd', label: '2026-12-31' }]} />
          <Select label={t('First Day of Week')} value={String(s.weekStart)} onChange={(v) => save({ weekStart: +v })} options={[{ v: '0', label: t('Sunday') }, { v: '1', label: t('Monday') }, { v: '6', label: t('Saturday') }]} /></Group>
        <Group icon={Target} title={t('Productivity')}><div className="two"><NumSetting id="dailyTaskTarget" label={t('Tasks a day')} /><NumSetting id="dailyFocusTarget" label={t('Daily focus goal')} unit={t('minutes')} /></div><div className="two"><NumSetting id="focusMin" label={t('Focus')} unit={t('minutes')} /><NumSetting id="longEvery" label={t('Sessions before long break')} /></div><div className="two"><NumSetting id="shortMin" label={t('Short Break')} unit={t('minutes')} /><NumSetting id="longMin" label={t('Long Break')} unit={t('minutes')} /></div>
          <ReminderSelect label={t('Default Reminder')} value={s.defaultReminder} onChange={(defaultReminder) => save({ defaultReminder })} /></Group>
        <Group icon={BellRinging} title={t('Notifications')}>
          <Switch label={t('Phone and desktop notifications')} hint={!canNotify() ? (inPreviewFrame() ? t('Not available in this preview. Reminders still appear inside the app.') : t('This browser does not support them. Reminders still appear inside the app.')) : perm === 'denied' ? t('Blocked in your browser settings for this site.') : t('Shown while DAYFLOW is open or in the background. A fully closed app cannot ring; what you missed waits under Reminders.')} disabled={!canNotify()} on={s.notify && perm === 'granted'} onChange={(v) => void toggleNotify(v)} />
          <Switch label={t('Task Reminders')} on={s.notifyTasks} onChange={(notifyTasks) => save({ notifyTasks })} /><Switch label={t('Event and date reminders')} on={s.notifyEvents} onChange={(notifyEvents) => save({ notifyEvents })} /><Switch label={t('Habit Reminders')} on={s.notifyHabits} onChange={(notifyHabits) => save({ notifyHabits })} /><Switch label={t('Goal deadlines')} on={s.notifyGoals} onChange={(notifyGoals) => save({ notifyGoals })} /><Switch label={t('Focus session finished')} on={s.notifyFocus} onChange={(notifyFocus) => save({ notifyFocus })} />
          <Switch label={t('Daily Planning')} on={s.planning} onChange={(planning) => save({ planning })} />{s.planning && <Input label={t('Planning time')} type="time" value={s.planningTime} onChange={(v) => v && save({ planningTime: v })} />}
          <Switch label={t('Daily Review')} on={s.review} onChange={(review) => save({ review })} />{s.review && <Input label={t('Review time')} type="time" value={s.reviewTime} onChange={(v) => v && save({ reviewTime: v })} />}
          <Switch label={t('Sound')} on={s.sound} onChange={(sound) => save({ sound })} /><Switch label={t('Quiet Hours')} hint={t('No sound and no pop-ups. Reminders still collect in the app.')} on={s.quiet} onChange={(quiet) => save({ quiet })} />{s.quiet && <div className="two"><Input label={t('From')} type="time" value={s.quietFrom} onChange={(v) => v && save({ quietFrom: v })} /><Input label={t('To')} type="time" value={s.quietTo} onChange={(v) => v && save({ quietTo: v })} error={s.quietFrom === s.quietTo && t('Pick two different times')} /></div>}</Group>
        <Group icon={Database} title={t('Data Management')}>
          <p className="hint">{t('Everything lives on this device only. A backup file is the way to keep it safe or move it.')}</p>
          <button className="mini-row" onClick={backup}><DownloadSimple size={20} weight="fill" /><span>{t('Create Backup')}<small>{t('Everything, in one JSON file')}</small></span></button>
          <button className="mini-row" onClick={() => file.current?.click()}><UploadSimple size={20} weight="fill" /><span>{t('Restore Backup')}<small>{t('Add to what is here, or replace it')}</small></span></button><input ref={file} type="file" accept=".json,application/json" hidden data-testid="restore" onChange={(e) => void read(e.target.files?.[0])} />
          <button className="mini-row" onClick={() => void csv()}><FileCsv size={20} weight="fill" /><span>{t('Export Data')}<small>{t('Spreadsheet files (CSV). A PDF report is on the Stats page.')}</small></span></button>
          {point && <button className="mini-row" onClick={async () => { if (await confirm(t('Undo the last restore?'), t('This brings back your data from {d}, {x}. Anything added since then is removed.', { d: fmtDate(dateOf(point.createdAt)), x: fmtTs(point.createdAt) }), t('Undo the restore'))) void attempt(() => replaceWith(point, false), t('Your earlier data is back')); }}><ArrowCounterClockwise size={20} weight="fill" /><span>{t('Undo the last restore')}<small>{fmtDate(dateOf(point.createdAt))}</small></span></button>}
          <button className="mini-row red" onClick={() => open(<ClearData />, { label: t('Clear Selected Data') })}><Trash size={20} weight="fill" /><span>{t('Clear Selected Data')}</span></button><button className="mini-row red" onClick={() => open(<Reset />, { label: t('Reset Application') })}><Trash size={20} weight="fill" /><span>{t('Reset Application')}</span></button></Group>
        <Group icon={ShieldCheck} title={t('Privacy')}><p>{t('DAYFLOW has no account and no server. Your tasks, notes and reflections are stored in this browser and are never sent anywhere. Clearing this site\'s data in the browser erases them, so keep a backup.')}</p></Group>
        <Group icon={Info} title={t('About DAYFLOW')}><p>{t('Plan Your Day. Track Your Time. Improve Your Life.')}</p><p className="muted">{t('Version')} 1.0.0 · {t('{n} records stored', { n: GROUPS.flatMap((g) => g.tables).reduce((n, x) => n + d[x].length, 0) })}</p></Group>
      </div>
    </div>
  );
}
function Restore({ p }: { p: Parsed }) {
  const { close } = useOverlay(), [busy, setBusy] = useState(false), [mode, setMode] = useState<'add' | 'replace'>('add');
  const go = async () => {
    if (mode === 'replace' && !(await confirm(t('Replace everything?'), t('All current records are swapped for the {n} in this backup. You can undo this from Settings until the next restore.', { n: p.total }), t('Replace everything')))) return;
    setBusy(true);
    const r = await attempt(async () => (mode === 'add' ? await mergeBackup(p.backup) : (await replaceWith(p.backup), p.total)));
    setBusy(false);
    if (r !== undefined) { toast(mode === 'add' ? t('{n} records added', { n: r }) : t('Backup restored')); close(); }
  };
  return <><SheetHead title={t('Restore backup')} /><div className="sheet-body"><p>{p.backup.createdAt ? t('Made on {d}, with {n} records.', { d: fmtDate(dateOf(p.backup.createdAt)), n: p.total }) : t('{n} records.', { n: p.total })}</p>
    {p.dropped > 0 && <p className="warn">{t('{n} damaged records will be left out.', { n: p.dropped })}</p>}
    <ul className="hist">{GROUPS.map((g) => [g, p.counts[g.tables[0]] ?? 0] as const).filter(([, n]) => n).map(([g, n]) => <li key={g.id}><span>{t(g.label)}</span><b>{num(n)}</b></li>)}</ul>
    <div className="pick-list" role="radiogroup" aria-label={t('How to restore')}><button role="radio" aria-checked={mode === 'add'} className={cx(mode === 'add' && 'on')} onClick={() => setMode('add')}><span><b>{t('Add what is missing')}</b><small>{t('{a} new records are added. {b} you already have stay as they are.', { a: p.fresh, b: p.existing })}</small></span></button><button role="radio" aria-checked={mode === 'replace'} className={cx(mode === 'replace' && 'on')} onClick={() => setMode('replace')}><span><b>{t('Replace everything')}</b><small>{t('Current records and settings are swapped for the backup.')}</small></span></button></div>
  </div><footer className="sheet-foot"><button className="btn primary wide" disabled={busy || (mode === 'add' && !p.fresh)} onClick={() => void go()}>{mode === 'add' ? (p.fresh ? t('Add {n} records', { n: p.fresh }) : t('Nothing new to add')) : t('Replace everything')}</button></footer></>;
}
function ClearData() {
  const d = useData(), { close } = useOverlay(), [on, set] = useState<string[]>([]), n = (g: (typeof GROUPS)[number]) => d[g.tables[0]].length;
  const go = async () => {
    const gs = GROUPS.filter((g) => on.includes(g.id)), tables = gs.flatMap((g) => g.tables);
    if (!(await confirm(t('Delete these records for good?'), <ul className="hist">{gs.map((g) => <li key={g.id}><span>{t(g.label)}</span><b>{num(n(g))}</b></li>)}</ul>, t('Delete for good')))) return;
    const ops: Op[] = [], has = (x: string) => on.includes(x);
    for (const o of d.overrides) if ((o.kind === 'task' && has('tasks')) || (o.kind === 'event' && has('events'))) ops.push({ t: 'overrides', del: o.id });
    // Anything kept loses its link to what was cleared.
    if (has('tasks')) { if (!has('time')) for (const x of d.timeSessions) if (x.taskId) ops.push({ t: 'timeSessions', put: { ...x, taskId: null } }); if (!has('focus')) for (const x of d.focusSessions) if (x.taskId) ops.push({ t: 'focusSessions', put: { ...x, taskId: null } }); if (!has('notes')) for (const x of d.notes) if (x.taskId) ops.push({ t: 'notes', put: { ...x, taskId: null } }); for (const x of d.kv) if ((x.id === 'timer' || x.id === 'focus') && x.value.taskId) ops.push({ t: 'kv', put: { id: x.id, value: { ...x.value, taskId: null } } }); }
    if (has('goals') && !has('tasks')) for (const x of d.tasks) if (x.goalId) ops.push({ t: 'tasks', put: { ...x, goalId: null } });
    if (await attempt(async () => { await commit(ops, tables); return true; }, t('Deleted'))) close();
  };
  return <><SheetHead title={t('Clear Selected Data')} /><div className="sheet-body"><p className="warn">{t('This cannot be undone. Create a backup first if you might want any of it.')}</p>{GROUPS.map((g) => <Switch key={g.id} label={t(g.label)} hint={n(g) === 1 ? t('1 record') : t('{n} records', { n: n(g) })} disabled={!n(g)} on={on.includes(g.id)} onChange={(v) => set(v ? [...on, g.id] : on.filter((x) => x !== g.id))} />)}</div><footer className="sheet-foot"><button className="btn danger wide" disabled={!on.length} onClick={() => void go()}>{t('Delete selected')}</button></footer></>;
}
function Reset() {
  const d = useData(), { close } = useOverlay(), [w, set] = useState('');
  const run = async () => { if (await attempt(async () => { await commit(DEFAULT_CATEGORIES.map((c): Op => ({ t: 'categories', put: c })), [...TABLES]); try { Object.keys(localStorage).filter((x) => x.startsWith('dayflow:')).forEach((x) => localStorage.removeItem(x)); } catch { /* storage can be blocked */ } return true; }, t('DAYFLOW is back to a fresh start'))) close(); };
  return <><SheetHead title={t('Reset Application')} /><div className="sheet-body"><p className="warn">{t('Every record and setting on this device will be permanently deleted:')}</p><ul className="hist">{GROUPS.map((g) => <li key={g.id}><span>{t(g.label)}</span><b>{num(d[g.tables[0]].length)}</b></li>)}</ul><Input label={t('Type RESET to confirm')} value={w} autoComplete="off" onChange={set} /></div><footer className="sheet-foot"><button className="btn danger wide" disabled={w.trim().toUpperCase() !== 'RESET'} onClick={() => void run()}>{t('Delete everything')}</button></footer></>;
}
