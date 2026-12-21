// Loading and removing the demo story, on an in-memory database.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { MIGRATIONS } from '../src/db/schema.js';
import { loadPortfolio } from '../src/db/portfolio.js';
import { addItems, deleteDemo, listDemo, updateItem } from '../src/db/network.js';
import { deleteByTicket, loadChanges } from '../src/db/notices.js';
import { demoConflicts, demoNetwork, demoPortfolio } from '../src/demo/portfolio.js';
import { CHANGE_REF, DEMO_CHANGE, DEMO_INCIDENT, demoChangeTime, demoNotices, demoReply, FREE_TEXT, REPLY_TO } from '../src/demo/notices.js';
import { readNotice } from '../src/ingest/read-notice.js';
import { saveNotice } from '../src/ingest/save-notice.js';
import { checkReading } from '../src/core/ai-notice.js';
import { toChangeWindow, whyBlocked } from '../src/core/changes.js';
import { findNamed, likelyCauses } from '../src/core/incidents.js';
import { checkOffers } from '../src/core/offers.js';
import { readNetworkCsv } from '../src/core/network-csv.js';
import { findRisks } from '../src/core/redundancy.js';
import { LOOK_BACK, newSharedPart, suggestSharedParts, withSharedPart } from '../src/core/shared-parts.js';
import { addInferredPart, dismissPair } from '../src/db/shared-parts.js';
import { summarise } from '../src/core/summary.js';

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const NOW = Date.UTC(2026, 11, 16, 9);
const HEADLINE = { darkWindows: 1, possibleWindows: 1, lastPathHours: 5 };
const TYPES = { site: 'sites', part: 'parts', circuit: 'circuits', freeze: 'freezes' };
const TABLES = ['sites', 'parts', 'circuits', 'circuit_parts', 'freezes', 'notices', 'notice_history', 'incidents', 'dismissed_pairs', 'changes'];
const KEYS = Array.from({ length: 12 }, (_, i) => `DEMO-${i + 1}`);

// The story must work on any day: an ordinary one, new year, and the days before and
// of the 2027 clock changes (US 14 March and 7 November, UK 28 March and 31 October).
// Each day is tried just before midnight UTC, at midnight and in the afternoon.
const MOMENTS = [
  '2026-12-16', '2026-12-28', '2026-12-31', '2027-01-01', '2027-03-10', '2027-03-14', '2027-03-24',
  '2027-03-28', '2027-10-27', '2027-10-31', '2027-11-03', '2027-11-07',
].flatMap((day) => [-1, 0, 13.5 * HOUR].map((offset) => Date.parse(day) + offset));

const emptyDb = () => {
  const db = new DatabaseSync(':memory:');
  for (const [, statement] of MIGRATIONS) db.exec(statement);
  return { db, query: async (text, params = []) => db.prepare(text).all(...params) };
};
// Every row of every table. Order is not promised, so the rows are sorted.
const allRows = (db) => Object.fromEntries(
  TABLES.map((table) => [table, db.prepare(`SELECT * FROM ${table}`).all().map((row) => JSON.stringify(row)).sort()]),
);
const addNetwork = async (network, query) => {
  for (const [type, list] of Object.entries(TYPES)) await addItems(type, network[list], query);
};
const save = async (notice, index, query, now = NOW, issueKey = KEYS[index]) => {
  const { circuits, parts } = await loadPortfolio(query, now);
  return saveNotice(notice, {
    issueKey, position: 0, receivedAt: now + index, circuits, parts, query, newId: randomUUID, now: now + index,
  });
};

// What a correct reading of the free text says, taken from the text itself.
const readEmail = (email) => {
  const field = (name) => email.match(new RegExp(`${name}:\\s+(.+)`))[1].trim();
  const time = (name) => `${new Date(field(name).replace(' at ', ' ')).toISOString().slice(0, 16)} | ${field(name)}`;
  const { carrier } = demoPortfolio(NOW).circuits.find(({ ref }) => ref === field('Circuit affected'));
  return checkReading(email, {
    provider: carrier, maintenance_id: field('Reference'), circuit_refs: field('Circuit affected'),
    start: time('Start'), end: time('End'), time_zone: 'UTC | UTC', impact: `OUTAGE | ${email.match(/fully down/)[0]}`,
  });
};
const saveEmail = (query, now = NOW) => save(readEmail(demoNotices(now)[FREE_TEXT]), FREE_TEXT, query, now);

