import React, { useCallback, useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { Building2 } from 'lucide-react-native';
import { Alert, AppSwitch, EmptyState, Loader, Segmented, Sheet } from '../ui';
import { colors, space, type } from '../ui/theme';
import { useTheme } from '../ui/useTheme';
import { adminService } from '../../services';
import { apiErrorMessage } from '../../services/api';
import { formatDateLabel, formatDateTime, rupees, slotTimeRange, sportLabel } from '../../utils/format';
import { contactEmail } from '../../utils/adminLabels';
import {
  Fact, InlineConfirm, LinkLine, ListControls, Pager, RecordCard, StatusBadge, styles, useAction, useAdmin, useAdminList,
} from './shared';

const FILTERS = [
  { value: '', label: 'All' },
  { value: 'ACTIVE', label: 'Open' },
  { value: 'MAINTENANCE', label: 'Maintenance' },
  { value: 'INACTIVE', label: 'Hidden' },
  { value: 'NO_SLOTS', label: 'No slots' },
];

export function AdminVenues({ initialStatus, initialSearch = '' }: { initialStatus: string; initialSearch?: string }) {
  useTheme();
  const { openVenue } = useAdmin();
  const list = useAdminList<any>(adminService.turfs, { status: initialStatus, search: initialSearch });
  return (
    <View>
      <ListControls list={list} placeholder="Venue, area or owner" filters={FILTERS} />
      {list.loading && !list.data.items.length ? <Loader /> : !list.data.items.length ? (
        <EmptyState icon={Building2} title={list.status === 'NO_SLOTS' ? 'Every open venue has slots' : 'No venues match'} />
      ) : list.data.items.map((v) => (
        <RecordCard key={v.id} onPress={() => openVenue(v.id)} label={`Open ${v.name}`}>
          <View style={styles.rowTop}>
            <Text style={[type.h3, { flex: 1 }]} numberOfLines={1}>{v.name}</Text>
            <StatusBadge status={v.status} />
          </View>
          <Text style={type.small} numberOfLines={1}>{v.address || v.location}</Text>
          <Text style={type.small} numberOfLines={1}>
            {contactEmail(v.owner?.email) ? `${v.owner.name}${v.owner.isActive ? '' : ' · suspended'}` : 'Owner account deleted'} · {v._count.courts} court{v._count.courts === 1 ? '' : 's'} · {v._count.bookings} bookings
          </Text>
        </RecordCard>
      ))}
      <Pager list={list} />
    </View>
  );
}

type TurfStatus = 'ACTIVE' | 'MAINTENANCE' | 'INACTIVE';
const STATUS_CHOICES: { value: TurfStatus; label: string; verb: string; effect: string }[] = [
  { value: 'ACTIVE', label: 'Open', verb: 'Reopen venue', effect: 'Players can find and book it again.' },
  { value: 'MAINTENANCE', label: 'Maintenance', verb: 'Mark under maintenance', effect: 'Players see it is under maintenance and can’t book it. Existing bookings stay.' },
  { value: 'INACTIVE', label: 'Hidden', verb: 'Hide venue', effect: 'It disappears from the player app and website. Existing bookings stay.' },
];

/** One venue: status, owner, courts (pause/reopen), numbers, recent bookings, admin changes. */
export function VenueSheet({ id, onClose }: { id: string; onClose: () => void }) {
  useTheme();
  const { isSuper, reloadKey, openPerson } = useAdmin();
  const [venue, setVenue] = useState<any>(null);
  const [loadError, setLoadError] = useState('');
  const [pending, setPending] = useState<TurfStatus | null>(null);
  const { busy, error, setError, run } = useAction();

  const load = useCallback(async () => {
    try { setVenue(await adminService.turf(id)); setLoadError(''); }
    catch (err) { setLoadError(apiErrorMessage(err, 'Could not load this venue.')); }
  }, [id]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- load only sets state after its request resolves
    void load();
  }, [load, reloadKey]);

  const choice = STATUS_CHOICES.find((c) => c.value === pending);

  return (
    <Sheet visible full onClose={onClose} title={venue?.name || 'Venue'} subtitle={venue ? `${venue.address || venue.location} · added ${formatDateLabel(venue.createdAt)}` : undefined}>
      <Alert message={loadError} />
      {!venue ? (loadError ? null : <Loader />) : choice ? (
        <InlineConfirm
          title={`${choice.verb}: ${venue.name}?`}
          message={`${choice.effect} The owner sees the change on their dashboard, and it is recorded in the activity log.`}
          confirmLabel={choice.verb}
          danger={choice.value !== 'ACTIVE'}
          busy={busy}
          error={error}
          onCancel={() => { setPending(null); setError(''); }}
          onConfirm={async () => {
            const done = await run(() => adminService.setTurfStatus(venue.id, choice.value), `${venue.name} is now ${choice.label.toLowerCase()}.`);
            if (done !== undefined) setPending(null);
          }}
        />
      ) : (
        <View>
          {isSuper ? (
            <Segmented
              value={venue.status as TurfStatus}
              onChange={(v) => { if (v !== venue.status) setPending(v); }}
              options={STATUS_CHOICES.map((c) => ({ value: c.value, label: c.label }))}
            />
          ) : <StatusBadge status={venue.status} />}
          <Alert message={error} style={{ marginTop: space.sm }} />

          <View style={{ flexDirection: 'row', gap: space.sm, marginTop: space.md }}>
            <Fact label="Upcoming games" value={String(venue.stats.upcomingGames)} />
            <Fact label="Games (30 days)" value={String(venue.stats.games30Days)} />
          </View>
          <View style={{ flexDirection: 'row', gap: space.sm, marginTop: space.sm }}>
            <Fact label="Value (30 days)" value={rupees(venue.stats.value30Days)} />
          </View>

          <View style={styles.block}>
            <Text style={type.label}>Owner</Text>
            <LinkLine label={venue.owner.name} onPress={() => openPerson(venue.owner.id)} />
            <Text style={type.small}>{[contactEmail(venue.owner.email), venue.owner.phone, venue.owner.isActive ? '' : 'account suspended'].filter(Boolean).join(' · ') || 'Account deleted'}</Text>
            {venue.contactNumber ? <Text style={type.small}>Venue phone {venue.contactNumber}</Text> : null}
          </View>

          <View style={styles.block}>
            <Text style={type.label}>{venue.courts.length} court{venue.courts.length === 1 ? '' : 's'}</Text>
            {venue.courts.length === 0 ? <Text style={type.small}>No courts yet.</Text> : venue.courts.map((court: any) => {
              const set = venue.courtSets.find((s: any) => s.id === court.courtSetId);
              const open = court.status === 'ACTIVE';
              return (
                <View key={court.id} style={styles.line}>
                  <View style={{ flex: 1 }}>
                    <Text style={type.h3} numberOfLines={1}>{set ? `${set.name} · ${court.name}` : court.name}</Text>
                    <Text style={type.small}>{sportLabel(court.type)} · {rupees(court.pricePerHour)}/hr · {court.lastSlotAt ? `slots until ${formatDateLabel(court.lastSlotAt)}` : 'no upcoming slots'}</Text>
                  </View>
                  {isSuper ? (
                    <View style={{ alignItems: 'center', gap: 2 }}>
                      <AppSwitch
                        value={open}
                        disabled={busy}
                        accessibilityLabel={`${open ? 'Pause' : 'Reopen'} ${court.name}`}
                        onValueChange={() => void run(() => adminService.setCourtStatus(court.id, open ? 'INACTIVE' : 'ACTIVE'), `${court.name} ${open ? 'paused' : 'reopened'}.`)}
                      />
                      <Text style={[type.small, { fontSize: 11, color: open ? colors.accent : colors.muted }]}>{open ? 'Open' : 'Paused'}</Text>
                    </View>
                  ) : <StatusBadge status={open ? 'ACTIVE' : 'INACTIVE'} />}
                </View>
              );
            })}
          </View>

          <View style={styles.block}>
            <Text style={type.label}>Recent bookings</Text>
            {venue.bookings.length === 0 ? <Text style={type.small}>No bookings yet.</Text> : venue.bookings.map((b: any) => (
              <View key={b.id} style={styles.line}>
                <View style={{ flex: 1 }}>
                  {b.user ? <LinkLine label={b.user.name} onPress={() => openPerson(b.user.id)} /> : <Text style={type.h3}>{b.guestName || 'Walk-in'}</Text>}
                  <Text style={type.small}>{b.court.name} · {formatDateLabel(b.slot.startTimeUTC)} {slotTimeRange(b.slot)}</Text>
                </View>
                <View style={{ alignItems: 'flex-end', gap: 4 }}>
                  <Text style={type.h3}>{rupees(b.totalAmount)}</Text>
                  <StatusBadge status={b.bookingStatus} />
                </View>
              </View>
            ))}
          </View>

          {venue.activity.length ? (
            <View style={styles.block}>
              <Text style={type.label}>Admin changes</Text>
              {venue.activity.map((a: any) => (
                <View key={a.id} style={styles.line}>
                  <View style={{ flex: 1 }}><Text style={type.body}>{a.summary}</Text><Text style={type.small}>{a.actorName} · {formatDateTime(a.createdAt)}</Text></View>
                </View>
              ))}
            </View>
          ) : null}
        </View>
      )}
    </Sheet>
  );
}
