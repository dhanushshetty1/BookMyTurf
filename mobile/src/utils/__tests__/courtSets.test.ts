import assert from 'node:assert/strict';
import { test } from 'node:test';
import { courtSetDetails, groupCourts, setDates, setScheduleDates, setTimesForDate, slotBoard, slotBoardDates, type CourtSet } from '../courtSets.ts';

const set: CourtSet = { id: 's1', type: 'TENNIS', name: 'Tennis courts', surface: 'CLAY', isIndoor: false, pricePerHour: 600 };
// 25 Dec 2030, IST 07:00 / 08:00 = UTC 01:30 / 02:30.
const AT7 = '2030-12-25T01:30:00.000Z';
const AT8 = '2030-12-25T02:30:00.000Z';
const END7 = AT8;
const END8 = '2030-12-25T03:30:00.000Z';
const slot = (id: string, start: string, end: string, status = 'AVAILABLE') => ({ id, startTimeUTC: start, endTimeUTC: end, status });
const court = (id: string, name: string, slots: any[], status = 'ACTIVE', courtSetId: string | null = 's1') => ({ id, name, status, courtSetId, slots });
const NOW = Date.parse('2030-12-24T00:00:00Z');

test('courts of a set are grouped once, in court order; other courts stay single', () => {
  const entries = groupCourts([
    court('f', 'Football', [], 'ACTIVE', null),
    court('c10', 'Court 10', []),
    court('c2', 'Court 2', []),
    court('x', 'Court 9', [], 'ACTIVE', 'missing-set'),
  ], [set]);
  assert.deepEqual(entries.map((e) => e.kind), ['court', 'set', 'court']);
  const s = entries[1];
  assert.ok(s.kind === 'set');
  assert.deepEqual(s.courts.map((c) => c.name), ['Court 2', 'Court 10']);
});

test('each time counts the active courts and lists the free ones in order', () => {
  const courts = [
    court('c1', 'Court 1', [slot('a7', AT7, END7, 'BOOKED'), slot('a8', AT8, END8)]),
    court('c2', 'Court 2', [slot('b7', AT7, END7), slot('b8', AT8, END8, 'BLOCKED')]),
    court('c3', 'Court 3', [slot('c7', AT7, END7)], 'INACTIVE'),
  ];
  const rows = setTimesForDate(courts, '2030-12-25', NOW);
  assert.deepEqual(rows.map((r) => [r.start, r.total, r.free.map((f) => f.court.name)]), [
    [AT7, 2, ['Court 2']],
    [AT8, 2, ['Court 1']],
  ]);
});

test('slots already in the cart, started slots and other dates are left out', () => {
  const courts = [court('c1', 'Court 1', [slot('a7', AT7, END7), slot('a8', AT8, END8)]), court('c2', 'Court 2', [slot('b7', AT7, END7)])];
  const taken = setTimesForDate(courts, '2030-12-25', NOW, new Set(['b7']));
  assert.deepEqual(taken[0].free.map((f) => f.slot.id), ['a7']);
  assert.deepEqual(setTimesForDate(courts, '2030-12-25', Date.parse(AT7)).map((r) => r.start), [AT8]);
  assert.deepEqual(setTimesForDate(courts, '2030-12-26', NOW), []);
});

test('dates with a free slot; details text', () => {
  const courts = [court('c1', 'Court 1', [slot('a7', AT7, END7, 'BOOKED'), slot('n', '2030-12-27T01:30:00.000Z', '2030-12-27T02:30:00.000Z')])];
  assert.deepEqual(setDates(courts, NOW), ['2030-12-27']);
  assert.deepEqual(setScheduleDates(courts, NOW), ['2030-12-25', '2030-12-27'], 'a fully booked day still has a schedule');
  assert.equal(courtSetDetails(set), 'Clay · Outdoor');
  assert.equal(courtSetDetails({ surface: null, isIndoor: true }), 'Indoor');
});

test('slotBoard: one row per start time, one cell per court, gaps stay empty', () => {
  // 10:00 and 11:00 IST on 1 Dec 2026.
  const at10 = '2026-12-01T04:30:00.000Z';
  const at11 = '2026-12-01T05:30:00.000Z';
  const slot = (id: string, start: string, status = 'AVAILABLE') => ({ id, startTimeUTC: start, endTimeUTC: new Date(Date.parse(start) + 3_600_000).toISOString(), status });
  const courts = [
    { id: 'c1', slots: [slot('a', at11), slot('b', at10, 'BLOCKED')] },
    { id: 'c2', slots: [slot('c', at10, 'BOOKED'), slot('other-day', '2026-12-02T04:30:00.000Z')] },
  ];
  const rows = slotBoard(courts, '2026-12-01');
  assert.deepEqual(rows.map((row) => row.start), [at10, at11]);
  assert.deepEqual(rows[0].cells.map((cell) => cell?.id), ['b', 'c']);
  assert.deepEqual(rows[1].cells.map((cell) => cell?.id ?? null), ['a', null]);
  assert.deepEqual(slotBoardDates(courts), ['2026-12-01', '2026-12-02']);
});
