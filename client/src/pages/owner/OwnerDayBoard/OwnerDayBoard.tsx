/**
 * The owner's day board: every court of the venue across, the day's times down, and who has each
 * slot (online, walk-in, checked in, awaiting payment), what's blocked and what's open. Click a game
 * to check it in or find it in Bookings; click an open slot to add a walk-in there or block it;
 * click a blocked one to reopen it. Same as the app's Day board
 * (mobile/src/components/owner/DayBoard.tsx).
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Ban, CalendarX2, CheckCircle2, LayoutGrid, Lock, RotateCcw, Search, Unlock, X, Zap } from 'lucide-react';
import { bookingService } from '../../../services/bookingService';
import { turfService } from '../../../services/turfService';
import { apiErrorMessage } from '../../../utils/apiError';
import { formatTime } from '../../../utils/formatTime';
import { sportLabel } from '../../../utils/money';
import { useNow } from '../../../hooks/useNow';
import { useEscapeKey } from '../../../hooks/useEscapeKey';
import {
  boardCell, boardColumns, boardDates, boardRows, boardSummary, istKey, nowRow,
  type BoardBooking, type BoardColumn, type BoardSlot, type CellKind, type OwnerDay,
} from '../../../utils/dayBoard';
import styles from './OwnerDayBoard.module.css';

const REFRESH_MS = 60_000;
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const weekday = (key: string) => DAYS[new Date(`${key}T00:00:00Z`).getUTCDay()];
const dayNum = (key: string) => Number(key.slice(-2));
const month = (key: string) => MONTHS[Number(key.slice(5, 7)) - 1];

type Picked = { column: BoardColumn; slot: BoardSlot };

/** The court's sport, unless its name already says it ("Cricket"). */
const otherSport = (court: { name: string; type: string }) => {
  const sport = sportLabel(court.type);
  return court.name.toLowerCase().includes(sport.toLowerCase()) ? '' : sport;
};

interface Props {
  /** Open the walk-in form on this court, day and slot. */
  onWalkIn: (at: { courtId: string; date: string; slotId: string }) => void;
  /** Open Bookings searched for an entry code. */
  onFindBooking: (code: string) => void;
  /** Bumped after a walk-in is saved, so the board reloads. */
  refreshKey?: number;
}

