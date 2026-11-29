import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { createResource, type KeyValueStorage } from '../resource.ts';

const memoryStorage = (seed: Record<string, string> = {}): KeyValueStorage & { map: Map<string, string> } => {
  const map = new Map(Object.entries(seed));
  return {
    map,
    getItem: async (k) => map.get(k) ?? null,
    setItem: async (k, v) => { map.set(k, v); },
    removeItem: async (k) => { map.delete(k); },
  };
};

const deferred = <T>() => {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
};

describe('cached resource', () => {
  test('shows the saved data before the network answers, then the fresh data, and saves it', async () => {
    const storage = memoryStorage({ turfs: JSON.stringify({ v: 1, at: 1, data: ['old'] }) });
    const network = deferred<string[]>();
    const r = createResource('turfs', () => network.promise, { storage });
    const running = r.refresh();
    await new Promise((res) => setImmediate(res));
    assert.deepEqual(r.getState().data, ['old']);
    assert.equal(r.getState().loading, true);
    network.resolve(['new']);
    await running;
    assert.deepEqual(r.getState().data, ['new']);
    assert.equal(r.getState().loading, false);
    assert.deepEqual(JSON.parse(storage.map.get('turfs')!).data, ['new']);
  });

  test('callers asking together share one request', async () => {
    let calls = 0;
    const r = createResource('x', async () => { calls += 1; return calls; });
    await Promise.all([r.refresh(), r.refresh(), r.ensureFresh()]);
    assert.equal(calls, 1);
  });

  test('a failed refresh keeps the data on screen; with nothing to show it reports the error', async () => {
    let fail = false;
    const r = createResource('x', async () => { if (fail) throw new Error('offline'); return 'data'; });
    await r.refresh();
    fail = true;
    await r.refresh();
    assert.equal(r.getState().data, 'data');
    assert.equal(r.getState().error, undefined);

    const empty = createResource('y', async () => { throw new Error('offline'); });
    await empty.refresh();
    assert.equal(empty.getState().data, undefined);
    assert.ok(empty.getState().error instanceof Error);
  });

  test('ensureFresh only fetches when the data is missing or old', async () => {
    let clock = 1_000;
    let calls = 0;
    const r = createResource('x', async () => { calls += 1; return calls; }, { maxAgeMs: 100, now: () => clock });
    await r.ensureFresh();
    await r.ensureFresh();
    assert.equal(calls, 1);
    clock += 101;
    await r.ensureFresh();
    assert.equal(calls, 2);
  });

  test('clear forgets the data, also on the phone, and drops a fetch still running', async () => {
    const storage = memoryStorage();
    const network = deferred<string>();
    const r = createResource('mine', () => network.promise, { storage });
    const running = r.refresh();
    await r.clear();
    network.resolve('stale');
    await running;
    assert.equal(r.getState().data, undefined);
    assert.equal(storage.map.has('mine'), false);
  });

  test('ignores saved data from another format version', async () => {
    const storage = memoryStorage({ k: JSON.stringify({ v: 0, at: 1, data: 'ancient' }) });
    const r = createResource('k', async () => 'fresh', { storage });
    await r.ensureFresh();
    assert.equal(r.getState().data, 'fresh');
  });

  test('mutate changes the data in place, tells listeners, keeps the fetch time, and saves it', async () => {
    const storage = memoryStorage();
    let t = 1000;
    const r = createResource('m', async () => ({ n: 1 }), { storage, now: () => t });
    r.mutate((d) => ({ n: d.n + 1 }));
    assert.equal(r.getState().data, undefined, 'nothing to change before the first fetch');
    await r.refresh();
    let calls = 0;
    r.subscribe(() => { calls += 1; });
    t = 5000;
    r.mutate((d) => ({ n: d.n + 1 }));
    assert.deepEqual(r.getState().data, { n: 2 });
    assert.equal(r.getState().fetchedAt, 1000);
    assert.equal(calls, 1);
    await new Promise((res) => setImmediate(res));
    assert.deepEqual(JSON.parse(storage.map.get('m')!).data, { n: 2 });
    r.mutate((d) => d);
    assert.equal(calls, 1, 'no change, no update');
  });
});
