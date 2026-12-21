import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildTimeline, liveStatus, sitePeriods } from '../src/core/timeline.js';
import { demoPortfolio } from '../src/demo/portfolio.js';

const HOUR = 60 * 60 * 1000;
const now = Date.UTC(2026, 11, 14, 9);
// Times are written as hours from now; the drawing covers hours -24 to 100.
const at = (hour) => now + hour * HOUR;
const edges = { now, from: at(-24), to: at(100) };

const site = (id) => ({ id, name: id, timeZone: 'UTC', allowedFrom: 0, allowedTo: 0 });
const circuit = (id, siteId, ...dependsOn) => ({ id, siteId, carrier: 'Any', ref: id, dependsOn });
const work = (id, start, end, fields) => ({
  id, provider: 'Northwind', maintenanceId: id, circuitIds: [], partIds: [], start: at(start), end: at(end),
  impact: 'OUTAGE', status: 'CONFIRMED', issueKey: null, needsReview: false, ...fields,
});
const unclear = (id, fields) => work(id, 0, 0, { start: null, end: null, needsReview: true, ...fields });
const freeze = (id, siteId, start, end) => ({ id, siteId, start: at(start), end: at(end), reason: 'Sales' });
const build = (portfolio) => buildTimeline({ parts: [], windows: [], freezes: [], ...portfolio }, edges);
const ids = (items) => items.map((item) => item.id);
const levels = ({ rows }) => rows.map((row) => [row.site.id, row.level]);

// Site a (a1, a2) and site b (b1, b2); a1 and b1 share the duct.
const pair = {
  sites: [site('a'), site('b')],
  parts: [{ id: 'duct', name: 'Duct', ref: 'D-1', kind: 'last-mile' }],
  circuits: [circuit('a1', 'a', 'duct'), circuit('a2', 'a'), circuit('b1', 'b', 'duct'), circuit('b2', 'b')],
};
// { circuitId: bars }
const barsOf = (timeline) => Object.fromEntries(
  timeline.rows.flatMap((row) => row.lanes).map((lane) => [lane.circuit.id, lane.bars]),
);

test('live status changes exactly at the start and the end', () => {
  const window = work('w', 1, 3);
  assert.deepEqual(
    [at(1) - 1, at(1), at(3) - 1, at(3)].map((time) => liveStatus(window, time)),
    ['upcoming', 'in progress', 'in progress', 'finished'],
  );
});

test('demo story: worst site first, and the two-week summary', () => {
  const timeline = buildTimeline(demoPortfolio(now), { now, from: now, to: now + 14 * 24 * HOUR });
  assert.deepEqual(levels(timeline), [['pune', 'dark'], ['leeds', 'possible'], ['austin', 'last-path']]);
  assert.deepEqual(timeline.summary, { darkWindows: 1, possibleWindows: 1, lastPathHours: 5 });
});

test('rows go from the worst level to sites without circuits', () => {
  const timeline = build({
    sites: ['none', 'ok', 'last', 'unknown', 'possible', 'dark'].map(site),
    parts: [{ id: 'p', name: 'P', ref: 'P', kind: 'last-mile' }],
    circuits: [
      circuit('o1', 'ok'), circuit('l1', 'last'), circuit('l2', 'last'), circuit('u1', 'unknown'), circuit('u2', 'unknown'),
      circuit('p1', 'possible', 'p'), circuit('p2', 'possible', 'p'), circuit('d1', 'dark'),
    ],
    // The unclear work reaches three sites: it beats last-path, but not dark or possible.
    windows: [work('w', 5, 6, { circuitIds: ['l1', 'u1', 'p1', 'd1'] }), unclear('r', { circuitIds: ['u1', 'p1', 'd1'] })],
  });
  assert.deepEqual(levels(timeline), [
    ['dark', 'dark'], ['possible', 'possible'], ['unknown', 'unknown'], ['last', 'last-path'], ['ok', 'ok'], ['none', null],
  ]);
});

