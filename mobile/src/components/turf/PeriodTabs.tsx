import React, { useState } from 'react';
import type { StyleProp, ViewStyle } from 'react-native';
import { Segmented } from '../ui';
import { periodCountLabel, SLOT_PERIODS, type PeriodCounts, type SlotPeriod } from '../../utils/slotPeriods';

export type { PeriodCounts };

/** Morning · Afternoon · Evening tabs for a slot picker, each with how many times are open. */
export const PeriodTabs: React.FC<{
  counts: PeriodCounts;
  value: SlotPeriod;
  onChange: (period: SlotPeriod) => void;
  style?: StyleProp<ViewStyle>;
}> = ({ counts, value, onChange, style }) => (
  <Segmented
    options={SLOT_PERIODS.map(({ key, label }) => ({ value: key, label, sublabel: periodCountLabel(counts[key].open, counts[key].total) }))}
    value={value}
    onChange={onChange}
    style={style}
  />
);

/**
 * The tab the player picked, remembered only for `scope` (e.g. court and date): picking
 * another date or court goes back to the default tab.
 */
export function usePeriodPick(scope: string | null): [SlotPeriod | null, (period: SlotPeriod) => void] {
  const [pick, setPick] = useState<{ scope: string | null; period: SlotPeriod } | null>(null);
  return [pick && pick.scope === scope ? pick.period : null, (period) => setPick({ scope, period })];
}
