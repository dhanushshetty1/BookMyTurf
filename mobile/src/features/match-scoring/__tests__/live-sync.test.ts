import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createScorer } from '../engine/index.ts';
import { recordFromServer, summaryRow, uploadOf, withoutUndo } from '../live/payload.ts';
import { createMatchSyncer, DEBOUNCE_MS, FIRST_RETRY_MS, type SyncDeps, type SyncMeta } from '../live/syncer.ts';
import { buildScoredMatch } from '../setup.ts';
import { withActiveMatch } from '../teams.ts';
import type { ScoredMatch } from '../types.ts';

const base = () => buildScoredMatch({
  teams: { Warriors: { name: 'Lions', players: ['A', 'B'] }, Hustlers: { name: 'Tigers', players: ['C', 'D'] } },
  sharedPlayer: '', overs: 2, maxOversPerBowler: 2, tossWinner: 'Warriors', tossChoice: 'Bat',
}, { key: 'booking-1', turfName: 'Green Park', courtName: 'Main', startsAt: '', endsAt: '' }, 'u1', 1);

/** A record after a couple of balls (so the current over carries undo snapshots). */
const played = (): ScoredMatch => {
  let record = base();
  const scorer = createScorer(record.match, { onChange: (m) => { record = withActiveMatch(record, m); } });
  const [w1, w2] = record.match.warriors;
  scorer.selectBatter('striker', w1);
  scorer.selectBatter('nonStriker', w2);
  scorer.selectBowler(record.match.hustlers[0]);
  scorer.runs(4);
  scorer.runs(1);
  return record;
};

test('uploads leave out undo snapshots and the scorer account, and read back as a match', () => {
  const record = played();
  assert.ok(record.match.overBalls.some((b) => b._snap), 'the scorer keeps undo snapshots');
  const upload = uploadOf(record);
  assert.equal(timeOf(upload.rev), record.updatedAt);
  assert.equal(uploadOf(record).rev, upload.rev, 'the same content always gets the same rev (retries are recognised)');
  assert.equal(upload.state.userId, null);
  assert.ok(upload.state.match.overBalls.every((b) => b._snap === undefined));
  assert.ok(JSON.stringify(upload.state).length < JSON.stringify(record).length / 2, 'much smaller without snapshots');
  assert.deepEqual(upload.summary, { title: 'Lions vs Tigers', turfName: 'Green Park', status: 'live', scoreLine: 'Lions 5/0 (0.2)', resultLine: '' });

  const back = recordFromServer(JSON.parse(JSON.stringify(upload.state)), 'u2');
  assert.ok(back);
  assert.equal(back.userId, 'u2');
  assert.equal(back.match.inn1.runs, 5);
  assert.equal(recordFromServer({ version: 2 }, 'u2'), null, 'unknown formats are refused');
  assert.equal(recordFromServer(null, 'u2'), null);
  assert.deepEqual(withoutUndo(record.match).inn1, record.match.inn1);

  const row = summaryRow('K7M4QX', upload.summary, '2026-11-30T10:00:00.000Z');
  assert.equal(row.id, 'K7M4QX');
  assert.equal(row.status, 'live');
});

/** The time part of an upload's rev ("t2~fingerprint" → "t2"). */
const timeOf = (rev: string) => rev.split('~')[0];

/** A fake server and clock for the uploader. */
const harness = (overrides: Partial<SyncDeps> = {}) => {
  const calls: string[] = [];
  const timers: { at: number; fn: () => void }[] = [];
  let clock = 0;
  const saved = new Map<string, SyncMeta>();
  let serverVersion = 0;
  const deps: SyncDeps = {
    share: async (body) => { calls.push(`share:${timeOf(body.rev)}`); serverVersion = 1; return { code: 'K7M4QX', version: 1, rev: body.rev }; },
    sync: async (_id, body) => {
      calls.push(`sync:${body.baseVersion}:${timeOf(body.rev)}`);
      if (body.baseVersion !== serverVersion) throw Object.assign(new Error('conflict'), { response: { status: 409 } });
      serverVersion += 1;
      return { version: serverVersion };
    },
    loadMeta: async (id) => saved.get(id) ?? null,
    saveMeta: async (id, meta) => { saved.set(id, meta); },
    statusOf: (e) => (e as { response?: { status?: number } }).response?.status,
    messageOf: (e) => (e as Error).message,
    wait: (fn, ms) => {
      const timer = { at: clock + ms, fn };
      timers.push(timer);
      return () => { timers.splice(timers.indexOf(timer), 1); };
    },
    ...overrides,
  };
  /** Moves the clock, running due timers and letting their async work finish. */
  const advance = async (ms: number) => {
    clock += ms;
    for (;;) {
      const due = timers.filter((t) => t.at <= clock).sort((a, b) => a.at - b.at)[0];
      if (!due) break;
      timers.splice(timers.indexOf(due), 1);
      due.fn();
      for (let i = 0; i < 20; i += 1) await Promise.resolve();
    }
  };
  return { deps, calls, saved, advance, setServerVersion: (v: number) => { serverVersion = v; } };
};

