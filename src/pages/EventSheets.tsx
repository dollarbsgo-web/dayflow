import { useState } from 'react';
import { BellRinging, Clock, Copy, MapPin, PencilSimple, Repeat, Trash, WarningCircle } from '@phosphor-icons/react';
import { getData, getSettings, useData } from '../data/store';
import { conflicts, deleteEvent, duplicateEvent, getEvent, masterEvent, saveEvent, type EventDraft, type EventInst } from '../data/tasks';
import { mins, timeOf, today, toTime, isDate, isTime, type DateStr } from '../lib/date';
import { fmtDate, fmtTime, relDay, t } from '../lib/i18n';
import { Area, attempt, choose, ColorPick, confirm, IconBtn, Input, REMINDERS, ReminderSelect, SheetHead, Switch, toast, useDraft, useOnce } from '../ui/kit';
import { close, open, useOverlay } from '../ui/nav';
import { badRule, cleanRule, RepeatField, ruleText } from './RepeatField';
import { offerNotifications } from './TaskSheets';

export const newEvent = (day: DateStr = today(), start?: string) => open(<EventForm day={day} start={start} />, { label: t('New event') });
async function editEvent(i: EventInst) {
  if (!i.occ) return void open(<EventForm inst={i} scope="series" />, { label: t('Edit event') });
  const s = await choose(t('Edit repeating event'), i.title, [{ label: t('Only {d}', { d: fmtDate(i.occ) }), value: 'one' as const, primary: true }, { label: t('The whole series'), value: 'series' as const }]);
  if (s) open(<EventForm inst={s === 'one' ? i : masterEvent(getData(), i.id)!} scope={s} />, { label: t('Edit event') });
}
type F = Omit<EventDraft, 'start' | 'end'> & { sd: string; st: string; ed: string; et: string };
function EventForm({ inst, scope = 'series', day = today(), start }: { inst?: EventInst; scope?: 'one' | 'series'; day?: DateStr; start?: string }) {
  const d = useData(), { close: done } = useOverlay(), once = useOnce();
  const [touched, setTouched] = useState(false);
  const st0 = start ?? toTime(Math.min(1380, Math.ceil((mins(timeOf(Date.now())) + 1) / 60) * 60));
  const { form: f, set, clear } = useDraft<F>(inst ? `event:${inst.key}:${scope}` : 'event:new', inst
    ? { title: inst.title, description: inst.description, sd: inst.start.slice(0, 10), st: inst.start.slice(11), ed: inst.end.slice(0, 10), et: inst.end.slice(11), allDay: inst.allDay, location: inst.location, color: inst.color, reminder: inst.reminder, rule: inst.rule }
    : { title: '', description: '', sd: day, st: st0, ed: day, et: toTime(Math.min(1439, mins(st0) + 60)), allDay: false, location: '', color: '#3b6cf6', reminder: getSettings().defaultReminder, rule: null });
  const okDates = isDate(f.sd) && isDate(f.ed), okTimes = f.allDay || (isTime(f.st) && isTime(f.et));
  const errs = {
    title: !f.title.trim() && t('Give the event a title'),
    start: !isDate(f.sd) && t('Pick a date'),
    time: !f.allDay && !isTime(f.st) && t('Pick a time'),
    end: !isDate(f.ed) ? t('Pick a date') : okDates && f.ed < f.sd && t('The end is before the start'),
    endTime: !f.allDay && (!isTime(f.et) ? t('Pick a time') : okDates && okTimes && f.ed === f.sd && f.et <= f.st && t('The end must be after the start')),
    rule: badRule(f.rule, f.sd),
  };
  const clash = okDates && okTimes && !f.allDay && !errs.endTime && !errs.end ? conflicts(d, f.sd, f.st, f.ed === f.sd ? f.et : '23:59', inst?.id) : [];
  const moveStart = (sd: string) => set({ sd, ...(isDate(sd) && (f.ed === f.sd || f.ed < sd) ? { ed: sd } : {}) });
  const moveTime = (st: string) => set({ st, ...(isTime(st) && isTime(f.st) && isTime(f.et) && f.sd === f.ed ? { et: toTime(Math.min(1439, mins(st) + Math.max(5, mins(f.et) - mins(f.st)))) } : {}) });
  const save = () => once.run(async () => {
    setTouched(true);
    if (Object.values(errs).some(Boolean)) return toast(t('Please fix the marked fields'), { bad: true });
    const { sd, st, ed, et, ...rest } = f;
    const draft: EventDraft = { ...rest, rule: cleanRule(f.rule), start: `${sd}T${f.allDay ? '00:00' : st}`, end: `${ed}T${f.allDay ? '23:59' : et}` };
    if (!(await attempt(async () => { await saveEvent(draft, inst, scope); return true; }, inst ? t('Event updated') : t('Event created')))) return;
    clear(); done();
    if (draft.reminder != null) offerNotifications();
  });
  return (
    <form className="form" noValidate onSubmit={(e) => { e.preventDefault(); void save(); }}>
      <SheetHead title={inst ? t('Edit event') : t('New event')} />
      <div className="sheet-body">
        <Input label={t('Title')} data-autofocus={inst ? undefined : ''} value={f.title} maxLength={200} placeholder={t('What is happening?')} onChange={(title) => set({ title })} error={touched && errs.title} />
        <Switch label={t('All day')} on={f.allDay} onChange={(allDay) => set({ allDay })} />
        <div className={f.allDay ? '' : 'two'}>
          <Input label={t('Starts')} type="date" value={f.sd} onChange={moveStart} error={errs.start} />
          {!f.allDay && <Input label={t('Start time')} type="time" value={f.st} onChange={moveTime} error={errs.time} />}
        </div>
        <div className={f.allDay ? '' : 'two'}>
          <Input label={t('Ends')} type="date" min={f.sd} value={f.ed} onChange={(ed) => set({ ed })} error={errs.end} />
          {!f.allDay && <Input label={t('End time')} type="time" value={f.et} onChange={(et) => set({ et })} error={errs.endTime} />}
        </div>
        {clash.length > 0 && <p className="warn"><WarningCircle size={18} weight="fill" /><span>{t('Overlaps with {x}. You can still save it.', { x: clash.map((c) => c.title).join(', ') })}</span></p>}
        <Input label={t('Location')} value={f.location} maxLength={200} onChange={(location) => set({ location })} />
        <ReminderSelect value={f.reminder} timed={!f.allDay} onChange={(reminder) => set({ reminder })} />
        {!inst?.occ && <RepeatField rule={f.rule} anchor={isDate(f.sd) ? f.sd : today()} onChange={(rule) => set({ rule })} />}
        <ColorPick value={f.color} onChange={(color) => set({ color })} />
        <Area label={t('Description')} value={f.description} onChange={(description) => set({ description })} />
      </div>
      <footer className="sheet-foot"><button className="btn primary wide" disabled={once.busy}>{inst ? t('Save changes') : t('Create event')}</button></footer>
    </form>
  );
}
export const eventWhen = (e: { start: string; end: string; allDay: boolean }) => {
  const a = e.start.slice(0, 10), b = e.end.slice(0, 10);
  if (e.allDay) return a === b ? `${relDay(a)} · ${t('All day')}` : `${fmtDate(a)} – ${fmtDate(b)}`;
  return a === b ? `${relDay(a)} · ${fmtTime(e.start.slice(11))} – ${fmtTime(e.end.slice(11))}` : `${fmtDate(a)} ${fmtTime(e.start.slice(11))} – ${fmtDate(b)} ${fmtTime(e.end.slice(11))}`;
};
export const openEvent = (key: string) => open(<EventDetail k0={key} />, { label: t('Event details') });
function EventDetail({ k0 }: { k0: string }) {
  const d = useData(), { id } = useOverlay(), i = getEvent(d, k0);
  if (!i) return <><SheetHead title={t('Event')} /><div className="sheet-body"><p className="muted">{t('This event no longer exists.')}</p></div></>;
  const remove = async () => {
    const scope = i.occ
      ? await choose(t('Delete repeating event'), i.title, [{ label: t('Only {d}', { d: fmtDate(i.occ) }), value: 'one' as const, danger: true }, { label: t('The whole series'), value: 'series' as const, danger: true }])
      : (await confirm(t('Delete this event?'), i.title, t('Delete'))) ? 'series' : null;
    if (!scope) return;
    await attempt(() => deleteEvent(i, scope), t('Event deleted'), (u) => u);
    close(id);
  };
  return (
    <>
      <SheetHead title={t('Event details')} actions={<IconBtn icon={PencilSimple} label={t('Edit')} onClick={() => void editEvent(i)} />} />
      <div className="sheet-body detail">
        <div className="detail-title"><i className="stripe" style={{ background: i.color }} /><h3>{i.title}</h3></div>
        {i.description && <p className="prose">{i.description}</p>}
        <ul className="facts">
          <li><Clock size={20} weight="fill" /><span>{eventWhen(i)}</span></li>
          {i.location && <li><MapPin size={20} weight="fill" /><span>{i.location}</span></li>}
          {i.rule && <li><Repeat size={20} weight="bold" /><span>{ruleText(i.rule)}</span></li>}
          {i.reminder != null && <li><BellRinging size={20} weight="fill" /><span>{t(REMINDERS.find((r) => r[0] === i.reminder)?.[1] ?? '')}</span></li>}
        </ul>
        <div className="actions">
          <button onClick={() => void editEvent(i)}><PencilSimple size={20} weight="fill" />{t('Edit')}</button>
          <button onClick={() => void attempt(() => duplicateEvent(i, t('(copy)')), t('Event duplicated'))}><Copy size={20} weight="fill" />{t('Duplicate')}</button>
          <button className="danger" onClick={() => void remove()}><Trash size={20} weight="fill" />{t('Delete')}</button>
        </div>
      </div>
    </>
  );
}
