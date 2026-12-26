import { Component, useEffect, useLayoutEffect, useState, type ReactNode } from 'react';
import { CalendarDots, ChartBar, CheckSquare, ClockCountdown, GearSix, House, Pause, Play, Plus, Timer, type Icon } from '@phosphor-icons/react';
import { getSettings, saveSettings, useData } from './data/store';
import { checkReminders, alertUser } from './data/reminders';
import { commit } from './data/store';
import { elapsed, finishDueFocus, getFocus, getTimer, pauseFocus, pauseTimer, remaining, resumeFocus, resumeTimer, running } from './data/timers';
import { clock, fmtDur, t, k } from './lib/i18n';
import { attempt, cx, IconBtn, Input, OverlayHost, Seg, toast, Toasts, useNow } from './ui/kit';
import { go, open, scrolls, topOverlay, useNav, useOverlay, type Page } from './ui/nav';
import { Home, MODULES } from './pages/Home';
import { Calendar } from './pages/Calendar';
import { Tasks } from './pages/Tasks';
import { Focus, focusDone, NumSetting, TYPE } from './pages/Focus';
import { Stats } from './pages/Stats';
import { Tracker } from './pages/Tracker';
import { Habits } from './pages/Habits';
import { Goals } from './pages/Goals';
import { Notes } from './pages/Notes';
import { Timeline } from './pages/Timeline';
import { Reflection } from './pages/Reflection';
import { Dates } from './pages/Dates';
import { ACCENTS, Settings } from './pages/Settings';
import { Search } from './pages/Search';
import { Inbox, openLink } from './pages/Inbox';
import { capture } from './pages/Capture';
import { newTask } from './pages/TaskSheets';

const PAGE: Record<Page, () => ReactNode> = { home: Home, calendar: Calendar, tasks: Tasks, focus: Focus, stats: Stats, tracker: Tracker, habits: Habits, goals: Goals, notes: Notes, timeline: Timeline, reflection: Reflection, dates: Dates, preferences: Settings, search: Search, inbox: Inbox };
const NAV: { id: Page; label: string; icon: Icon }[] = [{ id: 'home', label: k('Home'), icon: House }, { id: 'calendar', label: k('Calendar'), icon: CalendarDots }, { id: 'tasks', label: k('Tasks'), icon: CheckSquare }, { id: 'focus', label: k('Focus'), icon: ClockCountdown }, { id: 'stats', label: k('Stats'), icon: ChartBar }];

