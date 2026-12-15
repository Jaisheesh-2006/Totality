import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { MIGRATIONS } from '../src/db/schema.js';
import { loadPortfolio } from '../src/db/portfolio.js';
import { addItems, updateItem, deleteItem, addImport } from '../src/db/network.js';
import { demoPortfolio } from '../src/demo/portfolio.js';

const SITES = [
  { id: 's1', name: 'Pune Office', timeZone: 'Asia/Kolkata', allowedFrom: 22, allowedTo: 5 },
  { id: 's2', name: 'Leeds', timeZone: 'Europe/London', allowedFrom: 0, allowedTo: 0 },
];
const PARTS = [
  { id: 'p1', name: 'Hub North', ref: null, kind: 'hub' },
  { id: 'p2', name: 'Duct 7', ref: 'D7', kind: 'building-entry' },
  { id: 'p3', name: 'Duct 8', ref: 'D8', kind: 'other' },
];
const CIRCUITS = [
  { id: 'c1', siteId: 's1', carrier: 'Nordwave', ref: 'NW-1', dependsOn: ['p1', 'p2'] },
  { id: 'c2', siteId: 's1', carrier: 'Bluefin', ref: 'NW-1', dependsOn: [] },
  { id: 'c3', siteId: 's2', carrier: 'Bluefin', ref: 'BF-1', dependsOn: ['p1'] },
];
const FREEZES = [
  { id: 'f1', siteId: 's1', start: Date.UTC(2027, 0, 1), end: Date.UTC(2027, 0, 2), reason: 'Audit' },
  { id: 'f2', siteId: 's2', start: Date.UTC(2027, 1, 1), end: Date.UTC(2027, 1, 2), reason: 'Launch' },
  { id: 'f3', siteId: null, start: Date.UTC(2027, 2, 1), end: Date.UTC(2027, 2, 2), reason: 'Peak' },
];

const emptyDb = () => {
  const db = new DatabaseSync(':memory:');
  // Migrations may run again on a site that already has the tables.
  for (const [, statement] of [...MIGRATIONS, ...MIGRATIONS]) db.exec(statement);
  const query = async (text, params = []) => db.prepare(text).all(...params);
  return { db, query };
};
const filledDb = async () => {
  const { db, query } = emptyDb();
  await addImport({ sites: SITES, parts: PARTS, circuits: CIRCUITS }, query);
  await addItems('freeze', FREEZES, query);
  return { db, query };
};

// Order is not promised, so sort everything. The copies also drop SQLite's own row type.
const sorted = (items) => items
  .map((item) => (item.dependsOn ? { ...item, dependsOn: item.dependsOn.toSorted() } : { ...item }))
  .sort((a, b) => a.id.localeCompare(b.id));
const load = async (query) => Object.fromEntries(
  Object.entries(await loadPortfolio(query)).map(([type, items]) => [type, sorted(items)]),
);
const expected = (changes = {}) => ({
  sites: SITES, parts: PARTS, circuits: CIRCUITS, windows: [], freezes: FREEZES, ...changes,
});
const PUNE_DELETED = expected({ sites: [SITES[1]], circuits: [CIRCUITS[2]], freezes: FREEZES.slice(1) });

// Every stored row of every table, to find leftovers that loadPortfolio would not show.
const everyRow = (db) => JSON.stringify(
  db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'").all()
    .map(({ name }) => db.prepare(`SELECT * FROM "${name}"`).all()),
);

// Run the action once for each place it can stop: the n-th database call fails.
const stopAtEveryCall = async (setUp, act, check) => {
  for (let stop = 1; ; stop += 1) {
    assert.ok(stop < 100, 'the action never finished');
    const { db, query } = await setUp();
    let calls = 0;
    let failed = false;
    const failing = async (text, params) => {
      calls += 1;
      if (calls === stop) {
        failed = true;
        throw new Error('stopped');
      }
      return query(text, params);
    };
    await act(failing).catch((error) => { if (!failed) throw error; });
    await check({ db, query, failed, label: `stopped at call ${stop}` });
    if (!failed) return;
  }
};

