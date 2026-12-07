import React, { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { ChevronDown, ChevronUp } from 'lucide-react-native';
import { Button, Chip } from '../ui';
import { colors, fonts, radius, space, type, createStyles } from '../ui/theme';
import { useTheme } from '../ui/useTheme';
import { rupees, slotTimeRange } from '../../utils/format';
import { bookingAmountForSlot } from '../../utils/pricing';
import type { SetTime } from '../../utils/courtSets';
import { SlotOfferPrice } from '../offers/SlotOfferPrice';

/** "Any court" in the cart: the server books a free court of the set at this time. */
export type AnyCourtPick = { courtSetId: string; startTimeUTC: string; endTimeUTC: string; amount: number };

/**
 * A court set's times for one date and part of the day: each time shows how many courts are
 * free; tap it for "Any free court" (the server assigns one) or a specific court.
 * Give it a `key` per date and tab so an opened time closes when either changes.
 */
export const CourtSetTimes: React.FC<{
  setId: string;
  rows: SetTime<any>[];
  anyPicks: AnyCourtPick[];
  chosenSlotIds: Set<string>;
  onAddAny: (pick: AnyCourtPick) => void;
  onRemoveAny: (startTimeUTC: string) => void;
  onChooseCourt: (court: any, slot: any) => void;
  onRemoveCourt: (slotId: string) => void;
}> = ({ setId, rows, anyPicks, chosenSlotIds, onAddAny, onRemoveAny, onChooseCourt, onRemoveCourt }) => {
  useTheme();
  const [openStart, setOpenStart] = useState<string | null>(null);
  const anyCountAt = (start: string) => anyPicks.filter((p) => p.courtSetId === setId && p.startTimeUTC === start).length;

  return (
    <View>
      {rows.map((row) => {
        const chosenHere = row.free.filter((f) => chosenSlotIds.has(f.slot.id));
        const openCourts = row.free.filter((f) => !chosenSlotIds.has(f.slot.id));
        const anyCount = anyCountAt(row.start);
        const available = openCourts.length - anyCount;
        const picked = anyCount + chosenHere.length;
        const isOpen = openStart === row.start;
        const sample = row.free[0];
        const amount = sample ? bookingAmountForSlot(sample.court, sample.slot, 'FULL') : null;
        const full = available <= 0 && picked === 0;
        return (
          <View key={row.start} style={[styles.row, picked > 0 && styles.rowPicked, full && { opacity: 0.45 }]}>
            <Pressable
              onPress={() => setOpenStart(isOpen ? null : row.start)}
              disabled={full}
              style={styles.rowHead}
              accessibilityRole="button"
              accessibilityState={{ expanded: isOpen, disabled: full }}
              accessibilityLabel={`${slotTimeRange({ startTimeUTC: row.start, endTimeUTC: row.end })}, ${full ? 'full' : `${Math.max(0, available)} of ${row.total} courts free`}`}
            >
              <View style={{ flex: 1, gap: 6 }}>
                <Text style={styles.time}>{slotTimeRange({ startTimeUTC: row.start, endTimeUTC: row.end })}</Text>
                <View style={styles.bar}>
                  <View style={[styles.barFill, { flex: Math.max(0, available) }]} />
                  <View style={{ flex: Math.max(0, row.total - Math.max(0, available)) }} />
                </View>
              </View>
              <View style={{ alignItems: 'flex-end', gap: 2 }}>
                <Text style={[styles.free, full && { color: colors.danger }]}>
                  {full ? 'Full' : picked ? `${picked} added` : `${available} of ${row.total} free`}
                </Text>
                {sample?.slot.offer && !full ? <SlotOfferPrice offer={sample.slot.offer} bookingType="FULL" amount={amount} />
                  : amount !== null ? <Text style={type.small}>{rupees(amount)}</Text> : null}
              </View>
              {isOpen ? <ChevronUp size={18} color={colors.muted} /> : <ChevronDown size={18} color={colors.muted} />}
            </Pressable>

            {isOpen ? (
              <View style={styles.expand}>
                <Button
                  title={available > 0 ? 'Any free court' : 'No courts free'}
                  small
                  disabled={available <= 0 || amount === null}
                  onPress={() => onAddAny({ courtSetId: setId, startTimeUTC: row.start, endTimeUTC: row.end, amount: amount || 0 })}
                />
                {row.free.length ? (
                  <>
                    <Text style={[type.small, { marginTop: space.sm }]}>Or choose a court</Text>
                    <View style={styles.chips}>
                      {row.free.map(({ court, slot }) => {
                        const chosen = chosenSlotIds.has(slot.id);
                        return (
                          <Chip
                            key={slot.id}
                            label={court.name}
                            active={chosen}
                            onPress={chosen ? () => onRemoveCourt(slot.id) : available > 0 ? () => onChooseCourt(court, slot) : undefined}
                          />
                        );
                      })}
                    </View>
                  </>
                ) : null}
                {anyCount ? (
                  <Button title={`Remove ${anyCount > 1 ? 'one ' : ''}"any court"`} variant="ghost" small onPress={() => onRemoveAny(row.start)} style={{ alignSelf: 'flex-start' }} />
                ) : null}
              </View>
            ) : null}
          </View>
        );
      })}
    </View>
  );
};

const styles = createStyles(() => ({
  row: { backgroundColor: colors.surface, borderRadius: radius.md, borderWidth: 1.5, borderColor: colors.border, marginBottom: space.sm, overflow: 'hidden' },
  rowPicked: { borderColor: colors.accent },
  rowHead: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md },
  time: { fontFamily: fonts.bodySemi, fontSize: 15, color: colors.ink },
  bar: { flexDirection: 'row', height: 5, borderRadius: 3, backgroundColor: colors.border, overflow: 'hidden' },
  barFill: { backgroundColor: colors.accent },
  free: { fontFamily: fonts.condensedBlack, fontSize: 13, letterSpacing: 0.8, textTransform: 'uppercase', color: colors.accent },
  expand: { paddingHorizontal: space.md, paddingBottom: space.md, gap: space.xs },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, marginTop: space.xs },
}));
