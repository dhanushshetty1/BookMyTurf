import assert from 'node:assert/strict';
import { test } from 'node:test';
import { withPoolSettings } from '../src/core/config/db.js';

const URL_ = 'postgresql://u:p@db.example:5432/app?schema=public';

test('pool settings are added from the environment', () => {
  const url = new URL(withPoolSettings(URL_, { DB_CONNECTION_LIMIT: '5', DB_POOL_TIMEOUT: '20' }));
  assert.equal(url.searchParams.get('connection_limit'), '5');
  assert.equal(url.searchParams.get('pool_timeout'), '20');
  assert.equal(url.searchParams.get('schema'), 'public');
});

test('the URL wins when it already sets them; bad or missing values change nothing', () => {
  const own = `${URL_}&connection_limit=9`;
  assert.equal(new URL(withPoolSettings(own, { DB_CONNECTION_LIMIT: '5' })).searchParams.get('connection_limit'), '9');
  assert.equal(new URL(withPoolSettings(URL_, { DB_CONNECTION_LIMIT: 'lots' })).searchParams.has('connection_limit'), false);
  assert.equal(withPoolSettings(undefined, {}), undefined);
});
