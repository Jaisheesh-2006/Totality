import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ticketVerdict } from '../src/core/verdict.js';
import { demoPortfolio } from '../src/demo/portfolio.js';

const HOUR = 60 * 60 * 1000;
const now = Date.UTC(2026, 11, 14, 9);
// Times are written as hours from now.
const at = (hour) => now + hour * HOUR;

const site = (id, name = id) => ({ id, name, timeZone: 'UTC', allowedFrom: 0, allowedTo: 0 });
const circuit = (id, siteId, ...dependsOn) => ({ id, siteId, carrier: 'Any', ref: id, dependsOn });
const work = (id, start, end, fields) => ({
  id, provider: 'Northwind', maintenanceId: id, circuitIds: [], partIds: [], start: at(start), end: at(end),
  impact: 'OUTAGE', status: 'CONFIRMED', issueKey: null, needsReview: false, ...fields,
});
const unclear = (id, fields) => work(id, 0, 0, { start: null, end: null, needsReview: true, ...fields });
const freeze = (id, siteId, start, end) => ({ id, siteId, start: at(start), end: at(end), reason: 'Sales' });

// Site a (a1, a2) and site b (b1, b2); a1 and b1 share the duct.
const pair = {
  sites: [site('a'), site('b')],
  parts: [{ id: 'duct', name: 'Duct', ref: 'D-1', kind: 'last-mile' }],
  circuits: [circuit('a1', 'a', 'duct'), circuit('a2', 'a'), circuit('b1', 'b', 'duct'), circuit('b2', 'b')],
  windows: [],
  freezes: [],
};
const single = { ...pair, sites: [site('s')], circuits: [circuit('s1', 's')] };
// The verdict is always asked for the window "w".
const verdict = (portfolio) => ticketVerdict(portfolio, 'w', now);
const levels = (list) => list.map((entry) => [entry.site.id, entry.level]);
// [site, level, [start, end] of each risk in hours from now]
const brief = (list) => list.map((entry) => [
  entry.site.id, entry.level, entry.risks.map((risk) => [(risk.start - now) / HOUR, (risk.end - now) / HOUR]),
]);

test('demo story: the same blackout from both tickets, then possible and last path', () => {
  const portfolio = demoPortfolio(now);
  const [fromW1, fromW2] = ['w1', 'w2'].map((id) => {
    const entry = ticketVerdict(portfolio, id, now).find((item) => item.site.id === 'pune');
    assert.equal(entry.level, 'dark');
    assert.deepEqual(entry.risks.map((risk) => [risk.severity, risk.end - risk.start]), [['dark', 2 * HOUR]]);
    return entry.risks;
  });
  assert.deepEqual(fromW1, fromW2);
  for (const [id, siteId, level] of [['w3', 'leeds', 'possible'], ['w4', 'austin', 'last-path']]) {
    assert.equal(ticketVerdict(portfolio, id, now).find((item) => item.site.id === siteId).level, level);
  }
});

test('the worst level wins, and only its own periods are listed', () => {
  const ask = (...others) => brief(verdict({
    ...pair, windows: [...others, work('w', 1, 10, { circuitIds: ['a2'] })],
  }));
  // Each line drops the cause of the level above it.
  const possible = work('possible', 2, 3, { circuitIds: ['a1'], impact: 'DEGRADED' });
  const dark = work('dark', 5, 6, { circuitIds: ['a1'] });
  const review = unclear('review', { circuitIds: ['a1'] });
  assert.deepEqual(ask(dark, possible, review), [['a', 'dark', [[5, 6]]]]);
  assert.deepEqual(ask(possible, review), [['a', 'possible', [[2, 3]]]]);
  assert.deepEqual(ask(review), [['a', 'unknown', []]]);
  assert.deepEqual(ask(), [['a', 'last-path', [[1, 10]]]]);
});

test('ok: two circuits are still up, or the work does no harm', () => {
  const three = { ...pair, circuits: [...pair.circuits, circuit('a3', 'a')] };
  assert.deepEqual(brief(verdict({ ...three, windows: [work('w', 1, 2, { circuitIds: ['a2'] })] })), [['a', 'ok', []]]);
  for (const impact of ['NO-IMPACT', 'REDUCED-REDUNDANCY']) {
    assert.deepEqual(brief(verdict({ ...pair, windows: [work('w', 1, 2, { circuitIds: ['a2'], impact })] })), [['a', 'ok', []]]);
  }
});