const load = async (query, now = NOW) => {
  await addNetwork(demoNetwork(now, randomUUID), query);
  for (const [i, text] of demoNotices(now).entries()) {
    for (const notice of await readNotice({ text, icsFiles: [] })) {
      const { needsReview, problems } = await save(notice, i, query, now);
      assert.deepEqual({ needsReview, problems }, { needsReview: false, problems: [] }, `text ${i + 1}`);
    }
  }
};
const remove = async (query) => {
  for (const key of KEYS) await deleteByTicket(key, query);
  await deleteDemo(query);
};

// Things a person added, which the demo remover must not touch.
const HAND = {
  sites: [{ id: 'hs', name: 'Oslo office', timeZone: 'Europe/Oslo', allowedFrom: 22, allowedTo: 6 }],
  parts: [{ id: 'hp', name: 'Oslo duct', ref: 'OD-1', kind: 'other' }],
  circuits: [{ id: 'hc', siteId: 'hs', carrier: 'Northwind Fiber', ref: 'NW-OSL-1', dependsOn: ['hp'] }],
  freezes: [{ id: 'hf', siteId: 'hs', start: NOW, end: NOW + DAY, reason: 'Audit' }],
};
const HAND_NOTICE = {
  provider: 'Northwind Fiber', maintenanceId: 'MX-9', circuitRefs: ['NW-OSL-1'], start: NOW + DAY, end: NOW + 2 * DAY,
  impact: 'OUTAGE', status: 'CONFIRMED', sequence: 0, source: 'maintnote', quotes: {}, problems: [],
};
const handDb = async () => {
  const { db, query } = emptyDb();
  await addNetwork(HAND, query);
  assert.equal((await save(HAND_NOTICE, 0, query, NOW, 'HAND-1')).needsReview, false);
  return { db, query };
};

// The same content whatever the ids are: references become names.
const sorted = (items) => items.sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)));
const networkContent = ({ sites, parts, circuits, freezes }) => {
  const names = new Map([...sites, ...parts].map(({ id, name }) => [id, name]));
  const plain = ({ id, demo, ...item }) => item;
  return {
    sites: sorted(sites.map(plain)),
    parts: sorted(parts.map(plain)),
    circuits: sorted(circuits.map((circuit) => ({
      ...plain(circuit), siteId: names.get(circuit.siteId), dependsOn: circuit.dependsOn.map((id) => names.get(id)),
    }))),
    freezes: sorted(freezes.map((freeze) => ({ ...plain(freeze), siteId: names.get(freeze.siteId) }))),
  };
};
const openWindows = ({ circuits, windows }) => sorted(windows
  .filter(({ status }) => status !== 'CANCELLED')
  .map(({ provider, maintenanceId, circuitIds, start, end, impact, status, needsReview }) => ({
    provider, maintenanceId, start, end, impact, status, needsReview,
    refs: circuitIds.map((id) => circuits.find((circuit) => circuit.id === id).ref),
  })));
const headline = async (query, now = NOW) => {
  const { circuits, windows } = await loadPortfolio(query, now);
  return summarise(findRisks(circuits, windows).risks, now, now + 14 * DAY);
};
const changesOf = async (id, query) =>
  (await loadChanges(id, query)).map(({ change, issueKey }) => [change, issueKey]);

test('loading gives the story of demoPortfolio and the same headline on any day', async () => {
  for (const now of MOMENTS) {
    const label = new Date(now).toISOString();
    const { query } = emptyDb();
    await load(query, now);
    const loaded = await loadPortfolio(query, now);
    assert.deepEqual(networkContent(loaded), networkContent(demoPortfolio(now)), label);
    assert.deepEqual(openWindows(loaded), openWindows(demoPortfolio(now)), label);
    assert.deepEqual(await headline(query, now), HEADLINE, label);
  }
});

