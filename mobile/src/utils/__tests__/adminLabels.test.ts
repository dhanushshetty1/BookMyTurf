import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ago, contactEmail, settingProblem, statusLabel } from '../adminLabels.ts';

test('statuses read the same as on the website, by context', () => {
  assert.deepEqual(statusLabel('PENDING'), ['Awaiting payment', 'info']);
  assert.deepEqual(statusLabel('PENDING', 'refund'), ['Refund queued', 'info']);
  assert.deepEqual(statusLabel('PENDING', 'request'), ['Waiting', 'warning']);
  assert.deepEqual(statusLabel('RECONCILIATION_REQUIRED'), ['Needs help', 'danger']);
  assert.deepEqual(statusLabel('SOMETHING_NEW'), ['Something new', 'neutral']);
});

test('deleted accounts show no email', () => {
  assert.equal(contactEmail('deleted+abc@deleted.invalid'), '');
  assert.equal(contactEmail('a@b.in'), 'a@b.in');
});

test('time ago and setting checks', () => {
  const now = Date.parse('2026-11-29T12:00:00Z');
  assert.equal(ago('2026-11-29T11:58:00Z', now), '2 min ago');
  assert.equal(ago('2026-11-27T12:00:00Z', now), '2 days ago');
  const window = { min: 1, max: 30, step: 1 };
  assert.equal(settingProblem('14', window), null);
  assert.equal(settingProblem('2.5', window), 'Whole numbers only.');
  assert.equal(settingProblem('31', window), 'Between 1 and 30.');
  assert.equal(settingProblem('', window), 'Enter a number.');
  assert.equal(settingProblem('2.5', { min: 0, max: 30, step: 0.5 }), null);
});
