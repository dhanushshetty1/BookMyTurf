import test from 'node:test';
import assert from 'node:assert/strict';
import { clientOrigins, primaryClientUrl } from '../src/core/config/client-origins.js';
import { logger } from '../src/core/config/logger.js';

const withEnv = (values, fn) => {
  const saved = Object.fromEntries(Object.keys(values).map((key) => [key, process.env[key]]));
  Object.assign(process.env, values);
  try { return fn(); } finally {
    for (const [key, value] of Object.entries(saved)) {
      if (value === undefined) delete process.env[key]; else process.env[key] = value;
    }
  }
};

test('CLIENT_URL may list several website origins; the first is used in email links', () => {
  withEnv({ CLIENT_URL: ' https://turfarena.co.in/ , https://www.turfarena.co.in,, ' }, () => {
    assert.deepEqual(clientOrigins(), ['https://turfarena.co.in', 'https://www.turfarena.co.in']);
    assert.equal(primaryClientUrl(), 'https://turfarena.co.in');
  });
  withEnv({ CLIENT_URL: '' }, () => {
    assert.deepEqual(clientOrigins(), []);
    assert.equal(primaryClientUrl(), undefined);
  });
});

test('production logs are one JSON line with the error and details', () => {
  const lines = [];
  const original = process.stderr.write;
  process.stderr.write = (chunk) => { lines.push(String(chunk)); return true; };
  try {
    withEnv({ NODE_ENV: 'production' }, () => {
      logger.error('Refund processing failed', Object.assign(new Error('gateway down'), { code: 'BAD_GATEWAY' }), { refundId: 'r1' });
      logger.warn('Only details', { attempts: 3 });
    });
  } finally {
    process.stderr.write = original;
  }
  const [first, second] = lines.map((line) => JSON.parse(line));
  assert.equal(first.level, 'error');
  assert.equal(first.msg, 'Refund processing failed');
  assert.equal(first.refundId, 'r1');
  assert.equal(first.err.message, 'gateway down');
  assert.equal(first.err.code, 'BAD_GATEWAY');
  assert.equal(second.attempts, 3);
  assert.equal(second.err, undefined);
});
