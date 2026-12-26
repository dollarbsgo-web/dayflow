import { getSettings, type Data } from '../data/store';
import { completedIn, focusStats, habitStats, series, taskStats, trackedBy, trackedIn, type Span } from '../data/stats';
import { fmtDate, fmtDur, fmtShort, num, t } from './i18n';

const W = 1240, H = 1754; // A4 at 150 dpi
/**
 * One-page summary. It is drawn on a canvas and wrapped in a small PDF, which keeps Bangla text
 * exact without shipping a PDF library.
 */
export async function reportPdf(d: Data, s: Span): Promise<Blob> {
  await document.fonts?.ready;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d')!, font = (px: number, w = 400) => { g.font = `${w} ${px}px Poppins, "Hind Siliguri", sans-serif`; };
  const text = (x: string, a: number, b: number, px: number, w = 400, col = '#1d1f33', align: CanvasTextAlign = 'left', max = 900) => { font(px, w); g.fillStyle = col; g.textAlign = align; let v = x; while (v.length > 1 && g.measureText(v).width > max) v = v.slice(0, -2) + '…'; g.fillText(v, a, b); };
  const box = (x: number, y: number, w: number, h: number, col: string, r = 24) => { g.fillStyle = col; g.beginPath(); g.roundRect(x, y, w, h, r); g.fill(); };
  g.fillStyle = '#fff'; g.fillRect(0, 0, W, H);
  g.fillStyle = '#7b34f4'; g.fillRect(0, 0, W, 250);
  text('DAYFLOW', 80, 100, 30, 700, '#fff'); text(t('Productivity report'), 80, 165, 52, 600, '#fff');
  text(`${fmtDate(s.from)}${s.from === s.to ? '' : ` – ${fmtDate(s.to)}`}`, 80, 212, 26, 400, '#e9dcff');
  if (getSettings().name) text(getSettings().name, W - 80, 100, 28, 500, '#fff', 'right', 400);
  const ta = taskStats(d, s), fo = focusStats(d, s), ha = habitStats(d, s);
  const tiles = [[t('Tasks completed'), num(completedIn(d, s).length)], [t('Completion Rate'), ta.rate == null ? '–' : num(ta.rate) + '%'], [t('Focus time'), fmtDur(fo.ms)], [t('Tracked time'), fmtDur(trackedIn(d, s))]];
  tiles.forEach(([l, v], i) => { const x = 80 + i * 275; box(x, 290, 255, 150, '#f4efff'); text(v, x + 24, 365, 42, 700, '#5b1fd0', 'left', 210); text(l, x + 24, 410, 21, 400, '#5b5e78', 'left', 210); });
  text(t('Tasks completed'), 80, 510, 30, 600);
  const pts = series(d, s, 'tasks'), max = Math.max(1, ...pts.map((p) => p.value)), bw = 1080 / pts.length;
  g.fillStyle = '#d9d6ea'; g.fillRect(80, 760, 1080, 2);
  pts.forEach((p, i) => { const h = (p.value / max) * 180; if (h) box(80 + i * bw + bw * 0.18, 760 - h, Math.min(bw * 0.64, 70), h, '#7b34f4', Math.min(8, h / 2)); if (p.value && pts.length <= 12) text(num(p.value), 80 + i * bw + bw * 0.18 + Math.min(bw * 0.64, 70) / 2, 750 - h, 20, 600, '#1d1f33', 'center'); if (i % Math.ceil(pts.length / 8) === 0) text(fmtShort(p.from), 80 + i * bw + bw * 0.18, 792, 19, 400, '#5b5e78'); });
  const bars = (title: string, rows: { l: string; v: string; f: number; col: string }[], x: number, y: number) => {
    text(title, x, y, 30, 600);
    if (!rows.length) text(t('Nothing recorded'), x, y + 50, 22, 400, '#5b5e78');
    rows.forEach((r, i) => { const yy = y + 56 + i * 68; text(r.l, x, yy, 22, 500, '#1d1f33', 'left', 330); text(r.v, x + 510, yy, 22, 600, '#1d1f33', 'right', 170); box(x, yy + 12, 510, 12, '#ece8f8', 6); if (r.f > 0) box(x, yy + 12, Math.max(12, 510 * r.f), 12, r.col, 6); });
  };
  const cats = trackedBy(d, s, 'category', '').slice(0, 7), top = Math.max(1, ...cats.map((r) => r.ms));
  bars(t('Time by category'), cats.map((r) => ({ l: t(r.label), v: fmtDur(r.ms), f: r.ms / top, col: d.categories.find((x) => x.id === r.key)?.color ?? '#7a7f96' })), 80, 880);
  bars(t('Habits'), ha.each.slice(0, 7).map((e) => ({ l: e.h.name, v: `${num(e.done)}/${num(e.due)}`, f: e.due ? e.done / e.due : 0, col: e.h.color })), 650, 880);
  text(t('Tasks in this period'), 80, 1470, 30, 600);
  [[t('Total'), ta.total], [t('Completed'), ta.done], [t('Pending'), ta.pending], [t('Overdue'), ta.overdue]].forEach(([l, v], i) => { text(num(v as number), 80 + i * 275, 1535, 40, 700); text(l as string, 80 + i * 275, 1572, 21, 400, '#5b5e78'); });
  text(t('Made on this device from your own records.'), 80, 1690, 20, 400, '#5b5e78');

  const jpg = new Uint8Array(await (await new Promise<Blob>((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error('Could not draw the report'))), 'image/jpeg', 0.92))).arrayBuffer());
  const enc = new TextEncoder(), out: Uint8Array[] = [], offs: number[] = [];
  let len = 0;
  const w = (x: string | Uint8Array) => { const b = typeof x === 'string' ? enc.encode(x) : x; out.push(b); len += b.length; };
  const obj = (n: number, body: () => void) => { offs[n] = len; w(`${n} 0 obj\n`); body(); w('\nendobj\n'); };
  const draw = 'q 595 0 0 842 0 0 cm /I Do Q';
  w('%PDF-1.4\n');
  obj(1, () => w('<</Type/Catalog/Pages 2 0 R>>')); obj(2, () => w('<</Type/Pages/Kids[3 0 R]/Count 1>>'));
  obj(3, () => w('<</Type/Page/Parent 2 0 R/MediaBox[0 0 595 842]/Resources<</XObject<</I 5 0 R>>>>/Contents 4 0 R>>'));
  obj(4, () => w(`<</Length ${draw.length}>>stream\n${draw}\nendstream`));
  obj(5, () => { w(`<</Type/XObject/Subtype/Image/Width ${W}/Height ${H}/ColorSpace/DeviceRGB/BitsPerComponent 8/Filter/DCTDecode/Length ${jpg.length}>>stream\n`); w(jpg); w('\nendstream'); });
  const x = len;
  w(`xref\n0 6\n0000000000 65535 f \n${[1, 2, 3, 4, 5].map((n) => String(offs[n]).padStart(10, '0') + ' 00000 n \n').join('')}trailer<</Size 6/Root 1 0 R>>\nstartxref\n${x}\n%%EOF`);
  return new Blob(out as BlobPart[], { type: 'application/pdf' });
}
