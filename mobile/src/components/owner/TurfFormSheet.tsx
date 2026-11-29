import React, { useRef, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Plus, Trash2, Upload } from 'lucide-react-native';
import { Alert, Button, Chip, Input, Select, Sheet, TimeField, ToggleRow } from '../ui';
import { colors, radius, space, type, createStyles } from '../ui/theme';
import { useTheme } from '../ui/useTheme';
import { COURT_TYPES, ImageTile, digitsOnly } from './CourtFormSheet';
import { turfService } from '../../services';
import { apiErrorMessage, type UploadFile } from '../../services/api';
import { resolveImageUrl } from '../../utils/imageUrl';
import { pickImages } from '../../utils/pickImages';
import { isValidGoogleMapsUrl } from '../../utils/turfValidation';
import { isValidPhone, PHONE_ERROR, phoneInputProps, sanitizePhoneInput, toPhoneDigits } from '../../utils/phone';

const FACILITIES = ['Parking', 'Washroom', 'Floodlights', 'Changing Room', 'Drinking Water', 'First Aid'];

type CourtDraft = {
  id: string; name: string; type: string; pricePerHour: string; weekendPricePerHour: string;
  allowHalfCourtBooking: boolean; halfCourtPricePerHour: string; halfCourtWeekendPricePerHour: string; images?: string[];
};

const str = (v: unknown) => (v === null || v === undefined ? '' : String(v));

const initialState = (turf: any) => ({
  form: {
    name: turf?.name || '',
    location: turf?.location || '',
    openingTime: turf?.openingTime || '',
    closingTime: turf?.closingTime || '',
    contactNumber: toPhoneDigits(turf?.contactNumber),
    address: turf?.address || '',
    facilities: (turf?.facilities || []) as string[],
    status: turf?.status || 'ACTIVE',
    googleMapsUrl: turf?.googleMapsUrl || '',
    latitude: str(turf?.latitude),
    longitude: str(turf?.longitude),
  },
  courts: (turf?.courts || []).map((c: any): CourtDraft => ({
    id: c.id, name: c.name, type: c.type, pricePerHour: str(c.pricePerHour), weekendPricePerHour: str(c.weekendPricePerHour),
    allowHalfCourtBooking: Boolean(c.allowHalfCourtBooking), halfCourtPricePerHour: str(c.halfCourtPricePerHour),
    halfCourtWeekendPricePerHour: str(c.halfCourtWeekendPricePerHour), images: c.images || [],
  })) as CourtDraft[],
});

/** Extracts coordinates and a place name from a pasted Google Maps URL. */
const parseMapsUrl = (url: string) => {
  const place = /\/place\/([^/]+)\//.exec(url);
  const match = /@(-?\d+\.\d+),(-?\d+\.\d+)/.exec(url)
    || /[?&]q=(-?\d+\.\d+),(-?\d+\.\d+)/.exec(url)
    || /!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/.exec(url);
  return {
    placeName: place ? decodeURIComponent(place[1].replace(/\+/g, ' ')) : null,
    coords: match ? { latitude: match[1], longitude: match[2] } : null,
  };
};

