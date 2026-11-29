import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { flipCoin, tossWinner } from '../toss.ts';

describe('coin toss', () => {
  test('a coin lands heads or tails, half and half', () => {
    assert.equal(flipCoin(() => 0), 'heads');
    assert.equal(flipCoin(() => 0.49), 'heads');
    assert.equal(flipCoin(() => 0.5), 'tails');
    assert.equal(flipCoin(() => 0.99), 'tails');
  });

  test('the caller wins when the coin lands the way they called', () => {
    assert.equal(tossWinner('Hustlers', 'heads', 'heads'), 'Hustlers');
    assert.equal(tossWinner('Hustlers', 'heads', 'tails'), 'Warriors');
    assert.equal(tossWinner('Warriors', 'tails', 'tails'), 'Warriors');
    assert.equal(tossWinner('Warriors', 'tails', 'heads'), 'Hustlers');
  });
});
