import React from 'react';
import { View } from 'react-native';
import { Sheet } from '../ui';
import { colors, radius, createStyles } from '../ui/theme';
import { useTheme } from '../ui/useTheme';
import type { VenueCourtRow } from '../../utils/venueList';
import { CourtRow } from './CourtRow';

/** The booking screen's court switcher: the venue's courts (a set is one row), the current one ticked. */
export const CourtPickerSheet: React.FC<{
  visible: boolean;
  venueName: string;
  rows: VenueCourtRow[];
  isSelected: (row: VenueCourtRow) => boolean;
  onPick: (row: VenueCourtRow) => void;
  onClose: () => void;
}> = ({ visible, venueName, rows, isSelected, onPick, onClose }) => {
  useTheme();
  return (
    <Sheet visible={visible} onClose={onClose} title="Choose a court" subtitle={venueName}>
      <View style={styles.list}>
        {rows.map((row, i) => <CourtRow key={row.id} row={row} first={i === 0} selected={isSelected(row)} onPress={() => onPick(row)} />)}
      </View>
    </Sheet>
  );
};

const styles = createStyles(() => ({
  list: { backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, overflow: 'hidden' },
}));