test('equal levels: earliest risk of that level first, then the name', () => {
  const timeline = build({
    // "early" loses one circuit at hour 1, but goes dark only at hour 20.
    sites: ['early', 'zoe', 'amy', 'y-ok', 'x-ok'].map(site),
    circuits: [
      circuit('e1', 'early'), circuit('e2', 'early'), circuit('z1', 'zoe'), circuit('m1', 'amy'),
      circuit('y1', 'y-ok'), circuit('x1', 'x-ok'),
    ],
    windows: [
      work('w1', 1, 30, { circuitIds: ['e1'] }), work('w2', 20, 21, { circuitIds: ['e2'] }),
      work('w3', 10, 11, { circuitIds: ['z1', 'm1'] }),
    ],
  });
  assert.deepEqual(levels(timeline), [['amy', 'dark'], ['zoe', 'dark'], ['early', 'dark'], ['x-ok', 'ok'], ['y-ok', 'ok']]);
});

test('a finished risk stays drawn but no longer counts', () => {
  const one = { sites: [site('a')], circuits: [circuit('a1', 'a')] };
  const finished = build({ ...one, windows: [work('w', -3, 0, { circuitIds: ['a1'] })] });
  assert.deepEqual(levels(finished), [['a', 'ok']]);
  assert.deepEqual(finished.rows[0].risks.map((r) => [r.siteId, r.severity, r.start, r.end]), [['a', 'dark', at(-3), at(0)]]);
  assert.deepEqual(finished.summary, { darkWindows: 0, possibleWindows: 0, lastPathHours: 0 });

  const running = build({ ...one, windows: [work('w', -3, 1, { circuitIds: ['a1'] })] });
  assert.deepEqual(levels(running), [['a', 'dark']]);
  assert.equal(running.summary.darkWindows, 1);
});

test('only what is ahead, up to the edge, counts', () => {
  const timeline = build({
    ...pair, windows: [work('now', -2, 2, { circuitIds: ['a2'] }), work('later', 100, 110, { circuitIds: ['b2'] })],
  });
  assert.deepEqual(levels(timeline), [['a', 'last-path'], ['b', 'ok']]);
  assert.deepEqual(timeline.rows[1].risks, []);
  assert.deepEqual(timeline.summary, { darkWindows: 0, possibleWindows: 0, lastPathHours: 2 });
});

test('unclear work reaches a site through a circuit, a part or a shared part', () => {
  for (const [fields, a, b] of [
    [{ circuitIds: ['a2'] }, 'unknown', 'ok'],
    [{ partIds: ['duct'] }, 'unknown', 'unknown'],
    [{ circuitIds: ['a1'] }, 'unknown', 'unknown'],
  ]) {
    const timeline = build({ ...pair, windows: [unclear('r', fields), unclear('orphan')] });
    assert.deepEqual(levels(timeline), [['a', a], ['b', b]]);
    assert.deepEqual(timeline.rows.map((row) => ids(row.reviews)), [a, b].map((level) => (level === 'unknown' ? ['r'] : [])));
    assert.deepEqual(ids(timeline.reviews).toSorted(), ['orphan', 'r']);
  }
});

test('a site shows its own freezes and those for every site', () => {
  const { siteId, ...everywhere } = freeze('missing', null, 8, 9);
  const { rows } = build({
    ...pair,
    freezes: [
      freeze('own', 'a', 1, 2), freeze('null', null, 3, 4), everywhere,
      freeze('past', 'a', -30, -24), freeze('far', null, 100, 101),
    ],
  });
  assert.deepEqual(rows.map((row) => ids(row.freezes).toSorted()), [['missing', 'null', 'own'], ['missing', 'null']]);
});

test('bars: named circuit, named part and shared part', () => {
  const reach = (fields) => Object.fromEntries(
    Object.entries(barsOf(build({ ...pair, windows: [work('w', 1, 2, fields)] })))
      .map(([id, bars]) => [id, bars.map((bar) => [bar.window.id, bar.direct, bar.via])]),
  );
  const direct = [['w', true, null]];
  const byPart = [['w', true, 'duct']];
  const shared = [['w', false, 'duct']];
  assert.deepEqual(reach({ circuitIds: ['a1'] }), { a1: direct, a2: [], b1: shared, b2: [] });
  assert.deepEqual(reach({ partIds: ['duct'] }), { a1: byPart, a2: [], b1: byPart, b2: [] });
  for (const impact of ['NO-IMPACT', 'REDUCED-REDUNDANCY']) {
    assert.deepEqual(reach({ circuitIds: ['a1'], impact }), { a1: direct, a2: [], b1: [], b2: [] });
    assert.deepEqual(reach({ partIds: ['duct'], impact }), { a1: byPart, a2: [], b1: byPart, b2: [] });
  }
});

