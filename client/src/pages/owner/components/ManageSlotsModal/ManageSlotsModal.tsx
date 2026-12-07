import React, { useCallback, useEffect, useRef, useState } from 'react';
import styles from './ManageSlotsModal.module.css';
import { turfService } from '../../../../services/turfService';
import api from '../../../../services/api';
import { X, Calendar, CalendarOff, CalendarDays, Plus } from 'lucide-react';
import { formatTime } from '../../../../utils/formatTime';
import { formatDate, toIsoDateKey } from '../../../../utils/formatDate';
import { LocalizationProvider } from '@mui/x-date-pickers/LocalizationProvider';
import { AdapterDayjs } from '@mui/x-date-pickers/AdapterDayjs';
import { TimePicker } from '@mui/x-date-pickers/TimePicker';
import dayjs, { type Dayjs } from 'dayjs';
import { apiErrorMessage } from '../../../../utils/apiError';
import { compareCourtNames, slotBoard, slotBoardDates } from '../../../../utils/courtSets';
import { useEscapeKey } from '../../../../hooks/useEscapeKey';
import { useNow } from '../../../../hooks/useNow';
import { rupees } from '../../../../utils/money';
import type { Court, CourtSet, Slot, Turf } from '../../../../types/venue';

/** One court, or every court of a court set (many identical tennis / pickleball courts). */
type ManageSlotsModalProps = ({ courtId: string; courtSetId?: undefined } | { courtSetId: string; courtId?: undefined }) & {
  onClose: () => void;
  onRefresh: () => void;
};

const isoToDisplayDate = (date: string) => {
  if (!date) return '';
  const [year, month, day] = date.split('-');
  if (!year || !month || !day) return '';
  return `${day}/${month}/${year}`;
};

const displayToIsoDate = (date: string) => {
  const match = date.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (!match) return '';

  const [, day, month, year] = match;
  const iso = `${year}-${month}-${day}`;
  const parsed = new Date(`${iso}T00:00:00`);
  const isValid =
    !Number.isNaN(parsed.getTime()) &&
    parsed.getFullYear() === Number(year) &&
    parsed.getMonth() + 1 === Number(month) &&
    parsed.getDate() === Number(day);

  return isValid ? iso : '';
};

const normalizeDisplayDate = (value: string) => {
  const digits = value.replace(/\D/g, '').slice(0, 8);
  const day = digits.slice(0, 2);
  const month = digits.slice(2, 4);
  const year = digits.slice(4, 8);
  return [day, month, year].filter(Boolean).join('/');
};

const toTimePickerValue = (time: string): Dayjs | null => {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(time);
  if (!match) return null;

  return dayjs()
    .hour(Number(match[1]))
    .minute(Number(match[2]))
    .second(0)
    .millisecond(0);
};

type DateInputProps = {
  value: string;
  isoValue: string;
  onTextChange: (value: string) => void;
  onPickerChange: (isoValue: string) => void;
  required?: boolean;
};

const DateInput: React.FC<DateInputProps> = ({ value, isoValue, onTextChange, onPickerChange, required = false }) => {
  const pickerRef = useRef<HTMLInputElement>(null);

  const openPicker = () => {
    const picker = pickerRef.current as (HTMLInputElement & { showPicker?: () => void }) | null;
    if (!picker) return;

    if (picker.showPicker) {
      picker.showPicker();
      return;
    }

    picker.click();
  };

  return (
    <div className={styles.dateInputWrapper}>
      <input
        type="text"
        aria-label="Date in day month year format"
        inputMode="numeric"
        placeholder="dd/mm/yyyy"
        value={value}
        onChange={e => onTextChange(e.target.value)}
        pattern="\d{2}/\d{2}/\d{4}"
        maxLength={10}
        required={required}
      />
      <button type="button" className={styles.datePickerButton} onClick={openPicker} aria-label="Pick date">
        <Calendar size={18} />
      </button>
      <input
        ref={pickerRef}
        type="date"
        className={styles.nativeDateInput}
        value={isoValue}
        onChange={e => onPickerChange(e.target.value)}
        tabIndex={-1}
        aria-hidden="true"
        aria-label="Choose date"
      />
    </div>
  );
};