test('migration names are unique', () => {
  assert.ok(MIGRATIONS.length > 0);
  assert.equal(new Set(MIGRATIONS.map(([name]) => name)).size, MIGRATIONS.length);
});

test('what is added loads back the same', async () => {
  const { query } = emptyDb();
  const nothing = { sites: [], parts: [], circuits: [], windows: [], freezes: [] };
  for (const type of ['site', 'part', 'circuit', 'freeze']) await addItems(type, [], query);
  await addImport({ sites: [], parts: [], circuits: [] }, query);
  assert.deepEqual(await load(query), nothing);

  for (const [type, items] of [['site', SITES], ['part', PARTS], ['circuit', CIRCUITS], ['freeze', FREEZES]]) {
    await addItems(type, items, query);
  }
  assert.deepEqual(await load(query), expected());
  assert.deepEqual(await load((await filledDb()).query), expected());
});

test('loaded items have the same shape as the demo data', async () => {
  const { query } = emptyDb();
  const { sites, parts, circuits } = demoPortfolio(Date.now());
  await addImport({ sites, parts, circuits }, query);
  const loaded = await load(query);
  for (const [type, items] of Object.entries({ sites, parts, circuits })) {
    const keys = (list) => list.map((item) => Object.keys(item).sort());
    assert.deepEqual(keys(loaded[type]), keys(sorted(items)), type);
  }
});

test('an update changes only that item', async () => {
  for (const [type, list, item] of [
    ['site', 'sites', { ...SITES[0], name: 'Pune HQ', timeZone: 'Asia/Tokyo', allowedFrom: 1, allowedTo: 2 }],
    ['part', 'parts', { ...PARTS[0], name: 'Hub West', ref: 'HW', kind: 'last-mile' }],
    ['circuit', 'circuits', { ...CIRCUITS[0], siteId: 's2', carrier: 'Redline', ref: 'RL-1', dependsOn: ['p2', 'p3'] }],
    ['circuit', 'circuits', { ...CIRCUITS[0], dependsOn: [] }],
    ['circuit', 'circuits', { ...CIRCUITS[0], dependsOn: ['p1', 'p2', 'p3'] }],
    ['freeze', 'freezes', { ...FREEZES[0], siteId: null, start: 5, end: 6, reason: 'Moved' }],
  ]) {
    const { query } = await filledDb();
    await updateItem(type, item, query);
    assert.deepEqual(await load(query), expected({ [list]: [item, ...expected()[list].slice(1)] }));
  }
});

test('the database refuses names that differ only in capitals or spaces', async () => {
  for (const [type, item] of [
    ['site', { ...SITES[0], id: 'new', name: 'PUNE  office' }],
    ['part', { ...PARTS[0], id: 'new', name: 'hubnorth' }],
    ['circuit', { ...CIRCUITS[0], id: 'new', carrier: 'nord wave', ref: 'nw - 1', dependsOn: [] }],
  ]) {
    const { query } = await filledDb();
    await assert.rejects(addItems(type, [item], query), undefined, type);
    assert.deepEqual(await load(query), expected());
  }
});

test('a delete removes what belongs to the item and nothing else', async () => {
  for (const [type, id, after] of [
    ['site', 's1', PUNE_DELETED],
    ['part', 'p1', expected({
      parts: PARTS.slice(1),
      circuits: CIRCUITS.map((circuit) => ({ ...circuit, dependsOn: circuit.dependsOn.filter((part) => part !== 'p1') })),
    })],
    ['circuit', 'c1', expected({ circuits: CIRCUITS.slice(1) })],
    ['freeze', 'f1', expected({ freezes: FREEZES.slice(1) })],
  ]) {
    const { db, query } = await filledDb();
    const gone = type === 'site' ? ['s1', 'c1', 'c2', 'f1'] : [id];
    for (const old of gone) assert.ok(everyRow(db).includes(`"${old}"`));
    await deleteItem(type, id, query);
    assert.deepEqual(await load(query), after);
    for (const old of gone) assert.ok(!everyRow(db).includes(`"${old}"`), `${old} left behind`);
  }
});

