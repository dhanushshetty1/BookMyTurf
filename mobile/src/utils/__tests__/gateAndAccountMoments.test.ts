import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { gateOpenBooking, gateOpenKey } from '../bookingMoments.ts';
import { gateReason, gateRefusalFrom, gateState, gateWait } from '../gateScan.ts';
import { applicationRef, applicationSteps, fixList } from '../ownerApplication.ts';
import { ordinal, rewardKey, unlockedReward, welcomeOffer } from '../playerMoments.ts';
import { sessionEndedFrom, signedOutWords } from '../signedOut.ts';
import { passwordChangedWords, venueLive, venueLiveKey, type LiveTurf } from '../accountMoments.ts';

const MIN = 60_000;
const at = Date.parse('2026-12-12T13:30:00Z'); // 7 PM IST

describe('gate scans', () => {
  it('reads the four states', () => {
    const pass = { code: '145204', alreadyCheckedIn: false, checkedInAt: '', name: 'Ravi', courts: ['Pitch 2'], bookingType: 'FULL' as const, startTimeUTC: '', endTimeUTC: '' };
    assert.equal(gateState({ pass }), 'in');
    assert.equal(gateState({ pass: { ...pass, alreadyCheckedIn: true } }), 'again');
    assert.equal(gateState({ refusal: { code: 'TOO_EARLY', message: '', details: {} } }), 'early');
    assert.equal(gateState({ refusal: { code: 'CANCELLED', message: '', details: {} } }), 'invalid');
  });

  it('turns a refusal reply into words, keeping the typed code', () => {
    const refusal = gateRefusalFrom({ code: 'OTHER_VENUE', message: 'This pass is for another venue.' }, '145204');
    assert.equal(refusal?.details.code, '145204');
    assert.equal(gateReason(refusal!).title, 'Booked for another venue');
    assert.match(gateReason({ code: 'CANCELLED', message: '', details: { cancelledBy: 'VENUE' } }).line, /by your venue/);
    assert.equal(gateRefusalFrom({ message: 'Network Error' }, 'X'), null);
  });

  it('says how long until check-in opens', () => {
    assert.equal(gateWait(new Date(at + 38 * MIN).toISOString(), at), 'in 38 min');
    assert.equal(gateWait(new Date(at + 65 * MIN).toISOString(), at), 'in 1 h 5 min');
    assert.equal(gateWait(new Date(at - MIN).toISOString(), at), 'now');
  });
});

describe("gate's open", () => {
  const game = (id: string, start: number, extra = {}) => ({
    id, bookingCode: `C${id}`, bookingStatus: 'CONFIRMED',
    slot: { startTimeUTC: new Date(start).toISOString(), endTimeUTC: new Date(start + 60 * MIN).toISOString() }, ...extra,
  });

  it('shows the next game once check-in opens, once', () => {
    const list = [game('b', at + 2 * 60 * MIN), game('a', at + 20 * MIN)];
    assert.equal(gateOpenBooking(list, at - 50 * MIN, []), null); // 70 min before: not open yet
    assert.equal(gateOpenBooking(list, at, [])?.id, 'a');
    assert.equal(gateOpenBooking(list, at, [gateOpenKey(list[1])]), null);
  });

  it('skips checked-in, cancelled and started games', () => {
    assert.equal(gateOpenBooking([game('a', at + 20 * MIN, { checkedInAt: 'x' })], at, []), null);
    assert.equal(gateOpenBooking([game('a', at + 20 * MIN, { bookingStatus: 'CANCELLED' })], at, []), null);
    assert.equal(gateOpenBooking([game('a', at - 5 * MIN)], at, []), null);
  });
});

describe('welcome offers and rewards', () => {
  it('shows a platform new-player offer once', () => {
    const offers = [{ id: 'h', kind: 'HAPPY_HOURS', fromPlatform: true }, { id: 'n', kind: 'NEW_PLAYER', fromPlatform: true }];
    assert.equal(welcomeOffer(offers, [])?.id, 'n');
    assert.equal(welcomeOffer(offers, ['welcome:n']), null);
  });

  it('shows each unlocked reward once', () => {
    const reward = { id: 'r', unlocked: true, earned: 2 };
    assert.equal(unlockedReward([reward], []), reward);
    assert.equal(unlockedReward([reward], [rewardKey(reward)]), null);
    assert.notEqual(unlockedReward([{ ...reward, earned: 3 }], [rewardKey(reward)]), null);
  });

  it('writes ordinals', () => {
    assert.deepEqual([1, 2, 3, 4, 11, 12, 13, 21, 22, 23].map(ordinal), ['1st', '2nd', '3rd', '4th', '11th', '12th', '13th', '21st', '22nd', '23rd']);
  });
});

