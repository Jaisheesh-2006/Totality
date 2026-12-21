// The team's own Jira changes: reading their times, refusing the ones that take a site dark, and saving their lines.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { changeWindowId, findDateFields, isDone, readPlannedTime, toChangeWindow, whyBlocked } from '../src/core/changes.js';
import { periodLabel } from '../src/core/time.js';
import { deleteChange, findChange, loadSavedChanges, putChange } from '../src/db/changes.js';
import { addImport } from '../src/db/network.js';
import { loadPortfolio } from '../src/db/portfolio.js';
import { MIGRATIONS } from '../src/db/schema.js';

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const NOW = Date.UTC(2026, 11, 14, 9);
const START = NOW + DAY;

const DATE_FIELDS = { startIds: ['s1', 's2'], endIds: ['e1', 'e2'] };
const jiraTime = (utcMs) => new Date(utcMs).toISOString().replace('Z', '+0000');
const ticket = (start, end, category = 'indeterminate') => ({
  s1: start && jiraTime(start), e1: end && jiraTime(end), status: { statusCategory: { key: category } },
});
const change = (issueKey, circuitIds, start = START, end = START + 4 * HOUR) => ({
  id: `change:${issueKey}`, provider: 'Change', maintenanceId: issueKey, circuitIds, partIds: [], start, end,
  impact: 'OUTAGE', status: 'CONFIRMED', issueKey, needsReview: false, isChange: true,
});

// --- Reading a ticket ---

test('the window of a change is named after its ticket', () => {
  assert.equal(changeWindowId('ITO-1'), 'change:ITO-1');
});

test('finds every planned start and end field, in any capitals and with spaces around', () => {
  const field = (id, name, type = 'datetime') => ({ id, name, schema: { type } });
  assert.deepEqual(findDateFields([
    field('f1', 'Planned end date'), field('f2', 'Planned start'), field('f3', ' PLANNED START DATE '), field('f4', 'planned End'),
  ]), { startIds: ['f2', 'f3'], endIds: ['f1', 'f4'] });
});

test('ignores fields with another name, another type or no type', () => {
  const others = ['Start date', 'Change start date', 'Actual planned start', 'End date']
    .map((name, i) => ({ id: `f${i}`, name, schema: { type: 'datetime' } }));
  const wrongType = [{ id: 'd', name: 'Planned start', schema: { type: 'date' } }, { id: 'n', name: 'Planned end' }];
  assert.deepEqual(findDateFields([...others, ...wrongType]), { startIds: [], endIds: [] });
  assert.deepEqual(findDateFields([]), { startIds: [], endIds: [] });
});

test('reads the planned time as UTC, with the offset Jira writes', () => {
  const fields = { s1: '2026-12-15T09:31:00.000-0500', e1: '2026-12-15T20:00:00.000+0530' };
  assert.deepEqual(readPlannedTime(fields, DATE_FIELDS), { start: Date.UTC(2026, 11, 15, 14, 31), end: Date.UTC(2026, 11, 15, 14, 30) });
});

test('the first filled-in field wins', () => {
  const [first, second] = [jiraTime(START), jiraTime(START + HOUR)];
  assert.deepEqual(readPlannedTime({ s1: first, s2: second, e1: null, e2: second }, DATE_FIELDS), { start: START, end: START + HOUR });
  assert.deepEqual(readPlannedTime({ s2: first, e2: second }, DATE_FIELDS), { start: START, end: START + HOUR });
});

test('an empty or unreadable time is null, and does not lose the other one', () => {
  for (const empty of [null, undefined, '', 'next Tuesday']) {
    assert.deepEqual(readPlannedTime({ s1: empty, e1: jiraTime(START) }, DATE_FIELDS), { start: null, end: START }, `${empty}`);
    assert.deepEqual(readPlannedTime({ s1: jiraTime(START), e1: empty }, DATE_FIELDS), { start: START, end: null }, `${empty}`);
  }
  assert.deepEqual(readPlannedTime(ticket(START, START), { startIds: [], endIds: [] }), { start: null, end: null });
});

test('a change is done only in a status of the done category', () => {
  const inCategory = (key) => isDone({ status: { statusCategory: { key } } });
  assert.deepEqual(['done', 'new', 'indeterminate'].map(inCategory), [true, false, false]);
});