const OwnerDayBoard: React.FC<Props> = ({ onWalkIn, onFindBooking, refreshKey = 0 }) => {
  const now = useNow(30_000);
  const todayKey = istKey(now);
  const [date, setDate] = useState(todayKey);
  const [day, setDay] = useState<OwnerDay | null>(null);
  const [error, setError] = useState('');
  const [picked, setPicked] = useState<Picked | null>(null);

  const load = useCallback(async (forDate: string) => {
    try {
      setDay(await bookingService.getOwnerDay(forDate));
      setError('');
    } catch (err) {
      setError(apiErrorMessage(err, 'Could not load the day board. Check your connection and try again.'));
    }
  }, []);

  // The chosen day, and again every minute while the board is open.
  useEffect(() => {
    // The loader only sets state after its await resolves.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load(date);
    const timer = window.setInterval(() => void load(date), REFRESH_MS);
    return () => window.clearInterval(timer);
  }, [load, date, refreshKey]);

  const turf = day?.date === date ? day.turfs[0] || null : null;
  const loading = !turf && !error && day?.date !== date;
  const columns = useMemo(() => boardColumns(turf), [turf]);
  const rows = useMemo(() => boardRows(columns), [columns]);
  const summary = useMemo(() => boardSummary(columns), [columns]);
  const liveRow = date === todayKey ? nowRow(rows, now) : -1;

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <div>
          <p className={styles.eyebrow}>{turf?.name || 'Every court, hour by hour'}</p>
          <h1 className={styles.title}>Day board</h1>
        </div>
        <button type="button" className={styles.iconBtn} onClick={() => void load(date)} aria-label="Refresh" title="Refresh">
          <RotateCcw size={16} />
        </button>
      </header>

      <div className={styles.dates} role="tablist" aria-label="Day">
        {boardDates(todayKey).map((d) => (
          <button
            key={d}
            type="button"
            role="tab"
            aria-selected={d === date}
            className={`${styles.date} ${d === date ? styles.dateActive : ''}`}
            onClick={() => setDate(d)}
          >
            <span>{d === todayKey ? 'Today' : weekday(d)}</span>
            <strong>{dayNum(d)}</strong>
          </button>
        ))}
      </div>

      <div className={styles.dayHead}>
        <h2>{weekday(date)}, {dayNum(date)} {month(date)}</h2>
        {turf && <span>{summary.games === 1 ? '1 game' : `${summary.games} games`}{summary.checkedIn ? ` · ${summary.checkedIn} checked in` : ''}</span>}
      </div>

      {error && <p className={styles.error} role="alert">{error}</p>}

      {loading ? (
        <div className={styles.empty}><RotateCcw className="animate-spin" size={24} /><p>Loading the day…</p></div>
      ) : !turf ? (
        !error && <div className={styles.empty}><LayoutGrid size={28} /><strong>No venue yet</strong><p>Register your turf and add courts to see them here.</p></div>
      ) : rows.length === 0 ? (
        <div className={styles.empty}><CalendarX2 size={28} /><strong>No slots this day</strong><p>Open slots for this day from My Turf, Manage slots.</p></div>
      ) : (
        <>
          <Legend />
          <div className={styles.boardWrap}>
            <div className={styles.board} style={{ gridTemplateColumns: `100px repeat(${columns.length}, minmax(136px, 1fr))` }} role="grid" aria-label="Day board">
              <div className={`${styles.head} ${styles.corner}`} role="columnheader">Time</div>
              {columns.map(({ court, group }) => (
                <div key={court.id} className={`${styles.head} ${court.status !== 'ACTIVE' ? styles.paused : ''}`} role="columnheader">
                  <small>{[group || otherSport(court), court.status !== 'ACTIVE' ? 'Paused' : ''].filter(Boolean).join(' · ') || '\u00a0'}</small>
                  <strong>{court.name}</strong>
                </div>
              ))}
              {rows.map((row, i) => (
                <React.Fragment key={row.start}>
                  <div className={`${styles.time} ${i === liveRow ? styles.timeLive : ''}`} role="rowheader">
                    <strong>{formatTime(row.start)}</strong>
                    <span>{i === liveRow ? 'Now' : formatTime(row.end)}</span>
                  </div>
                  {row.cells.map((slot, index) => {
                    const column = columns[index];
                    const rowClass = i === liveRow ? styles.rowLive : '';
                    if (!slot) return <div key={index} className={`${styles.slot} ${rowClass}`} role="gridcell"><span className={styles.none}>–</span></div>;
                    const cell = boardCell(slot, now);
                    const paused = column.court.status !== 'ACTIVE';
                    const clickable = cell.kind !== 'past' && cell.kind !== 'linked' && !(paused && cell.kind === 'open');
                    return (
                      <div key={slot.id} className={`${styles.slot} ${rowClass}`} role="gridcell">
                        <button
                          type="button"
                          className={`${styles.cell} ${styles[cell.kind]} ${paused ? styles.cellPaused : ''}`}
                          disabled={!clickable}
                          onClick={() => setPicked({ column, slot })}
                          aria-label={`${column.court.name}, ${formatTime(slot.startTimeUTC)}: ${cell.title}${cell.sub ? `, ${cell.sub}` : ''}`}
                        >
                          <strong>{cell.title}</strong>
                          {cell.sub && <span>{cell.sub}</span>}
                        </button>
                      </div>
                    );
                  })}
                </React.Fragment>
              ))}
            </div>
          </div>
          <p className={styles.hint}>Click a game to check it in, or an open slot to add a walk-in or block it.</p>
        </>
      )}

      {picked && (
        <SlotDialog
          picked={picked}
          now={now}
          isToday={date === todayKey}
          onClose={() => setPicked(null)}
          onChanged={() => { setPicked(null); void load(date); }}
          onWalkIn={() => { setPicked(null); onWalkIn({ courtId: picked.column.court.id, date, slotId: picked.slot.id }); }}
          onFind={(code) => { setPicked(null); onFindBooking(code); }}
        />
      )}
    </div>
  );
};

