import { useState } from 'react';
import { ChevronDown, ChevronUp, Clock, Moon, Sun, Sunset } from 'lucide-react';
import { formatTime } from '../../utils/formatTime';
import { courtSetDetails, setDates, setTimesForDate, type CourtSet } from '../../utils/courtSets';
import DateSlider from './DateSlider';
import HappyHourNote from '../../components/offers/HappyHourNote';
import SlotOfferPrice from '../../components/offers/SlotOfferPrice';
import type { SlotOffer } from '../../services/offerService';
import styles from './TurfDetails.module.css';

/** "Any court" in the cart: the server books a free court of the set at this time. */
export type AnyCourtPick = { courtSetId: string; startTimeUTC: string; endTimeUTC: string; amount: number };

type PanelSlot = { id: string; startTimeUTC: string; endTimeUTC: string; status: string; price?: number | null; offer?: SlotOffer | null };
type PanelCourt = { id: string; name: string; status: string; slots?: PanelSlot[] };

const getHourInIndia = (dateInput: string) => Number(new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Kolkata', hour: '2-digit', hourCycle: 'h23',
}).formatToParts(new Date(dateInput)).find((part) => part.type === 'hour')?.value);

const DAY_PARTS = [
  { title: 'Morning', Icon: Sun, test: (h: number) => h < 12 },
  { title: 'Afternoon', Icon: Sunset, test: (h: number) => h >= 12 && h < 17 },
  { title: 'Evening', Icon: Moon, test: (h: number) => h >= 17 },
];

const timeRange = (start: string, end: string) => `${formatTime(start)} - ${formatTime(end)}`;

/**
 * Time-first booking for a court set (many identical tennis / pickleball courts): pick a date,
 * then a time; each time shows how many courts are free. "Book any free court" lets the server
 * assign one, or a specific court can be chosen.
 */