test('a site with one circuit is dark or possible, never on its last path', () => {
  for (const [impact, level] of [['OUTAGE', 'dark'], ['DEGRADED', 'possible']]) {
    assert.deepEqual(brief(verdict({ ...single, windows: [work('w', 1, 2, { circuitIds: ['s1'], impact })] })), [['s', level, [[1, 2]]]]);
  }
});

test('reach: a named circuit, a named part, and a shared part', () => {
  const ask = (fields) => levels(verdict({ ...pair, windows: [work('w', 1, 2, fields)] }));
  assert.deepEqual(ask({ circuitIds: ['a2'] }), [['a', 'last-path']]);
  assert.deepEqual(ask({ partIds: ['duct'] }), [['a', 'last-path'], ['b', 'last-path']]);
  assert.deepEqual(ask({ circuitIds: ['a1'] }), [['a', 'last-path'], ['b', 'last-path']]);
  // Other work at a site the window cannot affect adds no entry.
  const windows = [work('w', 1, 2, { circuitIds: ['a2'] }), work('x', 1, 2, { circuitIds: ['b2'] }), unclear('r', { circuitIds: ['b2'] })];
  assert.deepEqual(levels(verdict({ ...pair, windows })), [['a', 'last-path']]);
});

test('an entry has the whole site and the whole risk', () => {
  const circuits = [circuit('a1', 'a', 'duct'), circuit('a2', 'a', 'duct')];
  const ask = (fields) => {
    const [entry, ...rest] = verdict({ ...pair, circuits, windows: [work('w', 1, 2, { status: 'TENTATIVE', ...fields })] });
    assert.deepEqual(rest, []);
    entry.risks[0].causes = entry.risks[0].causes.toSorted((x, y) => x.circuitId.localeCompare(y.circuitId));
    return entry;
  };
  const expected = (level, causes) => ({
    site: site('a'), level, freezes: [],
    risks: [{ siteId: 'a', start: at(1), end: at(2), severity: level, causes, unconfirmed: true }],
  });
  const cause = (circuitId, certain, sharedPartId) => ({ circuitId, windowId: 'w', certain, sharedPartId });
  assert.deepEqual(ask({ circuitIds: ['a1'] }), expected('possible', [cause('a1', true, null), cause('a2', false, 'duct')]));
  assert.deepEqual(ask({ partIds: ['duct'] }), expected('dark', [cause('a1', true, 'duct'), cause('a2', true, 'duct')]));
});

test('several periods are listed in time order, with both windows as causes', () => {
  const [entry] = verdict({
    ...pair,
    windows: [work('late', 6, 7, { circuitIds: ['a1'] }), work('w', 1, 10, { circuitIds: ['a2'] }), work('early', 2, 3, { circuitIds: ['a1'] })],
  });
  assert.deepEqual(brief([entry]), [['a', 'dark', [[2, 3], [6, 7]]]]);
  assert.deepEqual(entry.risks.map((risk) => risk.causes.map((cause) => cause.windowId).toSorted()), [['early', 'w'], ['late', 'w']]);
});

test('periods caused only by other windows do not count', () => {
  const onS1 = { circuitIds: ['s1'] };
  assert.deepEqual(brief(verdict({ ...single, windows: [work('w', 1, 2, onS1), work('x', 5, 6, onS1)] })), [['s', 'dark', [[1, 2]]]]);
  // Site a is dark at hour 5 without the help of w, which leaves one path at hour 1.
  const elsewhere = work('x', 5, 6, { circuitIds: ['a1', 'a2'] });
  assert.deepEqual(
    brief(verdict({ ...pair, windows: [elsewhere, work('w', 1, 2, { circuitIds: ['a2'] })] })), [['a', 'last-path', [[1, 2]]]],
  );
  // Harmless work helps to cause nothing, even during a blackout.
  assert.deepEqual(
    brief(verdict({ ...pair, windows: [elsewhere, work('w', 5, 6, { circuitIds: ['a2'], impact: 'NO-IMPACT' })] })), [['a', 'ok', []]],
  );
});

test('a period counts until it ends', () => {
  const ask = (start, end) => brief(verdict({
    ...pair, windows: [work('w', -5, 10, { circuitIds: ['a2'], status: 'IN-PROCESS' }), work('x', start, end, { circuitIds: ['a1'] })],
  }));
  assert.deepEqual(ask(-4, -2), [['a', 'last-path', [[-2, 10]]]]);
  assert.deepEqual(ask(-4, 0), [['a', 'last-path', [[0, 10]]]]);
  assert.deepEqual(ask(-4, 1), [['a', 'dark', [[-4, 1]]]]);
});

