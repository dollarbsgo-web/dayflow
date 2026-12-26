import { createContext, useContext, useSyncExternalStore, type ReactNode } from 'react';

export type Page = 'home' | 'calendar' | 'tasks' | 'focus' | 'stats' | 'tracker' | 'habits' | 'goals' | 'notes' | 'timeline' | 'reflection' | 'dates' | 'preferences' | 'search' | 'inbox';
export const PAGES: Page[] = ['home', 'calendar', 'tasks', 'focus', 'stats', 'tracker', 'habits', 'goals', 'notes', 'timeline', 'reflection', 'dates', 'preferences', 'search', 'inbox'];
export type Overlay = { id: number; el: ReactNode; closing: boolean; guard?: () => boolean | Promise<boolean>; onClose?: () => void; label?: string; center?: boolean };

let page: Page = 'home';
let overlays: Overlay[] = [];
let snap: { page: Page; overlays: Overlay[] } = { page, overlays };
/** True while one extra history entry exists, so the phone's back button closes a sheet instead of leaving. */
let guardEntry = false;
let depth = 0, ignorePop = false, seq = 0;
const subs = new Set<() => void>();
const emit = () => { snap = { page, overlays }; subs.forEach((f) => f()); };
export const useNav = () => useSyncExternalStore((f) => (subs.add(f), () => void subs.delete(f)), () => snap);
export const currentPage = () => page;

const fromHash = (): Page => { const h = location.hash.slice(1) as Page; return PAGES.includes(h) ? h : 'home'; };
/** Small per-page memory (chosen date, tab, filters) that survives moving between pages. */
const memory = new Map<string, unknown>();
export const remember = (key: string, v: unknown) => void memory.set(key, v);
export const recall = <T,>(key: string, d: T): T => (memory.has(key) ? (memory.get(key) as T) : d);
export const scrolls = new Map<Page, number>();

export function go(p: Page) {
  if (overlays.length) { overlays.forEach((o) => o.onClose?.()); overlays = []; }
  if (p === page) { if (guardEntry) dropGuard(); emit(); return; }
  scrolls.set(page, window.scrollY);
  page = p;
  try {
    if (guardEntry) history.replaceState({ d: depth }, '', '#' + p);
    else history.pushState({ d: ++depth }, '', '#' + p);
  } catch { /* history is unavailable in some embedded views */ }
  guardEntry = false;
  emit();
}
export function back() { if (depth > 0) history.back(); else go('home'); }

function dropGuard() {
  // Wait a moment: closing one sheet often opens another, which can reuse the entry.
  setTimeout(() => { if (guardEntry && !overlays.some((o) => !o.closing)) { guardEntry = false; ignorePop = true; history.back(); } }, 60);
}
export function open(el: ReactNode, opt: Partial<Overlay> = {}): number {
  const id = ++seq;
  overlays = [...overlays, { id, el, closing: false, ...opt }];
  if (!guardEntry) { try { history.pushState({ d: depth, guard: true }, '', location.hash || '#' + page); guardEntry = true; } catch { /* as above */ } }
  emit();
  return id;
}
/** Closes at once, without asking about unsaved changes. */
export function close(id: number) {
  const o = overlays.find((x) => x.id === id);
  if (!o || o.closing) return;
  o.onClose?.();
  overlays = overlays.map((x) => (x.id === id ? { ...x, closing: true } : x));
  emit();
  setTimeout(() => { overlays = overlays.filter((x) => x.id !== id); emit(); }, 200);
  if (!overlays.some((x) => !x.closing)) dropGuard();
}
/** Closes the way a person does: unsaved changes get a say first. */
export async function requestClose(id: number) {
  const o = overlays.find((x) => x.id === id);
  if (o && !o.closing && (!o.guard || (await o.guard()))) close(id);
}
export const setGuard = (id: number, guard?: Overlay['guard']) => { const o = overlays.find((x) => x.id === id); if (o) o.guard = guard; };
export const topOverlay = () => overlays.filter((o) => !o.closing).at(-1);

export function initNav() {
  page = fromHash();
  try { history.replaceState({ d: 0 }, '', '#' + page); } catch { /* as above */ }
  addEventListener('popstate', (e) => {
    if (ignorePop) { ignorePop = false; return; }
    const top = topOverlay();
    if (top) {
      try { history.pushState({ d: depth, guard: true }, '', '#' + page); guardEntry = true; } catch { guardEntry = false; }
      void requestClose(top.id);
      return;
    }
    guardEntry = false;
    depth = e.state?.d ?? 0;
    const p = fromHash();
    if (p !== page) { scrolls.set(page, window.scrollY); page = p; }
    emit();
  });
  emit();
}
export const OverlayCtx = createContext<number>(0);
/** For content inside a sheet: `close()` after saving, `ask()` for a Cancel button. */
export const useOverlay = () => { const id = useContext(OverlayCtx); return { id, close: () => close(id), ask: () => void requestClose(id) }; };