test('one maintenance is moved, and one is cancelled before it takes Austin dark', async () => {
  const { query } = emptyDb();
  await load(query);
  const { circuits, windows } = await loadPortfolio(query, NOW);

  const moved = windows.filter(({ maintenanceId }) => maintenanceId === 'CHG-55120');
  assert.equal(moved.length, 1);
  assert.deepEqual(await changesOf(moved[0].id, query), [['new', 'DEMO-2'], ['rescheduled', 'DEMO-3']]);

  const cancelled = windows.filter(({ status }) => status === 'CANCELLED');
  assert.equal(cancelled.length, 1);
  assert.deepEqual(await changesOf(cancelled[0].id, query), [['new', 'DEMO-7'], ['cancelled', 'DEMO-8']]);

  const austin = circuits.find(({ id }) => id === cancelled[0].circuitIds[0]).siteId;
  const isAustinDark = (list) =>
    findRisks(circuits, list).risks.some(({ siteId, severity }) => siteId === austin && severity === 'dark');
  assert.equal(isAustinDark(windows), false);
  assert.equal(isAustinDark(windows.map((window) => ({ ...window, status: 'CONFIRMED' }))), true);
});

test('one text is an email only AI can read, and saving it keeps the headline', async () => {
  for (const now of MOMENTS) {
    const label = new Date(now).toISOString();
    const texts = demoNotices(now);
    assert.equal(texts.length, KEYS.length);
    assert.deepEqual(await readNotice({ text: texts[FREE_TEXT], icsFiles: [] }), [], label);

    const notice = readEmail(texts[FREE_TEXT]);
    assert.deepEqual(notice.problems, [], label);
    const weekday = new Date(notice.start).toLocaleDateString('en-GB', { weekday: 'long', timeZone: 'UTC' });
    assert.match(texts[FREE_TEXT], new RegExp(`Start:\\s+${weekday}`), label);

    const { query } = emptyDb();
    await load(query, now);
    const { needsReview, change } = await saveEmail(query, now);
    assert.deepEqual({ needsReview, change }, { needsReview: false, change: 'new' }, label);
    assert.deepEqual(await headline(query, now), HEADLINE, label);
  }
});

test('the demo incident has one likely cause on any day, also an hour after loading', async () => {
  for (const now of MOMENTS) {
    const { query } = emptyDb();
    await load(query, now);
    const portfolio = await loadPortfolio(query, now);
    const named = findNamed(`${DEMO_INCIDENT.summary}\n${DEMO_INCIDENT.text}`, portfolio);
    for (const createdAt of [now, now + HOUR]) {
      const causes = likelyCauses({ createdAt, ...named }, portfolio);
      const works = causes.map(({ windowId }) => portfolio.windows.find(({ id }) => id === windowId).maintenanceId);
      assert.deepEqual([works, causes[0]?.certain], [['HBR-2231'], true], new Date(now).toISOString());
    }
  }
});

const suggest = async (query, now = NOW) => {
  const portfolio = await loadPortfolio(query, now, LOOK_BACK);
  return { portfolio, suggestions: suggestSharedParts(portfolio, [], [], now) };
};

test('the demo hints at one hidden shared part, and confirming it gives 7 last-path hours', async () => {
  for (const now of MOMENTS) {
    const label = new Date(now).toISOString();
    const { query } = emptyDb();
    await load(query, now);
    const { portfolio, suggestions } = await suggest(query, now);
    assert.equal(suggestions.length, 1, label);
    const [{ circuitIds, times, issueKeys }] = suggestions;
    assert.deepEqual(portfolio.circuits.filter(({ id }) => circuitIds.includes(id)).map(({ ref }) => ref).sort(), ['BP-AUS-118', 'NW-AUS-031'], label);
    assert.deepEqual([times.length, issueKeys.length], [3, 2], label);

    const after = { ...HEADLINE, lastPathHours: 7 };
    const part = { ...newSharedPart(circuitIds, portfolio.circuits), id: 'new-part' };
    const shared = withSharedPart(await loadPortfolio(query, now), circuitIds, part);
    assert.deepEqual(summarise(findRisks(shared.circuits, shared.windows).risks, now, now + 14 * DAY), after, label);
    await addInferredPart(part, circuitIds, query);
    assert.deepEqual(await headline(query, now), after, label);
    assert.deepEqual((await suggest(query, now)).suggestions, [], label);
  }
});

