import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { activePeriod, periodCountLabel, periodEmptyNote, periodOfHour, periodView, splitByPeriod, usualPeriod } from '../slotPeriods.ts';

const slot = (hour: number, open = true) => ({ hour, open });
const hourOf = (s: { hour: number }) => s.hour;
const isOpen = (s: { open: boolean }) => s.open;

describe('slot periods', () => {
  test('morning before 12, afternoon 12 to 5 PM, evening from 5 PM', () => {
    assert.equal(periodOfHour(0), 'morning');
    assert.equal(periodOfHour(11), 'morning');
    assert.equal(periodOfHour(12), 'afternoon');
    assert.equal(periodOfHour(16), 'afternoon');
    assert.equal(periodOfHour(17), 'evening');
    assert.equal(periodOfHour(23), 'evening');
  });

  test('splits in order', () => {
    const g = splitByPeriod([slot(6), slot(13), slot(18), slot(7)], hourOf);
    assert.deepEqual(g.morning.map(hourOf), [6, 7]);
    assert.deepEqual(g.afternoon.map(hourOf), [13]);
    assert.deepEqual(g.evening.map(hourOf), [18]);
  });

  test('opens on the first part of the day with an open time', () => {
    const g = splitByPeriod([slot(6, false), slot(7, false), slot(13), slot(18)], hourOf);
    assert.equal(activePeriod(g, isOpen), 'afternoon');
  });

  test('falls back to the first with any time when all are full, and to morning when none', () => {
    assert.equal(activePeriod(splitByPeriod([slot(18, false)], hourOf), isOpen), 'evening');
    assert.equal(activePeriod(splitByPeriod([], hourOf), isOpen), 'morning');
  });

  test("the player's pick wins, even for an empty part of the day", () => {
    const g = splitByPeriod([slot(13)], hourOf);
    assert.equal(activePeriod(g, isOpen, 'evening'), 'evening');
  });

  test('labels', () => {
    assert.equal(periodCountLabel(6, 8), '6 open');
    assert.equal(periodCountLabel(0, 8), 'Full');
    assert.equal(periodCountLabel(0, 0), 'No slots');
    assert.equal(periodEmptyNote('Morning', 0), 'No morning slots on this date.');
    assert.equal(periodEmptyNote('Evening', 3), 'All evening slots are booked. Try another time or date.');
  });

  test('period view: the tab, its items and the counts for every tab', () => {
    const items = [slot(6, false), slot(13), slot(14, false), slot(18)];
    const view = periodView(items, hourOf, isOpen);
    assert.equal(view.period, 'afternoon');
    assert.equal(view.label, 'Afternoon');
    assert.deepEqual(view.items.map(hourOf), [13, 14]);
    assert.deepEqual(view.counts, { morning: { open: 0, total: 1 }, afternoon: { open: 1, total: 2 }, evening: { open: 1, total: 1 } });
    assert.equal(periodView(items, hourOf, isOpen, 'evening').period, 'evening', 'a picked tab wins');
  });

  test('opens on the part of the day the player usually plays, when it has an open time', () => {
    const g = splitByPeriod([slot(7), slot(13), slot(18, false), slot(19)], hourOf);
    assert.equal(activePeriod(g, isOpen, null, 'evening'), 'evening');
    assert.equal(activePeriod(g, isOpen, 'afternoon', 'evening'), 'afternoon', 'a picked tab still wins');
    const full = splitByPeriod([slot(7), slot(18, false)], hourOf);
    assert.equal(activePeriod(full, isOpen, null, 'evening'), 'morning', 'a full usual part of the day is skipped');
  });

  test('usual part of the day: the clear favourite once there are two games', () => {
    assert.equal(usualPeriod([19, 20, 7]), 'evening');
    assert.equal(usualPeriod([19]), null, 'one game is not a habit');
    assert.equal(usualPeriod([19, 7]), null, 'a tie says nothing');
    assert.equal(usualPeriod([Number.NaN, 13, 14]), 'afternoon', 'unknown times are ignored');
  });
});
