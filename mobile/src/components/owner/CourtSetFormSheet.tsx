import React, { useState } from 'react';
import { Text, View } from 'react-native';
import { Save, Trash2 } from 'lucide-react-native';
import { Alert, Button, ConfirmDialog, Input, Segmented, Select, Sheet, Stepper, ToggleRow } from '../ui';
import { space, type } from '../ui/theme';
import { useTheme } from '../ui/useTheme';
import { turfService, type CourtSetInput } from '../../services';
import { apiErrorMessage } from '../../services/api';
import { SURFACE_LABELS, type CourtSet, type CourtSurface } from '../../utils/courtSets';
import { digitsOnly } from './CourtFormSheet';

const MAX_COURTS = 30;
const SPORTS = [{ value: 'TENNIS', label: 'Tennis' }, { value: 'PICKLEBALL', label: 'Pickleball' }, { value: 'BADMINTON', label: 'Badminton' }] as const;
type Sport = (typeof SPORTS)[number]['value'];
const defaultName = (sport: Sport) => `${SPORTS.find((s) => s.value === sport)?.label ?? 'Tennis'} courts`;
const SURFACE_OPTIONS: { value: CourtSurface | 'NONE'; label: string }[] = [
  { value: 'NONE', label: 'Not specified' },
  ...(Object.keys(SURFACE_LABELS) as CourtSurface[]).map((value) => ({ value, label: SURFACE_LABELS[value] })),
];

/**
 * Create a court set (many identical tennis / pickleball / badminton courts in one go) or edit one.
 * New prices apply to every court in the set. Mount while open.
 */
export const CourtSetFormSheet: React.FC<{
  visible: boolean;
  turfId: string;
  set?: CourtSet | null;
  courtCount?: number;
  onClose: () => void;
  onSaved: () => void;
}> = ({ visible, turfId, set, courtCount: existingCount = 0, onClose, onSaved }) => {
  useTheme();
  const editing = Boolean(set);
  const [sport, setSport] = useState<Sport>((set?.type as Sport) || 'TENNIS');
  const [name, setName] = useState(set?.name || defaultName('TENNIS'));
  const [nameTouched, setNameTouched] = useState(editing);
  const [count, setCount] = useState(4);
  const [surface, setSurface] = useState<CourtSurface | 'NONE'>(set?.surface || 'NONE');
  const [isIndoor, setIsIndoor] = useState(Boolean(set?.isIndoor));
  const [price, setPrice] = useState(set?.pricePerHour?.toString() || '');
  const [weekendPrice, setWeekendPrice] = useState(set?.weekendPricePerHour?.toString() || '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);

  const changeSport = (next: Sport) => {
    setSport(next);
    // Keep the suggested name in step with the sport until the owner types their own.
    if (!nameTouched) setName(defaultName(next));
  };

  const submit = async () => {
    if (name.trim().length < 2) { setError('Enter a name for these courts.'); return; }
    if (!Number(price)) { setError('Enter the price per hour.'); return; }
    setBusy(true);
    setError('');
    const data: CourtSetInput = {
      name: name.trim(),
      type: sport,
      surface: surface === 'NONE' ? null : surface,
      isIndoor,
      pricePerHour: Number(price),
      weekendPricePerHour: weekendPrice ? Number(weekendPrice) : null,
    };
    try {
      if (set) {
        const { type: _type, ...changes } = data;
        await turfService.updateCourtSet(set.id, changes);
      } else {
        await turfService.createCourtSet(turfId, { ...data, courtCount: count });
      }
      onSaved();
      onClose();
    } catch (err) {
      setError(apiErrorMessage(err, 'Could not save the courts.'));
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!set) return;
    setBusy(true);
    try {
      await turfService.deleteCourtSet(set.id);
      setConfirmDelete(false);
      onSaved();
      onClose();
    } catch (err) {
      setConfirmDelete(false);
      setError(apiErrorMessage(err, 'Could not delete these courts.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      full
      title={editing ? `Edit ${set?.name}` : 'Add tennis, pickleball or badminton courts'}
      subtitle={editing ? `${existingCount} court${existingCount === 1 ? '' : 's'} · changes apply to every court` : 'Create all your courts at once, priced together.'}
      footer={<Button title={editing ? 'Save changes' : `Create ${count} court${count === 1 ? '' : 's'}`} icon={Save} loading={busy} onPress={submit} style={{ marginTop: space.sm }} />}
    >
      <Alert message={error} />
      <Text style={[type.label, { marginBottom: space.sm }]}>Sport</Text>
      {editing ? (
        <Text style={[type.body, { marginBottom: space.md }]}>{SPORTS.find((s) => s.value === sport)?.label}</Text>
      ) : (
        <Segmented value={sport} onChange={changeSport} options={[...SPORTS]} style={{ marginBottom: space.md }} />
      )}
      <Input label="Name" value={name} onChangeText={(v) => { setName(v); setNameTouched(true); }} placeholder="e.g. Tennis courts" maxLength={100} />
      {!editing ? (
        <Stepper label="Number of courts" hint="Named Court 1, Court 2… You can add more later." value={count} min={1} max={MAX_COURTS} onChange={setCount} />
      ) : null}
      <Select label="Surface" value={surface} options={SURFACE_OPTIONS} onChange={setSurface} />
      <ToggleRow label="Indoor courts" description="Shown to players next to the surface." value={isIndoor} onChange={setIsIndoor} />
      <View style={{ flexDirection: 'row', gap: space.sm }}>
        <Input label="Price (Rs/hr)" value={price} onChangeText={(v) => setPrice(digitsOnly(v))} keyboardType="number-pad" placeholder="600" containerStyle={{ flex: 1 }} />
        <Input label="Weekend (Rs/hr)" value={weekendPrice} onChangeText={(v) => setWeekendPrice(digitsOnly(v))} keyboardType="number-pad" placeholder="Same" containerStyle={{ flex: 1 }} />
      </View>
      <Text style={type.small}>
        {editing
          ? 'New prices apply to slots you generate from now on; slots already open keep their price.'
          : 'Next, open booking slots for all courts at once from Manage slots.'}
      </Text>
      {editing ? (
        <Button title="Delete these courts" icon={Trash2} variant="danger" small onPress={() => setConfirmDelete(true)} style={{ marginTop: space.xl, alignSelf: 'flex-start' }} />
      ) : null}
      <ConfirmDialog
        visible={confirmDelete}
        title="Delete all these courts?"
        message="Every court in this set and its open slots are removed. Courts that have ever been booked cannot be deleted; pause them instead."
        confirmLabel="Delete courts"
        busy={busy}
        onConfirm={remove}
        onCancel={() => setConfirmDelete(false)}
      />
    </Sheet>
  );
};