test('a planned change becomes confirmed outage work', () => {
  const fields = ticket(START, START + 4 * HOUR);
  assert.deepEqual(toChangeWindow({ issueKey: 'ITO-1', fields, circuitIds: ['a1', 'a2'] }, DATE_FIELDS), change('ITO-1', ['a1', 'a2']));
});

for (const [name, fields] of [
  ['that is done', ticket(START, START + HOUR, 'done')],
  ['without a start', ticket(null, START)],
  ['without an end', ticket(START, null)],
  ['that ends when it starts', ticket(START, START)],
  ['that ends before it starts', ticket(START, START - HOUR)],
]) {
  test(`no window for a change ${name}`, () => {
    assert.equal(toChangeWindow({ issueKey: 'ITO-1', fields, circuitIds: ['a1'] }, DATE_FIELDS), null);
  });
}

// --- Refusing a change ---

const AUSTIN = { id: 'austin', name: 'Austin clinic', timeZone: 'America/Chicago', allowedFrom: 22, allowedTo: 6 };
const LEEDS = { id: 'leeds', name: 'Leeds depot', timeZone: 'Europe/London', allowedFrom: 22, allowedTo: 6 };
const line = (id, siteId, ...dependsOn) => ({ id, siteId, ref: `REF-${id}`, carrier: 'Any', dependsOn });
// a3 and l2 share the duct.
const CIRCUITS = [line('a1', 'austin'), line('a2', 'austin'), line('a3', 'austin', 'duct'), line('l1', 'leeds'), line('l2', 'leeds', 'duct')];
const carrierWork = (provider, maintenanceId, circuitIds, start, end, changes) => ({
  id: `${maintenanceId}-${circuitIds}-${start}`, provider, maintenanceId, circuitIds, partIds: [], start, end,
  impact: 'OUTAGE', status: 'CONFIRMED', issueKey: 'NET-1', needsReview: false, ...changes,
});
const northwind = (circuitIds, start, end, changes) => carrierWork('Northwind Fiber', 'MX-1340', circuitIds, start, end, changes);
const bluepeak = (circuitIds, start, end, changes) => carrierWork('Bluepeak Telecom', 'CHG-55203', circuitIds, start, end, changes);
const blocked = (windows, { circuits = CIRCUITS, id = 'change:ITO-1', now = NOW } = {}) =>
  whyBlocked({ sites: [AUSTIN, LEEDS], circuits, windows }, id, now);
const austin = (start, end) => periodLabel({ start, end }, AUSTIN.timeZone);
const leeds = (start, end) => periodLabel({ start, end }, LEEDS.timeZone);
const ADVICE = 'Choose another time, or correct the lines in the Totality panel.';

// The site is dark only in the second hour of the four-hour change.
const FROM = START + HOUR;
const TO = START + 2 * HOUR;
const mine = change('ITO-1', ['a1']);

test('the message names the site, the dark period only, and all other work', () => {
  assert.equal(
    blocked([mine, northwind(['a2'], FROM, TO), bluepeak(['a3'], FROM, TO)]),
    `This change takes Austin clinic dark: ${austin(FROM, TO)}, together with Northwind Fiber MX-1340 and Bluepeak Telecom CHG-55203. ${ADVICE}`,
  );
});

test('a change that takes every line down by itself names no other work', () => {
  assert.equal(
    blocked([change('ITO-1', ['a1', 'a2', 'a3'])]),
    `This change takes Austin clinic dark: ${austin(START, START + 4 * HOUR)}. ${ADVICE}`,
  );
});

test('another own change is named by its ticket', () => {
  assert.equal(
    blocked([mine, change('ITO-2', ['a2', 'a3'], FROM, TO)]),
    `This change takes Austin clinic dark: ${austin(FROM, TO)}, together with Change ITO-2. ${ADVICE}`,
  );
});

test('one maintenance with a window for each line is named once', () => {
  assert.equal(
    blocked([mine, northwind(['a2'], FROM, TO), northwind(['a3'], FROM, TO)]),
    `This change takes Austin clinic dark: ${austin(FROM, TO)}, together with Northwind Fiber MX-1340. ${ADVICE}`,
  );
});

