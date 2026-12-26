import { useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type InputHTMLAttributes, type ReactNode } from 'react';
import { ArrowLeft, CaretDown, CaretUp, Check as CheckIcon, Star, Trash, X, type Icon } from '@phosphor-icons/react';
import { t, k, num, weekdayName } from '../lib/i18n';
import { back, close, open, OverlayCtx, requestClose, setGuard, topOverlay, useNav, useOverlay } from './nav';
import { COLORS, ICONS } from './icons';
import { uid, useData } from '../data/store';

export const cx = (...a: (string | false | null | undefined)[]) => a.filter(Boolean).join(' ');

// ---- messages ----
type Toast = { id: number; msg: string; bad?: boolean; action?: { label: string; run: () => void } };
let toasts: Toast[] = [], setToasts: ((x: Toast[]) => void) | null = null, tid = 0;
export function toast(msg: string, opt: Omit<Toast, 'id' | 'msg'> = {}) {
  const id = ++tid;
  toasts = [...toasts.slice(-1), { id, msg, ...opt }];
  setToasts?.(toasts);
  setTimeout(() => { toasts = toasts.filter((x) => x.id !== id); setToasts?.(toasts); }, opt.action ? 6500 : 3400);
}
export function Toasts() {
  const [list, set] = useState<Toast[]>([]);
  useEffect(() => { setToasts = set; return () => { setToasts = null; }; }, []);
  return (
    <div className="toasts" role="status" aria-live="polite">
      {list.map((x) => (
        <div key={x.id} className={cx('toast', x.bad && 'bad')}>
          <span>{x.msg}</span>
          {x.action && <button onClick={() => { x.action!.run(); toasts = toasts.filter((y) => y.id !== x.id); set(toasts); }}>{x.action.label}</button>}
        </div>
      ))}
    </div>
  );
}
/** Runs a save. Success is only announced once it is on disk; a failure says so and nothing is lost. */
export async function attempt<T>(work: () => Promise<T>, ok?: string, undo?: (r: T) => (() => Promise<unknown>) | undefined): Promise<T | undefined> {
  try {
    const r = await work();
    const u = undo?.(r);
    if (ok) toast(ok, u ? { action: { label: t('Undo'), run: () => void attempt(u) } } : {});
    return r;
  } catch (e) {
    console.error(e);
    toast(t('That could not be saved. Please try again.'), { bad: true });
    return undefined;
  }
}

// ---- overlays ----
export function OverlayHost() {
  const { overlays } = useNav();
  return <>{overlays.map((o) => <Layer key={o.id} o={o} top={topOverlay()?.id === o.id} />)}</>;
}
function Layer({ o, top }: { o: ReturnType<typeof useNav>['overlays'][number]; top: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const was = document.activeElement as HTMLElement | null;
    const el = ref.current!;
    (el.querySelector<HTMLElement>('[data-autofocus]') ?? el).focus({ preventScroll: true });
    return () => was?.isConnected ? was.focus({ preventScroll: true }) : undefined;
  }, []);
  return (
    <OverlayCtx.Provider value={o.id}>
      <div className={cx('layer', o.closing && 'closing', o.center && 'center')} inert={!top} onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); void requestClose(o.id); } }}>
        <div className="scrim" onClick={() => void requestClose(o.id)} />
        <div className="sheet" ref={ref} role="dialog" aria-modal="true" aria-label={o.label} tabIndex={-1}>{o.el}</div>
      </div>
    </OverlayCtx.Provider>
  );
}
export function SheetHead({ title, actions }: { title: string; actions?: ReactNode }) {
  const { ask } = useOverlay();
  return <header className="sheet-head"><h2>{title}</h2><div className="row">{actions}<IconBtn icon={X} label={t('Close')} onClick={ask} /></div></header>;
}
export type Choice<T> = { label: string; value: T; danger?: boolean; primary?: boolean };
export function choose<T>(title: string, body: ReactNode, choices: Choice<T>[]): Promise<T | null> {
  return new Promise((resolve) => {
    let result: T | null = null;
    const id = open(
      <div className="ask">
        <h2>{title}</h2>
        {body && <div className="ask-body">{body}</div>}
        <div className="ask-btns">
          {choices.map((c) => <button key={c.label} className={cx('btn', c.danger ? 'danger' : c.primary ? 'primary' : 'soft')} onClick={() => { result = c.value; close(id); }}>{c.label}</button>)}
          <button className="btn ghost" data-autofocus onClick={() => close(id)}>{t('Cancel')}</button>
        </div>
      </div>, { center: true, label: title, onClose: () => resolve(result) });
  });
}
export const confirm = async (title: string, body: ReactNode, yes: string, danger = true) => (await choose(title, body, [{ label: yes, value: true, danger, primary: !danger }])) === true;

