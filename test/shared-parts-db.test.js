// Saving confirmed and dismissed shared parts, on an in-memory database.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { MIGRATIONS } from '../src/db/schema.js';
import { loadPortfolio } from '../src/db/portfolio.js';
import { addImport, addItems, deleteDemo, deleteItem, listDemo } from '../src/db/network.js';
import { LOOK_BACK, newSharedPart, suggestSharedParts } from '../src/core/shared-parts.js';
import { loadIncidentsSince, putIncident } from '../src/db/incidents.js';
import { addInferredPart, dismissPair, loadDismissedPairs } from '../src/db/shared-parts.js';
import { saveNotice } from '../src/ingest/save-notice.js';

const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.UTC(2027, 0, 12, 2);

const site = (id, name) => ({ id, name, timeZone: 'Europe/London', allowedFrom: 22, allowedTo: 6 });
const circuit = (id, siteId, carrier, dependsOn = []) => ({ id, siteId, carrier, ref: `REF-${id}`, dependsOn });
const part = (id, name) => ({ id, name, ref: null, kind: 'other' });
const NETWORK = {
  sites: [site('s1', 'Leeds'), site('s2', 'Pune')],
  parts: [part('p1', 'Canal Street duct'), part('p2', 'Mill pit')],
  circuits: [
    circuit('c1', 's1', 'Northwind Fiber', ['p1']), circuit('c2', 's1', 'Bluepeak Telecom', ['p2']),
    circuit('c3', 's1', 'Harbor Networks', ['p1']), circuit('c4', 's2', 'Northwind Fiber'),
    circuit('c5', 's2', 'Bluepeak Telecom'),
  ],
};
const PAIRS = [['c1', 'c2'], ['c2', 'c3'], ['c4', 'c5']];

const setUp = async () => {
  const db = new DatabaseSync(':memory:');
  for (const [, statement] of MIGRATIONS) db.exec(statement);
  const query = async (text, params = []) => db.prepare(text).all(...params);
  await addImport(NETWORK, query);
  return { db, query };
};
// Every row of every table. Order is not promised, so the rows are sorted.
const allRows = (db) => Object.fromEntries(
  db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'").all()
    .map(({ name }) => [name, db.prepare(`SELECT * FROM "${name}"`).all().map((row) => JSON.stringify(row)).sort()]),
);
const load = async (query) => {
  const { parts, circuits } = await loadPortfolio(query, NOW);
  const byId = (a, b) => a.id.localeCompare(b.id);
  return { parts: parts.sort(byId), circuits: circuits.map((item) => ({ ...item, dependsOn: item.dependsOn.toSorted() })).sort(byId) };
};
const dismissed = async (query) => (await loadDismissedPairs(query)).map((pair) => pair.toSorted()).sort();
const withPart = (added, ids) => ({
  parts: [...NETWORK.parts, added].sort((a, b) => a.id.localeCompare(b.id)),
  circuits: NETWORK.circuits.map((item) => (ids.includes(item.id) ? { ...item, dependsOn: [...item.dependsOn, added.id].sort() } : item)),
});

// Run the action once for each place it can stop: the n-th database call fails.
const stopAtEveryCall = async (prepare, act, check) => {
  for (let stop = 1; ; stop += 1) {
    assert.ok(stop < 100, 'the action never finished');
    const { db, query } = await prepare();
    let calls = 0;
    const failing = async (...args) => {
      calls += 1;
      if (calls === stop) throw new Error('The database stopped');
      return query(...args);
    };
    await act(failing).catch((error) => { if (calls < stop) throw error; });
    const failed = calls >= stop;
    await check({ db, query, failed, label: `stopped at call ${stop}` });
    if (!failed) return;
  }
};

test('a dismissed pair is saved once, in any order', async () => {
  const { query } = await setUp();
  assert.deepEqual(await loadDismissedPairs(query), []);
  for (const pair of [['c2', 'c1'], ['c2', 'c1'], ['c1', 'c2'], ['c2', 'c3']]) await dismissPair(pair, query);
  assert.deepEqual(await dismissed(query), [['c1', 'c2'], ['c2', 'c3']]);
});

test('deleting a circuit or its site forgets only its own dismissed pairs', async () => {
  for (const [type, id, left] of [
    ['circuit', 'c1', PAIRS.slice(1)], ['circuit', 'c2', PAIRS.slice(2)], ['circuit', 'c3', [PAIRS[0], PAIRS[2]]],
    ['site', 's1', PAIRS.slice(2)], ['site', 's2', PAIRS.slice(0, 2)], ['part', 'p1', PAIRS],
  ]) {
    const { query } = await setUp();
    for (const pair of PAIRS) await dismissPair(pair, query);
    await deleteItem(type, id, query);
    assert.deepEqual(await dismissed(query), left, `${type} ${id}`);
  }
});

