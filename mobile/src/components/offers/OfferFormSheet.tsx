import React, { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Save } from 'lucide-react-native';
import { Alert, Button, Chip, DateField, Input, Segmented, Select, Sheet, ToggleRow } from '../ui';
import { colors, fonts, radius, space, type, createStyles } from '../ui/theme';
import { useTheme } from '../ui/useTheme';
import { apiErrorMessage } from '../../services/api';
import type { OfferInput, OfferKind, OwnerOfferRule, Sport } from '../../services/offers';
import { rupees } from '../../utils/format';
import {
  blankOffer, cleanCode, clockLabel, DAYS, DEFAULT_DISCOUNT, HALF_HOURS, istDateKey, istDayToIso, KIND_LABELS, KINDS, SPORTS,
} from '../../utils/offers';

type Venue = { id: string; name: string };

/** Numbers are edited as text, so a field can be empty while typing. */
type Draft = Omit<OfferInput, 'discountValue' | 'maxDiscount' | 'minAmount' | 'everyN' | 'firstN' | 'minHours' | 'totalLimit' | 'perPlayerLimit' | 'code'> & {
  discountValue: string; maxDiscount: string; minAmount: string; everyN: string; firstN: string; minHours: string;
  totalLimit: string; perPlayerLimit: string; code: string;
};

const text = (value: number | null) => (value === null || value === undefined ? '' : String(value));
const toDraft = (input: OfferInput): Draft => ({
  ...input, code: input.code || '', discountValue: text(input.discountValue), maxDiscount: text(input.maxDiscount), minAmount: text(input.minAmount),
  everyN: text(input.everyN), firstN: text(input.firstN), minHours: text(input.minHours), totalLimit: text(input.totalLimit), perPlayerLimit: text(input.perPlayerLimit),
});
const num = (value: string) => (value.trim() === '' ? null : Number(value));
const decimal = (value: string) => value.replace(/[^0-9.]/g, '');
const whole = (value: string) => value.replace(/[^0-9]/g, '');

/**
 * Create or edit an offer (same form as the website's OfferEditor). Owners pick from the kinds the
 * super admin allows, within its limits, for one of their venues; the super admin makes platform
 * offers for every venue or one. Mount while open.
 */
