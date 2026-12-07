import React, { useState } from 'react';
import { X, Camera, Trash2, Save, AlertCircle } from 'lucide-react';
import { turfService } from '../../../../services/turfService';
import styles from '../../OwnerTurfs/OwnerTurfs.module.css'; // Reuse dashboard styles
import { resolveImageUrl } from '../../../../utils/imageUrl';
import { apiErrorMessage } from '../../../../utils/apiError';
import { isCourtSetSport } from '../../../../utils/courtSets';
import type { Court } from '../../../../types/venue';

interface CourtModalProps {
  turfId: string;
  court?: Court | null;
  onClose: () => void;
  onRefresh: () => void;
  /** Offered for a new tennis / pickleball / badminton court: add many courts at once as a court set instead. */
  onUseCourtSet?: () => void;
}

const CourtModal: React.FC<CourtModalProps> = ({ turfId, court, onClose, onRefresh, onUseCourtSet }) => {
  const sanitizePrice = (value: string) => value.replace(/[^\d]/g, '');

  const [formData, setFormData] = useState(() => ({
    name: court?.name || '',
    type: (court?.type || 'FOOTBALL') as string,
    pricePerHour: court?.pricePerHour?.toString() || '',
    weekendPricePerHour: court?.weekendPricePerHour?.toString() || '',
    allowHalfCourtBooking: Boolean(court?.allowHalfCourtBooking),
    halfCourtPricePerHour: court?.halfCourtPricePerHour?.toString() || '',
    halfCourtWeekendPricePerHour: court?.halfCourtWeekendPricePerHour?.toString() || ''
  }));
  const [images, setImages] = useState<File[]>([]);
  const [previews, setPreviews] = useState<string[]>([]);
  const [existingImages, setExistingImages] = useState<string[]>(court?.images || []);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');

  const handleImageChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files) {
      const selectedFiles = Array.from(e.target.files);
      setImages(prev => [...prev, ...selectedFiles]);
      
      const newPreviews = selectedFiles.map(file => URL.createObjectURL(file));
      setPreviews(prev => [...prev, ...newPreviews]);
    }
  };

  const removeNewImage = (index: number) => {
    setImages(prev => prev.filter((_, i) => i !== index));
    setPreviews(prev => prev.filter((_, i) => i !== index));
  };

  const removeExistingImage = (index: number) => {
    setExistingImages(prev => prev.filter((_, i) => i !== index));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    setError('');

    try {
      const data = new FormData();
      data.append('name', formData.name);
      data.append('type', formData.type);
      data.append('pricePerHour', formData.pricePerHour);
      if (formData.weekendPricePerHour) {
        data.append('weekendPricePerHour', formData.weekendPricePerHour);
      }
      data.append('allowHalfCourtBooking', String(formData.allowHalfCourtBooking));
      if (formData.allowHalfCourtBooking) {
        data.append('halfCourtPricePerHour', formData.halfCourtPricePerHour);
        if (formData.halfCourtWeekendPricePerHour) {
          data.append('halfCourtWeekendPricePerHour', formData.halfCourtWeekendPricePerHour);
        }
      }
      
      images.forEach(img => data.append('images', img));
      existingImages.forEach(img => data.append('existingImages', img));

      if (court) {
        await turfService.updateCourt(court.id, data);
      } else {
        await turfService.addCourt(turfId, data);
      }

      onRefresh();
      onClose();
    } catch (err) {
      setError(apiErrorMessage(err, 'Failed to save court details.'));
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className={styles.modalOverlay}>
      <div className={`${styles.modalContent} ${styles.modalNarrow}`}>
        <div className={styles.modalHeader}>
          <h2>{court ? 'Edit court' : 'Add court'}</h2>
          <button type="button" onClick={onClose} className={styles.closeBtn} aria-label="Close court form"><X size={24} /></button>
        </div>

        {error && (
          <div className={`${styles.errorAlert} ${styles.errorAlertSpaced}`}>
            <AlertCircle size={18} /> {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className={styles.formContainer}>
          <div className={`${styles.formGrid} ${styles.singleColumnGrid}`}>
            <div className={styles.inputGroup}>
              <label>Court name</label>
              <input 
                type="text" 
                value={formData.name} 
                onChange={e => setFormData({...formData, name: e.target.value})}
                placeholder="e.g. Main Football Arena"
                minLength={2}
                maxLength={100}
                required 
              />
            </div>

            <div className={styles.inputGroup}>
              <label>Court type</label>
              <select 
                value={formData.type} 
                onChange={e => setFormData({...formData, type: e.target.value})}
                required
              >
                <option value="FOOTBALL">Football</option>
                <option value="CRICKET">Cricket</option>
                <option value="CRICKET_FOOTBALL">Cricket/Football</option>
                <option value="TENNIS">Tennis</option>
                <option value="PICKLEBALL">Pickleball</option>
                <option value="BADMINTON">Badminton</option>
              </select>
            </div>

            {!court && onUseCourtSet && isCourtSetSport(formData.type) && (
              <div className={styles.setHintBox}>
                <p>Have several {formData.type.toLowerCase()} courts? Add them all at once as a court set: priced together, scheduled together, and players book any free court.</p>
                <button type="button" onClick={onUseCourtSet}>Add as a court set</button>
              </div>
            )}

            <div className={styles.priceGrid}>
              <div className={styles.inputGroup}>
                <label>Standard price (Rs/hr)</label>
                <input 
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  value={formData.pricePerHour} 
                  onChange={e => setFormData({...formData, pricePerHour: sanitizePrice(e.target.value)})}
                  placeholder="1000"
                  required 
                />
              </div>
              <div className={styles.inputGroup}>
                <label>Weekend price (Rs/hr)</label>
                <input 
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  value={formData.weekendPricePerHour} 
                  onChange={e => setFormData({...formData, weekendPricePerHour: sanitizePrice(e.target.value)})}
                  placeholder="1200"
                />
              </div>
            </div>

            <div className={styles.inlineToggleRow}>
              <div>
                <label>Half court booking</label>
                <p>Allow two half-court bookings in the same time slot.</p>
              </div>
              <button
                type="button"
                className={`${styles.toggleSwitch} ${formData.allowHalfCourtBooking ? styles.toggleSwitchOn : ''}`}
                onClick={() => setFormData(prev => ({ ...prev, allowHalfCourtBooking: !prev.allowHalfCourtBooking }))}
                aria-pressed={formData.allowHalfCourtBooking}
              >
                <span />
              </button>
            </div>

            {formData.allowHalfCourtBooking && (
              <div className={styles.priceGrid}>
                <div className={styles.inputGroup}>
                  <label>Half court price (Rs/hr)</label>
                  <input
                    type="text"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    value={formData.halfCourtPricePerHour}
                    onChange={e => setFormData({...formData, halfCourtPricePerHour: sanitizePrice(e.target.value)})}
                    placeholder="600"
                    required
                  />
                </div>
                <div className={styles.inputGroup}>
                  <label>Half court weekend (Rs/hr)</label>
                  <input
                    type="text"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    value={formData.halfCourtWeekendPricePerHour}
                    onChange={e => setFormData({...formData, halfCourtWeekendPricePerHour: sanitizePrice(e.target.value)})}
                    placeholder="700"
                  />
                </div>
              </div>
            )}

            <div className={`${styles.uploadSection} ${styles.uploadSectionCompact}`}>
              <label className={styles.uploadText}>Court photos</label>
              <div className={`${styles.imageGrid} ${styles.imageGridCompact}`}>
                {existingImages.map((img, idx) => (
                  <div key={idx} className={styles.imagePreviewCard}>
                    <img src={resolveImageUrl(img)} alt="Existing" />
                    <button type="button" onClick={() => removeExistingImage(idx)} className={`${styles.overlayActionBtn} ${styles.overlayCornerBtn}`}>
                      <Trash2 size={16} />
                    </button>
                  </div>
                ))}
                {previews.map((url, idx) => (
                  <div key={idx} className={styles.imagePreviewCard}>
                    <img src={url} alt="New photo preview" />
                    <button type="button" onClick={() => removeNewImage(idx)} className={`${styles.overlayActionBtn} ${styles.overlayCornerBtn}`}>
                      <Trash2 size={16} />
                    </button>
                  </div>
                ))}
                <label className={`${styles.fileUpload} ${styles.fileUploadCompact}`}>
                  <Camera size={24} />
                  <span>Add photo</span>
                  <input type="file" multiple accept="image/*" onChange={handleImageChange} />
                </label>
              </div>
            </div>
          </div>

          <div className={styles.modalFooter}>
            <button type="button" className={styles.cancelBtn} onClick={onClose}>Cancel</button>
            <button type="submit" className={styles.saveBtn} disabled={isLoading}>
              <Save size={18} className={styles.saveIcon} />
              {isLoading ? 'Saving…' : court ? 'Save court' : 'Add court'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export default CourtModal;