describe('owner applications', () => {
  it('lists what to fix from the review note', () => {
    assert.deepEqual(fixList('1. Ownership proof\n2) Pitch photos'), ['Ownership proof', 'Pitch photos']);
    assert.deepEqual(fixList('- Add photos; fix the address'), ['Add photos', 'fix the address']);
    assert.deepEqual(fixList(null), []);
  });

  it('shows review then setup steps', () => {
    const base = { createdAt: '2026-12-07T04:00:00Z', invitedAt: null, completedAt: null, email: 'ra•••@x.com' };
    assert.deepEqual(applicationSteps({ ...base, status: 'PENDING' }, () => 'when').map((s) => s.state), ['done', 'now', 'next']);
    const approved = applicationSteps({ ...base, status: 'INVITED', invitedAt: '2026-12-08T04:00:00Z' }, () => 'when');
    assert.equal(approved[1].label, 'Create your owner account');
    assert.equal(approved[1].state, 'now');
    assert.equal(applicationRef('1f3k92ab-0000-4000-8000-000000000000'), 'TA-1F3K92');
  });
});

describe('signed out', () => {
  it('reads the reason and picks the words', () => {
    assert.deepEqual(sessionEndedFrom({ reason: 'PASSWORD_CHANGED', endedAt: 'x' }), { reason: 'PASSWORD_CHANGED', endedAt: 'x' });
    assert.equal(sessionEndedFrom({ reason: 'HACKED' }).reason, null);
    const own = signedOutWords('PASSWORD_CHANGED');
    assert.equal(own.byUs, false);
    assert.equal(own.offerReset, "This wasn't me");
    const byUs = signedOutWords('SIGNED_OUT_BY_ADMIN');
    assert.equal(byUs.byUs, true);
    assert.equal(byUs.offerReset, null);
  });
});

describe('account moments', () => {
  const now = Date.parse('2026-12-07T08:00:00Z');
  const slot = (h: number, status = 'AVAILABLE') => ({ startTimeUTC: new Date(now + h * 3_600_000).toISOString(), status });
  const turf = (over: Partial<LiveTurf> = {}): LiveTurf => ({
    id: 't1', status: 'ACTIVE', createdAt: new Date(now - 2 * 86_400_000).toISOString(),
    courts: [
      { status: 'ACTIVE', slots: [slot(-2), slot(5), slot(3)] },
      { status: 'ACTIVE', slots: [] },
      { status: 'INACTIVE', slots: [slot(1)] },
    ],
    ...over,
  });

  it('says a new venue with bookable slots is live, with the first slot', () => {
    assert.deepEqual(venueLive(turf(), now), { courts: 1, firstSlot: new Date(now + 3 * 3_600_000).toISOString() });
  });

  it('is not live without bookable slots, when paused, or when not new', () => {
    assert.equal(venueLive(turf({ courts: [{ status: 'ACTIVE', slots: [slot(-1), slot(2, 'BOOKED')] }] }), now), null);
    assert.equal(venueLive(turf({ courts: [{ status: 'ACTIVE', slots: [slot(24 * 8)] }] }), now), null);
    assert.equal(venueLive(turf({ status: 'MAINTENANCE' }), now), null);
    assert.equal(venueLive(turf({ createdAt: new Date(now - 40 * 86_400_000).toISOString() }), now), null);
    assert.equal(venueLive(null, now), null);
  });

  it('counts a part-booked slot only when half courts can be booked', () => {
    const half = (allow: boolean) => turf({ courts: [{ status: 'ACTIVE', allowHalfCourtBooking: allow, slots: [slot(2, 'PARTIALLY_BOOKED')] }] });
    assert.equal(venueLive(half(false), now), null);
    assert.equal(venueLive(half(true), now)?.courts, 1);
  });

  it('words the password moment by how it was changed', () => {
    assert.equal(passwordChangedWords('change').chip, 'Password changed');
    assert.equal(passwordChangedWords('reset').chip, 'New password set');
    assert.equal(venueLiveKey('t1'), 'turfarena.venueLiveShown.t1');
  });
});