test('removing the demo also takes a confirmed or rejected hint', async () => {
  const { db, query } = await handDb();
  const before = allRows(db);
  await load(query);
  const { portfolio, suggestions: [{ circuitIds }] } = await suggest(query);
  await addInferredPart({ ...newSharedPart(circuitIds, portfolio.circuits), id: 'new-part' }, circuitIds, query);
  await dismissPair(circuitIds, query);
  await remove(query);
  assert.deepEqual(allRows(db), before);
});

test('removing leaves a clean database empty', async () => {
  const { db, query } = emptyDb();
  await load(query);
  await saveEmail(query);
  await remove(query);
  for (const [table, rows] of Object.entries(allRows(db))) assert.deepEqual(rows, [], table);
});

test('removing keeps everything a person added, and takes edited demo items too', async () => {
  const { db, query } = await handDb();
  const before = allRows(db);
  await load(query);
  await saveEmail(query);

  // The edits come from a form, which knows nothing about `demo`.
  const isDemo = ({ id }) => !['hs', 'hp', 'hc', 'hf'].includes(id);
  const { sites, parts, circuits, freezes } = await loadPortfolio(query, NOW);
  await updateItem('site', { ...sites.find(isDemo), name: 'Edited site' }, query);
  await updateItem('part', { ...parts.find(isDemo), name: 'Edited part' }, query);
  await updateItem('circuit', { ...circuits.find(isDemo), ref: 'EDITED-1' }, query);
  await updateItem('freeze', { ...freezes.find(isDemo), reason: 'Edited freeze' }, query);
  const listed = await listDemo(query);
  assert.ok(listed.sites.includes('Edited site'));
  assert.deepEqual([listed.parts, listed.freezes], [['Edited part'], ['Edited freeze']]);

  await remove(query);
  assert.deepEqual(allRows(db), before);
});

test('a circuit a person linked to a demo part only loses that link', async () => {
  const { db, query } = await handDb();
  const before = allRows(db);
  await load(query);
  const { parts } = await loadPortfolio(query, NOW);
  const demoPart = parts.find(({ id }) => id !== 'hp').id;
  await updateItem('circuit', { ...HAND.circuits[0], dependsOn: ['hp', demoPart] }, query);
  await remove(query);
  assert.deepEqual(allRows(db), before);
});

test('load, remove and load again gives the same story without duplicates', async () => {
  const { db, query } = emptyDb();
  const story = async () => {
    const portfolio = await loadPortfolio(query, NOW);
    const counts = Object.entries(allRows(db)).map(([table, rows]) => [table, rows.length]);
    return { network: networkContent(portfolio), windows: openWindows(portfolio), counts };
  };
  await load(query);
  const first = await story();
  await remove(query);
  await load(query);
  assert.deepEqual(await story(), first);
  assert.deepEqual(await headline(query), HEADLINE);
});

test('a removal that stops at any database call can be run again', async () => {
  let calls = 0;
  let stopAt = 0;
  do {
    stopAt += 1;
    calls = 0;
    const { db, query } = await handDb();
    const before = allRows(db);
    await load(query);
    await saveEmail(query);
    const stopping = async (...args) => {
      calls += 1;
      if (calls === stopAt) throw new Error('The database stopped');
      return query(...args);
    };
    await remove(stopping).catch(() => {});
    await remove(query);
    assert.deepEqual(allRows(db), before, `stopped at call ${stopAt}`);
  } while (calls >= stopAt); // The last round never reached its stop.
  assert.ok(stopAt > KEYS.length);
});

test('deleting by ticket takes its notices, also one that a later ticket changed', async () => {
  const { db, query } = emptyDb();
  await load(query);
  const { windows } = await loadPortfolio(query, NOW);
  const { id } = windows.find(({ maintenanceId }) => maintenanceId === 'CHG-55120');
  const others = ({ notices, notice_history: history }) =>
    [...notices, ...history].filter((row) => !row.includes(id));
  const before = others(allRows(db));

  // A notice that waits for a person belongs to the ticket too.
  const waiting = await save({ ...HAND_NOTICE, circuitRefs: ['UNKNOWN-1'] }, 1, query);
  assert.equal(waiting.needsReview, true);

  for (let run = 1; run <= 2; run += 1) {
    await deleteByTicket('DEMO-2', query);
    const rows = allRows(db);
    assert.deepEqual([...rows.notices, ...rows.notice_history], before, `run ${run}`);
  }
});