test('an import of 1000 circuits works', async () => {
  const { query } = emptyDb();
  const circuits = Array.from({ length: 1000 }, (_, i) => ({
    id: `c${i}`, siteId: 's1', carrier: 'Nordwave', ref: `NW-${i}`, dependsOn: ['p1', 'p2'],
  }));
  await addImport({ sites: SITES, parts: PARTS, circuits }, query);
  assert.deepEqual((await load(query)).circuits, sorted(circuits));
});

test('SQL inside a name is stored as plain text', async () => {
  const { query } = emptyDb();
  const name = "x'); DROP TABLE sites; --";
  await addItems('site', [{ ...SITES[0], name }], query);
  await updateItem('site', { ...SITES[0], name: `${name}!` }, query);
  assert.deepEqual((await load(query)).sites, [{ ...SITES[0], name: `${name}!` }]);
});

test('a stopped add never shows a circuit without all its shared parts', async () => {
  const added = [
    { id: 'c8', siteId: 's1', carrier: 'Redline', ref: 'RL-8', dependsOn: ['p1', 'p2', 'p3'] },
    { id: 'c9', siteId: 's2', carrier: 'Redline', ref: 'RL-9', dependsOn: ['p2', 'p3'] },
  ];
  for (const [setUp, act] of [
    [filledDb, (query) => addItems('circuit', added, query)],
    [async () => emptyDb(), (query) => addImport({ sites: SITES, parts: PARTS, circuits: added }, query)],
  ]) {
    await stopAtEveryCall(setUp, act, async ({ query, failed, label }) => {
      const { circuits } = await load(query);
      for (const circuit of added) {
        const found = circuits.find(({ id }) => id === circuit.id);
        if (found || !failed) assert.deepEqual(found, circuit, label);
      }
    });
  }
});

test('a stopped update keeps all the old or all the new shared parts', async () => {
  for (const [before, after] of [[['p1'], ['p2']], [['p1', 'p2'], ['p2', 'p3']]]) {
    const circuit = { ...CIRCUITS[0], dependsOn: before };
    const setUp = async () => {
      const { db, query } = emptyDb();
      await addImport({ sites: SITES, parts: PARTS, circuits: [circuit] }, query);
      return { db, query };
    };
    const act = (query) => updateItem('circuit', { ...circuit, dependsOn: after }, query);
    await stopAtEveryCall(setUp, act, async ({ query, failed, label }) => {
      const [{ dependsOn }] = (await load(query)).circuits;
      const holds = (parts) => parts.every((part) => dependsOn.includes(part));
      assert.ok(holds(before) || holds(after), `${label}: ${dependsOn}`);
      if (!failed) assert.deepEqual(dependsOn, after);
    });
  }
});

test('a stopped site delete still lists the site and can be run again', async () => {
  await stopAtEveryCall(filledDb, (query) => deleteItem('site', 's1', query), async ({ db, query, failed, label }) => {
    if (failed) {
      assert.ok((await load(query)).sites.some(({ id }) => id === 's1'), label);
      await deleteItem('site', 's1', query);
    }
    assert.deepEqual(await load(query), PUNE_DELETED, label);

    // A stopped delete may leave a circuit_parts row: its id is never used again. Other tables must be clean.
    const rows = failed
      ? JSON.stringify(['sites', 'circuits', 'freezes'].map((table) => db.prepare(`SELECT * FROM ${table}`).all()))
      : everyRow(db);
    for (const old of ['s1', 'c1', 'c2', 'f1']) assert.ok(!rows.includes(`"${old}"`), `${label}: ${old} left behind`);

    // The same site and circuits can come back under new ids, with only the shared parts given now.
    const site = { ...SITES[0], id: 's9' };
    const circuits = [
      { ...CIRCUITS[0], id: 'c8', siteId: 's9', dependsOn: ['p3'] },
      { ...CIRCUITS[1], id: 'c9', siteId: 's9', dependsOn: [] },
    ];
    await addItems('site', [site], query);
    await addItems('circuit', circuits, query);
    assert.deepEqual(await load(query), {
      ...PUNE_DELETED, sites: [...PUNE_DELETED.sites, site], circuits: [...PUNE_DELETED.circuits, ...circuits],
    }, label);
  });
});
