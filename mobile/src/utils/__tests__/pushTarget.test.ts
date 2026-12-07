import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pushTarget } from '../pushTarget';

test('player pushes open Bookings', () => {
  assert.deepEqual(pushTarget({ path: '/account' }), { kind: 'bookings' });
});

test('owner pushes open a known section, with the entry code when it looks like one', () => {
  assert.deepEqual(pushTarget({ path: '/owner', params: { section: 'bookings', code: 'AB12CD' } }), { kind: 'owner', section: 'bookings', code: 'AB12CD' });
  assert.deepEqual(pushTarget({ path: '/owner', params: { section: 'nowhere' } }), { kind: 'owner', section: 'today' });
  assert.deepEqual(pushTarget({ path: '/owner', params: { section: 'bookings', code: '../x y' } }), { kind: 'owner', section: 'bookings' });
});

test('anything else goes nowhere', () => {
  assert.equal(pushTarget({ path: '/admin' }), null);
  assert.equal(pushTarget({ path: 'https://example.com' }), null);
  assert.equal(pushTarget(null), null);
  assert.equal(pushTarget('x'), null);
});