test('demoNetwork has the content of demoPortfolio under new ids', () => {
  const first = demoNetwork(NOW, randomUUID);
  const second = demoNetwork(NOW, randomUUID);
  assert.deepEqual(networkContent(first), networkContent(demoPortfolio(NOW)));
  assert.match(networkContent(first).freezes[0].siteId, /^Pune/);

  const items = [first, second, demoPortfolio(NOW)].flatMap((network) => Object.values(TYPES).flatMap((list) => network[list]));
  assert.equal(new Set(items.map(({ id }) => id)).size, items.length);
  for (const list of Object.values(TYPES)) assert.ok(first[list].every(({ demo }) => demo === true), list);
});

test('only a saved item that clashes with the demo gives a sentence', () => {
  const network = demoNetwork(NOW, randomUUID);
  const nothing = { sites: [], parts: [], circuits: [], windows: [], freezes: [] };
  const [{ carrier, ref }] = network.circuits;
  const circuit = { ...HAND.circuits[0], carrier, ref };
  const count = (saved) => {
    const sentences = demoConflicts(network, { ...nothing, ...saved });
    assert.ok(sentences.every((sentence) => typeof sentence === 'string' && sentence.trim()));
    return sentences.length;
  };
  const sites = [{ ...HAND.sites[0], name: ` ${network.sites[0].name.toUpperCase().replace(' ', '  ')}` }];
  const parts = [{ ...HAND.parts[0], name: network.parts[0].name }];
  assert.equal(count({}), 0);
  assert.equal(count(HAND), 0);
  assert.equal(count({ circuits: [{ ...circuit, carrier: 'Other Carrier' }] }), 0);
  assert.equal(count({ sites }), 1);
  assert.equal(count({ parts }), 1);
  assert.equal(count({ circuits: [circuit] }), 1);
  assert.equal(count({ sites, parts, circuits: [circuit] }), 3);
});

