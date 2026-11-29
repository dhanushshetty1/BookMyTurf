import React, { useState } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { Camera, Save, Trash2 } from 'lucide-react-native';
import { Alert, Button, Input, Select, Sheet, ToggleRow } from '../ui';
import { colors, fonts, radius, space, type, createStyles } from '../ui/theme';
import { useTheme } from '../ui/useTheme';
import { turfService } from '../../services';
import { apiErrorMessage, type UploadFile } from '../../services/api';
import { resolveImageUrl } from '../../utils/imageUrl';
import { pickImages } from '../../utils/pickImages';
import { isCourtSetSport } from '../../utils/courtSets';
import { sportLabel } from '../../utils/format';

export const COURT_TYPES = [
  { value: 'FOOTBALL', label: 'Football' },
  { value: 'CRICKET', label: 'Cricket' },
  { value: 'CRICKET_FOOTBALL', label: 'Cricket/Football' },
  { value: 'TENNIS', label: 'Tennis' },
  { value: 'PICKLEBALL', label: 'Pickleball' },
  { value: 'BADMINTON', label: 'Badminton' },
];

export const digitsOnly = (value: string) => value.replace(/[^\d]/g, '');

const emptyForm = (court?: any) => ({
  name: court?.name || '',
  type: court?.type || 'FOOTBALL',
  pricePerHour: court?.pricePerHour?.toString() || '',
  weekendPricePerHour: court?.weekendPricePerHour?.toString() || '',
  allowHalfCourtBooking: Boolean(court?.allowHalfCourtBooking),
  halfCourtPricePerHour: court?.halfCourtPricePerHour?.toString() || '',
  halfCourtWeekendPricePerHour: court?.halfCourtWeekendPricePerHour?.toString() || '',
});

/**
 * Mount while open: form state initializes from `court` on mount. `onUseCourtSet` lets a new
 * tennis / pickleball / badminton court be added as a court set instead (many courts at once).
 */
