import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { matchesSport, venueCourtRows, venueList } from '../venueList.ts';

const NOW = Date.parse('2026-11-26T04:30:00Z'); // Thursday 10:00 IST

const turfs = [
  {
    id: 't1', name: 'Arena One', location: 'Indiranagar', latitude: 12.97, longitude: 77.64,
    courtSets: [{ id: 's1', type: 'BADMINTON', name: 'Badminton courts', surface: 'WOOD', isIndoor: true }],
    courts: [
      { id: 'c1', name: 'Main arena', type: 'FOOTBALL', status: 'ACTIVE', pricePerHour: 1200, openSlotsToday: 2 },
      { id: 'b1', name: 'Court 1', type: 'BADMINTON', status: 'ACTIVE', courtSetId: 's1', pricePerHour: 400, openSlotsToday: 3 },
      { id: 'b2', name: 'Court 2', type: 'BADMINTON', status: 'ACTIVE', courtSetId: 's1', pricePerHour: 400, openSlotsToday: 4 },
      { id: 'x', name: 'Closed', type: 'CRICKET', status: 'INACTIVE', pricePerHour: 900, openSlotsToday: 9 },
    ],
  },
  {
    id: 't2', name: 'Box Park', location: 'Whitefield', latitude: 12.97, longitude: 77.75,
    courts: [{ id: 'c2', name: 'Cricket', type: 'CRICKET', status: 'ACTIVE', pricePerHour: 800, openSlotsToday: 1 }],
  },
];

describe('turfs tab venue list', () => {
  test('one entry per venue; a court set is one row with its details and summed open slots', () => {
    const [arena, box] = venueList(turfs, { now: NOW });
    assert.equal(arena.turf.id, 't1');
    assert.deepEqual(arena.rows.map((r) => [r.name, r.detail, r.openToday]), [
      ['Main arena', 'Football', 2],
      ['Badminton courts', '2 courts · Wooden floor · Indoor', 7],
    ]);
    assert.equal(arena.openToday, 9);
    assert.equal(arena.fromPrice, 400);
    assert.equal(box.openToday, 1);
    assert.equal(box.rows[0].detail, '', 'a court named after its sport does not repeat it');
  });

  test('a sport filter keeps only venues and rows of that sport', () => {
    const list = venueList(turfs, { sport: 'Badminton', now: NOW });
    assert.equal(list.length, 1);
    assert.deepEqual(list[0].rows.map((r) => r.name), ['Badminton courts']);
    assert.equal(venueList(turfs, { sport: 'Tennis', now: NOW }).length, 0);
  });

  test('search matches the venue, its area, a court or a sport', () => {
    assert.deepEqual(venueList(turfs, { query: 'whitefield', now: NOW }).map((v) => v.turf.id), ['t2']);
    assert.equal(venueList(turfs, { query: 'arena', now: NOW })[0].rows.length, 2); // the venue name matches: all its courts
    assert.deepEqual(venueList(turfs, { query: 'badminton', now: NOW })[0].rows.map((r) => r.name), ['Badminton courts']);
  });

  test('sorting: most open today, lowest price, nearest', () => {
    assert.deepEqual(venueList(turfs, { now: NOW }).map((v) => v.turf.id), ['t1', 't2']);
    assert.deepEqual(venueList(turfs, { sort: 'price', now: NOW }).map((v) => v.turf.id), ['t1', 't2']);
    const nearBox = { latitude: 12.97, longitude: 77.76 };
    assert.deepEqual(venueList(turfs, { sort: 'nearest', position: nearBox, now: NOW }).map((v) => v.turf.id), ['t2', 't1']);
  });

  test('sport matching', () => {
    assert.equal(matchesSport('CRICKET', 'All'), true);
    assert.equal(matchesSport('CRICKET', 'Cricket'), true);
    assert.equal(matchesSport('FOOTBALL', 'Cricket'), false);
  });

  test('venue court rows say which court or court set each row books', () => {
    const rows = venueCourtRows(turfs[0], NOW);
    assert.deepEqual(rows.map((r) => [r.court.id, r.setId]), [['c1', null], ['b1', 's1']]);
  });
});