test('a person who imported a CSV example can still load the demo', () => {
  const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
  const examples = {
    'network.csv': read('./notices/network.csv'),
    'import-csv.jsx': read('../src/frontend/main-ui-kit/import-csv.jsx').match(/`(site,time zone,[^`]*)`/)[1],
  };
  // Notices are matched by reference only, so a shared reference would reach both networks.
  const refsOf = ({ circuits, parts }) =>
    [...circuits, ...parts].filter(({ ref }) => ref).map(({ ref }) => ref.toLowerCase().replace(/\s+/g, ''));
  const demo = demoNetwork(NOW, randomUUID);
  for (const [label, text] of Object.entries(examples)) {
    const { rejected, ...imported } = readNetworkCsv(text, { sites: [], parts: [], circuits: [], freezes: [] }, randomUUID);
    assert.deepEqual(rejected, [], label);
    assert.ok(imported.circuits.length > 0, label);
    assert.deepEqual(demoConflicts(demo, imported), [], label);
    const refs = refsOf(imported);
    assert.deepEqual(refsOf(demo).filter((ref) => refs.includes(ref)), [], label);
  }
});

test('listDemo names only what belongs to the demo', async () => {
  const { query } = await handDb();
  const nothing = { sites: [], parts: [], freezes: [] };
  assert.deepEqual(await listDemo(query), nothing);
  await load(query);
  const { sites, parts, freezes } = await listDemo(query);
  const demo = demoPortfolio(NOW);
  assert.deepEqual(sites.toSorted(), demo.sites.map(({ name }) => name).sort());
  assert.deepEqual(parts.toSorted(), demo.parts.map(({ name }) => name).sort());
  assert.deepEqual(freezes, demo.freezes.map(({ reason }) => reason));
  await remove(query);
  assert.deepEqual(await listDemo(query), nothing);
});

test('the reply of the carrier offers a dark time, a frozen time and a good one', async () => {
  const offerLine = /(?:Mon|Tues|Wednes|Thurs|Fri|Satur|Sun)day (\d+) (\w+) at (\d+):(\d\d) ([ap]m)/;
  for (const now of MOMENTS) {
    const label = new Date(now).toISOString();
    const portfolio = demoPortfolio(now);
    const w2 = portfolio.windows.find(({ id }) => id === 'w2');

    // The ticket of the reply is the one that moved CHG-55120 to its final times.
    const [notice] = await readNotice({ text: demoNotices(now)[REPLY_TO], icsFiles: [] });
    assert.deepEqual([notice.maintenanceId, notice.start, notice.end], ['CHG-55120', w2.start, w2.end], label);

    const lines = demoReply(now);
    const offers = lines.filter((line) => offerLine.test(line)).map((line) => {
      const [words, day, month, hour, minute, half] = line.match(offerLine);
      // The line has no year: take the first such day that is not before today.
      const year = new Date(now).getUTCFullYear();
      const read = (y) => Date.parse(`${day} ${month} ${y} ${hour}:${minute} ${half} UTC`);
      const local = read(year) < now - DAY ? read(year + 1) : read(year);
      return `${new Date(local).toISOString().slice(0, 16)} | | ${words}`;
    });
    assert.equal(offers.length, 3, label);

    const result = checkOffers(portfolio, 'w2', { offers, timeZone: 'Asia/Kolkata | India time' }, lines.join('\n'), now);
    const [dark, frozen, good] = result.offers;
    assert.deepEqual(result.offers.map(({ fits, problems }) => [fits, problems]), [[false, []], [false, []], [true, []]], label);
    assert.match(dark.sites[0].level, /^dark$/i, label);
    assert.match(JSON.stringify(dark.sites), /MX-1234/, label);
    assert.doesNotMatch(frozen.sites[0].level, /^dark$/i, label);
    assert.match(JSON.stringify(frozen.sites), /Quarter-end sales/, label);
    assert.equal(result.best, good.option, label);
  }
});

// --- The team's own change in the demo story ---

const changeText = `${DEMO_CHANGE.summary}\n${DEMO_CHANGE.text}`;
// The loaded demo with the change added, `shift` milliseconds away from its own time.
const withChange = async (now, shift = 0) => {
  const { query } = emptyDb();
  await load(query, now);
  const portfolio = await loadPortfolio(query, now);
  const { start, end } = demoChangeTime(now);
  const fields = { s: new Date(start + shift).toISOString(), e: new Date(end + shift).toISOString() };
  const { circuitIds } = findNamed(changeText, portfolio);
  const window = toChangeWindow({ issueKey: 'KEY', fields, circuitIds }, { startIds: ['s'], endIds: ['e'] });
  return { ...portfolio, windows: [...portfolio.windows, window] };
};
const headlineOf = ({ circuits, windows }, now) => summarise(findRisks(circuits, windows).risks, now, now + 14 * DAY);

test('the demo change names one line, at Austin clinic', () => {
  const portfolio = demoPortfolio(NOW);
  const { siteIds, circuitIds } = findNamed(changeText, portfolio);
  assert.deepEqual(circuitIds.map((id) => portfolio.circuits.find((circuit) => circuit.id === id).ref), [CHANGE_REF]);
  assert.deepEqual(siteIds.map((id) => portfolio.sites.find((site) => site.id === id).name), ['Austin clinic']);
});

test('the demo change keeps the headline and is not blocked at its own time', async () => {
  for (const now of MOMENTS) {
    const label = new Date(now).toISOString();
    const portfolio = await withChange(now);
    assert.deepEqual(headlineOf(portfolio, now), HEADLINE, label);
    assert.equal(whyBlocked(portfolio, 'change:KEY', now), null, label);
  }
});

test('the demo change moved 5 hours earlier takes Austin clinic dark and is blocked', async () => {
  for (const now of MOMENTS) {
    const label = new Date(now).toISOString();
    const portfolio = await withChange(now, -5 * HOUR);
    assert.equal(headlineOf(portfolio, now).darkWindows, 2, label);
    const message = whyBlocked(portfolio, 'change:KEY', now);
    for (const part of ['Austin clinic', 'MX-1340', 'CHG-55203']) assert.ok(message?.includes(part), `${label} ${part}: ${message}`);
  }
});

test('the demo change is not read as a standard notice', async () => {
  assert.deepEqual(await readNotice({ text: DEMO_CHANGE.text, icsFiles: [] }), []);
});