/** What a clicked cell offers: a game's details and check-in, or block / reopen / walk-in for a slot. */
function SlotDialog({ picked, now, isToday, onClose, onChanged, onWalkIn, onFind }: {
  picked: Picked; now: number; isToday: boolean;
  onClose: () => void; onChanged: () => void; onWalkIn: () => void; onFind: (code: string) => void;
}) {
  const { column, slot } = picked;
  const cell = boardCell(slot, now);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEscapeKey(onClose, !busy);
  const courtLine = `${column.group ? `${column.group} · ` : ''}${column.court.name} · ${formatTime(slot.startTimeUTC)} – ${formatTime(slot.endTimeUTC)}`;

  const run = async (action: () => Promise<unknown>, failed: string) => {
    setBusy(true); setError('');
    try { await action(); onChanged(); } catch (err) { setError(apiErrorMessage(err, failed)); setBusy(false); }
  };

  const games = cell.booking ? [cell.booking, ...cell.others] : [];
  const blocked = cell.kind === 'blocked';
  const started = Date.parse(slot.startTimeUTC) <= now;
  // On the page body, so it covers the sidebar too.
  return createPortal(
    <div className={styles.overlay} onClick={(e) => { if (e.target === e.currentTarget && !busy) onClose(); }}>
      <div className={styles.dialog} role="dialog" aria-modal="true" aria-labelledby="slot-dialog-title">
        <div className={styles.dialogHead}>
          <div>
            <h3 id="slot-dialog-title">{cell.booking ? cell.title : blocked ? 'Blocked slot' : 'Open slot'}</h3>
            <p>{courtLine}</p>
          </div>
          <button type="button" className={styles.closeBtn} onClick={onClose} aria-label="Close"><X size={18} /></button>
        </div>
        {error && <p className={styles.error} role="alert">{error}</p>}
        {cell.booking ? (
          <>
            {games.map((b) => <BookingLines key={b.id} booking={b} many={games.length > 1} />)}
            <div className={styles.dialogActions}>
              {games.filter((b) => b.bookingStatus === 'CONFIRMED' && !b.checkedInAt && b.bookingCode && isToday).map((b) => (
                <button key={b.id} type="button" className={styles.primaryBtn} disabled={busy} onClick={() => void run(() => bookingService.checkIn(b.bookingCode!), 'Could not check in this pass.')}>
                  <CheckCircle2 size={16} /> {games.length > 1 ? `Check in ${b.customerName}` : 'Check in'}
                </button>
              ))}
              {cell.booking.bookingCode && (
                <button type="button" className={styles.secondaryBtn} onClick={() => onFind(cell.booking!.bookingCode!)}>
                  <Search size={16} /> Find in Bookings
                </button>
              )}
            </div>
          </>
        ) : started ? (
          <p className={styles.dialogText}>This slot has started, so it can’t be changed.</p>
        ) : blocked ? (
          <>
            <p className={styles.dialogText}>Players can’t book it. Reopen it to take bookings again.</p>
            <div className={styles.dialogActions}>
              <button type="button" className={styles.primaryBtn} disabled={busy} onClick={() => void run(() => turfService.toggleSlotStatus(slot.id, 'AVAILABLE'), 'Could not reopen this slot.')}>
                <Unlock size={16} /> {busy ? 'Reopening…' : 'Reopen slot'}
              </button>
            </div>
          </>
        ) : (
          <div className={styles.dialogActions}>
            <button type="button" className={styles.primaryBtn} disabled={busy} onClick={onWalkIn}><Zap size={16} /> Add walk-in here</button>
            <button type="button" className={styles.secondaryBtn} disabled={busy} onClick={() => void run(() => turfService.toggleSlotStatus(slot.id, 'BLOCKED'), 'Could not block this slot.')}>
              <Lock size={16} /> {busy ? 'Blocking…' : 'Block slot'}
            </button>
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}

function BookingLines({ booking, many }: { booking: BoardBooking; many: boolean }) {
  const status = booking.bookingStatus === 'PENDING'
    ? 'Awaiting payment'
    : booking.checkedInAt ? `Checked in at ${formatTime(booking.checkedInAt)}` : 'Not checked in yet';
  const lines: [string, string][] = [
    ...(many ? [['Name', booking.customerName] as [string, string]] : []),
    ['Entry code', booking.bookingCode || '–'],
    ['Booked', booking.isOffline ? 'Walk-in' : 'Online'],
    ['Court', booking.bookingType === 'HALF' ? 'Half court' : 'Full court'],
    ['Status', status],
  ];
  return (
    <dl className={styles.lines}>
      {lines.map(([label, value]) => (
        <div key={label}><dt>{label}</dt><dd className={label === 'Status' && booking.checkedInAt ? styles.ok : ''}>{value}</dd></div>
      ))}
    </dl>
  );
}

function Legend() {
  const items: { kind: CellKind; label: string }[] = [
    { kind: 'booked', label: 'Online' }, { kind: 'walkIn', label: 'Walk-in' }, { kind: 'in', label: 'Checked in' },
    { kind: 'paying', label: 'Awaiting payment' }, { kind: 'blocked', label: 'Blocked' }, { kind: 'open', label: 'Open' },
  ];
  return (
    <ul className={styles.legend} aria-label="Key">
      {items.map((item) => (
        <li key={item.kind}><i className={`${styles.swatch} ${styles[item.kind]}`} aria-hidden="true">{item.kind === 'blocked' && <Ban size={8} />}</i>{item.label}</li>
      ))}
    </ul>
  );
}

export default OwnerDayBoard;
