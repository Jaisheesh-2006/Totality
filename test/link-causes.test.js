import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { MIGRATIONS } from '../src/db/schema.js';
import { deleteIncident, findIncident, loadIncidentsSince, putIncident } from '../src/db/incidents.js';
import { describeCause, likelyCauses } from '../src/core/incidents.js';
import { linkCauses } from '../src/ingest/link-causes.js';

const HOUR = 60 * 60 * 1000;
const T = Date.UTC(2027, 0, 12, 2);
const work = (changes = {}) => ({
  id: 'w1', provider: 'Northwind Fiber', maintenanceId: 'MX-1', circuitIds: ['l1'], partIds: [],
  start: T - HOUR, end: T + HOUR, impact: 'OUTAGE', status: 'CONFIRMED', issueKey: 'NET-1', needsReview: false, ...changes,
});
const OTHER = work({ id: 'w2', provider: 'Bluepeak Telecom', maintenanceId: 'BP-77', circuitIds: ['l2'], issueKey: 'NET-2' });
const portfolio = (...windows) => ({
  sites: [
    { id: 'leeds', name: 'Leeds', timeZone: 'Europe/London', allowedFrom: 22, allowedTo: 6 },
    { id: 'pune', name: 'Pune', timeZone: 'Asia/Kolkata', allowedFrom: 22, allowedTo: 5 },
  ],
  parts: [{ id: 'duct', name: 'Canal Street duct', ref: 'DUCT-7', kind: 'other' }],
  circuits: [
    { id: 'l1', siteId: 'leeds', carrier: 'Northwind Fiber', ref: 'NW-LEE-014', dependsOn: ['duct'] },
    { id: 'l2', siteId: 'leeds', carrier: 'Bluepeak Telecom', ref: 'BP-LEE-220', dependsOn: [] },
    { id: 'p1', siteId: 'pune', carrier: 'Harbor Networks', ref: 'HB-PUN-003', dependsOn: ['duct'] },
  ],
  windows,
  freezes: [],
});
const INCIDENT = { issueKey: 'NET-9', createdAt: T, siteIds: ['leeds'], circuitIds: [], linked: [] };

const openDatabase = () => {
  const db = new DatabaseSync(':memory:');
  for (const [, statement] of MIGRATIONS) db.exec(statement);
  return async (text, params = []) => db.prepare(text).all(...params);
};
const readOnly = (query) => async (text, params) => {
  if (!/^\s*SELECT/i.test(text)) throw new Error('Database is down');
  return query(text, params);
};
const setUp = async (changes = {}) => {
  const query = openDatabase();
  await putIncident({ ...INCIDENT, ...changes }, query);
  return query;
};
// Loads the saved incident, runs, and returns what was asked of Jira, in order.
const run = async (query, saved, fakes = {}) => {
  const calls = [];
  await linkCauses(await findIncident('NET-9', query), {
    portfolio: saved,
    query,
    linkTickets: async (...keys) => { calls.push(['link', ...keys]); return true; },
    addComment: async (issueKey, lines) => { calls.push(['comment', issueKey, lines]); },
    ...fakes,
  });
  return calls;
};
const linkedIds = async (query) => (await findIncident('NET-9', query)).linked.map((link) => link.windowId);
const steps = (calls) => calls.map((call) => call.slice(0, call[0] === 'link' ? 3 : 2));
const LINK = ['link', 'NET-9', 'NET-1'];
const COMMENT = ['comment', 'NET-9'];

// One line for each cause with its ticket, and one that says timing is not proof.
const checkComment = (lines, saved, changes = {}) => {
  assert.ok(lines.every((line) => typeof line === 'string' && line.trim()));
  const causes = likelyCauses({ ...INCIDENT, ...changes }, saved);
  assert.ok(causes.length > 0);
  for (const cause of causes) {
    const { issueKey } = saved.windows.find((window) => window.id === cause.windowId);
    assert.equal(lines.filter((line) => line.includes(describeCause(cause, saved)) && line.includes(issueKey)).length, 1);
  }
  assert.ok(lines.some((line) => /proof/i.test(line)));
};

// --- Saving incidents ---

test('an incident is saved, replaced and deleted by its ticket', async () => {
  const query = openDatabase();
  assert.equal(await findIncident('NET-9', query), null);
  const full = { ...INCIDENT, siteIds: ['leeds', 'pune'], circuitIds: ['l1'], linked: [{ windowId: 'w1', circuitIds: ['l1'] }] };
  for (const incident of [INCIDENT, full]) {
    await putIncident(incident, query);
    assert.deepEqual(await findIncident('NET-9', query), incident);
  }
  await putIncident({ ...INCIDENT, issueKey: 'NET-10' }, query);
  await deleteIncident('NET-9', query);
  assert.equal(await findIncident('NET-9', query), null);
  assert.deepEqual((await loadIncidentsSince(0, query)).map((incident) => incident.issueKey), ['NET-10']);
});