test('a confirmed part is saved with its two circuits, or not at all', async () => {
  const added = part('n1', 'Shared by REF-c1 and REF-c2');
  const again = { ...added, id: 'n2' };
  const before = await load((await setUp()).query);
  await stopAtEveryCall(setUp, (query) => addInferredPart(added, ['c1', 'c2'], query), async ({ db, query, failed, label }) => {
    const found = await load(query);
    const full = withPart(added, ['c1', 'c2']);
    if (!failed) {
      assert.deepEqual(found, full);
      const inferred = db.prepare("SELECT circuit_id, part_id FROM circuit_parts WHERE source = 'inferred' ORDER BY circuit_id").all();
      assert.deepEqual(inferred.map((row) => [row.circuit_id, row.part_id]), [['c1', 'n1'], ['c2', 'n1']]);
      return;
    }
    assert.deepEqual(found, found.parts.length > before.parts.length ? full : before, label);
    await addInferredPart(again, ['c1', 'c2'], query);
    assert.deepEqual(await load(query), withPart(again, ['c1', 'c2']), `${label}, then again`);
  });
});

test('removing the demo takes its confirmed and dismissed pairs, also after it stopped', async () => {
  // A confirmed part and a dismissed pair of the person's own circuits must stay.
  const own = async () => {
    const { db, query } = await setUp();
    await addInferredPart(part('n1', 'Own shared cable'), ['c1', 'c2'], query);
    await dismissPair(['c4', 'c5'], query);
    return { db, query };
  };
  const before = allRows((await own()).db);
  const withDemo = async () => {
    const { db, query } = await own();
    const demo = (items) => items.map((item) => ({ ...item, demo: true }));
    await addItems('site', demo([site('d', 'Demo office')]), query);
    await addItems('part', demo([part('dp', 'Demo duct')]), query);
    await addItems('circuit', demo([
      circuit('d1', 'd', 'Northwind Fiber', ['dp']), circuit('d2', 'd', 'Bluepeak Telecom'), circuit('d3', 'd', 'Harbor Networks'),
    ]), query);
    await addInferredPart(part('dn', 'Demo shared cable'), ['d1', 'd2'], query);
    await dismissPair(['d3', 'd1'], query);
    return { db, query };
  };
  const { query: listing } = await withDemo();
  assert.deepEqual((await listDemo(listing)).parts.toSorted(), ['Demo duct', 'Demo shared cable']);

  await stopAtEveryCall(withDemo, deleteDemo, async ({ db, query, failed, label }) => {
    if (failed) await deleteDemo(query);
    assert.deepEqual(allRows(db), before, label);
    assert.deepEqual((await listDemo(query)).parts, [], label);
  });
});

test('saved incidents lead to a suggestion until a person answers it', async () => {
  const nights = [NOW - 300 * DAY, NOW - 60 * DAY, NOW - 2 * DAY];
  const suggest = async (query) => suggestSharedParts(
    await loadPortfolio(query, NOW, LOOK_BACK), await loadIncidentsSince(NOW - LOOK_BACK, query), await loadDismissedPairs(query), NOW,
  );
  for (const answer of [
    async (pair, query) => addInferredPart({ id: 'n1', ...newSharedPart(pair, (await loadPortfolio(query, NOW)).circuits) }, pair, query),
    dismissPair,
  ]) {
    const { query } = await setUp();
    for (const [i, night] of nights.entries()) {
      for (const [j, id] of ['c1', 'c2'].entries()) {
        await putIncident({ issueKey: `INC-${i}${j}`, createdAt: night + j * 60_000, siteIds: ['s1'], circuitIds: [id], linked: [] }, query);
      }
    }
    const [found, ...others] = await suggest(query);
    assert.deepEqual(others, []);
    assert.deepEqual({ ...found, circuitIds: found.circuitIds.toSorted(), issueKeys: found.issueKeys.toSorted() }, {
      siteId: 's1', circuitIds: ['c1', 'c2'], times: nights, issueKeys: ['INC-00', 'INC-01', 'INC-10', 'INC-11', 'INC-20', 'INC-21'],
    });
    await answer(found.circuitIds, query);
    assert.deepEqual(await suggest(query), []);
  }
});

test('ended windows are kept for 30 days, or for as long as asked', async () => {
  const { query } = await setUp();
  const ends = { soon: NOW + DAY, new: NOW - 29 * DAY, old: NOW - 31 * DAY, older: NOW - 200 * DAY, oldest: NOW - 366 * DAY };
  for (const [name, end] of Object.entries(ends)) {
    await saveNotice({
      provider: 'Northwind Fiber', maintenanceId: name, circuitRefs: ['REF-c1'], start: end - DAY / 4, end,
      impact: 'OUTAGE', status: 'CONFIRMED', sequence: 1, source: 'maintnote', quotes: {}, problems: [], receivedAt: end - 7 * DAY,
    }, {
      issueKey: `NET-${name}`, receivedAt: end - 7 * DAY, circuits: NETWORK.circuits, parts: NETWORK.parts,
      query, newId: () => `id-${name}`, now: end - 7 * DAY,
    });
  }
  const names = async (...keep) => (await loadPortfolio(query, NOW, ...keep)).windows.map((window) => window.maintenanceId).sort();
  assert.deepEqual(await names(), ['new', 'soon']);
  assert.deepEqual(await names(365 * DAY), ['new', 'old', 'older', 'soon']);
  assert.deepEqual(await names(0), ['soon']);
});
