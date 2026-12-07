import React, { useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import { BadgePercent, Check, ChevronDown, ChevronUp, Gift, ShieldCheck, X } from 'lucide-react-native';
import { Button } from '../ui';
import { colors, fonts, radius, space, type, createStyles } from '../ui/theme';
import { useTheme } from '../ui/useTheme';
import type { Quote } from '../../services/offers';
import { rupees } from '../../utils/format';
import { cleanCode } from '../../utils/offers';

/**
 * At checkout: the offer applied, a coupon code box, rewards in progress, the price after the
 * offer and the refund policy. Same as the website's CheckoutOffers.
 */
export const CheckoutOffers: React.FC<{
  quote: Quote | null;
  loading: boolean;
  error: string;
  /** The code the player applied ('' for none). */
  code: string;
  onApplyCode: (code: string) => void;
  onRemoveCode: () => void;
}> = ({ quote, loading, error, code, onApplyCode, onRemoveCode }) => {
  useTheme();
  const [typed, setTyped] = useState('');
  const [open, setOpen] = useState(false);
  const [policyOpen, setPolicyOpen] = useState(false);

  const apply = () => {
    const clean = cleanCode(typed);
    if (clean) { onApplyCode(clean); setTyped(''); setOpen(false); }
  };

  return (
    <View style={[styles.wrap, loading && { opacity: 0.7 }]} accessibilityState={{ busy: loading }}>
      {quote?.applied ? (
        <View style={styles.applied}>
          <Check size={18} color={colors.accent} />
          <View style={{ flex: 1 }}>
            <Text style={[type.h3, { color: colors.accent }]}>{quote.applied.title}</Text>
            <Text style={type.small}>{quote.applied.summary}</Text>
          </View>
          <Text style={styles.minus}>−{rupees(quote.applied.discount)}</Text>
        </View>
      ) : null}

      {code ? (
        <View style={styles.codeRow}>
          <View style={styles.codeChip}>
            <Text style={styles.codeText}>{code}</Text>
            <Pressable onPress={onRemoveCode} hitSlop={8} accessibilityRole="button" accessibilityLabel={`Remove code ${code}`}><X size={15} color={colors.ink} /></Pressable>
          </View>
          {quote?.code ? <Text style={[type.small, { flex: 1, color: quote.code.ok ? colors.accent : colors.danger }]} accessibilityLiveRegion="polite">{quote.code.message}</Text> : null}
        </View>
      ) : open ? (
        <View style={styles.codeForm}>
          <TextInput
            value={typed}
            onChangeText={(v) => setTyped(v.toUpperCase())}
            placeholder="Enter code"
            placeholderTextColor={colors.placeholder}
            autoCapitalize="characters"
            autoCorrect={false}
            autoFocus
            maxLength={20}
            onSubmitEditing={apply}
            returnKeyType="done"
            accessibilityLabel="Coupon code"
            style={styles.codeInput}
          />
          <Button title="Apply" small onPress={apply} disabled={!typed.trim()} />
        </View>
      ) : (
        <Pressable onPress={() => setOpen(true)} accessibilityRole="button" hitSlop={6} style={styles.linkRow}>
          <BadgePercent size={16} color={colors.accent} />
          <Text style={styles.link}>Have a coupon code?</Text>
        </Pressable>
      )}

      {quote?.rewards.map((reward) => (
        <View key={reward.title} style={styles.linkRow}>
          <Gift size={15} color={colors.warning} />
          <Text style={[type.small, { flex: 1 }]}><Text style={{ fontFamily: fonts.bodySemi }}>{reward.title}:</Text> {reward.progress}</Text>
        </View>
      ))}

      {quote && quote.discount > 0 ? (
        <View style={styles.totals}>
          <View style={styles.totalRow}><Text style={type.small}>Price</Text><Text style={type.body}>{rupees(quote.subtotal)}</Text></View>
          <View style={styles.totalRow}><Text style={type.small}>Offer</Text><Text style={[type.body, { color: colors.accent }]}>−{rupees(quote.discount)}</Text></View>
          <View style={[styles.totalRow, styles.grand]}><Text style={type.h3}>You pay</Text><Text style={styles.grandValue}>{rupees(quote.total)}</Text></View>
        </View>
      ) : null}
      {error ? <Text style={[type.small, { color: colors.danger }]}>{error}</Text> : null}

      {quote?.refundPolicy.length ? (
        <View>
          <Pressable onPress={() => setPolicyOpen((o) => !o)} accessibilityRole="button" accessibilityState={{ expanded: policyOpen }} hitSlop={6} style={styles.linkRow}>
            <ShieldCheck size={15} color={colors.muted} />
            <Text style={[type.small, { flex: 1, fontFamily: fonts.bodySemi }]}>Cancellation and refunds</Text>
            {policyOpen ? <ChevronUp size={16} color={colors.muted} /> : <ChevronDown size={16} color={colors.muted} />}
          </Pressable>
          {policyOpen ? quote.refundPolicy.map((line) => <Text key={line} style={[type.small, { marginLeft: 23, marginTop: 2 }]}>• {line}</Text>) : null}
        </View>
      ) : null}
    </View>
  );
};

/** In the cart before signing in: offers and coupon codes need an account. Same words as the website. */
export const OffersSignInNote: React.FC = () => {
  useTheme();
  return (
    <View style={[styles.wrap, styles.noteRow]}>
      <BadgePercent size={15} color={colors.muted} />
      <Text style={[type.small, { flex: 1 }]}>Log in to see your offers and use a coupon code.</Text>
    </View>
  );
};

const styles = createStyles(() => ({
  noteRow: { flexDirection: 'row', alignItems: 'center' },
  wrap: { gap: space.sm, marginTop: space.sm, paddingTop: space.md, borderTopWidth: 1, borderTopColor: colors.border },
  applied: { flexDirection: 'row', alignItems: 'center', gap: space.sm, padding: space.md, borderRadius: radius.md, backgroundColor: colors.mint },
  minus: { fontFamily: fonts.display, fontSize: 17, color: colors.accent },
  codeRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm, flexWrap: 'wrap' },
  codeChip: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingVertical: 6, paddingHorizontal: 10, borderRadius: radius.sm, borderWidth: 1, borderStyle: 'dashed', borderColor: colors.accent },
  codeText: { fontFamily: fonts.bodyBold, fontSize: 15, letterSpacing: 1.5, color: colors.ink },
  codeForm: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  codeInput: { flex: 1, height: 44, paddingHorizontal: space.md, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, color: colors.ink, fontFamily: fonts.bodyBold, fontSize: 15, letterSpacing: 1.5 },
  linkRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  link: { fontFamily: fonts.bodySemi, fontSize: 15, color: colors.accent },
  totals: { gap: 4 },
  totalRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  grand: { paddingTop: 6, marginTop: 2, borderTopWidth: 1, borderTopColor: colors.border },
  grandValue: { fontFamily: fonts.display, fontSize: 20, color: colors.ink },
}));