test('carrier work on a shared part takes its lines down too', () => {
  assert.equal(
    blocked([change('ITO-1', ['a1', 'a2']), northwind([], FROM, TO, { partIds: ['duct'] })]),
    `This change takes Austin clinic dark: ${austin(FROM, TO)}, together with Northwind Fiber MX-1340. ${ADVICE}`,
  );
});

test('every dark period of a site is in the message', () => {
  assert.equal(
    blocked([mine, northwind(['a2', 'a3'], START, FROM), bluepeak(['a2', 'a3'], TO, TO + HOUR)]),
    `This change takes Austin clinic dark: ${austin(START, FROM)}, together with Northwind Fiber MX-1340. `
      + `It also takes Austin clinic dark: ${austin(TO, TO + HOUR)}, together with Bluepeak Telecom CHG-55203. ${ADVICE}`,
  );
});

test('every dark site is in the message, each in its own time zone', () => {
  assert.equal(
    blocked([change('ITO-1', ['a1', 'l1']), northwind(['a2', 'a3'], START, FROM), bluepeak(['l2'], TO, TO + HOUR)]),
    `This change takes Austin clinic dark: ${austin(START, FROM)}, together with Northwind Fiber MX-1340. `
      + `It also takes Leeds depot dark: ${leeds(TO, TO + HOUR)}, together with Bluepeak Telecom CHG-55203. ${ADVICE}`,
  );
});

test('a dark period blocks until it is over, even when the change goes on', () => {
  const windows = [mine, northwind(['a2', 'a3'], FROM, TO)];
  assert.ok(blocked(windows, { now: TO - 1 }));
  assert.equal(blocked(windows, { now: TO }), null);
});

test('only the dark periods that are not over are in the message', () => {
  const windows = [mine, northwind(['a2', 'a3'], START, FROM), bluepeak(['a2', 'a3'], TO, TO + HOUR)];
  assert.equal(
    blocked(windows, { now: FROM + 1 }),
    `This change takes Austin clinic dark: ${austin(TO, TO + HOUR)}, together with Bluepeak Telecom CHG-55203. ${ADVICE}`,
  );
});

for (const [name, windows, options] of [
  ['the change is the only work', [mine]],
  ['one line stays up', [mine, northwind(['a2'], FROM, TO)]],
  ['the last line only might go down, through a shared part', [change('ITO-1', ['a1', 'a2']), northwind(['l2'], FROM, TO)]],
  ['the other work starts when the change ends', [mine, northwind(['a2', 'a3'], mine.end, mine.end + HOUR)]],
  ['the other work is cancelled', [mine, northwind(['a2', 'a3'], FROM, TO, { status: 'CANCELLED' })]],
  ['the other work still needs a check', [mine, northwind(['a2', 'a3'], FROM, TO, { needsReview: true })]],
  ['a site is dark without this change', [mine, northwind(['l1', 'l2'], FROM, TO)]],
  ['the change is unknown', [mine, northwind(['a2', 'a3'], FROM, TO)], { id: 'change:ITO-9' }],
]) {
  test(`not blocked when ${name}`, () => assert.equal(blocked(windows, options), null));
}

// --- Saving the lines of a change ---

const emptyDb = () => {
  const db = new DatabaseSync(':memory:');
  for (const [, statement] of MIGRATIONS) db.exec(statement);
  return async (text, params = []) => db.prepare(text).all(...params);
};
const saved = async (...changes) => {
  const query = emptyDb();
  for (const [issueKey, circuitIds] of changes) await putChange({ issueKey, circuitIds }, query);
  return query;
};
const allKeys = async (query) => (await loadSavedChanges(query)).map(({ issueKey }) => issueKey).sort();

test('a saved change is found and listed as it was saved', async () => {
  const query = await saved(['ITO-1', ['a1', 'a2']]);
  assert.deepEqual(await findChange('ITO-1', query), { issueKey: 'ITO-1', circuitIds: ['a1', 'a2'] });
  assert.deepEqual(await loadSavedChanges(query), [{ issueKey: 'ITO-1', circuitIds: ['a1', 'a2'] }]);
});