function CourtSetPanel<C extends PanelCourt>({ set, courts, now, rateForDate, amountForSlot, anyPicks, chosenSlotIds, onAddAny, onRemoveAny, onChooseCourt, onRemoveCourt }: {
  set: CourtSet;
  courts: C[];
  now: number;
  rateForDate: (court: C, date: string | null) => number;
  amountForSlot: (court: C, slot: PanelSlot) => number;
  anyPicks: AnyCourtPick[];
  chosenSlotIds: Set<string>;
  onAddAny: (pick: AnyCourtPick) => void;
  onRemoveAny: (startTimeUTC: string) => void;
  onChooseCourt: (court: C, slot: PanelSlot) => void;
  onRemoveCourt: (slotId: string) => void;
}) {
  const dates = setDates(courts, now);
  const [pickedDate, setPickedDate] = useState<string | null>(null);
  const [openStart, setOpenStart] = useState<string | null>(null);
  const date = pickedDate && dates.includes(pickedDate) ? pickedDate : dates[0] || null;
  const rows = date ? setTimesForDate(courts, date, now) : [];
  const activeCount = courts.filter((c) => c.status === 'ACTIVE').length;
  const anyCountAt = (start: string) => anyPicks.filter((p) => p.courtSetId === set.id && p.startTimeUTC === start).length;

  return (
    <>
      <div className={styles.price}>
        <span className={styles.amount}>Rs {courts[0] ? rateForDate(courts[0], date) : set.pricePerHour}</span>
        <span className={styles.priceLabel}>/ hour per court</span>
        <div className={styles.selectedCourtName}>
          {set.name}
          <small className={styles.setDetails}>{activeCount} court{activeCount === 1 ? '' : 's'} · {courtSetDetails(set)}</small>
        </div>
      </div>

      <div className={styles.slots}>
        <DateSlider
          dates={dates}
          selected={date}
          onSelect={(d) => { setPickedDate(d); setOpenStart(null); }}
          emptyText="No courts are open for online booking right now."
        />

        <h3>Available Times</h3>
        <p className={styles.slotSelectionHint}>Each time shows how many courts are free. Book any free court, or choose one.</p>
        <HappyHourNote slots={rows.flatMap((row) => row.free.map((f) => f.slot))} />
        {rows.length > 0 ? DAY_PARTS.map(({ title, Icon, test }) => {
          const partRows = rows.filter((row) => test(getHourInIndia(row.start)));
          if (!partRows.length) return null;
          return (
            <div className={styles.timeGroup} key={title}>
              <div className={styles.timeGroupTitle}><Icon size={16} /> {title}</div>
              <div className={styles.setTimeList}>
                {partRows.map((row) => {
                  const chosenHere = row.free.filter((f) => chosenSlotIds.has(f.slot.id));
                  const openCourts = row.free.filter((f) => !chosenSlotIds.has(f.slot.id));
                  const anyCount = anyCountAt(row.start);
                  const available = openCourts.length - anyCount;
                  const picked = anyCount + chosenHere.length;
                  const isOpen = openStart === row.start;
                  const sample = row.free[0];
                  const amount = sample ? amountForSlot(sample.court, sample.slot) : null;
                  const full = available <= 0 && picked === 0;
                  return (
                    <div key={row.start} className={`${styles.setTimeRow} ${picked > 0 ? styles.setTimeRowPicked : ''} ${full ? styles.unavailable : ''}`}>
                      <button
                        type="button"
                        className={styles.setTimeHead}
                        onClick={() => setOpenStart(isOpen ? null : row.start)}
                        disabled={full}
                        aria-expanded={isOpen}
                      >
                        <span className={styles.setTimeMain}>
                          <span className={styles.slotTime}>{timeRange(row.start, row.end)}</span>
                          <span className={styles.availabilityBar} aria-hidden="true">
                            <span style={{ width: `${row.total ? (Math.max(0, available) / row.total) * 100 : 0}%` }} />
                          </span>
                        </span>
                        <span className={styles.setTimeMeta}>
                          <strong className={full ? styles.setTimeFull : ''}>
                            {full ? 'Full' : picked ? `${picked} added` : `${available} of ${row.total} free`}
                          </strong>
                          {sample?.slot.offer && !full
                            ? <small><SlotOfferPrice offer={sample.slot.offer} bookingType="FULL" amount={amount} /></small>
                            : amount !== null && <small>Rs {amount.toLocaleString('en-IN')}</small>}
                        </span>
                        {isOpen ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
                      </button>

                      {isOpen && (
                        <div className={styles.setTimeExpand}>
                          <button
                            type="button"
                            className={styles.addSlotBtn}
                            disabled={available <= 0 || amount === null}
                            onClick={() => onAddAny({ courtSetId: set.id, startTimeUTC: row.start, endTimeUTC: row.end, amount: amount || 0 })}
                          >
                            {available > 0 ? 'Book any free court' : 'No more courts free'}
                          </button>
                          {row.free.length > 0 && (
                            <>
                              <p className={styles.setChooseLabel}>Or choose a court</p>
                              <div className={styles.setCourtChips}>
                                {row.free.map(({ court, slot }) => {
                                  const chosen = chosenSlotIds.has(slot.id);
                                  return (
                                    <button
                                      type="button"
                                      key={slot.id}
                                      aria-pressed={chosen}
                                      className={chosen ? styles.setCourtChipActive : ''}
                                      disabled={!chosen && available <= 0}
                                      onClick={() => (chosen ? onRemoveCourt(slot.id) : onChooseCourt(court, slot))}
                                    >
                                      {court.name}
                                    </button>
                                  );
                                })}
                              </div>
                            </>
                          )}
                          {anyCount > 0 && (
                            <button type="button" className={styles.setRemoveAny} onClick={() => onRemoveAny(row.start)}>
                              Remove {anyCount > 1 ? 'one ' : ''}&quot;any court&quot;
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          );
        }) : (
          <div className={styles.noSlotsNotice}>
            <Clock size={20} />
            <div>
              <strong>No times are open for online booking right now.</strong>
              <p>Try another date or check back later.</p>
            </div>
          </div>
        )}
      </div>
    </>
  );
}

export default CourtSetPanel;