const ManageSlotsModal: React.FC<ManageSlotsModalProps> = ({ courtId, courtSetId, onClose, onRefresh }) => {
  const [activeTab, setActiveTab] = useState<'VIEW' | 'GENERATE' | 'AVAILABILITY'>('VIEW');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');
  const [successMessage, setSuccessMessage] = useState('');
  const [singleCourt, setSingleCourt] = useState<Court | null>(null);
  // Court set mode: "Existing" shows one court at a time; Generate and Availability apply to all or the chosen courts.
  const [courtSet, setCourtSet] = useState<CourtSet | null>(null);
  const [setCourts, setSetCourts] = useState<Court[]>([]);
  const [applyTo, setApplyTo] = useState<string[]>([]);
  // Prices and the Generate preview use the set's first court (every court of a set has the same price).
  const court = courtSetId ? setCourts[0] || null : singleCourt;
  /** The courts the Schedule board shows as columns. */
  const boardCourts = courtSetId ? setCourts : singleCourt ? [singleCourt] : [];
  const [selectedExistingDate, setSelectedExistingDate] = useState('');
  /** Slot being blocked / reopened right now. */
  const [busySlotId, setBusySlotId] = useState<string | null>(null);
  const jumpRef = useRef<HTMLInputElement>(null);
  const now = useNow();
  // Escape closes the Schedule tab only: the Add slots form has pickers that use Escape themselves.
  useEscapeKey(onClose, activeTab === 'VIEW');

  // Availability state
  const [availData, setAvailData] = useState({
    holidayDate: '',
  });

  const fetchCourtDetails = useCallback(() => api.get<Turf[]>('/turfs/my-turfs')
    .then(({ data: allTurfs }) => {
      const allCourts = allTurfs.flatMap((t) => t.courts || []);
      if (courtSetId) {
        setCourtSet(allTurfs.flatMap((t) => t.courtSets || []).find((item) => item.id === courtSetId) || null);
        setSetCourts(allCourts.filter((item) => item.courtSetId === courtSetId).sort((a, b) => compareCourtNames(a.name, b.name)));
        return;
      }
      const foundCourt = allCourts.find((item) => item.id === courtId);
      if (foundCourt) setSingleCourt(foundCourt);
    })
    .catch((err) => {
      console.error('Failed to fetch court details', err);
      setError('Could not load this court’s slots. Close the manager and try again.');
    }), [courtId, courtSetId]);

  useEffect(() => {
    void fetchCourtDetails();
  }, [fetchCourtDetails]);

  // Generation state
  const [genData, setGenData] = useState({
    startDate: '',
    endDate: '',
    daysOfWeek: [1, 2, 3, 4, 5, 6, 0],
    startTime: '09:00',
    endTime: '22:00',
    durationMinutes: 60
  });

  const [displayDates, setDisplayDates] = useState({
    startDate: '',
    endDate: '',
    holidayDate: '',
    existingDate: '',
  });

  // Automated pricing based on court

  const [isPreviewWeekend, setIsPreviewWeekend] = useState(false);

  const calculatePreviewSlots = () => {
    const slots = [];
    const parseTime = (timeStr: string) => {
      const [h, m] = timeStr.split(':').map(Number);
      return h * 60 + m;
    };
    const formatPreviewTime = (totalMinutes: number) => {
      const hours = Math.floor(totalMinutes / 60).toString().padStart(2, '0');
      const minutes = (totalMinutes % 60).toString().padStart(2, '0');
      return formatTime(`${hours}:${minutes}`);
    };

    const startMins = parseTime(genData.startTime);
    const endMins = parseTime(genData.endTime);
    let currentMins = startMins;

    while (currentMins + genData.durationMinutes <= endMins) {
      slots.push({
        start: formatPreviewTime(currentMins),
        end: formatPreviewTime(currentMins + genData.durationMinutes),
        price: Math.round(((isPreviewWeekend ? (court?.weekendPricePerHour || court?.pricePerHour) : court?.pricePerHour) || 0)
          * genData.durationMinutes / 60 * 100) / 100
      });
      currentMins += genData.durationMinutes;
    }
    return slots;
  };

  const previewSlots = calculatePreviewSlots();

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    setError('');
    setSuccessMessage('');

    try {
      if (!genData.startDate || !genData.endDate) {
        setError('Please enter dates in DD/MM/YYYY format.');
        setIsLoading(false);
        return;
      }

      if (!genData.startTime || !genData.endTime) {
        setError('Please select a daily start time and end time.');
        setIsLoading(false);
        return;
      }

      if (genData.startTime >= genData.endTime) {
        setError('Daily end time must be after daily start time.');
        setIsLoading(false);
        return;
      }

      if (genData.startDate > genData.endDate) {
        setError('End date must be the same as or later than start date.');
        setIsLoading(false);
        return;
      }

      if (genData.daysOfWeek.length === 0) {
        setError('Select at least one day of the week.');
        setIsLoading(false);
        return;
      }

      if (courtSetId) await turfService.bulkAddSetSlots(courtSetId, { ...genData, ...(applyTo.length ? { courtIds: applyTo } : {}) });
      else if (courtId) await turfService.bulkAddSlots(courtId, genData);
      onRefresh();
      onClose();
    } catch (err) {
      setError(apiErrorMessage(err, 'Failed to generate slots.'));
    } finally {
      setIsLoading(false);
    }
  };

  const toggleDay = (day: number) => {
    if (genData.daysOfWeek.includes(day)) {
      setGenData(prev => ({ ...prev, daysOfWeek: prev.daysOfWeek.filter(d => d !== day) }));
    } else {
      setGenData(prev => ({ ...prev, daysOfWeek: [...prev.daysOfWeek, day] }));
    }
  };

  /** Blocks an open slot or reopens a blocked one. It is undone with another click, so there is no confirm step. */
  const handleToggleStatus = async (slotId: string, currentStatus: string) => {
    if (currentStatus === 'BOOKED' || currentStatus === 'PARTIALLY_BOOKED' || busySlotId) return;
    setError('');
    setSuccessMessage('');
    setBusySlotId(slotId);
    try {
      await turfService.toggleSlotStatus(slotId, currentStatus === 'AVAILABLE' ? 'BLOCKED' : 'AVAILABLE');
      await fetchCourtDetails();
      onRefresh();
    } catch (err) {
      setError(apiErrorMessage(err, 'Could not update this slot. Please try again.'));
    } finally {
      setBusySlotId(null);
    }
  };

  const handleHoliday = async () => {
    if (!availData.holidayDate) {
      setError('Please enter a date in DD/MM/YYYY format.');
      return;
    }

    setIsLoading(true);
    setError('');
    setSuccessMessage('');
    try {
      if (courtSetId) await turfService.setSetHoliday(courtSetId, availData.holidayDate, applyTo);
      else if (courtId) await turfService.setHolidayMode(courtId, availData.holidayDate);
      await fetchCourtDetails();
      onRefresh();
      setSuccessMessage('Holiday availability updated.');
    } catch (err) {
      setError(apiErrorMessage(err, 'Action failed.'));
    } finally {
      setIsLoading(false);
    }
  };

  const daysLabel = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const existingDates = slotBoardDates(boardCourts);
  const todayIso = toIsoDateKey(new Date());
  const activeExistingDate = selectedExistingDate || existingDates.find((date) => date >= todayIso) || existingDates[0] || '';
  const boardRows = activeExistingDate ? slotBoard(boardCourts, activeExistingDate) : [];
  const dayCounts = boardRows.flatMap((row) => row.cells).reduce((counts, slot) => {
    if (!slot) return counts;
    // "Open" counts only slots players can still book, not ones whose time has passed.
    if (slot.status === 'AVAILABLE') counts.open += Date.parse(slot.startTimeUTC) > now ? 1 : 0;
    else if (slot.status === 'BLOCKED') counts.blocked += 1;
    else counts.booked += 1;
    return counts;
  }, { open: 0, booked: 0, blocked: 0 });

  const handleDateFieldChange = (field: 'startDate' | 'endDate' | 'holidayDate', value: string) => {
    const displayDate = normalizeDisplayDate(value);
    const isoDate = displayToIsoDate(displayDate);

    setError('');
    setSuccessMessage('');
    setDisplayDates(prev => ({ ...prev, [field]: displayDate }));

    if (field === 'holidayDate') {
      setAvailData(prev => ({ ...prev, holidayDate: isoDate }));
      return;
    }

    setGenData(prev => ({ ...prev, [field]: isoDate }));
  };

  const handleDatePickerChange = (field: 'startDate' | 'endDate' | 'holidayDate', isoDate: string) => {
    setError('');
    setSuccessMessage('');
    setDisplayDates(prev => ({ ...prev, [field]: isoToDisplayDate(isoDate) }));

    if (field === 'holidayDate') {
      setAvailData(prev => ({ ...prev, holidayDate: isoDate }));
      return;
    }

    setGenData(prev => ({ ...prev, [field]: isoDate }));
  };

  const openJumpPicker = () => {
    const picker = jumpRef.current as (HTMLInputElement & { showPicker?: () => void }) | null;
    if (picker?.showPicker) picker.showPicker();
    else picker?.click();
  };

  const cellLabel = (slot: Slot) => {
    if (slot.status === 'AVAILABLE') return 'Open';
    if (slot.status === 'BLOCKED') return 'Blocked';
    if (slot.status === 'PARTIALLY_BOOKED') return '½ booked';
    return 'Booked';
  };

  const cellClass = (slot: Slot) => {
    if (slot.status === 'AVAILABLE') return styles.cellOpen;
    if (slot.status === 'BLOCKED') return styles.cellBlocked;
    if (slot.status === 'PARTIALLY_BOOKED') return styles.cellHalf;
    return styles.cellBooked;
  };

  const weekday = (date: string) => new Date(`${date}T12:00:00Z`).toLocaleDateString('en-IN', { weekday: 'short', timeZone: 'UTC' });
  const monthShort = (date: string) => new Date(`${date}T12:00:00Z`).toLocaleDateString('en-IN', { month: 'short', timeZone: 'UTC' });

  return (
    <div className={styles.modalOverlay}>
      <div className={styles.modalContent}>
        <div className={styles.modalHeader}>
          <div>
            <span className={styles.headerEyebrow}>Manage slots</span>
            <h2>{courtSet ? courtSet.name : court?.name || ''}</h2>
            <p>
              {courtSet
                ? `${courtSet.type?.charAt(0)}${courtSet.type?.slice(1).toLowerCase()} · ${setCourts.length} court${setCourts.length === 1 ? '' : 's'}`
                : court?.type && court.type.toLowerCase() !== String(court.name || '').trim().toLowerCase()
                  ? `${court.type.charAt(0)}${court.type.slice(1).toLowerCase()}`
                  : 'Schedule, add slots and block days'}
            </p>
          </div>
          <button type="button" onClick={onClose} className={styles.closeBtn} aria-label="Close slot manager"><X size={20} /></button>
        </div>

        <div className={styles.tabs} role="tablist" aria-label="Manage slot views">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'VIEW'}
            onClick={() => setActiveTab('VIEW')}
            className={`${styles.tabBtn} ${activeTab === 'VIEW' ? styles.tabActive : ''}`}
          >
            <CalendarDays size={16} /> Schedule
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'GENERATE'}
            onClick={() => setActiveTab('GENERATE')}
            className={`${styles.tabBtn} ${activeTab === 'GENERATE' ? styles.tabActive : ''}`}
          >
            <Plus size={16} /> Add slots
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'AVAILABILITY'}
            onClick={() => setActiveTab('AVAILABILITY')}
            className={`${styles.tabBtn} ${activeTab === 'AVAILABILITY' ? styles.tabActive : ''}`}
          >
            <CalendarOff size={16} /> Block a day
          </button>
        </div>

        <div className={styles.formContainer}>
          {error && <div className={styles.errorAlert} role="alert">{error}</div>}
          {successMessage && <div className={styles.successMessage} role="status">{successMessage}</div>}

          {courtSetId && setCourts.length > 0 && activeTab !== 'VIEW' && (
            <div className={`${styles.inputGroup} ${styles.courtPicker}`}>
              <label>Apply to</label>
              <div className={styles.chipGrid}>
                <button type="button" className={`${styles.chip} ${applyTo.length === 0 ? styles.chipActive : ''}`} onClick={() => setApplyTo([])}>
                  All courts
                </button>
                {setCourts.map((c) => {
                  const on = applyTo.includes(c.id);
                  return (
                    <button
                      type="button"
                      key={c.id}
                      aria-pressed={on}
                      className={`${styles.chip} ${on ? styles.chipActive : ''}`}
                      onClick={() => setApplyTo((ids) => (on ? ids.filter((id) => id !== c.id) : [...ids, c.id]))}
                    >
                      {c.name}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {activeTab === 'VIEW' && (
            <div className={styles.schedule}>
              {existingDates.length === 0 ? (
                <div className={styles.emptySlotState}>
                  <Calendar size={40} />
                  <p>No upcoming slots yet.</p>
                  <button type="button" className={`${styles.submitBtn} ${styles.submitInline}`} onClick={() => setActiveTab('GENERATE')}>
                    <Plus size={16} /> Add slots
                  </button>
                </div>
              ) : (
                <>
                  <div className={styles.dateBar}>
                    <div className={styles.datePills} role="tablist" aria-label="Day">
                      {existingDates.map((date) => {
                        const active = date === activeExistingDate;
                        return (
                          <button
                            type="button"
                            role="tab"
                            aria-selected={active}
                            key={date}
                            className={`${styles.datePill} ${active ? styles.datePillActive : ''}`}
                            onClick={() => setSelectedExistingDate(date)}
                          >
                            <span>{date === todayIso ? 'Today' : weekday(date)}</span>
                            <strong>{Number(date.slice(-2))}</strong>
                          </button>
                        );
                      })}
                    </div>
                    <div className={styles.jump}>
                      <button type="button" className={styles.jumpBtn} onClick={openJumpPicker} aria-label="Jump to a date" title="Jump to a date">
                        <Calendar size={16} />
                      </button>
                      <input
                        ref={jumpRef}
                        type="date"
                        className={styles.nativeDateInput}
                        value={activeExistingDate}
                        onChange={(e) => e.target.value && setSelectedExistingDate(e.target.value)}
                        tabIndex={-1}
                        aria-hidden="true"
                      />
                    </div>
                  </div>

                  <div className={styles.dayHead}>
                    <h3>{weekday(activeExistingDate)}, {Number(activeExistingDate.slice(-2))} {monthShort(activeExistingDate)}</h3>
                    <div className={styles.dayCounts}>
                      <span><i className={styles.dotOpen} /> {dayCounts.open} open</span>
                      <span><i className={styles.dotBooked} /> {dayCounts.booked} booked</span>
                      <span><i className={styles.dotBlocked} /> {dayCounts.blocked} blocked</span>
                    </div>
                  </div>

                  {boardRows.length === 0 ? (
                    <div className={styles.noExistingSlotsForDate}>
                      <Calendar size={22} />
                      <div>
                        <strong>No slots on {formatDate(`${activeExistingDate}T00:00:00`) || 'this date'}</strong>
                        <p>Pick another day, or add slots for this one.</p>
                      </div>
                    </div>
                  ) : (
                    <div className={styles.boardWrap}>
                      <table className={styles.board}>
                        <thead>
                          <tr>
                            <th scope="col" className={styles.timeCol}>Time</th>
                            {boardCourts.map((c) => (
                              <th scope="col" key={c.id} className={c.status !== 'ACTIVE' ? styles.pausedCol : ''}>
                                {courtSetId ? c.name : 'Status'}
                                {c.status !== 'ACTIVE' && <small>Paused</small>}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {boardRows.map((row) => (
                            <tr key={row.start}>
                              <th scope="row" className={styles.timeCol}>
                                {formatTime(row.start)}
                                <small>{formatTime(row.end)}</small>
                              </th>
                              {row.cells.map((slot, index) => {
                                const courtName = boardCourts[index]?.name;
                                if (!slot) return <td key={index}><span className={styles.cellNone} aria-label={`${courtName}: no slot`}>–</span></td>;
                                const isPast = Date.parse(slot.startTimeUTC) <= now;
                                const locked = isPast || slot.status === 'BOOKED' || slot.status === 'PARTIALLY_BOOKED';
                                const paused = boardCourts[index]?.status !== 'ACTIVE';
                                return (
                                  <td key={slot.id}>
                                    <button
                                      type="button"
                                      className={`${styles.cell} ${cellClass(slot)} ${isPast ? styles.cellPast : paused ? styles.cellPaused : ''}`}
                                      onClick={() => handleToggleStatus(slot.id, slot.status)}
                                      disabled={locked || Boolean(busySlotId)}
                                      aria-busy={busySlotId === slot.id}
                                      aria-label={`${courtName}, ${formatTime(row.start)}: ${cellLabel(slot)}${isPast ? ', passed' : locked ? '' : slot.status === 'AVAILABLE' ? '. Click to block' : '. Click to reopen'}`}
                                      title={isPast ? 'This time has passed' : locked ? 'Booked slots cannot be changed' : slot.status === 'AVAILABLE' ? 'Click to block' : 'Click to reopen'}
                                    >
                                      {busySlotId === slot.id ? '…' : cellLabel(slot)}
                                    </button>
                                  </td>
                                );
                              })}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                  <p className={styles.boardHint}>Click an open slot to block it, or a blocked one to reopen it. Booked slots can't be changed.{boardCourts.some((c) => c.status !== 'ACTIVE') ? ' Faded columns are paused courts, which players can’t book.' : ''}</p>
                </>
              )}
            </div>
          )}

          {activeTab === 'GENERATE' && (
            <div className={styles.generateLayout}>
              <form onSubmit={handleGenerate} className={styles.formStack}>
                <div className={styles.formGrid}>
                  <div className={styles.inputGroup}>
                    <label>Start date</label>
                    <DateInput
                      value={displayDates.startDate || isoToDisplayDate(genData.startDate)}
                      isoValue={genData.startDate}
                      onTextChange={value => handleDateFieldChange('startDate', value)}
                      onPickerChange={value => handleDatePickerChange('startDate', value)}
                      required
                    />
                  </div>
                  <div className={styles.inputGroup}>
                    <label>End date</label>
                    <DateInput
                      value={displayDates.endDate || isoToDisplayDate(genData.endDate)}
                      isoValue={genData.endDate}
                      onTextChange={value => handleDateFieldChange('endDate', value)}
                      onPickerChange={value => handleDatePickerChange('endDate', value)}
                      required
                    />
                  </div>

                  <div className={`${styles.inputGroup} ${styles.fullSpan}`}>
                    <label>Days of the week</label>
                    <div className={styles.chipGrid}>
                      {daysLabel.map((lbl, i) => (
                        <button type="button" key={i} onClick={() => toggleDay(i)}
                          className={`${styles.chip} ${genData.daysOfWeek.includes(i) ? styles.chipActive : ''}`}>
                          {lbl}
                        </button>
                      ))}
                    </div>
                  </div>

                  <LocalizationProvider dateAdapter={AdapterDayjs}>
                    <div className={styles.inputGroup}>
                      <label>Daily start time</label>
                      <TimePicker
                        ampm
                        format="hh:mm A"
                        value={toTimePickerValue(genData.startTime)}
                        onChange={value => {
                          if (!value) {
                            setGenData(prev => ({ ...prev, startTime: '' }));
                          } else if (value.isValid()) {
                            setGenData(prev => ({ ...prev, startTime: value.format('HH:mm') }));
                          }
                        }}
                        slotProps={{
                          textField: { size: 'small', fullWidth: true, required: true },
                          popper: { sx: { zIndex: 2101 } },
                          dialog: { sx: { zIndex: 2101 } },
                        }}
                      />
                    </div>
                    <div className={styles.inputGroup}>
                      <label>Daily end time</label>
                      <TimePicker
                        ampm
                        format="hh:mm A"
                        value={toTimePickerValue(genData.endTime)}
                        onChange={value => {
                          if (!value) {
                            setGenData(prev => ({ ...prev, endTime: '' }));
                          } else if (value.isValid()) {
                            setGenData(prev => ({ ...prev, endTime: value.format('HH:mm') }));
                          }
                        }}
                        slotProps={{
                          textField: { size: 'small', fullWidth: true, required: true },
                          popper: { sx: { zIndex: 2101 } },
                          dialog: { sx: { zIndex: 2101 } },
                        }}
                      />
                    </div>
                  </LocalizationProvider>

                  <div className={styles.inputGroup}>
                    <label>Slot length</label>
                    <select value={genData.durationMinutes} onChange={e => setGenData({ ...genData, durationMinutes: parseInt(e.target.value) })}>
                      <option value={30}>30 min</option>
                      <option value={60}>1 hour</option>
                      <option value={90}>1.5 hours</option>
                      <option value={120}>2 hours</option>
                    </select>
                  </div>
                  <div className={styles.inputGroup}>
                    <label>Price</label>
                    <div className={styles.pricingNote}>
                      {rupees(court?.pricePerHour)}/hr weekdays · {rupees(court?.weekendPricePerHour || court?.pricePerHour)}/hr weekends
                    </div>
                  </div>
                </div>

                <button type="submit" className={styles.submitBtn} disabled={isLoading}>
                  {isLoading ? 'Adding slots…' : `Add ${previewSlots.length} slot${previewSlots.length === 1 ? '' : 's'} a day${courtSetId ? ` to ${applyTo.length || setCourts.length} court${(applyTo.length || setCourts.length) === 1 ? '' : 's'}` : ''}`}
                </button>
              </form>

              <div className={styles.previewSection}>
                <div className={styles.previewHeader}>
                  <h3>Each day <span className={styles.previewCount}>{previewSlots.length} slots</span></h3>
                  <div className={styles.previewToggle}>
                    <button type="button" className={`${styles.toggleBtn} ${!isPreviewWeekend ? styles.toggleBtnActive : ''}`} onClick={() => setIsPreviewWeekend(false)}>Weekday</button>
                    <button type="button" className={`${styles.toggleBtn} ${isPreviewWeekend ? styles.toggleBtnActive : ''}`} onClick={() => setIsPreviewWeekend(true)}>Weekend</button>
                  </div>
                </div>
                <ul className={styles.previewList}>
                  {previewSlots.map((ps, idx) => (
                    <li key={idx}>
                      {/* Already formatted by calculatePreviewSlots; formatting "1:00 PM" again read it as 1 AM. */}
                      <span>{ps.start} – {ps.end}</span>
                      <strong>{rupees(ps.price)}</strong>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          )}

          {activeTab === 'AVAILABILITY' && (
            <div className={styles.availabilityStack}>
              <div className={styles.holidayPanel}>
                <h3 className={styles.holidayTitle}>
                  <CalendarOff size={20} /> Block a whole day
                </h3>
                <p className={styles.holidayCopy}>
                  {courtSetId
                    ? `Closes every slot that day on ${applyTo.length ? `${applyTo.length} chosen court${applyTo.length === 1 ? '' : 's'}` : 'all courts'}. A day with bookings can't be blocked until they're cancelled.`
                    : "Closes every slot that day, for a holiday or maintenance. A day with bookings can't be blocked until they're cancelled."}
                </p>
                <div className={styles.holidayActions}>
                  <div className={`${styles.inputGroup} ${styles.holidayInput}`}>
                    <label>Date</label>
                    <DateInput
                      value={displayDates.holidayDate || isoToDisplayDate(availData.holidayDate)}
                      isoValue={availData.holidayDate}
                      onTextChange={value => handleDateFieldChange('holidayDate', value)}
                      onPickerChange={value => handleDatePickerChange('holidayDate', value)}
                    />
                  </div>
                  <button
                    type="button"
                    onClick={handleHoliday}
                    className={`${styles.submitBtn} ${styles.submitInline}`}
                    disabled={isLoading || !availData.holidayDate}
                  >
                    {isLoading ? 'Blocking…' : 'Block day'}
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

    </div>
  );
};

export default ManageSlotsModal;