test('no lines is an answer, a change nobody looked at is null', async () => {
  const query = await saved(['ITO-1', []]);
  assert.deepEqual(await findChange('ITO-1', query), { issueKey: 'ITO-1', circuitIds: [] });
  assert.equal(await findChange('ITO-2', query), null);
  assert.deepEqual(await loadSavedChanges(emptyDb()), []);
});

test('saving a change again replaces its lines and no others', async () => {
  const query = await saved(['ITO-1', ['a1']], ['ITO-2', ['a2']], ['ITO-1', ['a3']]);
  assert.deepEqual(await allKeys(query), ['ITO-1', 'ITO-2']);
  assert.deepEqual((await findChange('ITO-1', query)).circuitIds, ['a3']);
  assert.deepEqual((await findChange('ITO-2', query)).circuitIds, ['a2']);
});

test('a deleted change is gone, the others stay', async () => {
  const query = await saved(['ITO-1', ['a1']], ['ITO-2', ['a2']]);
  await deleteChange('ITO-1', query);
  await deleteChange('ITO-9', query);
  assert.equal(await findChange('ITO-1', query), null);
  assert.deepEqual(await allKeys(query), ['ITO-2']);
});

// --- Changes next to the carrier maintenance ---

const NETWORK = {
  sites: [AUSTIN, LEEDS], parts: [{ id: 'duct', name: 'Duct', ref: null, kind: 'other' }], circuits: CIRCUITS,
};
// `tickets` stands in for Jira: { issueKey: fields }.
const windowsFor = async (changes, tickets) => {
  const query = await saved(...changes);
  await addImport(NETWORK, query);
  const read = async () => ({ dateFields: DATE_FIELDS, tickets: new Map(Object.entries(tickets)) });
  const { windows } = await loadPortfolio(query, NOW, undefined, read);
  return windows.toSorted((a, b) => a.id.localeCompare(b.id));
};

test('saved changes are loaded as windows', async () => {
  const fields = ticket(START, START + 4 * HOUR);
  assert.deepEqual(
    await windowsFor([['ITO-1', ['a1']], ['ITO-2', ['a2', 'l1']]], { 'ITO-1': fields, 'ITO-2': fields }),
    [change('ITO-1', ['a1']), change('ITO-2', ['a2', 'l1'])],
  );
});

test('Jira is asked for the changes that name a line', async () => {
  const query = await saved(['ITO-1', ['a1']], ['ITO-2', ['a2']]);
  const asked = [];
  await loadPortfolio(query, NOW, undefined, async (issueKeys) => {
    asked.push(...issueKeys);
    return { dateFields: DATE_FIELDS, tickets: new Map() };
  });
  assert.deepEqual(asked.sort(), ['ITO-1', 'ITO-2']);
});

test('changes that cannot take a line down are left out', async () => {
  const good = ticket(START, START + 4 * HOUR);
  assert.deepEqual(await windowsFor(
    [['ITO-1', ['a1']], ['NO-LINES', []], ['DELETED', ['a1']], ['DONE', ['a1']], ['NO-TIME', ['a1']]],
    { 'ITO-1': good, 'NO-LINES': good, DONE: ticket(START, START + HOUR, 'done'), 'NO-TIME': ticket(null, null) },
  ), [change('ITO-1', ['a1'])]);
});

test('a change stays for 30 days after its end', async () => {
  const edge = NOW - 30 * DAY;
  assert.deepEqual(await windowsFor(
    [['KEPT', ['a1']], ['OLD', ['a1']]],
    { KEPT: ticket(edge - HOUR, edge + 1), OLD: ticket(edge - HOUR, edge - 1) },
  ), [change('KEPT', ['a1'], edge - HOUR, edge + 1)]);
});

test('Jira is not asked when no saved change names a line', async () => {
  const read = async () => assert.fail('asked Jira');
  for (const changes of [[], [['ITO-1', []]]]) {
    assert.deepEqual((await loadPortfolio(await saved(...changes), NOW, undefined, read)).windows, []);
  }
});

test('when Jira cannot be read, loading fails instead of hiding the changes', async () => {
  const query = await saved(['ITO-1', ['a1']]);
  const down = async () => { throw new Error('Jira is down'); };
  await assert.rejects(loadPortfolio(query, NOW, undefined, down), /Jira is down/);
});
