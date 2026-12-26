import { Input, Select, WeekdayPick } from '../ui/kit';
import { fmtDate, num, t, weekdayName } from '../lib/i18n';
import { weekday, type DateStr } from '../lib/date';
import type { Rule } from '../lib/recur';

export function ruleText(r: Rule | null): string {
  if (!r) return t('Does not repeat');
  const n = r.interval;
  let s = r.freq === 'daily' ? (n === 1 ? t('Every day') : t('Every {n} days', { n }))
    : r.freq === 'weekly' ? (n === 1 ? t('Every week') : t('Every {n} weeks', { n }))
    : r.freq === 'monthly' ? (n === 1 ? t('Every month') : t('Every {n} months', { n }))
    : n === 1 ? t('Every year') : t('Every {n} years', { n });
  if (r.freq === 'weekly' && r.weekdays?.length) s += ': ' + r.weekdays.map((x) => weekdayName(x, 'short')).join(', ');
  if (r.until) s += ' · ' + t('until {d}', { d: fmtDate(r.until) });
  return s;
}
type Mode = 'none' | 'daily' | 'weekly' | 'days' | 'monthly' | 'yearly' | 'custom';
const modeOf = (r: Rule | null): Mode => (!r ? 'none' : r.interval > 1 ? 'custom' : r.freq === 'weekly' ? (r.weekdays?.length ? 'days' : 'weekly') : r.freq);

export function RepeatField({ rule, anchor, onChange }: { rule: (Rule & { custom?: boolean }) | null; anchor: DateStr; onChange: (r: Rule | null) => void }) {
  const mode: Mode = rule?.custom ? 'custom' : modeOf(rule);
  const pick = (m: Mode) => {
    const until = rule?.until ?? null;
    if (m === 'none') onChange(null);
    else if (m === 'days') onChange({ freq: 'weekly', interval: 1, weekdays: rule?.weekdays?.length ? rule.weekdays : [weekday(anchor)], until });
    else if (m === 'custom') onChange({ freq: rule?.freq ?? 'daily', interval: Math.max(2, rule?.interval ?? 2), until, custom: true } as Rule);
    else onChange({ freq: m, interval: 1, until });
  };
  return (
    <>
      <Select<Mode> label={t('Repeat')} value={mode} onChange={pick} options={[
        { v: 'none', label: t('Does not repeat') }, { v: 'daily', label: t('Every day') }, { v: 'weekly', label: t('Every week') }, { v: 'days', label: t('Selected weekdays') },
        { v: 'monthly', label: t('Every month') }, { v: 'yearly', label: t('Every year') }, { v: 'custom', label: t('Custom interval') }]} />
      {rule && (
        <div className="subform">
          {mode === 'custom' && (
            <div className="two">
              <Input label={t('Every')} type="number" inputMode="numeric" min={1} max={365} value={rule.interval || ''} onChange={(v) => onChange({ ...rule, interval: Math.min(365, Math.max(0, Math.floor(+v))) })} error={rule.interval < 1 && t('Enter 1 or more')} />
              <Select<Rule['freq']> label={t('Unit')} value={rule.freq} onChange={(freq) => onChange({ ...rule, freq, weekdays: undefined })} options={[{ v: 'daily', label: t('Days') }, { v: 'weekly', label: t('Weeks') }, { v: 'monthly', label: t('Months') }, { v: 'yearly', label: t('Years') }]} />
            </div>
          )}
          {(mode === 'days' || (mode === 'custom' && rule.freq === 'weekly')) && <WeekdayPick value={rule.weekdays ?? [weekday(anchor)]} onChange={(w) => w.length && onChange({ ...rule, weekdays: w })} />}
          <Input label={t('Repeat until (optional)')} type="date" min={anchor} value={rule.until ?? ''} onChange={(v) => onChange({ ...rule, until: v || null })} error={!!rule.until && rule.until < anchor && t('This is before the first date')} />
          {(rule.freq === 'monthly' || rule.freq === 'yearly') && +anchor.slice(8) > 28 && <p className="hint">{t('In months without a day {n}, it falls on the last day.', { n: num(+anchor.slice(8)) })}</p>}
        </div>
      )}
    </>
  );
}
export const cleanRule = (r: any): Rule | null => { if (!r) return null; const { custom: _c, ...x } = r; return x; };
export const badRule = (r: Rule | null, anchor: DateStr) => !!r && (r.interval < 1 || (!!r.until && r.until < anchor));