/**
 * Form state that survives a reload: every change is kept as a draft until it is saved or discarded.
 * Closing with unsaved changes asks first.
 */
export function useDraft<T extends object>(key: string, initial: T) {
  const { id } = useOverlay();
  const store = 'dayflow:draft:' + key;
  const [first] = useState(() => JSON.stringify(initial));
  const [form, setForm] = useState<T>(() => {
    try {
      const saved = localStorage.getItem(store);
      if (saved) { setTimeout(() => toast(t('Your unsaved draft is back'))); return { ...initial, ...JSON.parse(saved) }; }
    } catch { /* storage can be blocked */ }
    return initial;
  });
  const dirty = JSON.stringify(form) !== first;
  const clear = () => { try { localStorage.removeItem(store); } catch { /* as above */ } };
  useEffect(() => {
    try { dirty ? localStorage.setItem(store, JSON.stringify(form)) : localStorage.removeItem(store); } catch { /* as above */ }
    setGuard(id, dirty ? async () => {
      const yes = await confirm(t('Discard changes?'), t('What you typed here has not been saved.'), t('Discard'));
      if (yes) clear();
      return yes;
    } : undefined);
  }, [form]);
  const set = (p: Partial<T>) => setForm((f) => ({ ...f, ...p }));
  return { form, set, dirty, clear };
}
/** Stops a double tap from saving twice. */
export function useOnce() {
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const run = async (f: () => Promise<unknown>) => { if (lock.current) return; lock.current = true; setBusy(true); try { await f(); } finally { lock.current = false; setBusy(false); } };
  return { busy, run };
}

