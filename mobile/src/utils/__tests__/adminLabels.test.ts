import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ago, contactEmail, statusLabel } from '../adminLabels.ts';
import { readSetting, settingDraft, versionNumber, versionText } from '../appVersion.ts';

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
  const window = { min: 1, max: 30, step: 1, value: 7 };
  assert.deepEqual(readSetting('14', window), { value: 14 });
  assert.deepEqual(readSetting('2.5', window), { problem: 'Whole numbers only.' });
  assert.deepEqual(readSetting('31', window), { problem: 'Between 1 and 30.' });
  assert.deepEqual(readSetting('', window), { problem: 'Enter a number.' });
  assert.deepEqual(readSetting('2.5', { min: 0, max: 30, step: 0.5, value: 3 }), { value: 2.5 });
});

test('app versions: typed like 1.2.0, saved as one number, empty is off', () => {
  assert.equal(versionNumber('1.2.3'), 10203);
  assert.equal(versionNumber('2.0'), 20000);
  assert.equal(versionNumber('1.2.3.4'), null);
  assert.equal(versionText(10203), '1.2.3');
  const setting = { min: 0, max: 999_999, step: 1, value: 0, version: true };
  assert.equal(settingDraft(setting), '');
  assert.equal(settingDraft({ ...setting, value: 10200 }), '1.2.0');
  assert.deepEqual(readSetting('', setting), { value: 0 });
  assert.deepEqual(readSetting('1.4', setting), { value: 10400 });
  assert.match(readSetting('one', setting).problem ?? '', /like 1\.2\.0/);
});
