import React, { useCallback, useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { Plus } from 'lucide-react-native';
import { Alert, AppSwitch, Button, Card, ConfirmDialog, Input, Loader } from '../ui';
import { colors, space, type, createStyles } from '../ui/theme';
import { useTheme } from '../ui/useTheme';
import { adminService } from '../../services';
import { apiErrorMessage } from '../../services/api';
import { offerService, type Offer, type OwnerOfferRule } from '../../services/offers';
import { inputOf } from '../../utils/offers';
import { OfferCard } from '../offers/OfferCard';
import { OfferFormSheet } from '../offers/OfferFormSheet';
import { ListControls, Pager, useAction, useAdmin, useAdminList } from './shared';

const FILTERS = [
  { value: '', label: 'All' },
  { value: 'PLATFORM', label: 'Platform offers' },
  { value: 'OWNER', label: 'Venue offers' },
  { value: 'PAUSED', label: 'Paused' },
  { value: 'ENDED', label: 'Ended' },
];

type Change = { offer: Offer; action: 'pause' | 'resume' | 'end' };

const changeMessage = ({ offer, action }: Change) => {
  const venue = offer.fundedBy === 'OWNER';
  if (action === 'end') return 'It stops for new bookings at once and cannot be restarted. Bookings that already used it keep their discount.';
  if (action === 'pause') return venue
    ? `It stops for new bookings at once, and ${offer.owner?.name || 'the owner'} cannot turn it back on until you resume it.`
    : 'It stops for new bookings until you resume it.';
  return venue ? 'It runs again if the owner has it switched on.' : 'It applies to new bookings again straight away.';
};

/** Every offer, platform offers to create and edit, and what venues may offer. Same as the website's Offers section. */
export function AdminOffers() {
  useTheme();
  const { isSuper, notify } = useAdmin();
  const list = useAdminList<Offer>(offerService.adminOffers);
  const [editing, setEditing] = useState<Offer | 'new' | null>(null);
  const [venues, setVenues] = useState<{ id: string; name: string }[]>([]);
  const [change, setChange] = useState<Change | null>(null);
  const { busy, error, setError, run } = useAction();

  const openEditor = async (target: Offer | 'new') => {
    // Venues to choose from (the 100 newest; platform offers usually cover every venue).
    if (!venues.length) {
      try { setVenues((await adminService.turfs({ pageSize: '100' })).items.map((v: { id: string; name: string }) => ({ id: v.id, name: v.name }))); } catch { /* "Every venue" still works */ }
    }
    setEditing(target);
  };
  const editingVenues = editing && editing !== 'new' && editing.venue && !venues.some((v) => v.id === editing.venue!.id) ? [...venues, editing.venue] : venues;

  return (
    <View>
      {isSuper ? <Button title="New platform offer" icon={Plus} onPress={() => void openEditor('new')} style={{ marginBottom: space.md }} /> : null}
      <ListControls list={list} placeholder="Offer, code, venue or owner" filters={FILTERS} />
      {list.loading && !list.data.items.length ? <Loader /> : null}
      {!list.loading && !list.data.items.length ? <Text style={[type.small, { textAlign: 'center', padding: space.lg }]}>No offers match.</Text> : null}
      {list.data.items.map((offer) => {
        const paused = offer.fundedBy === 'OWNER' ? offer.blockedByAdmin : !offer.isActive;
        const where = offer.venue ? `${offer.venue.name}${offer.owner ? ` · ${offer.owner.name}` : ''}` : 'Every venue';
        return (
          <OfferCard
            key={offer.id}
            offer={offer}
            where={where}
            paused={paused}
            onEdit={isSuper && offer.fundedBy === 'PLATFORM' ? () => void openEditor(offer) : undefined}
            onPause={isSuper ? () => { setError(''); setChange({ offer, action: 'pause' }); } : undefined}
            onResume={isSuper ? () => { setError(''); setChange({ offer, action: 'resume' }); } : undefined}
            onEnd={isSuper ? () => { setError(''); setChange({ offer, action: 'end' }); } : undefined}
          />
        );
      })}
      <Pager list={list} />

      <OwnerRules />

      {editing ? (
        <OfferFormSheet
          mode="admin"
          initial={editing === 'new' ? null : inputOf(editing)}
          venues={editingVenues}
          onClose={() => setEditing(null)}
          onSubmit={async (input) => {
            const saved = editing === 'new' ? await offerService.createPlatformOffer(input) : await offerService.updatePlatformOffer(editing.id, input);
            setEditing(null);
            notify(`Offer "${saved.title}" saved.`);
            list.reload();
          }}
        />
      ) : null}
      <ConfirmDialog
        visible={Boolean(change)}
        title={change ? `${{ pause: 'Pause', resume: 'Resume', end: 'End' }[change.action]} "${change.offer.title}"?` : ''}
        message={change ? changeMessage(change) : ''}
        confirmLabel={change ? { pause: 'Pause offer', resume: 'Resume offer', end: 'End offer' }[change.action] : 'Confirm'}
        destructive={change?.action !== 'resume'}
        busy={busy}
        error={error}
        onCancel={() => setChange(null)}
        onConfirm={async () => {
          if (!change) return;
          const done = await run(() => offerService.setOfferStatusByAdmin(change.offer.id, change.action), 'Offer updated.', 'Could not change this offer.');
          if (done) setChange(null);
        }}
      />
    </View>
  );
}

/** What venue owners may offer: which kinds, and the largest discount. Changes apply to running offers too. */
function OwnerRules() {
  useTheme();
  const { isSuper, reloadKey } = useAdmin();
  const [rules, setRules] = useState<OwnerOfferRule[] | null>(null);
  const [draft, setDraft] = useState<{ kind: string; enabled: boolean; maxPercent: string; maxAmount: string }[]>([]);
  const [loadError, setLoadError] = useState('');
  const { busy, error, run } = useAction();

  const show = (list: OwnerOfferRule[]) => { setRules(list); setDraft(list.map((r) => ({ kind: r.kind, enabled: r.enabled, maxPercent: String(r.maxPercent), maxAmount: String(r.maxAmount) }))); };
  const load = useCallback(async () => {
    try { show(await offerService.offerRules()); setLoadError(''); }
    catch (err) { setLoadError(apiErrorMessage(err, 'Could not load the venue offer options.')); }
  }, []);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- load only sets state after its request resolves
    void load();
  }, [load, reloadKey]);

  if (!rules) return loadError ? <Alert message={loadError} style={{ marginTop: space.lg }} /> : null;

  const parsed: OwnerOfferRule[] = rules.map((r, i) => ({ ...r, enabled: draft[i].enabled, maxPercent: Number(draft[i].maxPercent), maxAmount: Number(draft[i].maxAmount) }));
  const invalid = parsed.some((r) => !(r.maxPercent >= 1 && r.maxPercent <= 100) || !(r.maxAmount >= 1 && r.maxAmount <= 100_000));
  const changed = JSON.stringify(parsed) !== JSON.stringify(rules);
  const set = (i: number, patch: Partial<(typeof draft)[number]>) => setDraft((rows) => rows.map((r, j) => (j === i ? { ...r, ...patch } : r)));

  return (
    <Card style={{ marginTop: space.xl }}>
      <Text style={type.h3}>What venues can offer</Text>
      <Text style={[type.small, { marginTop: 4, marginBottom: space.md }]}>Owners create offers from these kinds, within these limits, and pay for them. Turning a kind off or lowering a limit applies to their running offers at once.</Text>
      {rules.map((r, i) => (
        <View key={r.kind} style={styles.rule}>
          <View style={styles.ruleTop}>
            <View style={{ flex: 1 }}>
              <Text style={type.h3}>{r.label}</Text>
              <Text style={type.small}>{r.help}</Text>
            </View>
            <AppSwitch value={draft[i].enabled} onValueChange={(v) => set(i, { enabled: v })} disabled={!isSuper || busy} accessibilityLabel={`Allow ${r.label} offers`} />
          </View>
          {draft[i].enabled ? (
            <View style={{ flexDirection: 'row', gap: space.sm }}>
              <Input label="Largest %" value={draft[i].maxPercent} onChangeText={(v) => set(i, { maxPercent: v.replace(/[^0-9.]/g, '') })} keyboardType="decimal-pad" editable={isSuper && !busy} containerStyle={{ flex: 1, marginBottom: 0 }} />
              <Input label="Most off (Rs)" value={draft[i].maxAmount} onChangeText={(v) => set(i, { maxAmount: v.replace(/[^0-9]/g, '') })} keyboardType="number-pad" editable={isSuper && !busy} containerStyle={{ flex: 1, marginBottom: 0 }} />
            </View>
          ) : null}
        </View>
      ))}
      <Alert message={error || (invalid ? 'Percent must be 1 to 100 and the amount Rs 1 to Rs 1,00,000.' : '')} style={{ marginTop: space.sm }} />
      {isSuper ? (
        <View style={{ gap: space.sm, marginTop: space.md }}>
          <Button title="Save options" disabled={!changed || invalid} loading={busy} onPress={async () => {
            const saved = await run(() => offerService.saveOfferRules(parsed), 'Venue offer options saved.', 'Could not save the venue offer options.');
            if (saved) show(saved);
          }} />
          {changed ? <Button title="Undo changes" variant="secondary" disabled={busy} onPress={() => show(rules)} /> : null}
        </View>
      ) : <Text style={[type.small, { marginTop: space.sm }]}>Only the super admin can change these.</Text>}
    </Card>
  );
}

const styles = createStyles(() => ({
  rule: { gap: space.sm, paddingVertical: space.md, borderTopWidth: 1, borderTopColor: colors.border },
  ruleTop: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
}));
