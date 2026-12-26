import type { Preset, Span } from '../data/stats';
import { Chips, Input } from '../ui/kit';
import { t } from '../lib/i18n';
import { isDate } from '../lib/date';

export function SpanPicker({ preset, custom, onChange, year }: { preset: Preset; custom: Span; onChange: (p: Preset, c: Span) => void; year?: boolean }) {
  return (
    <div className="span-pick">
      <Chips label={t('Period')} value={preset} onChange={(p) => onChange(p, custom)} options={[
        { v: 'today', label: t('Today') }, { v: 'week', label: t('This Week') }, { v: 'month', label: t('This Month') }, ...(year ? [{ v: 'year' as const, label: t('This Year') }] : []), { v: 'custom', label: t('Custom Range') }]} />
      {preset === 'custom' && <div className="two card">
        <Input label={t('From')} type="date" value={custom.from} onChange={(from) => isDate(from) && onChange('custom', { ...custom, from })} />
        <Input label={t('To')} type="date" value={custom.to} onChange={(to) => isDate(to) && onChange('custom', { ...custom, to })} error={custom.to < custom.from && t('Before the first date, so the two are swapped')} />
      </div>}
    </div>
  );
}
