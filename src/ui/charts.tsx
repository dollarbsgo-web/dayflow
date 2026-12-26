import { useId, useState } from 'react';
import { useWidth, cx } from './kit';
import { t } from '../lib/i18n';

export type Pt = { label: string; long: string; value: number };
/** Smooth curve that never dips below or overshoots the real values between points. */
function smooth(p: [number, number][]) {
  if (p.length < 2) return '';
  const n = p.length, dx: number[] = [], m: number[] = [], s: number[] = [];
  for (let i = 0; i < n - 1; i++) { dx.push(p[i + 1][0] - p[i][0]); s.push((p[i + 1][1] - p[i][1]) / dx[i]); }
  m.push(s[0]);
  for (let i = 1; i < n - 1; i++) m.push(s[i - 1] * s[i] <= 0 ? 0 : (2 * s[i - 1] * s[i]) / (s[i - 1] + s[i]));
  m.push(s[n - 2]);
  let d = `M${p[0]}`;
  for (let i = 0; i < n - 1; i++) d += `C${p[i][0] + dx[i] / 3},${p[i][1] + (m[i] * dx[i]) / 3} ${p[i + 1][0] - dx[i] / 3},${p[i + 1][1] - (m[i + 1] * dx[i]) / 3} ${p[i + 1]}`;
  return d;
}
/** The trend chart: one series, with a marker that follows the pointer, a tap or the arrow keys. */
export function AreaChart({ data, format, start, name, height = 210 }: { data: Pt[]; format: (v: number) => string; start: number; name: string; height?: number }) {
  const [ref, w] = useWidth(), [pick, setPick] = useState<number | null>(null), id = useId();
  const n = data.length, i = Math.min(n - 1, Math.max(0, pick ?? start)), padX = 22, top = 44, bottom = 34;
  const max = Math.max(...data.map((x) => x.value), 0) || 1;
  const x = (k: number) => (n === 1 ? w / 2 : padX + (k * (w - 2 * padX)) / (n - 1)), y = (v: number) => top + (1 - v / max) * (height - top - bottom);
  const pts = data.map((q, k) => [x(k), y(q.value)] as [number, number]);
  const line = smooth(pts), base = height - bottom;
  const step = Math.max(1, Math.ceil(n / Math.max(2, Math.floor(w / 52))));
  const near = (cx: number) => setPick(Math.round(Math.max(0, Math.min(n - 1, n === 1 ? 0 : ((cx - padX) / (w - 2 * padX)) * (n - 1)))));
  const tipX = Math.max(58, Math.min(w - 58, x(i)));
  return (
    <div className="area" ref={ref} style={{ height }}>
      {w > 0 && <svg width={w} height={height} role="slider" tabIndex={0} aria-label={name} aria-valuemin={0} aria-valuemax={n - 1} aria-valuenow={i} aria-valuetext={`${data[i].long}: ${format(data[i].value)}`}
        onPointerMove={(e) => near(e.nativeEvent.offsetX)} onPointerDown={(e) => near(e.nativeEvent.offsetX)}
        onKeyDown={(e) => { const s = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0; if (s) { e.preventDefault(); setPick(Math.max(0, Math.min(n - 1, i + s))); } }}>
        <defs><linearGradient id={id} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="var(--p)" stopOpacity=".34" /><stop offset="1" stopColor="var(--p)" stopOpacity="0" /></linearGradient></defs>
        <line x1={padX / 2} x2={w - padX / 2} y1={base} y2={base} stroke="var(--line)" />
        {n > 1 && <><path d={`${line}L${x(n - 1)},${base}L${x(0)},${base}Z`} fill={`url(#${id})`} /><path className="curve" d={line} fill="none" stroke="var(--p)" strokeWidth="2.5" strokeLinecap="round" /></>}
        <line x1={x(i)} x2={x(i)} y1={y(data[i].value)} y2={base} stroke="var(--p)" strokeDasharray="4 4" />
        <circle cx={x(i)} cy={y(data[i].value)} r="6" fill="var(--surface)" stroke="var(--p)" strokeWidth="3" />
        {data.map((q, k) => (k % step === 0 || k === i) && !(k !== i && Math.abs(x(k) - x(i)) < 40) && (
          <g key={k}>{k === i && <rect x={Math.max(1, Math.min(w - 45, x(k) - 22))} y={base + 8} width="44" height="20" rx="10" fill="var(--p-solid)" />}
            <text x={Math.max(k === i ? 23 : 12, Math.min(w - (k === i ? 23 : 12), x(k)))} y={base + 22} textAnchor="middle" className={cx('ax', k === i && 'on')}>{q.label}</text></g>))}
      </svg>}
      {w > 0 && <div className="tip" style={{ left: tipX }}><b>{format(data[i].value)}</b><span>{data[i].long}</span></div>}
    </div>
  );
}
export function HBars({ rows, limit = 8 }: { rows: { label: string; value: number; text: string; color?: string }[]; limit?: number }) {
  const [all, setAll] = useState(false), max = Math.max(...rows.map((r) => r.value), 1);
  return (
    <>
      <ul className="hbars">{(all ? rows : rows.slice(0, limit)).map((r, i) => <li key={i}><span>{r.label}</span><b>{r.text}</b><div><i style={{ width: `${Math.max(1.5, (r.value / max) * 100)}%`, background: r.color }} /></div></li>)}</ul>
      {rows.length > limit && <button className="link" onClick={() => setAll(!all)}>{all ? t('Show less') : t('Show all {n}', { n: rows.length })}</button>}
    </>
  );
}
/** Vertical bars; the tallest and the current one carry their value, the rest show it on hover or focus. */
export function Columns({ data, format, now, name }: { data: Pt[]; format: (v: number) => string; now: number; name: string }) {
  const max = Math.max(...data.map((d) => d.value), 1), [pick, setPick] = useState<number | null>(null), i = pick ?? now;
  return (
    <div className="columns" role="group" aria-label={name}>
      {data.map((d, k) => <button key={k} className={cx(k === i && 'on')} aria-label={`${d.long}: ${format(d.value)}`} onClick={() => setPick(k)} onMouseEnter={() => setPick(k)} onMouseLeave={() => setPick(null)}><em>{k === i ? format(d.value) : ''}</em><span><i style={{ height: `${(d.value / max) * 100}%` }} /></span><small>{d.label}</small></button>)}
    </div>
  );
}