function useTheme() {
  const s = getSettings(), [sys, setSys] = useState(() => matchMedia('(prefers-color-scheme: dark)').matches);
  useEffect(() => { const m = matchMedia('(prefers-color-scheme: dark)'), f = () => setSys(m.matches); m.addEventListener('change', f); return () => m.removeEventListener('change', f); }, []);
  const dark = s.theme === 'dark' || (s.theme === 'system' && sys);
  useLayoutEffect(() => { const r = document.documentElement; r.dataset.mode = dark ? 'dark' : 'light'; r.dataset.accent = s.accent in ACCENTS ? s.accent : 'violet'; r.lang = s.language; document.querySelector('meta[name=theme-color]')?.setAttribute('content', ACCENTS[s.accent]?.[0] ?? '#7b34f4'); }, [dark, s.accent, s.language]);
}
/** Watches the clock for finished focus sessions and due reminders, on every page. */
function useEngine() {
  useEffect(() => {
    let last = 0;
    const tick = async () => {
      try {
        const rec = await finishDueFocus();
        if (rec) {
          const s = getSettings(), title = rec.type === 'focus' ? t('Session complete') : t('Break is over'), body = rec.taskTitle || fmtDur(rec.actualMs);
          if (s.notifyFocus) { await commit([{ t: 'notices', put: { id: 'focus:' + rec.id, type: 'focus', title, body, at: rec.end, read: true, link: 'page:focus' } }]); if (Date.now() - rec.end < 120000) alertUser({ id: 'focus:' + rec.id, title, body }); }
          focusDone(rec);
        }
        if (Date.now() - last > 15000) { last = Date.now(); for (const n of await checkReminders()) toast(n.title, { action: { label: t('Open'), run: () => openLink(n.link) } }); }
      } catch (e) { console.error(e); }
    };
    void tick();
    const i = setInterval(tick, 1000), wake = () => { if (document.visibilityState === 'visible') void tick(); };
    document.addEventListener('visibilitychange', wake);
    return () => { clearInterval(i); document.removeEventListener('visibilitychange', wake); };
  }, []);
}
function LiveBar({ page }: { page: Page }) {
  const f = getFocus(), tm = getTimer(), show = f && page !== 'focus' ? 'f' : tm && page !== 'tracker' ? 't' : null, on = show === 'f' ? running(f!) : show === 't' ? running(tm!) : false, now = useNow(500, on);
  if (!show) return null;
  const isF = show === 'f';
  return <div className="live"><button onClick={() => go(isF ? 'focus' : 'tracker')}>{isF ? <ClockCountdown size={20} weight="fill" /> : <Timer size={20} weight="fill" />}<span>{isF ? f!.taskTitle || t(TYPE[f!.type]) : tm!.activity}</span><b>{isF ? clock(remaining(f!, now), true) : clock(elapsed(tm!, now))}</b></button><IconBtn icon={on ? Pause : Play} weight="fill" size={18} label={on ? t('Pause') : t('Resume')} onClick={() => void attempt(isF ? (on ? pauseFocus : resumeFocus) : on ? pauseTimer : resumeTimer)} /></div>;
}
function Welcome() {
  const { close } = useOverlay(), s = getSettings(), [name, setName] = useState(s.name);
  useData();
  return <div className="welcome"><div className="welcome-art"><i /><i /><CheckSquare size={44} weight="fill" /></div><h2>{t('Welcome to DAYFLOW')}</h2><p>{t('Plan your day, track your time and see how it goes. Everything stays on this device.')}</p>
    <Input label={t('What should we call you? (optional)')} value={name} maxLength={40} onChange={setName} />
    <div className="field"><span className="label">{t('Theme')}</span><Seg light label={t('Theme')} value={getSettings().theme} onChange={(theme) => void attempt(() => saveSettings({ theme }))} options={[{ v: 'light', label: t('Light') }, { v: 'dark', label: t('Dark') }, { v: 'system', label: t('System') }]} /></div>
    <div className="field"><span className="label">{t('Language')}</span><Seg light label={t('Language')} value={getSettings().language} onChange={(language) => void attempt(() => saveSettings({ language }))} options={[{ v: 'en', label: 'English' }, { v: 'bn', label: 'বাংলা' }]} /></div>
    <div className="two"><NumSetting id="dailyTaskTarget" label={t('Tasks a day')} /><NumSetting id="dailyFocusTarget" label={t('Focus a day')} unit={t('minutes')} /></div>
    <button className="btn primary wide" onClick={() => void attempt(() => saveSettings({ name: name.trim() })).then(close)}>{t('Get started')}</button><button className="btn ghost wide" onClick={close}>{t('Skip')}</button></div>;
}
class Guard extends Component<{ children: ReactNode; page: string }, { bad: boolean }> {
  state = { bad: false };
  static getDerivedStateFromError() { return { bad: true }; }
  componentDidCatch(e: unknown) { console.error(e); }
  componentDidUpdate(p: { page: string }) { if (p.page !== this.props.page && this.state.bad) this.setState({ bad: false }); }
  render() { return this.state.bad ? <div className="page"><div className="empty"><h3>{t('This page ran into a problem')}</h3><p>{t('Your data is safe.')}</p><button className="btn primary" onClick={() => this.setState({ bad: false })}>{t('Try again')}</button></div></div> : this.props.children; }
}
export function App() {
  useData(); useTheme(); useEngine();
  const { page, overlays } = useNav(), P = PAGE[page], modal = overlays.some((o) => !o.closing);
  useLayoutEffect(() => { window.scrollTo(0, scrolls.get(page) ?? 0); }, [page]);
  useEffect(() => { document.body.classList.toggle('modal', modal); }, [modal]);
  useEffect(() => { if (!getSettings().onboarded) { void saveSettings({ onboarded: true }).catch(() => {}); open(<Welcome />, { label: t('Welcome to DAYFLOW') }); } }, []);
  useEffect(() => {
    const h = (e: KeyboardEvent) => { if (e.metaKey || e.ctrlKey || e.altKey || topOverlay() || (e.target as HTMLElement).closest('input,textarea,select,[contenteditable=true]')) return; if (e.key === 'n') { e.preventDefault(); newTask(); } if (e.key === '/') { e.preventDefault(); go('search'); } if (e.key === 'c') { e.preventDefault(); capture(); } };
    addEventListener('keydown', h); return () => removeEventListener('keydown', h);
  }, []);
  return (
    <>
      <div className="app" inert={modal}>
        <aside className="side"><div className="brand"><i><CheckSquare size={20} weight="fill" /></i>DAYFLOW</div>
          <button className="btn primary" onClick={() => capture()}><Plus size={18} weight="bold" />{t('Quick capture')}</button>
          <nav aria-label={t('All pages')}>{[...NAV, ...MODULES, { id: 'preferences' as Page, label: 'Settings', icon: GearSix }].map((n) => <button key={n.id} aria-current={page === n.id ? 'page' : undefined} onClick={() => go(n.id)}><n.icon size={20} weight="fill" />{t(n.label)}</button>)}</nav></aside>
        <main key={page}><Guard page={page}><P /></Guard></main>
        <LiveBar page={page} />
        <nav className="tabs" aria-label={t('Main')}>{NAV.map((n) => <button key={n.id} className={cx(n.id === 'tasks' && 'mid')} aria-current={page === n.id ? 'page' : undefined} onClick={() => (page === n.id ? window.scrollTo({ top: 0, behavior: 'smooth' }) : go(n.id))}><i><n.icon size={n.id === 'tasks' ? 28 : 24} weight="fill" /></i><span>{t(n.label)}</span></button>)}</nav>
      </div>
      <OverlayHost /><Toasts />
    </>
  );
}
