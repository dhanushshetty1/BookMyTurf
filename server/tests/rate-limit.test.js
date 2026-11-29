import assert from 'node:assert/strict';
import { test } from 'node:test';
import { apiRateLimits, createMemoryStore, createRateLimit } from '../src/core/middlewares/rate-limit.middleware.js';

const fakeRes = () => {
  const res = { headers: {}, statusCode: 200, body: null };
  res.setHeader = (k, v) => { res.headers[k] = v; };
  res.status = (code) => { res.statusCode = code; return res; };
  res.json = (body) => { res.body = body; return res; };
  return res;
};
const run = (mw, req) => {
  const res = fakeRes();
  let passed = false;
  mw(req, res, () => { passed = true; });
  return { res, passed };
};

test('allows up to max per window, then 429 with Retry-After; a new window starts over', () => {
  let t = 0;
  const now = () => t;
  const limit = createRateLimit({ name: 't', windowMs: 60_000, max: 2, store: createMemoryStore({ now }), now });
  const req = { ip: '1.1.1.1', method: 'GET' };
  assert.equal(run(limit, req).passed, true);
  const second = run(limit, req);
  assert.equal(second.passed, true);
  assert.equal(second.res.headers['RateLimit-Remaining'], '0');
  t = 15_000;
  const third = run(limit, req);
  assert.equal(third.passed, false);
  assert.equal(third.res.statusCode, 429);
  assert.equal(third.res.headers['Retry-After'], '45');
  assert.equal(run(limit, { ip: '2.2.2.2', method: 'GET' }).passed, true, 'other clients are counted apart');
  t = 60_000;
  assert.equal(run(limit, req).passed, true, 'the next window starts over');
});

test('reads and writes have separate limits; preflight is not counted', () => {
  const [reads, writes] = apiRateLimits({ env: { RATE_LIMIT_READS_PER_MINUTE: '1', RATE_LIMIT_WRITES_PER_MINUTE: '1' } });
  const both = (req) => run(reads, req).passed && run(writes, req).passed;
  assert.equal(both({ ip: 'a', method: 'GET' }), true);
  assert.equal(both({ ip: 'a', method: 'POST' }), true, 'a write after a read still has its own allowance');
  assert.equal(both({ ip: 'a', method: 'GET' }), false);
  assert.equal(both({ ip: 'a', method: 'OPTIONS' }), true);
});

test('expired windows are swept; memory stays bounded', () => {
  let t = 0;
  const store = createMemoryStore({ now: () => t });
  store.hit('a', 1000);
  store.hit('b', 5000);
  t = 2000;
  store.sweep();
  assert.equal(store.size(), 1);
});