test('freezes the window overlaps at that site, whatever the level', () => {
  const { siteId, ...everywhere } = freeze('missing', null, 4, 6);
  const freezes = [
    freeze('own', 'a', 5, 6), freeze('only-b', 'b', 7, 9), freeze('null', null, 1, 20), everywhere,
    freeze('before', null, 3, 5), freeze('after', 'a', 8, 10), freeze('far', 'a', 30, 40),
  ];
  const ask = (fields) => verdict({ ...pair, freezes, windows: [work('w', 5, 8, fields)] });
  const named = (...ids) => ids.map((id) => freezes.find((item) => item.id === id));
  const sorted = (entry) => entry.freezes.toSorted((x, y) => x.id.localeCompare(y.id));
  for (const impact of ['OUTAGE', 'DEGRADED', 'REDUCED-REDUNDANCY', 'NO-IMPACT']) {
    assert.deepEqual(ask({ circuitIds: ['a2'], impact }).map(sorted), [named('missing', 'null', 'own')], impact);
  }
  // Site b is reached only through the duct it shares with a1.
  assert.deepEqual(ask({ circuitIds: ['a1'] }).map(sorted), [named('missing', 'null', 'own'), named('missing', 'null', 'only-b')]);
});

test('sorted worst first, then by site name', () => {
  // The IDs sort the other way round, so sorting by ID would fail.
  const sites = [
    site('1', 'Ok'), site('2', 'Last'), site('3', 'Unknown'), site('4', 'Possible'), site('5', 'Dark Z'), site('6', 'Dark A'),
  ];
  const circuits = [
    circuit('o1', '1'), circuit('o2', '1'), circuit('o3', '1'), circuit('l1', '2'), circuit('l2', '2'),
    circuit('u1', '3'), circuit('u2', '3'), circuit('p1', '4', 'duct'), circuit('p2', '4', 'duct'), circuit('z1', '5'), circuit('a1', '6'),
  ];
  const windows = [work('w', 1, 2, { circuitIds: ['o1', 'l1', 'u1', 'p1', 'z1', 'a1'] }), unclear('r', { circuitIds: ['u2'] })];
  assert.deepEqual(
    verdict({ ...pair, sites, circuits, windows }).map((entry) => [entry.site.name, entry.level]),
    [['Dark A', 'dark'], ['Dark Z', 'dark'], ['Possible', 'possible'], ['Unknown', 'unknown'], ['Last', 'last-path'], ['Ok', 'ok']],
  );
});

test('nothing to say: unknown, cancelled, completed, finished, or reaches no circuit', () => {
  const onS1 = { circuitIds: ['s1'] };
  const ask = (window) => verdict({ ...single, windows: [window], freezes: [freeze('f', null, -10, 10)] });
  assert.equal(ask(work('w', 1, 2, onS1)).length, 1);
  for (const window of [
    work('other', 1, 2, onS1), work('w', 1, 2, { ...onS1, status: 'CANCELLED' }), work('w', 1, 2, { ...onS1, status: 'COMPLETED' }),
    work('w', -2, -1, onS1), work('w', -2, 0, onS1), work('w', 1, 2), work('w', 1, 2, { circuitIds: ['gone'], partIds: ['gone', 'duct'] }),
    unclear('w'),
  ]) assert.deepEqual(ask(window), []);
});

test('a window that needs review makes its sites unknown, with or without times', () => {
  const times = { start: at(1), end: at(2) };
  const blackout = work('x', 1, 2, { circuitIds: ['a1', 'a2'] });
  const freezes = [freeze('f', null, 0, 10)];
  for (const [fields, siteIds] of [[{ circuitIds: ['a2'] }, ['a']], [{ circuitIds: ['a1'] }, ['a', 'b']], [{ partIds: ['duct'] }, ['a', 'b']]]) {
    for (const extra of [{}, times]) {
      for (const others of [[], [blackout]]) {
        assert.deepEqual(
          verdict({ ...pair, freezes, windows: [unclear('w', { ...fields, ...extra }), ...others] }),
          siteIds.map((id) => ({ site: site(id), level: 'unknown', risks: [], freezes: [] })),
        );
      }
    }
  }
});

test('the portfolio is not changed', () => {
  const portfolio = demoPortfolio(now);
  portfolio.windows.push(unclear('r', { circuitIds: [portfolio.circuits[0].id] }));
  const before = structuredClone(portfolio);
  for (const { id } of before.windows) ticketVerdict(portfolio, id, now);
  assert.deepEqual(portfolio, before);
});