test('bars: live status, and no bar for inactive, unclear or outside work', () => {
  const onA2 = { circuitIds: ['a2'] };
  const { a2 } = barsOf(build({
    ...pair,
    windows: [
      work('done', -3, -1, onA2), work('busy', -1, 1, onA2), work('next', 2, 3, onA2),
      work('cancelled', 2, 3, { ...onA2, status: 'CANCELLED' }), work('completed', 2, 3, { ...onA2, status: 'COMPLETED' }),
      work('unclear', 2, 3, { ...onA2, needsReview: true }), work('before', -30, -24, onA2), work('after', 100, 101, onA2),
    ],
  }));
  assert.deepEqual(
    Object.fromEntries(a2.map((bar) => [bar.window.id, bar.status])),
    { done: 'finished', busy: 'in progress', next: 'upcoming' },
  );
});

test('bars: freezes the work overlaps at that site', () => {
  const bars = barsOf(build({
    ...pair,
    windows: [work('w', 5, 8, { circuitIds: ['a1'] })],
    freezes: [freeze('all', null, 7, 9), freeze('only-b', 'b', 4, 6), freeze('touching', null, 8, 10)],
  }));
  assert.deepEqual(bars.a1[0].freezeIds, ['all']);
  assert.deepEqual(bars.b1[0].freezeIds.toSorted(), ['all', 'only-b']);
});

test('the portfolio is not changed', () => {
  const portfolio = demoPortfolio(now);
  portfolio.windows.push(unclear('r', { circuitIds: ['aus-1'] }));
  const before = structuredClone(portfolio);
  buildTimeline(portfolio, edges);
  assert.deepEqual(portfolio, before);
});

// The periods of a site with one circuit, as [start, end] in hours from now.
const periodsOf = (...windows) => {
  const { rows } = build({ sites: [site('a')], circuits: [circuit('a1', 'a')], windows });
  return sitePeriods(rows[0]).map(({ start, end }) => [(start - now) / HOUR, (end - now) / HOUR]);
};
const onA1 = { circuitIds: ['a1'] };

test('periods: Leeds in the demo has the hour before, the work and the hour after', () => {
  const portfolio = demoPortfolio(now);
  const { start, end } = portfolio.windows.find((window) => window.circuitIds.includes('lee-1'));
  const { rows } = buildTimeline(portfolio, { now, from: now, to: now + 14 * 24 * HOUR });
  // Both Leeds circuits have a bar for this work, but its edges count once.
  assert.deepEqual(sitePeriods(rows.find((row) => row.site.id === 'leeds')), [
    { start: start - HOUR, end: start }, { start, end }, { start: end, end: end + HOUR },
  ]);
});

test('periods: every start and end of overlapping work is an edge', () => {
  assert.deepEqual(periodsOf(work('late', 3, 8, onA1), work('early', 1, 5, onA1)), [[0, 1], [1, 3], [3, 5], [5, 8], [8, 9]]);
});

test('periods: the quiet time between two windows is a period too', () => {
  assert.deepEqual(periodsOf(work('w1', 1, 2, onA1), work('w2', 6, 7, onA1)), [[0, 1], [1, 2], [2, 6], [6, 7], [7, 8]]);
});

test('periods: back-to-back work and equal edges give no empty period', () => {
  assert.deepEqual(periodsOf(work('w1', 1, 3, onA1), work('w2', 3, 5, onA1)), [[0, 1], [1, 3], [3, 5], [5, 6]]);
  assert.deepEqual(periodsOf(work('w1', 1, 3, onA1), work('w2', 1, 3, onA1)), [[0, 1], [1, 3], [3, 4]]);
});

test('periods: harmless work adds no edges, and without other work there are none', () => {
  const harmless = [work('h1', 2, 9, { ...onA1, impact: 'NO-IMPACT' }), work('h2', 2, 9, { ...onA1, impact: 'REDUCED-REDUNDANCY' })];
  assert.deepEqual(periodsOf(...harmless, work('w', 1, 3, onA1)), [[0, 1], [1, 3], [3, 4]]);
  assert.deepEqual(periodsOf(...harmless), []);
  assert.deepEqual(periodsOf(), []);
});
