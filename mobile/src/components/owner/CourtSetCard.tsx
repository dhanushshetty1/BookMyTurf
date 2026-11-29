import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { AlertTriangle, Calendar, Edit2, Plus } from 'lucide-react-native';
import { AppSwitch, Button } from '../ui';
import { SportIcon, type SportName } from '../ui/SportIcon';
import { colors, fonts, radius, space, type, createStyles } from '../ui/theme';
import { useTheme } from '../ui/useTheme';
import { rupees, sportLabel } from '../../utils/format';
import { slotsStatus } from '../../utils/ownerCourts';
import { courtSetDetails, type CourtSet } from '../../utils/courtSets';

/**
 * Owner console: a court set as one card. Each court is a row with a switch to pause it
 * (maintenance) or reopen it. Slots, holidays and pricing are managed for the whole set.
 */
export const CourtSetCard: React.FC<{
  set: CourtSet;
  courts: any[];
  now: number;
  busyCourtId: string | null;
  addingCourt: boolean;
  onToggleCourt: (court: any) => void;
  onManageSlots: () => void;
  onEdit: () => void;
  onAddCourt: () => void;
}> = ({ set, courts, now, busyCourtId, addingCourt, onToggleCourt, onManageSlots, onEdit, onAddCourt }) => {
  useTheme();
  const active = courts.filter((c) => c.status === 'ACTIVE');
  const withoutSlots = courts.filter((c) => !(c.slots || []).some((s: any) => Date.parse(s.startTimeUTC) > now)).length;

  const schedule = slotsStatus(courts, now);
  const warn = Boolean(withoutSlots) || schedule.warn;

  return (
    <View style={styles.card}>
      <View style={styles.top}>
        <View style={styles.icon}><SportIcon name={set.type as SportName} color={colors.accent} size={22} /></View>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={styles.sport}>{sportLabel(set.type)} · {courts.length} court{courts.length === 1 ? '' : 's'}</Text>
          <Text style={type.h3} numberOfLines={1}>{set.name}</Text>
          <Text style={type.small} numberOfLines={2}>
            {courtSetDetails(set)} · {rupees(set.pricePerHour)}/hr · Weekend {rupees(set.weekendPricePerHour || set.pricePerHour)}
          </Text>
        </View>
        <Pressable onPress={onEdit} hitSlop={8} style={styles.edit} accessibilityRole="button" accessibilityLabel={`Edit ${set.name}`}>
          <Edit2 size={16} color={colors.ink} />
        </Pressable>
      </View>

      <View style={styles.listHead}>
        <Text style={type.label}>Courts</Text>
        <Text style={type.label}>{active.length} of {courts.length} open</Text>
      </View>
      <View style={styles.list}>
        {courts.map((court, index) => {
          const isActive = court.status === 'ACTIVE';
          return (
            <View key={court.id} style={[styles.row, index > 0 && styles.rowDivider, !isActive && styles.rowPaused]}>
              <Text style={[type.h3, { flex: 1, fontSize: 15 }, !isActive && { color: colors.muted }]} numberOfLines={1}>{court.name}</Text>
              <Text style={[styles.state, { color: isActive ? colors.accent : colors.muted }]}>{isActive ? 'Open' : 'Paused'}</Text>
              <AppSwitch
                value={isActive}
                onValueChange={() => onToggleCourt(court)}
                disabled={Boolean(busyCourtId)}
                accessibilityLabel={`${isActive ? 'Pause' : 'Reopen'} ${court.name}`}
              />
            </View>
          );
        })}
      </View>
      <Pressable onPress={addingCourt ? undefined : onAddCourt} style={styles.add} accessibilityRole="button" accessibilityLabel="Add a court">
        <Plus size={16} color={colors.accent} />
        <Text style={[type.label, { color: colors.accent }]}>{addingCourt ? 'Adding…' : 'Add a court'}</Text>
      </Pressable>

      <View style={styles.inline}>
        {warn ? <AlertTriangle size={14} color={colors.warning} /> : <Calendar size={14} color={colors.muted} />}
        <Text style={[type.small, { flex: 1 }, warn ? { color: colors.warning } : null]}>
          {withoutSlots === courts.length
            ? 'No upcoming slots yet: players can’t book these courts'
            : withoutSlots
              ? `${withoutSlots} court${withoutSlots === 1 ? ' has' : 's have'} no upcoming slots`
              : schedule.text}
        </Text>
      </View>

      <Button title="Manage slots" icon={Calendar} small variant={warn ? 'primary' : 'dark'} onPress={onManageSlots} style={{ marginTop: space.md }} accessibilityLabel={`Manage slots for ${set.name}`} />
    </View>
  );
};

const styles = createStyles(() => ({
  card: { backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, padding: space.md, marginBottom: space.md },
  top: { flexDirection: 'row', alignItems: 'flex-start', gap: space.md },
  icon: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.mint, alignItems: 'center', justifyContent: 'center' },
  sport: { fontFamily: fonts.condensedBlack, fontSize: 12, letterSpacing: 1.2, textTransform: 'uppercase', color: colors.accent },
  edit: { width: 36, height: 36, borderRadius: 18, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' },
  listHead: { flexDirection: 'row', justifyContent: 'space-between', marginTop: space.lg, marginBottom: space.sm },
  list: { borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.md, paddingVertical: space.sm, minHeight: 52 },
  rowDivider: { borderTopWidth: 1, borderTopColor: colors.border },
  rowPaused: { backgroundColor: colors.surfaceHigh },
  state: { fontFamily: fonts.condensed, fontSize: 12, letterSpacing: 0.8, textTransform: 'uppercase' },
  add: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', paddingVertical: space.sm, marginBottom: space.xs },
  inline: { flexDirection: 'row', alignItems: 'center', gap: 6 },
}));
