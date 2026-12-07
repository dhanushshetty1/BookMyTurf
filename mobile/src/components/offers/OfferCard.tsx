import React from 'react';
import { Text, View } from 'react-native';
import { Pause, Pencil, Play, Square } from 'lucide-react-native';
import { Badge, Button } from '../ui';
import { colors, fonts, radius, space, type, createStyles } from '../ui/theme';
import { useTheme } from '../ui/useTheme';
import type { Offer } from '../../services/offers';
import { rupees } from '../../utils/format';
import { STATUS_LABELS, usesLabel } from '../../utils/offers';

/**
 * One offer in the owner's or admin's list: what it gives, its status, how much it was used, and
 * its actions (only those passed are shown).
 */
export const OfferCard: React.FC<{
  offer: Offer;
  /** Shown under the title (the venue and owner, in the admin list). */
  where?: string | null;
  paused: boolean;
  busy?: boolean;
  onEdit?: () => void;
  onPause?: () => void;
  onResume?: () => void;
  onEnd?: () => void;
}> = ({ offer, where, paused, busy, onEdit, onPause, onResume, onEnd }) => {
  useTheme();
  const status = STATUS_LABELS[offer.status];
  return (
    <View style={styles.card}>
      <View style={styles.top}>
        <View style={{ flex: 1 }}>
          <Text style={styles.kind}>{offer.kindLabel}{offer.fundedBy === 'PLATFORM' ? ' · TurfArena' : ''}</Text>
          <Text style={type.h3}>{offer.title}</Text>
        </View>
        <Badge label={status.label.toUpperCase()} tone={status.tone} />
      </View>
      <Text style={[type.body, { color: colors.ink, fontFamily: fonts.bodySemi }]}>{offer.summary}</Text>
      {offer.conditions.length ? <Text style={type.small}>{offer.conditions.join(' · ')}</Text> : null}
      {offer.code ? (
        <View style={styles.codeRow}>
          <Text style={styles.code}>{offer.code}</Text>
          <Text style={type.small}>{offer.showCode ? 'Shown on the venue page' : 'Private code'}</Text>
        </View>
      ) : null}
      {where ? <Text style={type.small}>{where}</Text> : null}
      {offer.status === 'BLOCKED' && !onResume ? <Text style={[type.small, { color: colors.danger }]}>TurfArena paused this offer. Contact support to turn it back on.</Text> : null}
      <Text style={[type.small, styles.foot]}>{usesLabel(offer)} · {rupees(offer.discountGiven)} given</Text>
      {offer.status !== 'ENDED' && (onEdit || onPause || onResume || onEnd) ? (
        <View style={styles.actions}>
          {onEdit ? <Button title="Edit" icon={Pencil} small variant="secondary" disabled={busy} onPress={onEdit} /> : null}
          {paused && onResume ? <Button title="Resume" icon={Play} small variant="secondary" disabled={busy} onPress={onResume} /> : null}
          {!paused && onPause ? <Button title="Pause" icon={Pause} small variant="secondary" disabled={busy} onPress={onPause} /> : null}
          {onEnd ? <Button title="End" icon={Square} small variant="danger" disabled={busy} onPress={onEnd} /> : null}
        </View>
      ) : null}
    </View>
  );
};

const styles = createStyles(() => ({
  card: { gap: 6, padding: space.md, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, marginBottom: space.sm },
  top: { flexDirection: 'row', alignItems: 'flex-start', gap: space.sm },
  kind: { fontFamily: fonts.condensedBlack, fontSize: 11, letterSpacing: 0.8, textTransform: 'uppercase', color: colors.accent },
  codeRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm, flexWrap: 'wrap' },
  code: { fontFamily: fonts.bodyBold, fontSize: 15, letterSpacing: 1.5, color: colors.ink, paddingHorizontal: 8, paddingVertical: 3, borderRadius: radius.sm, borderWidth: 1, borderStyle: 'dashed', borderColor: colors.accent },
  foot: { paddingTop: 6, marginTop: 2, borderTopWidth: 1, borderTopColor: colors.border },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, marginTop: 4 },
}));