const at = (record: ScoredMatch, updatedAt: string): ScoredMatch => ({ ...record, updatedAt });

test('shares a new match once, then sends only the newest copy after a pause', async () => {
  const h = harness();
  const syncer = createMatchSyncer('m1', h.deps);
  const record = played();
  syncer.push(at(record, 't1'));
  syncer.push(at(record, 't2'));
  assert.deepEqual(h.calls, [], 'waits before uploading');
  await h.advance(DEBOUNCE_MS);
  assert.deepEqual(h.calls, ['share:t2']);
  assert.equal(syncer.getState().status, 'synced');
  assert.equal(syncer.getState().code, 'K7M4QX');
  assert.equal(timeOf(h.saved.get('m1')?.syncedRev ?? ''), 't2');
  assert.equal(h.saved.get('m1')?.version, 1);

  syncer.push(at(record, 't3'));
  assert.equal(syncer.getState().status, 'pending');
  await h.advance(DEBOUNCE_MS);
  assert.deepEqual(h.calls, ['share:t2', 'sync:1:t3']);
  assert.equal(syncer.getState().status, 'synced');
  assert.equal(h.saved.get('m1')?.version, 2);
});

test('an old match that was never shared is not uploaded when reopened', async () => {
  const h = harness();
  const syncer = createMatchSyncer('m2', h.deps);
  syncer.push(at(played(), 't1'), { share: false });
  await h.advance(DEBOUNCE_MS);
  assert.deepEqual(h.calls, []);
  assert.equal(syncer.getState().status, 'off');
});

test('offline: keeps the score, retries later and catches up', async () => {
  let online = false;
  const h = harness();
  const share = h.deps.share;
  h.deps.share = async (body) => {
    if (!online) throw new Error('Network Error');
    return share(body);
  };
  const syncer = createMatchSyncer('m3', h.deps);
  syncer.push(at(played(), 't1'));
  await h.advance(DEBOUNCE_MS);
  assert.equal(syncer.getState().status, 'offline');
  online = true;
  syncer.push(at(played(), 't2'));
  await h.advance(FIRST_RETRY_MS);
  assert.equal(syncer.getState().status, 'synced');
  assert.deepEqual(h.calls, ['share:t2']);
});

test('another phone scored since: stops uploading and says so; loading the latest starts over', async () => {
  const h = harness();
  const syncer = createMatchSyncer('m4', h.deps);
  syncer.push(at(played(), 't1'));
  await h.advance(DEBOUNCE_MS);
  h.setServerVersion(5); // the other phone uploaded four times
  syncer.push(at(played(), 't2'));
  await h.advance(DEBOUNCE_MS);
  assert.equal(syncer.getState().status, 'conflict');
  syncer.push(at(played(), 't3'));
  await h.advance(DEBOUNCE_MS * 4);
  assert.equal(h.calls.filter((c) => c.startsWith('sync')).length, 1, 'no more uploads after a conflict');

  syncer.reset({ code: 'K7M4QX', version: 5, syncedRev: 't9' });
  assert.equal(syncer.getState().status, 'synced');
  syncer.push(at(played(), 't10'));
  await h.advance(DEBOUNCE_MS);
  assert.deepEqual(h.calls.at(-1), 'sync:5:t10');
  assert.equal(syncer.getState().status, 'synced');
});

test('the server refusing the match (e.g. booking cancelled) stops with its message', async () => {
  const h = harness({
    share: async () => { throw Object.assign(new Error('No confirmed cricket booking of yours matches this match.'), { response: { status: 404 } }); },
  });
  const syncer = createMatchSyncer('m5', h.deps);
  syncer.push(at(played(), 't1'));
  await h.advance(DEBOUNCE_MS);
  assert.equal(syncer.getState().status, 'unavailable');
  assert.match(syncer.getState().message, /booking/);
});

test('two different changes in the same millisecond are both uploaded', async () => {
  const h = harness();
  const syncer = createMatchSyncer('m6', h.deps);
  const first = played();
  syncer.push(at(first, 'same-ms'));
  await h.advance(DEBOUNCE_MS);
  const scorer = createScorer(first.match);
  scorer.runs(6);
  syncer.push({ ...first, match: scorer.match, updatedAt: 'same-ms' });
  await h.advance(DEBOUNCE_MS);
  assert.deepEqual(h.calls, ['share:same-ms', 'sync:1:same-ms']);
  assert.equal(syncer.getState().status, 'synced');
});
