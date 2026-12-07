import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { addDays, boardCell, boardColumns, boardDates, boardRows, boardSummary, nowRow, type BoardBooking, type BoardCourt, type BoardSlot, type BoardTurf } from '../dayBoard.ts';

const at = (h: number) => new Date(Date.UTC(2026, 11, 7, h - 5, 30)).toISOString(); // h:00 IST
const booking = (over: Partial<BoardBooking> = {}): BoardBooking => ({
  id: 'b1', bookingCode: '123456', bookingGroupId: null, bookingStatus: 'CONFIRMED', bookingType: 'FULL',
  isOffline: false, customerName: 'Ravi Kumar', checkedInAt: null, ...over,
});
const slot = (h: number, status = 'AVAILABLE', bookings: BoardBooking[] = []): BoardSlot => ({ id: `s${h}`, startTimeUTC: at(h), endTimeUTC: at(h + 1), status, bookings });
const court = (id: string, over: Partial<BoardCourt> = {}): BoardCourt => ({
  id, name: id, type: 'FOOTBALL', status: 'ACTIVE', courtSetId: null, sharedCourtGroupId: null, allowHalfCourtBooking: false, slots: [], ...over,
});

describe('day board', () => {
  const now = Date.parse(at(18)) + 10 * 60_000; // 6:10 PM IST

  it('reads each kind of cell', () => {
    assert.deepEqual([boardCell(slot(19), now).kind, boardCell(slot(17), now).kind, boardCell(slot(19, 'BLOCKED'), now).kind], ['open', 'past', 'blocked']);
    assert.equal(boardCell(slot(19, 'BOOKED'), now).kind, 'linked');
    const online = boardCell(slot(19, 'BOOKED', [booking()]), now);
    assert.deepEqual([online.kind, online.title, online.sub], ['booked', 'Ravi Kumar', 'Online']);
    assert.equal(boardCell(slot(19, 'BOOKED', [booking({ isOffline: true })]), now).sub, 'Walk-in');
    assert.equal(boardCell(slot(18, 'BOOKED', [booking({ checkedInAt: at(18) })]), now).kind, 'in');
    assert.equal(boardCell(slot(19, 'BOOKED', [booking({ bookingStatus: 'PENDING' })]), now).sub, 'Awaiting payment');
  });

  it('shows both halves of a shared slot', () => {
    const cell = boardCell(slot(19, 'BOOKED', [booking({ bookingType: 'HALF' }), booking({ id: 'b2', bookingType: 'HALF', customerName: 'Asha Rao' })]), now);
    assert.equal(cell.title, 'Ravi · Asha');
    assert.equal(cell.others.length, 1);
    assert.equal(boardCell(slot(19, 'PARTIALLY_BOOKED', [booking({ bookingType: 'HALF' })]), now).sub, 'Online · ½ court');
  });

  it('puts a set\'s courts side by side and lines up the times', () => {
    const turf: BoardTurf = {
      id: 't', name: 'Arena', status: 'ACTIVE',
      courtSets: [{ id: 'set', type: 'TENNIS', name: 'Tennis courts', pricePerHour: 500 }],
      courts: [court('Court 2', { courtSetId: 'set', slots: [slot(19)] }), court('Football', { slots: [slot(18), slot(19)] }), court('Court 1', { courtSetId: 'set', slots: [slot(18)] })],
    };
    const columns = boardColumns(turf);
    assert.deepEqual(columns.map((c) => `${c.group}/${c.court.name}`), ['Tennis courts/Court 1', 'Tennis courts/Court 2', 'null/Football']);
    const rows = boardRows(columns);
    assert.equal(rows.length, 2);
    assert.deepEqual(rows[0].cells.map((c) => c?.id ?? null), ['s18', null, 's18']);
    assert.equal(nowRow(rows, now), 0);
  });

  it('counts games once and who has checked in', () => {
    const group = { bookingGroupId: 'g1' };
    const columns = boardColumns({
      id: 't', name: 'Arena', status: 'ACTIVE', courtSets: [],
      courts: [court('A', { slots: [
        slot(18, 'BOOKED', [booking({ ...group, checkedInAt: at(18) })]),
        slot(19, 'BOOKED', [booking({ ...group, id: 'b9' })]),
        slot(20, 'BOOKED', [booking({ id: 'b3' })]),
        slot(21, 'BOOKED', [booking({ id: 'b4', bookingStatus: 'PENDING' })]),
      ] })],
    });
    assert.deepEqual(boardSummary(columns), { games: 2, checkedIn: 1 });
  });

  it('lists yesterday to twelve days ahead', () => {
    const dates = boardDates('2026-12-31');
    assert.equal(dates.length, 14);
    assert.equal(dates[0], '2026-12-30');
    assert.equal(dates[2], '2027-01-01');
    assert.equal(addDays('2026-03-01', -1), '2026-02-28');
  });
});