// ---- controls ----
export function IconBtn({ icon: I, label, onClick, className, weight = 'bold', size = 20, pressed }: { icon: Icon; label: string; onClick?: () => void; className?: string; weight?: any; size?: number; pressed?: boolean }) {
  return <button type="button" className={cx('icon-btn', className)} aria-label={label} title={label} aria-pressed={pressed} onClick={onClick}><I size={size} weight={weight} /></button>;
}
export function Seg<T extends string>({ value, options, onChange, label, light }: { value: T; options: { v: T; label: string }[]; onChange: (v: T) => void; label: string; light?: boolean }) {
  return (
    <div className={cx('seg', light && 'light')} role="group" aria-label={label}>
      {options.map((o) => <button type="button" key={o.v} aria-pressed={o.v === value} onClick={() => onChange(o.v)}>{o.label}</button>)}
    </div>
  );
}
export function Chips<T extends string | number>({ value, options, onChange, label, wrap }: { value: T | T[]; options: { v: T; label: string; color?: string; n?: number }[]; onChange: (v: T) => void; label: string; wrap?: boolean }) {
  const on = (v: T) => (Array.isArray(value) ? value.includes(v) : value === v);
  return (
    <div className={cx('chips', wrap && 'wrap')} role="group" aria-label={label}>
      {options.map((o) => (
        <button type="button" key={String(o.v)} className="chip" aria-pressed={on(o.v)} onClick={() => onChange(o.v)}>
          {o.color && <i style={{ background: o.color }} />}{o.label}{o.n != null && <b>{num(o.n)}</b>}
        </button>
      ))}
    </div>
  );
}
export function Switch({ on, onChange, label, hint, disabled }: { on: boolean; onChange: (v: boolean) => void; label: string; hint?: string; disabled?: boolean }) {
  return (
    <label className={cx('switch', disabled && 'off')}>
      <span><b>{label}</b>{hint && <small>{hint}</small>}</span>
      <input type="checkbox" role="switch" checked={on} disabled={disabled} onChange={(e) => onChange(e.target.checked)} /><i aria-hidden />
    </label>
  );
}
export function Field({ label, error, hint, children, className }: { label: string; error?: string | false; hint?: string; children: (id: string, err: { 'aria-invalid'?: boolean; 'aria-describedby'?: string }) => ReactNode; className?: string }) {
  const id = useId();
  return (
    <div className={cx('field', !!error && 'invalid', className)}>
      <label htmlFor={id}>{label}</label>
      {children(id, error ? { 'aria-invalid': true, 'aria-describedby': id + 'e' } : {})}
      {error ? <p className="err" id={id + 'e'} role="alert">{error}</p> : hint ? <p className="hint">{hint}</p> : null}
    </div>
  );
}
type InputP = Omit<InputHTMLAttributes<HTMLInputElement>, 'onChange' | 'value'> & { label: string; value: string | number; onChange: (v: string) => void; error?: string | false; hint?: string; wrapClass?: string };
export function Input({ label, value, onChange, error, hint, wrapClass, ...p }: InputP) {
  return <Field label={label} error={error} hint={hint} className={wrapClass}>{(id, a) => <input id={id} value={value} onChange={(e) => onChange(e.target.value)} {...a} {...p} />}</Field>;
}
export function Area({ label, value, onChange, rows = 3, placeholder, hint, maxLength }: { label: string; value: string; onChange: (v: string) => void; rows?: number; placeholder?: string; hint?: string; maxLength?: number }) {
  return <Field label={label} hint={hint}>{(id) => <textarea id={id} rows={rows} value={value} maxLength={maxLength} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />}</Field>;
}
export function Select<T extends string>({ label, value, options, onChange, hint, wrapClass }: { label: string; value: T; options: { v: T; label: string }[]; onChange: (v: T) => void; hint?: string; wrapClass?: string }) {
  return <Field label={label} hint={hint} className={wrapClass}>{(id) => <select id={id} value={value} onChange={(e) => onChange(e.target.value as T)}>{options.map((o) => <option key={o.v} value={o.v}>{o.label}</option>)}</select>}</Field>;
}
export const REMINDERS: [number | null, string][] = [[null, k('No reminder')], [0, k('At the time')], [5, k('5 minutes before')], [10, k('10 minutes before')], [30, k('30 minutes before')], [60, k('1 hour before')], [1440, k('1 day before')], [10080, k('1 week before')]];
export const ReminderSelect = ({ value, onChange, label = t('Reminder'), timed = true }: { value: number | null; onChange: (v: number | null) => void; label?: string; timed?: boolean }) => (
  <Select label={label} value={String(value)} onChange={(v) => onChange(v === 'null' ? null : +v)} hint={!timed && value != null ? t('With no time set, this counts from 9 in the morning.') : undefined}
    options={REMINDERS.map(([v, l]) => ({ v: String(v), label: t(l) }))} />
);
export function CategorySelect({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const d = useData();
  return <Select label={t('Category')} value={value} onChange={onChange} options={d.categories.map((c) => ({ v: c.id, label: t(c.name) }))} />;
}
export function ColorPick({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <div className="field"><span className="label">{t('Color')}</span>
      <div className="swatches" role="group" aria-label={t('Color')}>
        {COLORS.map((c, i) => <button type="button" key={c} aria-label={t('Color {n}', { n: i + 1 })} aria-pressed={c === value} style={{ background: c }} onClick={() => onChange(c)}>{c === value && <CheckIcon size={16} weight="bold" />}</button>)}
        <label className="swatch-any" title={t('Any color')}><input type="color" aria-label={t('Any color')} value={value} onChange={(e) => onChange(e.target.value)} />{!COLORS.includes(value) && <CheckIcon size={16} weight="bold" />}</label>
      </div>
    </div>
  );
}
export function IconPick({ value, onChange, icons, color }: { value: string; onChange: (v: string) => void; icons: string[]; color: string }) {
  return (
    <div className="field"><span className="label">{t('Icon')}</span>
      <div className="icon-pick" role="group" aria-label={t('Icon')} style={{ '--c': color } as CSSProperties}>
        {icons.map((n) => <button type="button" key={n} aria-label={n} aria-pressed={n === value} onClick={() => onChange(n)}><Glyph name={n} size={20} /></button>)}
      </div>
    </div>
  );
}
export function WeekdayPick({ value, onChange }: { value: number[]; onChange: (v: number[]) => void }) {
  return (
    <div className="weekdays" role="group" aria-label={t('Weekdays')}>
      {[0, 1, 2, 3, 4, 5, 6].map((n) => <button type="button" key={n} aria-pressed={value.includes(n)} aria-label={weekdayName(n)} onClick={() => onChange(value.includes(n) ? value.filter((x) => x !== n) : [...value, n].sort())}>{weekdayName(n, 'narrow')}</button>)}
    </div>
  );
}
export function Tick({ on, onChange, label, color, disabled }: { on: boolean; onChange: () => void; label: string; color?: string; disabled?: boolean }) {
  return (
    <button type="button" className={cx('tick', on && 'on')} role="checkbox" aria-checked={on} aria-label={label} disabled={disabled} style={color ? ({ '--c': color } as CSSProperties) : undefined}
      onClick={(e) => { e.stopPropagation(); onChange(); }}><span><CheckIcon size={14} weight="bold" /></span></button>
  );
}

// ---- display ----
export const Glyph = ({ name, size = 22, weight = 'fill' }: { name: string; size?: number; weight?: any }) => { const I = ICONS[name] ?? Star; return <I size={size} weight={weight} />; };
export const Badge = ({ icon, color, size = 44 }: { icon: string; color: string; size?: number }) => <span className="badge" style={{ '--c': color, width: size, height: size } as CSSProperties}><Glyph name={icon} size={size * 0.5} /></span>;
export function Ring({ value, size = 92, stroke = 9, children, color, track, label }: { value: number; size?: number; stroke?: number; children?: ReactNode; color?: string; track?: string; label: string }) {
  const r = (size - stroke) / 2, c = 2 * Math.PI * r, v = Math.max(0, Math.min(1, value));
  const [shown, setShown] = useState(0);
  useEffect(() => { const f = requestAnimationFrame(() => setShown(v)); return () => cancelAnimationFrame(f); }, [v]);
  return (
    <div className="ring" style={{ width: size, height: size }} role="img" aria-label={label}>
      <svg width={size} height={size} aria-hidden>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={track ?? 'var(--track)'} strokeWidth={stroke} />
        {shown > 0 && <circle className="ring-v" cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color ?? 'var(--p)'} strokeWidth={stroke} strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - shown)} transform={`rotate(-90 ${size / 2} ${size / 2})`} />}
      </svg>
      <div className="ring-in">{children}</div>
    </div>
  );
}
export const Bar = ({ value, color }: { value: number; color?: string }) => <div className="bar"><i style={{ width: `${Math.max(0, Math.min(100, value))}%`, background: color }} /></div>;
export function Empty({ icon, title, body, action }: { icon: string; title: string; body?: string; action?: ReactNode }) {
  return <div className="empty"><div className="empty-art"><Glyph name={icon} size={34} /></div><h3>{title}</h3>{body && <p>{body}</p>}{action}</div>;
}
export const Section = ({ title, action, onAction, children, className }: { title: string; action?: string; onAction?: () => void; children: ReactNode; className?: string }) => (
  <section className={cx('section', className)}><div className="section-head"><h2>{title}</h2>{action && <button className="link" onClick={onAction}>{action}</button>}</div>{children}</section>
);
/** Light header with a back arrow, for everything reached from another page. */
export function TopBar({ title, actions, backTo = true }: { title: string; actions?: ReactNode; backTo?: boolean }) {
  return <header className="topbar">{backTo && <IconBtn icon={ArrowLeft} label={t('Back')} onClick={back} />}<h1>{title}</h1><div className="row">{actions}</div></header>;
}
export const Hero = ({ children, className }: { children: ReactNode; className?: string }) => <header className={cx('hero', className)}><i className="o1" aria-hidden /><i className="o2" aria-hidden />{children}</header>;
export const Stat = ({ label, value, hint, color }: { label: string; value: ReactNode; hint?: string; color?: string }) => <div className="stat"><strong style={{ color }}>{value}</strong><span>{label}</span>{hint && <small>{hint}</small>}</div>;