export const OfferFormSheet: React.FC<{
  initial: OfferInput | null;
  mode: 'owner' | 'admin';
  venues: Venue[];
  /** Owners only: what they may offer. */
  rules?: OwnerOfferRule[];
  onSubmit: (input: OfferInput) => Promise<unknown>;
  onClose: () => void;
}> = ({ initial, mode, venues, rules, onSubmit, onClose }) => {
  useTheme();
  const editing = Boolean(initial);
  const allowedKinds = mode === 'owner' ? KINDS.filter((k) => rules?.find((r) => r.kind === k)?.enabled) : KINDS;
  const [draft, setDraft] = useState<Draft>(() => toDraft(initial || blankOffer(allowedKinds[0] || 'COUPON', mode === 'owner' ? venues[0]?.id || null : null)));
  const [moreOpen, setMoreOpen] = useState(() => Boolean(initial && (initial.minAmount || initial.sports.length || initial.startsAt || initial.endsAt || initial.totalLimit)));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const rule = rules?.find((r) => r.kind === draft.kind);
  const set = <K extends keyof Draft>(key: K, value: Draft[K]) => setDraft((d) => ({ ...d, [key]: value }));
  /** Switching Rs ↔ %: an untouched starting value moves to the other kind's (Rs 101 ↔ 10%). */
  const pickDiscountType = (discountType: Draft['discountType']) => setDraft((d) => ({
    ...d,
    discountType,
    discountValue: d.discountValue === String(DEFAULT_DISCOUNT[d.discountType]) ? String(DEFAULT_DISCOUNT[discountType]) : d.discountValue,
  }));
  const pickKind = (kind: OfferKind) => {
    // Kind-specific fields start fresh; the name, venue and discount carry over.
    const fresh = toDraft(blankOffer(kind, draft.turfId));
    setDraft({ ...fresh, title: draft.title, discountType: draft.discountType, discountValue: draft.discountValue, maxDiscount: draft.maxDiscount });
  };
  const toggle = <T,>(list: T[], value: T) => (list.includes(value) ? list.filter((v) => v !== value) : [...list, value]);

  const submit = async () => {
    if (draft.title.trim().length < 3) { setError('Give the offer a name of at least 3 characters.'); return; }
    if (mode === 'owner' && !draft.turfId) { setError('Choose the venue for this offer.'); return; }
    const value = num(draft.discountValue);
    if (!value || value <= 0) { setError('Enter the discount.'); return; }
    setSaving(true);
    setError('');
    try {
      await onSubmit({
        ...draft,
        title: draft.title.trim(),
        code: draft.kind === 'COUPON' ? cleanCode(draft.code) || null : null,
        discountValue: value,
        maxDiscount: draft.discountType === 'PERCENT' ? num(draft.maxDiscount) : null,
        minAmount: num(draft.minAmount),
        everyN: num(draft.everyN),
        firstN: num(draft.firstN),
        minHours: num(draft.minHours),
        totalLimit: num(draft.totalLimit),
        perPlayerLimit: draft.kind === 'NEW_PLAYER' ? null : num(draft.perPlayerLimit),
      });
    } catch (err) {
      setError(apiErrorMessage(err, 'Could not save this offer. Please try again.'));
      setSaving(false);
    }
  };

  const venueName = venues.find((v) => v.id === draft.turfId)?.name;
  return (
    <Sheet
      visible
      full
      onClose={onClose}
      dismissable={!saving}
      title={editing ? 'Edit offer' : mode === 'admin' ? 'New platform offer' : 'New offer'}
      subtitle={mode === 'admin' ? 'Paid by TurfArena: venues are paid their full price.' : 'You give this discount from your booking amount.'}
      footer={<Button title={editing ? 'Save changes' : 'Create offer'} icon={Save} loading={saving} onPress={submit} style={{ marginTop: space.sm }} />}
    >
      <Alert message={error} style={{ marginBottom: space.md }} />

      <Text style={styles.label}>Kind of offer</Text>
      {editing ? <Text style={[type.body, { marginBottom: space.md }]}>{KIND_LABELS[draft.kind].label}</Text> : (
        <View style={styles.kinds} accessibilityRole="radiogroup">
          {allowedKinds.map((kind) => {
            const on = draft.kind === kind;
            return (
              <Pressable key={kind} onPress={() => pickKind(kind)} accessibilityRole="radio" accessibilityState={{ checked: on }} style={[styles.kind, on && styles.kindOn]}>
                <Text style={[type.h3, on && { color: colors.accent }]}>{KIND_LABELS[kind].label}</Text>
                <Text style={type.small}>{KIND_LABELS[kind].help}</Text>
              </Pressable>
            );
          })}
        </View>
      )}

      <Input label="Name players see" value={draft.title} onChangeText={(v) => set('title', v)} maxLength={60} placeholder={draft.kind === 'NEW_PLAYER' ? 'Welcome offer' : draft.kind === 'LOYALTY' ? 'Regulars reward' : 'Weekend deal'} />

      {mode === 'admin' || venues.length > 1 ? (
        editing ? (
          <View style={{ marginBottom: space.md }}>
            <Text style={styles.label}>Where</Text>
            <Text style={type.body}>{venueName || (draft.turfId ? 'One venue' : 'Every venue')}</Text>
          </View>
        ) : (
          <Select
            label="Where"
            value={draft.turfId || ''}
            options={[...(mode === 'admin' ? [{ value: '', label: 'Every venue' }] : []), ...venues.map((v) => ({ value: v.id, label: v.name }))]}
            onChange={(v) => set('turfId', v || null)}
          />
        )
      ) : null}

      <Text style={styles.label}>Discount</Text>
      <Segmented value={draft.discountType} onChange={pickDiscountType} options={[{ value: 'FLAT', label: 'Rs off' }, { value: 'PERCENT', label: '% off' }]} style={{ marginBottom: space.sm }} />
      <View style={{ flexDirection: 'row', gap: space.sm }}>
        <Input
          label={draft.discountType === 'PERCENT' ? 'Percent off' : 'Rs off'}
          value={draft.discountValue}
          onChangeText={(v) => set('discountValue', decimal(v))}
          keyboardType="decimal-pad"
          containerStyle={{ flex: 1 }}
        />
        {draft.discountType === 'PERCENT' ? (
          <Input label="Most saved (Rs)" value={draft.maxDiscount} onChangeText={(v) => set('maxDiscount', whole(v))} keyboardType="number-pad" placeholder="No limit" containerStyle={{ flex: 1 }} />
        ) : null}
      </View>
      {rule ? <Text style={[type.small, { marginTop: -space.sm, marginBottom: space.md }]}>Up to {rule.maxPercent}% or {rupees(rule.maxAmount)} off a booking.</Text> : null}

      {draft.kind === 'COUPON' ? (
        <>
          <Input label="Code" value={draft.code} onChangeText={(v) => set('code', v.toUpperCase())} autoCapitalize="characters" autoCorrect={false} maxLength={20} placeholder="WEEKEND20" hint="4 to 15 letters or numbers. Players can type it in any case." />
          <ToggleRow label="Show on the venue page" description="Off: share the code only with people you choose." value={draft.showCode} onChange={(v) => set('showCode', v)} />
        </>
      ) : null}
      {draft.kind === 'LOYALTY' ? (
        <Input label="Reward after every (bookings)" value={draft.everyN} onChangeText={(v) => set('everyN', whole(v))} keyboardType="number-pad" hint="Only played bookings count. The reward repeats: after 10, 20, 30…" />
      ) : null}
      {draft.kind === 'NEW_PLAYER' ? (
        <Input label="For the player's first (bookings)" value={draft.firstN} onChangeText={(v) => set('firstN', whole(v))} keyboardType="number-pad" hint={mode === 'admin' && !draft.turfId ? 'Counts their bookings anywhere on TurfArena.' : 'Counts their bookings at this venue.'} />
      ) : null}
      {draft.kind === 'HAPPY_HOURS' ? (
        <>
          <Text style={styles.label}>Days</Text>
          <View style={styles.chips}>
            {DAYS.map((day, i) => <Chip key={day} label={day} active={draft.daysOfWeek.includes(i)} onPress={() => set('daysOfWeek', toggle(draft.daysOfWeek, i).sort())} />)}
          </View>
          <View style={{ flexDirection: 'row', gap: space.sm }}>
            <View style={{ flex: 1 }}>
              <Select label="From" value={draft.startMinute ?? 360} options={HALF_HOURS.slice(0, -1).map((m) => ({ value: m, label: clockLabel(m) }))} onChange={(v) => set('startMinute', v)} />
            </View>
            <View style={{ flex: 1 }}>
              <Select label="To" value={draft.endMinute ?? 600} options={HALF_HOURS.slice(1).map((m) => ({ value: m, label: clockLabel(m) }))} onChange={(v) => set('endMinute', v)} />
            </View>
          </View>
          <Text style={[type.small, { marginTop: -space.sm, marginBottom: space.md }]}>Slots starting in this window get the discount (India time).</Text>
        </>
      ) : null}
      {draft.kind === 'LONG_BOOKING' ? (
        <Input label="Bookings of at least (hours)" value={draft.minHours} onChangeText={(v) => set('minHours', decimal(v))} keyboardType="decimal-pad" />
      ) : null}

      <Pressable onPress={() => setMoreOpen((o) => !o)} accessibilityRole="button" accessibilityState={{ expanded: moreOpen }} hitSlop={6} style={{ marginBottom: space.md }}>
        <Text style={styles.link}>{moreOpen ? 'Hide' : 'Show'} more rules (minimum amount, sports, dates, limits)</Text>
      </Pressable>
      {moreOpen ? (
        <View style={styles.more}>
          <Input label="Minimum booking amount (Rs)" value={draft.minAmount} onChangeText={(v) => set('minAmount', whole(v))} keyboardType="number-pad" placeholder="Any amount" />
          <Text style={styles.label}>Sports</Text>
          <View style={styles.chips}>
            {SPORTS.map((s) => <Chip key={s.value} label={s.label} active={draft.sports.includes(s.value)} onPress={() => set('sports', toggle<Sport>(draft.sports, s.value))} />)}
          </View>
          <Text style={[type.small, { marginTop: -space.sm, marginBottom: space.md }]}>None picked means every sport.</Text>
          <View style={{ flexDirection: 'row', gap: space.sm }}>
            <DateField label="From" value={istDateKey(draft.startsAt)} onChange={(d) => set('startsAt', istDayToIso(d))} placeholder="Now" style={{ flex: 1 }} />
            <DateField label="Until" value={istDateKey(draft.endsAt)} onChange={(d) => set('endsAt', istDayToIso(d, true))} placeholder="No end" style={{ flex: 1 }} />
          </View>
          {draft.startsAt || draft.endsAt ? <Button title="Clear dates" small variant="ghost" onPress={() => setDraft((d) => ({ ...d, startsAt: null, endsAt: null }))} style={{ alignSelf: 'flex-start', marginTop: -space.sm, marginBottom: space.sm }} /> : null}
          <View style={{ flexDirection: 'row', gap: space.sm }}>
            <Input label="Total uses" value={draft.totalLimit} onChangeText={(v) => set('totalLimit', whole(v))} keyboardType="number-pad" placeholder="No limit" containerStyle={{ flex: 1 }} />
            {draft.kind !== 'NEW_PLAYER' ? (
              <Input label="Uses per player" value={draft.perPlayerLimit} onChangeText={(v) => set('perPlayerLimit', whole(v))} keyboardType="number-pad" placeholder="No limit" containerStyle={{ flex: 1 }} />
            ) : null}
          </View>
        </View>
      ) : null}

      {!editing ? <ToggleRow label="Start now" description="Off: save it paused and start it later." value={draft.isActive} onChange={(v) => set('isActive', v)} /> : null}
    </Sheet>
  );
};

const styles = createStyles(() => ({
  label: { ...type.label, marginBottom: space.sm },
  kinds: { gap: space.sm, marginBottom: space.md },
  kind: { padding: space.md, borderRadius: radius.md, borderWidth: 1.5, borderColor: colors.border, backgroundColor: colors.surface, gap: 2 },
  kindOn: { borderColor: colors.accent, backgroundColor: colors.mint },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, marginBottom: space.md },
  more: { padding: space.md, borderRadius: radius.lg, backgroundColor: colors.surfaceHigh, marginBottom: space.md },
  link: { fontFamily: fonts.bodySemi, fontSize: 15, color: colors.accent },
}));