export const CourtFormSheet: React.FC<{ visible: boolean; turfId: string; court?: any; onClose: () => void; onSaved: () => void; onUseCourtSet?: () => void }> = ({ visible, turfId, court, onClose, onSaved, onUseCourtSet }) => {
  useTheme();
  const [form, setForm] = useState(() => emptyForm(court));
  const [newImages, setNewImages] = useState<UploadFile[]>([]);
  const [existingImages, setExistingImages] = useState<string[]>(court?.images || []);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');

  const set = <K extends keyof typeof form>(key: K, value: (typeof form)[K]) => setForm((f) => ({ ...f, [key]: value }));

  const addPhotos = async () => {
    const picked = await pickImages(10 - newImages.length - existingImages.length);
    if (picked === null) setError('Allow photo access to add court images.');
    else if (picked.length) setNewImages((prev) => [...prev, ...picked]);
  };

  const submit = async () => {
    if (!form.name.trim()) { setError('Enter a court name.'); return; }
    if (!form.pricePerHour) { setError('Enter the standard price.'); return; }
    if (form.allowHalfCourtBooking && !form.halfCourtPricePerHour) { setError('Enter the half court price.'); return; }
    setIsLoading(true);
    setError('');
    try {
      const fields = {
        name: form.name.trim(),
        type: form.type,
        pricePerHour: form.pricePerHour,
        weekendPricePerHour: form.weekendPricePerHour || undefined,
        allowHalfCourtBooking: String(form.allowHalfCourtBooking),
        halfCourtPricePerHour: form.allowHalfCourtBooking ? form.halfCourtPricePerHour : undefined,
        halfCourtWeekendPricePerHour: form.allowHalfCourtBooking ? form.halfCourtWeekendPricePerHour || undefined : undefined,
        images: newImages,
        existingImages,
      };
      if (court) await turfService.updateCourtMultipart(court.id, fields);
      else await turfService.addCourtMultipart(turfId, fields);
      onSaved();
      onClose();
    } catch (err) {
      setError(apiErrorMessage(err, 'Failed to save court details.'));
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title={court ? 'Edit Court' : 'Add New Court'}
      full
      footer={<Button title={isLoading ? 'Saving...' : court ? 'Update Court' : 'Create Court'} icon={Save} loading={isLoading} onPress={submit} />}
    >
      <Alert message={error} />
      <Input label="Court name" value={form.name} onChangeText={(v) => set('name', v)} placeholder="e.g. Main Football Arena" maxLength={100} />
      <Select label="Court type" value={form.type} options={COURT_TYPES} onChange={(v) => set('type', v)} />
      {!court && onUseCourtSet && isCourtSetSport(form.type) ? (
        <View style={styles.setHint}>
          <Text style={type.small}>Have several {sportLabel(form.type).toLowerCase()} courts? Add them all at once as a court set: priced together, scheduled together, and players book any free court.</Text>
          <Button title="Add as a court set" small variant="secondary" onPress={onUseCourtSet} style={{ alignSelf: 'flex-start', marginTop: space.sm }} />
        </View>
      ) : null}
      <View style={styles.row}>
        <Input label="Standard (Rs/hr)" value={form.pricePerHour} onChangeText={(v) => set('pricePerHour', digitsOnly(v))} keyboardType="number-pad" placeholder="1000" containerStyle={{ flex: 1 }} />
        <Input label="Weekend (Rs/hr)" value={form.weekendPricePerHour} onChangeText={(v) => set('weekendPricePerHour', digitsOnly(v))} keyboardType="number-pad" placeholder="1200" containerStyle={{ flex: 1 }} />
      </View>
      <ToggleRow label="Half court booking" description="Allow two half-court bookings in the same time slot." value={form.allowHalfCourtBooking} onChange={(v) => set('allowHalfCourtBooking', v)} />
      {form.allowHalfCourtBooking ? (
        <View style={styles.row}>
          <Input label="Half court (Rs/hr)" value={form.halfCourtPricePerHour} onChangeText={(v) => set('halfCourtPricePerHour', digitsOnly(v))} keyboardType="number-pad" placeholder="600" containerStyle={{ flex: 1 }} />
          <Input label="Half weekend (Rs/hr)" value={form.halfCourtWeekendPricePerHour} onChangeText={(v) => set('halfCourtWeekendPricePerHour', digitsOnly(v))} keyboardType="number-pad" placeholder="700" containerStyle={{ flex: 1 }} />
        </View>
      ) : null}
      <Text style={styles.label}>Court images</Text>
      <View style={styles.images}>
        {existingImages.map((img, i) => (
          <ImageTile key={`e-${img}`} uri={resolveImageUrl(img)} onRemove={() => setExistingImages((p) => p.filter((_, idx) => idx !== i))} />
        ))}
        {newImages.map((file, i) => (
          <ImageTile key={`n-${file.name}`} uri={file.uri} onRemove={() => setNewImages((p) => p.filter((_, idx) => idx !== i))} />
        ))}
        {existingImages.length + newImages.length < 10 ? (
          <Pressable onPress={addPhotos} style={styles.addTile} accessibilityRole="button" accessibilityLabel="Add photo">
            <Camera size={22} color={colors.accent} />
            <Text style={[type.label, { color: colors.accent, fontSize: 12 }]}>Add photo</Text>
          </Pressable>
        ) : null}
      </View>
    </Sheet>
  );
};

export const ImageTile: React.FC<{ uri: string; onRemove: () => void; isCover?: boolean; onSetCover?: () => void }> = ({ uri, onRemove, isCover, onSetCover }) => {
  useTheme();
  return (
    <View style={[styles.tile, isCover && { borderColor: colors.accent, borderWidth: 2 }]}>
      <Image source={{ uri }} style={StyleSheet.absoluteFill} />
      {isCover ? <Text style={styles.cover}>COVER</Text> : null}
      <View style={styles.tileActions}>
        {onSetCover && !isCover ? <Text onPress={onSetCover} style={styles.tileAction}>Cover</Text> : null}
        <Pressable onPress={onRemove} style={styles.trash} accessibilityLabel="Remove image" hitSlop={6}><Trash2 size={14} color={colors.ink} /></Pressable>
      </View>
    </View>
  );
};

const styles = createStyles(() => ({
  setHint: { backgroundColor: colors.mint, borderRadius: radius.md, borderWidth: 1, borderColor: colors.primaryLine, padding: space.md, marginBottom: space.md },
  row: { flexDirection: 'row', gap: space.sm },
  label: { fontFamily: fonts.condensed, fontSize: 13, letterSpacing: 1.4, textTransform: 'uppercase', color: colors.inkSoft, marginBottom: 7 },
  images: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  tile: { width: 96, height: 96, borderRadius: radius.md, overflow: 'hidden', backgroundColor: colors.mint, borderWidth: 1, borderColor: colors.border },
  addTile: { width: 96, height: 96, borderRadius: radius.md, borderWidth: 1.5, borderStyle: 'dashed', borderColor: colors.accent, alignItems: 'center', justifyContent: 'center', gap: 4 },
  cover: { position: 'absolute', top: 4, left: 4, backgroundColor: colors.primary, color: colors.onAccent, fontFamily: fonts.condensedBlack, fontSize: 11, paddingHorizontal: 6, borderRadius: 4, overflow: 'hidden' },
  tileActions: { position: 'absolute', bottom: 4, right: 4, left: 4, flexDirection: 'row', justifyContent: 'flex-end', alignItems: 'center', gap: 4 },
  tileAction: { backgroundColor: 'rgba(6,20,14,0.8)', color: colors.accent, fontFamily: fonts.condensed, fontSize: 12, paddingHorizontal: 6, paddingVertical: 3, borderRadius: 4, overflow: 'hidden' },
  trash: { backgroundColor: 'rgba(255,107,90,0.9)', padding: 5, borderRadius: 6 },
}));
