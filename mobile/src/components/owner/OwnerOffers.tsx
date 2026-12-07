import React, { useCallback, useEffect, useState } from 'react';
import { RefreshControl, ScrollView, Text, View } from 'react-native';
import { Plus, TicketPercent } from 'lucide-react-native';
import { Alert, Button, Card, Chip, ConfirmDialog, EmptyState, Loader } from '../ui';
import { colors, radius, space, type, createStyles } from '../ui/theme';
import { useTheme } from '../ui/useTheme';
import { apiErrorMessage } from '../../services/api';
import { offerService, type Offer, type OwnerOfferRule } from '../../services/offers';
import { rupees } from '../../utils/format';
import { inputOf } from '../../utils/offers';
import { OfferCard } from '../offers/OfferCard';
import { OfferFormSheet } from '../offers/OfferFormSheet';
import { OfferLiveMoment } from './OwnerMoments';

type Data = { offers: Offer[]; venues: { id: string; name: string }[]; rules: OwnerOfferRule[] };

/** The owner's offers: coupon codes, loyalty rewards and more, within what TurfArena allows. Same as the website. */
export function OwnerOffers() {
  useTheme();
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState('');
  const [actionError, setActionError] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [showEnded, setShowEnded] = useState(false);
  const [editing, setEditing] = useState<Offer | 'new' | null>(null);
  const [ending, setEnding] = useState<Offer | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  // "Live now" after a new offer is saved.
  const [created, setCreated] = useState<Offer | null>(null);

  const load = useCallback(async () => {
    try { setData(await offerService.ownerOffers()); setError(''); }
    catch (err) { setError(apiErrorMessage(err, 'Could not load your offers. Check your connection and try again.')); }
    finally { setRefreshing(false); }
  }, []);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- load only sets state after its request resolves
    void load();
  }, [load]);

  const change = async (offer: Offer, action: 'pause' | 'resume' | 'end') => {
    setBusyId(offer.id);
    setActionError('');
    try { await offerService.setOwnerOfferStatus(offer.id, action); await load(); }
    catch (err) { setActionError(apiErrorMessage(err, 'Could not change this offer. Please try again.')); }
    finally { setBusyId(null); }
  };

  const allowed = data?.rules.filter((r) => r.enabled) || [];
  const running = data?.offers.filter((o) => o.status !== 'ENDED') || [];
  const ended = data?.offers.filter((o) => o.status === 'ENDED') || [];
  const list = showEnded ? ended : running;
  const canCreate = Boolean(data?.venues.length) && allowed.length > 0;

  return (
    <ScrollView
      contentContainerStyle={{ padding: space.lg, paddingBottom: 40 }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); void load(); }} tintColor={colors.accent} />}
    >
      <View style={styles.head}>
        <View style={{ flex: 1 }}>
          <Text style={type.h1}>Offers</Text>
          <Text style={type.small}>Coupon codes, loyalty rewards and discounts for your players.</Text>
        </View>
        {canCreate ? <Button title="New" icon={Plus} small onPress={() => setEditing('new')} /> : null}
      </View>

      {!data ? (error ? (
        <Card><Alert message={error} style={{ marginBottom: space.md }} /><Button title="Try again" variant="secondary" onPress={() => void load()} /></Card>
      ) : <Loader message="Loading offers..." />) : data.venues.length === 0 ? (
        <Card><EmptyState icon={TicketPercent} title="No turf yet" message="Register your turf first, then add offers for it." /></Card>
      ) : (
        <>
          <View style={styles.allowed}>
            <Text style={type.body}>
              {allowed.length
                ? `You can offer: ${allowed.map((r) => `${r.label} (up to ${r.maxPercent}% or ${rupees(r.maxAmount)})`).join(' · ')}`
                : 'Offers are switched off for venues right now.'}
            </Text>
            <Text style={type.small}>A booking gets one offer: the one that saves the player most. Discounts come out of your booking amount.</Text>
          </View>
          <Alert message={actionError} style={{ marginBottom: space.sm }} />
          <View style={styles.tabs}>
            <Chip label={`Current · ${running.length}`} active={!showEnded} onPress={() => setShowEnded(false)} />
            <Chip label={`Ended · ${ended.length}`} active={showEnded} onPress={() => setShowEnded(true)} />
          </View>
          {list.length === 0 ? (
            <Card>
              <EmptyState
                icon={TicketPercent}
                title={showEnded ? 'No ended offers' : 'No offers yet'}
                message={showEnded ? undefined : 'Reward your regulars, welcome new players or share a coupon code.'}
                action={!showEnded && canCreate ? <Button title="New offer" icon={Plus} onPress={() => setEditing('new')} /> : undefined}
              />
            </Card>
          ) : list.map((offer) => (
            <OfferCard
              key={offer.id}
              offer={offer}
              where={data.venues.length > 1 ? offer.venue?.name : null}
              paused={!offer.isActive}
              busy={busyId === offer.id}
              onEdit={() => setEditing(offer)}
              onPause={offer.status === 'BLOCKED' ? undefined : () => void change(offer, 'pause')}
              onResume={offer.status === 'BLOCKED' ? undefined : () => void change(offer, 'resume')}
              onEnd={() => setEnding(offer)}
            />
          ))}
        </>
      )}

      {editing && data ? (
        <OfferFormSheet
          mode="owner"
          initial={editing === 'new' ? null : inputOf(editing)}
          venues={data.venues}
          rules={data.rules}
          onClose={() => setEditing(null)}
          onSubmit={async (input) => {
            const isNew = editing === 'new';
            const saved = isNew ? await offerService.createOwnerOffer(input) : await offerService.updateOwnerOffer(editing.id, input);
            setEditing(null);
            if (isNew) setTimeout(() => setCreated(saved), 350);
            await load();
          }}
        />
      ) : null}
      {created ? (
        <OfferLiveMoment
          offer={created}
          onClose={() => setCreated(null)}
          onEdit={() => { const offer = created; setCreated(null); setTimeout(() => setEditing(offer), 350); }}
          onAll={() => { setCreated(null); setShowEnded(false); }}
        />
      ) : null}
      <ConfirmDialog
        visible={Boolean(ending)}
        title="End this offer?"
        message={`"${ending?.title || ''}" stops for new bookings straight away. Bookings that already used it keep their discount. Ended offers can't be restarted.`}
        confirmLabel="End offer"
        cancelLabel="Keep it"
        onConfirm={() => { if (ending) void change(ending, 'end'); setEnding(null); }}
        onCancel={() => setEnding(null)}
      />
    </ScrollView>
  );
}

const styles = createStyles(() => ({
  head: { flexDirection: 'row', alignItems: 'flex-end', gap: space.md, marginBottom: space.md },
  allowed: { gap: 4, padding: space.md, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, marginBottom: space.md },
  tabs: { flexDirection: 'row', gap: space.sm, marginBottom: space.md },
}));
