import React, { useState } from 'react';
import { X, Save, AlertCircle, Trash2 } from 'lucide-react';
import { turfService, type CourtSetInput } from '../../../../services/turfService';
import styles from '../../OwnerTurfs/OwnerTurfs.module.css'; // Same look as the court form
import { apiErrorMessage } from '../../../../utils/apiError';
import { SURFACE_LABELS, type CourtSet, type CourtSurface } from '../../../../utils/courtSets';
import ConfirmationModal from '../../../../components/common/ConfirmationModal/ConfirmationModal';

const MAX_COURTS = 30;
type Sport = 'TENNIS' | 'PICKLEBALL' | 'BADMINTON';
const SPORT_NAMES: Record<Sport, string> = { TENNIS: 'Tennis', PICKLEBALL: 'Pickleball', BADMINTON: 'Badminton' };
const defaultName = (sport: Sport) => `${SPORT_NAMES[sport]} courts`;
const sanitizePrice = (value: string) => value.replace(/[^\d]/g, '');

interface CourtSetModalProps {
  turfId: string;
  /** Edit this set; create a new one when left out. */
  set?: CourtSet | null;
  courtCount?: number;
  onClose: () => void;
  onRefresh: () => void;
}

/** Create many identical tennis / pickleball / badminton courts at once, or edit them together. */
const CourtSetModal: React.FC<CourtSetModalProps> = ({ turfId, set, courtCount: existingCount = 0, onClose, onRefresh }) => {
  const editing = Boolean(set);
  const [sport, setSport] = useState<Sport>((set?.type as Sport) || 'TENNIS');
  const [name, setName] = useState(set?.name || defaultName('TENNIS'));
  const [nameTouched, setNameTouched] = useState(editing);
  const [count, setCount] = useState('4');
  const [surface, setSurface] = useState<CourtSurface | ''>(set?.surface || '');
  const [isIndoor, setIsIndoor] = useState(Boolean(set?.isIndoor));
  const [price, setPrice] = useState(set?.pricePerHour?.toString() || '');
  const [weekendPrice, setWeekendPrice] = useState(set?.weekendPricePerHour?.toString() || '');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);

  const changeSport = (next: Sport) => {
    setSport(next);
    // Keep the suggested name in step with the sport until the owner types their own.
    if (!nameTouched) setName(defaultName(next));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const courtCount = Number(count);
    if (!editing && (!Number.isInteger(courtCount) || courtCount < 1 || courtCount > MAX_COURTS)) {
      setError(`Choose between 1 and ${MAX_COURTS} courts.`);
      return;
    }
    setIsLoading(true);
    setError('');
    const data: CourtSetInput = {
      name: name.trim(),
      type: sport,
      surface: surface || null,
      isIndoor,
      pricePerHour: Number(price),
      weekendPricePerHour: weekendPrice ? Number(weekendPrice) : null,
    };
    try {
      if (set) {
        // The sport of an existing set is fixed; everything else applies to all its courts.
        const { name: setName, surface: setSurface, isIndoor: indoor, pricePerHour, weekendPricePerHour } = data;
        await turfService.updateCourtSet(set.id, { name: setName, surface: setSurface, isIndoor: indoor, pricePerHour, weekendPricePerHour });
      } else {
        await turfService.createCourtSet(turfId, { ...data, courtCount });
      }
      onRefresh();
      onClose();
    } catch (err) {
      setError(apiErrorMessage(err, 'Could not save the courts.'));
    } finally {
      setIsLoading(false);
    }
  };

  const handleDelete = async () => {
    if (!set) return;
    setConfirmDelete(false);
    setIsLoading(true);
    try {
      await turfService.deleteCourtSet(set.id);
      onRefresh();
      onClose();
    } catch (err) {
      setError(apiErrorMessage(err, 'Could not delete these courts.'));
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className={styles.modalOverlay}>
      <div className={`${styles.modalContent} ${styles.modalNarrow}`}>
        <div className={styles.modalHeader}>
          <h2>{editing ? `Edit ${set?.name}` : 'Add tennis, pickleball or badminton courts'}</h2>
          <button type="button" onClick={onClose} className={styles.closeBtn} aria-label="Close court set form"><X size={24} /></button>
        </div>

        {error && (
          <div className={`${styles.errorAlert} ${styles.errorAlertSpaced}`}>
            <AlertCircle size={18} /> {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className={styles.formContainer}>
          <div className={`${styles.formGrid} ${styles.singleColumnGrid}`}>
            <p className={styles.setFormIntro}>
              {editing
                ? `${existingCount} court${existingCount === 1 ? '' : 's'} · changes apply to every court. New prices apply to slots you generate from now on.`
                : 'Create all your courts at once, priced together. They are named Court 1, Court 2… and players can book any free court.'}
            </p>

            <div className={styles.inputGroup}>
              <label>Sport</label>
              <select value={sport} onChange={e => changeSport(e.target.value as Sport)} disabled={editing}>
                <option value="TENNIS">Tennis</option>
                <option value="PICKLEBALL">Pickleball</option>
                <option value="BADMINTON">Badminton</option>
              </select>
            </div>

            <div className={styles.inputGroup}>
              <label>Name</label>
              <input
                type="text"
                value={name}
                onChange={e => { setName(e.target.value); setNameTouched(true); }}
                placeholder="e.g. Tennis courts"
                minLength={2}
                maxLength={100}
                required
              />
            </div>

            {!editing && (
              <div className={styles.inputGroup}>
                <label>Number of courts</label>
                <input
                  type="number"
                  min={1}
                  max={MAX_COURTS}
                  value={count}
                  onChange={e => setCount(e.target.value)}
                  required
                />
              </div>
            )}

            <div className={styles.inputGroup}>
              <label>Surface</label>
              <select value={surface} onChange={e => setSurface(e.target.value as CourtSurface | '')}>
                <option value="">Not specified</option>
                {(Object.keys(SURFACE_LABELS) as CourtSurface[]).map((value) => (
                  <option key={value} value={value}>{SURFACE_LABELS[value]}</option>
                ))}
              </select>
            </div>

            <div className={styles.inlineToggleRow}>
              <div>
                <label>Indoor courts</label>
                <p>Shown to players next to the surface.</p>
              </div>
              <button
                type="button"
                className={`${styles.toggleSwitch} ${isIndoor ? styles.toggleSwitchOn : ''}`}
                onClick={() => setIsIndoor((value) => !value)}
                aria-pressed={isIndoor}
                aria-label="Indoor courts"
              >
                <span />
              </button>
            </div>

            <div className={styles.priceGrid}>
              <div className={styles.inputGroup}>
                <label>Price per court (Rs/hr)</label>
                <input type="text" inputMode="numeric" pattern="[0-9]*" value={price} onChange={e => setPrice(sanitizePrice(e.target.value))} placeholder="600" required />
              </div>
              <div className={styles.inputGroup}>
                <label>Weekend price (Rs/hr)</label>
                <input type="text" inputMode="numeric" pattern="[0-9]*" value={weekendPrice} onChange={e => setWeekendPrice(sanitizePrice(e.target.value))} placeholder="Same" />
              </div>
            </div>
          </div>

          <div className={styles.modalFooter}>
            {editing && (
              <button type="button" className={styles.deleteSetBtn} onClick={() => setConfirmDelete(true)} disabled={isLoading}>
                <Trash2 size={16} /> Delete courts
              </button>
            )}
            <button type="button" className={styles.cancelBtn} onClick={onClose}>Cancel</button>
            <button type="submit" className={styles.saveBtn} disabled={isLoading}>
              <Save size={18} className={styles.saveIcon} />
              {isLoading ? 'Saving…' : editing ? 'Save changes' : `Create ${count || 0} courts`}
            </button>
          </div>
        </form>
      </div>
      <ConfirmationModal
        isOpen={confirmDelete}
        title="Delete all these courts?"
        message="Every court in this set and its open slots are removed. Courts that have ever been booked cannot be deleted; switch them off instead."
        confirmLabel="Delete courts"
        cancelLabel="Keep them"
        onConfirm={handleDelete}
        onCancel={() => setConfirmDelete(false)}
      />
    </div>
  );
};

export default CourtSetModal;