/** Editable list of short lines: subtasks and milestones. */
export function LineEditor({ items, onChange, add, label }: { items: { id: string; title: string }[]; onChange: (v: { id: string; title: string }[]) => void; add: string; label: string }) {
  const [text, setText] = useState('');
  const push = () => { if (text.trim()) { onChange([...items, { id: uid(), title: text.trim() }]); setText(''); } };
  const move = (i: number, n: number) => { const a = [...items]; const [x] = a.splice(i, 1); a.splice(i + n, 0, x); onChange(a); };
  return (
    <div className="field"><span className="label">{label}</span>
      <div className="lines">
        {items.map((s, i) => (
          <div key={s.id} className="line">
            <input aria-label={`${label} ${i + 1}`} value={s.title} onChange={(e) => onChange(items.map((x) => (x.id === s.id ? { ...x, title: e.target.value } : x)))} />
            {i > 0 && <IconBtn icon={CaretUp} size={16} label={t('Move up')} onClick={() => move(i, -1)} />}
            {i < items.length - 1 && <IconBtn icon={CaretDown} size={16} label={t('Move down')} onClick={() => move(i, 1)} />}
            <IconBtn icon={Trash} size={16} label={t('Delete')} onClick={() => onChange(items.filter((x) => x.id !== s.id))} />
          </div>
        ))}
        <div className="line"><input placeholder={add} aria-label={add} value={text} onChange={(e) => setText(e.target.value)} onBlur={push} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); push(); } }} /></div>
      </div>
    </div>
  );
}
/** A clock that re-renders only the component that needs it. */
export function useNow(ms = 1000, on = true) {
  const [now, set] = useState(Date.now());
  useEffect(() => {
    if (!on) return;
    set(Date.now());
    const i = setInterval(() => set(Date.now()), ms);
    return () => clearInterval(i);
  }, [ms, on]);
  return now;
}
export function useWidth() {
  const ref = useRef<HTMLDivElement>(null);
  const [w, set] = useState(0);
  useLayoutEffect(() => { const o = new ResizeObserver(([e]) => set(Math.floor(e.contentRect.width))); o.observe(ref.current!); return () => o.disconnect(); }, []);
  return [ref, w] as const;
}
