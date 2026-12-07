// "Oldest app version allowed": versions are stored as one number, older apps get 426.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { settingProblem, settingValueText, versionNumber, versionText } from '../src/core/config/platform-settings.js';
import { appVersionGate, mustUpdate } from '../src/core/middlewares/app-version.middleware.js';

test('versions read like 1.2.3 and are stored as one number', () => {
  assert.equal(versionNumber('1.2.3'), 10203);
  assert.equal(versionNumber(' 2.0 '), 20000);
  assert.equal(versionNumber('1.2.3.4'), null);
  assert.equal(versionNumber('abc'), null);
  assert.equal(versionText(10203), '1.2.3');
  assert.equal(settingValueText('minAppVersion', 0), 'Off');
  assert.equal(settingValueText('minAppVersion', 10200), '1.2.0');
  assert.equal(settingProblem('minAppVersion', 10200), null);
  assert.match(settingProblem('minAppVersion', -1), /version like 1\.2\.0/);
});

test('only apps older than the minimum are stopped; the website (no header) never is', () => {
  assert.equal(mustUpdate('1.0.0', 10200), true);
  assert.equal(mustUpdate('1.2.0', 10200), false);
  assert.equal(mustUpdate('1.10.0', 10200), false);
  assert.equal(mustUpdate(undefined, 10200), false);
  assert.equal(mustUpdate('1.0.0', 0), false, 'off lets every version in');
  assert.equal(mustUpdate('not-a-version', 10200), false);
});

test('with the setting off, requests go through', () => {
  let passed = false;
  appVersionGate({ get: () => '0.1.0' }, {}, () => { passed = true; });
  assert.equal(passed, true);
});
