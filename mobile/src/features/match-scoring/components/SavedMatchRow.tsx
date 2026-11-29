import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { ChevronRight } from 'lucide-react-native';
import { Badge } from '../../../components/ui';
import { colors, fonts, radius, space, type, createStyles } from '../../../components/ui/theme';
import { useTheme } from '../../../components/ui/useTheme';
import { formatDateLabel } from '../../../utils/format';
import type { MatchSummary } from '../types';

/** Account: one saved match; opens the scoring screen (live) or the result and scorecard. */
export const SavedMatchRow: React.FC<{ match: MatchSummary; onPress: () => void }> = ({ match, onPress }) => {
  useTheme();
  const live = match.status === 'live';
  const date = formatDateLabel(match.createdAt);
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${match.title}, ${live ? 'in progress' : match.resultLine}`}
      style={({ pressed }) => [styles.row, live && { borderColor: colors.primaryLine }, pressed && { backgroundColor: colors.surfaceHigh }]}
    >
      <View style={[styles.date, live && { borderRightColor: colors.primaryLine }]}>
        <Text style={[styles.day, live && { color: colors.accent }]}>{date.slice(0, 2)}</Text>
        <Text style={styles.month}>{date.slice(3, 6)}</Text>
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={type.h3} numberOfLines={1}>{match.title}</Text>
        <Text style={type.small} numberOfLines={1}>{match.scoreLine}</Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 4 }}>
          <Badge label={live ? 'Live' : 'Result'} tone={live ? 'live' : 'success'} />
          {!live && match.resultLine ? <Text style={[type.small, { flex: 1, color: colors.inkSoft }]} numberOfLines={1}>{match.resultLine}</Text> : null}
        </View>
      </View>
      <ChevronRight size={20} color={colors.muted} />
    </Pressable>
  );
};

const styles = createStyles(() => ({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, backgroundColor: colors.surface, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, padding: space.md, marginBottom: space.sm },
  date: { width: 52, alignItems: 'center', borderRightWidth: 1, borderRightColor: colors.border, paddingRight: space.md },
  day: { fontFamily: fonts.display, fontSize: 26, color: colors.ink },
  month: { fontFamily: fonts.condensed, fontSize: 12, letterSpacing: 1.2, textTransform: 'uppercase', color: colors.muted },
}));