/** Mount while open: form state initializes from `turf` on mount. */
export const TurfFormSheet: React.FC<{ visible: boolean; turf: any | null; onClose: () => void; onSaved: () => void }> = ({ visible, turf, onClose, onSaved }) => {
  useTheme();
  const [form, setForm] = useState(() => initialState(turf).form);
  const [courts, setCourts] = useState<CourtDraft[]>(() => initialState(turf).courts);
  /**
   * Courts are part of this form only when registering a turf. Afterwards each court (and each
   * court set) is edited on its own card: re-saving them all here sent set prices the server
   * refuses, and deleted courts without asking.
   */
  const managesCourts = !turf;
  const [newImages, setNewImages] = useState<UploadFile[]>([]);
  const [existingImages, setExistingImages] = useState<string[]>(turf?.images || []);
  const [cover, setCover] = useState<string>(turf?.images?.[0] || '');
  const [parseStatus, setParseStatus] = useState<'idle' | 'success' | 'error'>('idle');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');
  // Saving is several requests (turf, then each court). If one fails part-way,
  // remember what was already created so "Save" again updates instead of
  // re-creating: owners may only have one turf, and courts must not duplicate.
  const savedTurfId = useRef<string | null>(turf?.id ?? null);
  const createdCourts = useRef(new Map<string, string[]>());

  const set = <K extends keyof typeof form>(key: K, value: (typeof form)[K]) => setForm((f) => ({ ...f, [key]: value }));

  const updateCourt = (id: string, patch: Partial<CourtDraft>) => setCourts((list) => list.map((c) => (c.id === id ? { ...c, ...patch } : c)));
  const addCourt = () => setCourts((list) => [...list, {
    id: `temp-${Date.now()}`, name: '', type: 'CRICKET', pricePerHour: '', weekendPricePerHour: '',
    allowHalfCourtBooking: false, halfCourtPricePerHour: '', halfCourtWeekendPricePerHour: '',
  }]);

  const onMapsUrl = (url: string) => {
    set('googleMapsUrl', url);
    if (!url) { setParseStatus('idle'); return; }
    const { placeName, coords } = parseMapsUrl(url);
    if (placeName) setForm((f) => (f.address ? f : { ...f, address: placeName }));
    if (coords) {
      setForm((f) => ({ ...f, latitude: coords.latitude, longitude: coords.longitude }));
      setParseStatus('success');
    } else {
      setParseStatus('error');
    }
  };

  const addPhotos = async () => {
    const picked = await pickImages(10 - newImages.length - existingImages.length);
    if (picked === null) { setError('Allow photo access to add turf images.'); return; }
    if (!picked.length) return;
    setNewImages((prev) => [...prev, ...picked]);
    if (!cover) setCover(existingImages[0] || picked[0].name);
  };

  const removeExisting = (img: string) => {
    const rest = existingImages.filter((i) => i !== img);
    setExistingImages(rest);
    if (cover === img) setCover(rest[0] || newImages[0]?.name || '');
  };
  const removeNew = (name: string) => {
    const rest = newImages.filter((f) => f.name !== name);
    setNewImages(rest);
    if (cover === name) setCover(existingImages[0] || rest[0]?.name || '');
  };

  /** Checks the form against the same rules the server enforces; returns readable problems. */
  const validate = () => {
    const problems: string[] = [];
    if (form.name.trim().length < 2) problems.push('Turf name: enter at least 2 characters.');
    if (form.location.trim().length < 2) problems.push('Location: enter at least 2 characters.');
    if (form.openingTime && form.closingTime && form.openingTime >= form.closingTime) problems.push('Hours: opening time must be before closing time.');
    if (form.contactNumber && !isValidPhone(form.contactNumber)) problems.push(`Contact number: ${PHONE_ERROR}`);
    if (form.googleMapsUrl.trim() && !isValidGoogleMapsUrl(form.googleMapsUrl)) {
      problems.push('Google Maps link: paste a link copied from Google Maps (google.com/maps or maps.app.goo.gl).');
    }
    if (managesCourts && courts.length === 0) problems.push('Courts: add at least one court.');
    if (managesCourts) courts.forEach((c, i) => {
      const label = `Court ${i + 1}`;
      if (c.name.trim().length < 2) problems.push(`${label}: name needs at least 2 characters.`);
      if (!(Number(c.pricePerHour) > 0)) problems.push(`${label}: enter a price per hour.`);
      if (c.allowHalfCourtBooking && !(Number(c.halfCourtPricePerHour) > 0)) problems.push(`${label}: enter a half court price.`);
    });
    return problems;
  };

  const submit = async () => {
    const problems = validate();
    setError(problems.join('\n'));
    if (problems.length) return;

    setIsLoading(true);
    try {
      const fields = {
        name: form.name.trim(),
        location: form.location.trim(),
        openingTime: form.openingTime || undefined,
        closingTime: form.closingTime || undefined,
        contactNumber: form.contactNumber || undefined,
        address: form.address.trim() || undefined,
        status: form.status,
        googleMapsUrl: form.googleMapsUrl.trim() || undefined,
        latitude: form.latitude || undefined,
        longitude: form.longitude || undefined,
        facilities: form.facilities.length ? form.facilities : undefined,
        coverIdentifier: cover || undefined,
        images: newImages,
        existingImages,
      };

      let turfId = savedTurfId.current;
      if (turfId) {
        await turfService.updateTurf(turfId, fields);
      } else {
        const created = await turfService.createTurf(fields);
        turfId = created.id as string;
        savedTurfId.current = turfId;
        onSaved(); // show the new turf behind the sheet even if a court step fails next
      }

      if (!managesCourts) {
        onSaved();
        onClose();
        return;
      }

      for (const court of courts) {
        const data = {
          name: court.name.trim(),
          type: court.type,
          pricePerHour: parseFloat(court.pricePerHour),
          weekendPricePerHour: court.weekendPricePerHour ? parseFloat(court.weekendPricePerHour) : null,
          allowHalfCourtBooking: court.allowHalfCourtBooking,
          halfCourtPricePerHour: court.allowHalfCourtBooking && court.halfCourtPricePerHour ? parseFloat(court.halfCourtPricePerHour) : null,
          halfCourtWeekendPricePerHour: court.allowHalfCourtBooking && court.halfCourtWeekendPricePerHour ? parseFloat(court.halfCourtWeekendPricePerHour) : null,
          existingImages: court.images || [],
        };
        if (!court.id.startsWith('temp-')) {
          await turfService.updateCourt(court.id, data);
          continue;
        }
        const createdIds = createdCourts.current.get(court.id);
        if (createdIds?.length === 1) {
          await turfService.updateCourt(createdIds[0], data); // created on an earlier attempt
        } else if (!createdIds) {
          // "Cricket/Football" creates two courts and returns an array; other types return one.
          const created = await turfService.addCourt(turfId, data);
          createdCourts.current.set(court.id, (Array.isArray(created) ? created : [created]).map((c: any) => c.id));
        }
      }
      onSaved();
      onClose();
    } catch (err) {
      setError(apiErrorMessage(err, 'Failed to save turf details.'));
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      full
      title={turf ? 'Edit Turf Facility' : 'Register New Turf'}
      footer={(
        <View>
          {/* Errors sit next to the Save button so they're visible wherever the form is scrolled. */}
          <Alert message={error} style={{ marginTop: space.sm }} />
          <Button title={isLoading ? 'Saving...' : 'Save Turf Details'} loading={isLoading} onPress={submit} />
        </View>
      )}
    >
      <Text style={styles.heading}>Basic info</Text>
      <Input label="Turf name" value={form.name} onChangeText={(v) => set('name', v)} placeholder="e.g. Empire Sports Arena" maxLength={150} />
      <Input label="Location (City/Area)" value={form.location} onChangeText={(v) => set('location', v)} placeholder="e.g. MG Road, Bangalore" maxLength={250} />

      {managesCourts ? (
        <>
        <View style={styles.headingRow}>
          <Text style={[styles.heading, { marginBottom: 0 }]}>Courts</Text>
          <Button title="Add court" icon={Plus} small variant="secondary" onPress={addCourt} />
        </View>
        {courts.map((court, index) => (
          <View key={court.id} style={styles.courtBox}>
            <View style={styles.headingRow}>
              <Text style={type.h3}>Court {index + 1}</Text>
              <Pressable onPress={() => setCourts((l) => l.filter((c) => c.id !== court.id))} accessibilityLabel="Remove court" hitSlop={8}>
                <Trash2 size={18} color={colors.danger} />
              </Pressable>
            </View>
            <Input label="Court name" value={court.name} onChangeText={(v) => updateCourt(court.id, { name: v })} placeholder="e.g. Court 1" maxLength={100} />
            <Select label="Type" value={court.type} options={COURT_TYPES} onChange={(v) => updateCourt(court.id, { type: v })} />
            <View style={styles.row}>
              <Input label="Price (Rs/hr)" value={court.pricePerHour} onChangeText={(v) => updateCourt(court.id, { pricePerHour: digitsOnly(v) })} keyboardType="number-pad" containerStyle={{ flex: 1 }} />
              <Input label="Weekend (Rs/hr)" value={court.weekendPricePerHour} onChangeText={(v) => updateCourt(court.id, { weekendPricePerHour: digitsOnly(v) })} keyboardType="number-pad" containerStyle={{ flex: 1 }} />
            </View>
            <ToggleRow label="Half court booking" description="Two half-court bookings per slot." value={court.allowHalfCourtBooking} onChange={(v) => updateCourt(court.id, { allowHalfCourtBooking: v })} />
            {court.allowHalfCourtBooking ? (
              <View style={styles.row}>
                <Input label="Half (Rs/hr)" value={court.halfCourtPricePerHour} onChangeText={(v) => updateCourt(court.id, { halfCourtPricePerHour: digitsOnly(v) })} keyboardType="number-pad" containerStyle={{ flex: 1 }} />
                <Input label="Half weekend" value={court.halfCourtWeekendPricePerHour} onChangeText={(v) => updateCourt(court.id, { halfCourtWeekendPricePerHour: digitsOnly(v) })} keyboardType="number-pad" containerStyle={{ flex: 1 }} />
              </View>
            ) : null}
          </View>
        ))}
        </>
      ) : null}
      {courts.length === 0 ? <Text style={[type.small, { marginBottom: space.md }]}>Add at least one court.</Text> : null}

      <Text style={styles.heading}>Location & contact</Text>
      <Input label="Detailed address" value={form.address} onChangeText={(v) => set('address', v)} placeholder="Full address..." multiline maxLength={500} />
      <Input label="Contact number" value={form.contactNumber} onChangeText={(v) => set('contactNumber', sanitizePhoneInput(v))} {...phoneInputProps} />
      <Input
        label="Google Maps link"
        value={form.googleMapsUrl}
        onChangeText={onMapsUrl}
        placeholder="Paste link to extract coordinates"
        autoCapitalize="none"
        keyboardType="url"
        hint={parseStatus === 'success' ? `Location pinned (${form.latitude}, ${form.longitude})` : parseStatus === 'error' ? 'Link saved, but the exact location could not be read from it. For a map pin, open the link and copy the full google.com/maps URL.' : undefined}
      />

      <Text style={styles.heading}>Operations</Text>
      <View style={styles.row}>
        <TimeField label="Opening time" value={form.openingTime} onChange={(v) => set('openingTime', v)} style={{ flex: 1 }} />
        <TimeField label="Closing time" value={form.closingTime} onChange={(v) => set('closingTime', v)} style={{ flex: 1 }} />
      </View>

      <Text style={styles.heading}>Facilities</Text>
      <View style={styles.chips}>
        {FACILITIES.map((f) => {
          const active = form.facilities.includes(f);
          return <Chip key={f} label={f} active={active} onPress={() => set('facilities', active ? form.facilities.filter((x) => x !== f) : [...form.facilities, f])} />;
        })}
      </View>

      <Text style={styles.heading}>Images</Text>
      <Text style={[type.small, { marginBottom: space.sm }]}>Tap “Cover” to choose the main listing photo.</Text>
      <View style={styles.chips}>
        {existingImages.map((img) => (
          <ImageTile key={img} uri={resolveImageUrl(img)} isCover={cover === img} onSetCover={() => setCover(img)} onRemove={() => removeExisting(img)} />
        ))}
        {newImages.map((file) => (
          <ImageTile key={file.name} uri={file.uri} isCover={cover === file.name} onSetCover={() => setCover(file.name)} onRemove={() => removeNew(file.name)} />
        ))}
        {existingImages.length + newImages.length < 10 ? (
          <Pressable onPress={addPhotos} style={styles.addTile} accessibilityRole="button" accessibilityLabel="Upload images">
            <Upload size={22} color={colors.accent} />
            <Text style={[type.label, { color: colors.accent, fontSize: 12 }]}>Upload</Text>
          </Pressable>
        ) : null}
      </View>
    </Sheet>
  );
};

const styles = createStyles(() => ({
  heading: { ...type.eyebrow, marginTop: space.lg, marginBottom: space.sm },
  headingRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: space.lg, marginBottom: space.sm },
  row: { flexDirection: 'row', gap: space.sm },
  courtBox: { borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, padding: space.md, marginBottom: space.md, backgroundColor: colors.bg },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  addTile: { width: 96, height: 96, borderRadius: radius.md, borderWidth: 1.5, borderStyle: 'dashed', borderColor: colors.accent, alignItems: 'center', justifyContent: 'center', gap: 4 },
}));