test('recent incidents load from a moment on, oldest first', async () => {
  const query = openDatabase();
  const at = (issueKey, createdAt) => ({ ...INCIDENT, issueKey, createdAt });
  for (const incident of [at('A-1', T + 2), at('A-2', T - 1), at('A-3', T), at('A-4', T + 1)]) await putIncident(incident, query);
  assert.deepEqual(await loadIncidentsSince(T, query), [at('A-3', T), at('A-4', T + 1), at('A-1', T + 2)]);
});

// --- Linking ---

test('a likely cause is linked, then explained in a comment, then saved', async () => {
  const query = await setUp();
  const saved = portfolio(work());
  const calls = await run(query, saved);
  assert.deepEqual(steps(calls), [LINK, COMMENT]);
  checkComment(calls[1][2], saved);
  assert.deepEqual(await findIncident('NET-9', query), { ...INCIDENT, linked: [{ windowId: 'w1', circuitIds: ['l1'] }] });
});

test('two causes get two links and one comment', async () => {
  const query = await setUp();
  const saved = portfolio(work(), OTHER);
  const calls = await run(query, saved);
  assert.deepEqual(steps(calls).toSorted(), [COMMENT, LINK, ['link', 'NET-9', 'NET-2']]);
  assert.equal(calls.at(-1)[0], 'comment');
  checkComment(calls.at(-1)[2], saved);
  assert.deepEqual((await linkedIds(query)).toSorted(), ['w1', 'w2']);
});

test('maintenance that reaches two sites of the incident is linked once', async () => {
  const changes = { siteIds: ['leeds', 'pune'] };
  const query = await setUp(changes);
  const saved = portfolio(work());
  const calls = await run(query, saved);
  assert.deepEqual(steps(calls), [LINK, COMMENT]);
  checkComment(calls[1][2], saved, changes);
  const { linked } = await findIncident('NET-9', query);
  assert.deepEqual([...new Set(linked.map((link) => link.windowId))], ['w1']);
  assert.deepEqual([...new Set(linked.flatMap((link) => link.circuitIds))].toSorted(), ['l1', 'p1']);
});

test('without a new cause nothing is linked, commented or written', async () => {
  for (const [changes, saved] of [
    [{}, portfolio()],
    [{}, portfolio(work({ status: 'CANCELLED' }))],
    [{ linked: [{ windowId: 'w1', circuitIds: ['l1'] }] }, portfolio(work())],
  ]) {
    const query = await setUp(changes);
    assert.deepEqual(await run(readOnly(query), saved), []);
  }
});

test('a second run does nothing, so a deleted link never comes back', async () => {
  const query = await setUp();
  await run(query, portfolio(work()));
  assert.deepEqual(await run(readOnly(query), portfolio(work())), []);
});

test('maintenance that becomes known later is the only one added', async () => {
  const query = await setUp();
  await run(query, portfolio(work()));
  const calls = await run(query, portfolio(work(), OTHER));
  assert.deepEqual(steps(calls), [['link', 'NET-9', 'NET-2'], COMMENT]);
  checkComment(calls[1][2], portfolio(OTHER));
  assert.ok(!calls[1][2].join('\n').includes('MX-1'));
  assert.deepEqual(await linkedIds(query), ['w1', 'w2']);
});

test('a link that Jira refuses is still explained and saved', async () => {
  const query = await setUp();
  const calls = await run(query, portfolio(work()), { linkTickets: async () => false });
  assert.deepEqual(steps(calls), [COMMENT]);
  checkComment(calls[0][2], portfolio(work()));
  assert.deepEqual(await linkedIds(query), ['w1']);
});

const fail = async () => { throw new Error('Jira is down'); };
for (const [name, fakes, message] of [
  ['link', () => ({ linkTickets: fail }), /Jira is down/],
  ['comment', () => ({ addComment: fail }), /Jira is down/],
  ['save', (query) => ({ query: readOnly(query) }), /Database is down/],
]) {
  test(`a failed ${name} reaches the caller, and a later run finishes the work`, async () => {
    const query = await setUp();
    await assert.rejects(run(query, portfolio(work()), fakes(query)), message);
    assert.deepEqual(await findIncident('NET-9', query), INCIDENT);
    assert.deepEqual(steps(await run(query, portfolio(work()))), [LINK, COMMENT]);
    assert.deepEqual(await linkedIds(query), ['w1']);
  });
}

test('a ticket is never linked to itself, but the cause is explained and saved', async () => {
  const query = await setUp();
  const saved = portfolio(work({ issueKey: 'NET-9' }));
  const calls = await run(query, saved);
  assert.deepEqual(steps(calls), [COMMENT]);
  checkComment(calls[0][2], saved);
  assert.deepEqual(await linkedIds(query), ['w1']);
});
