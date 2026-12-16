import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { MIGRATIONS } from '../src/db/schema.js';
import { loadPortfolio } from '../src/db/portfolio.js';
import { findByTicket, findWaiting, loadChanges } from '../src/db/notices.js';
import { addImport, addItems, deleteItem } from '../src/db/network.js';
import { saveNotice } from '../src/ingest/save-notice.js';
import { readNotice } from '../src/ingest/read-notice.js';
import { checkReading } from '../src/core/ai-notice.js';
import { readNetworkCsv } from '../src/core/network-csv.js';
import { canConfirm } from '../src/core/outcome-text.js';
import { findRisks } from '../src/core/redundancy.js';
import { demoPortfolio } from '../src/demo/portfolio.js';

const DAY = 24 * 60 * 60 * 1000;
const at = (day, hour) => Date.UTC(2027, 0, day, hour);
const NOW = at(5, 0);

const NETWORK = {
  sites: [
    { id: 's1', name: 'Leeds', timeZone: 'Europe/London', allowedFrom: 22, allowedTo: 6 },
    { id: 's2', name: 'Pune', timeZone: 'Asia/Kolkata', allowedFrom: 22, allowedTo: 5 },
  ],
  parts: [{ id: 'p1', name: 'Canal Street duct', ref: 'DUCT-7', kind: 'other' }],
  circuits: [
    { id: 'c1', siteId: 's1', carrier: 'Northwind Fiber', ref: 'NW-LEE-014', dependsOn: [] },
    { id: 'c2', siteId: 's1', carrier: 'Bluepeak Telecom', ref: 'BP-LEE-220', dependsOn: [] },
    { id: 'c3', siteId: 's2', carrier: 'Northwind Fiber', ref: 'SAME-01', dependsOn: [] },
    { id: 'c4', siteId: 's2', carrier: 'Harbor Networks', ref: 'SAME-01', dependsOn: [] },
  ],
};
// Two circuits, so that a later notice can name only one of them.
const FIRST = {
  provider: 'Northwind Fiber', maintenanceId: 'MX-1', circuitRefs: ['NW-LEE-014', 'BP-LEE-220'],
  start: at(12, 1), end: at(12, 4), impact: 'OUTAGE', status: 'CONFIRMED', sequence: 5,
  source: 'maintnote', quotes: {}, problems: [], receivedAt: 100,
};
const PREVIOUS = { start: FIRST.start, end: FIRST.end, status: 'CONFIRMED' };
const MOVED = { start: at(14, 1), end: at(14, 4) };
const NO_FACTS = { circuitRefs: [], start: null, end: null, impact: null };
const NO_ZONE = { problems: ['No time zone was given'] };
const AI = { source: 'ai', sequence: null };
const AI_CANCELS = { ...AI, ...NO_FACTS, status: 'CANCELLED', quotes: { status: 'is cancelled' }, receivedAt: 200 };
const next = (changes = {}) => ({ ...FIRST, sequence: 6, receivedAt: 200, ...changes });

let ids = 0;
const newId = () => `new-${ids += 1}`;
const save = (query, notice, options = {}) => saveNotice(notice, {
  issueKey: 'NET-1', receivedAt: notice.receivedAt, circuits: NETWORK.circuits, parts: NETWORK.parts,
  query, newId, now: NOW, ...options,
});
const setUp = async (saved = [], network = NETWORK) => {
  const db = new DatabaseSync(':memory:');
  for (const [, statement] of MIGRATIONS) db.exec(statement);
  const query = async (text, params = []) => db.prepare(text).all(...params);
  await addImport(network, query);
  for (const [i, notice] of saved.entries()) {
    assert.equal((await save(query, notice, { issueKey: `OLD-${i}` })).needsReview, false);
  }
  return query;
};
const confirm = async (query) => {
  const [{ notice }] = await findWaiting('NET-1', query);
  return save(query, notice, { receivedAt: notice.receivedAt, confirmed: true });
};

// A person corrects a notice that is already accepted.
const CORRECTING = { confirmed: true, position: 'accepted' };
const correct = (query, notice, options = {}) => save(query, notice, { ...CORRECTING, ...options });
const dark = async (query) => {
  const { circuits, windows: saved } = await loadPortfolio(query, NOW);
  return findRisks(circuits, saved).risks.filter((risk) => risk.severity === 'dark').map((risk) => risk.siteId);
};

// Order is not promised, so sort; the copies drop SQLite's own row type.
const windows = async (query, now = NOW) => (await loadPortfolio(query, now)).windows
  .map((window) => ({ ...window, circuitIds: window.circuitIds.toSorted(), partIds: window.partIds.toSorted() }))
  .sort((a, b) => a.id.localeCompare(b.id));
const accepted = (list) => list.filter((window) => !window.needsReview);
const inReview = (list) => list.filter((window) => window.needsReview);
const answer = ({ change, previous, needsReview, problems }) => ({ change, previous, needsReview, problems });
const applied = (change, previous = PREVIOUS) => ({ change, previous, needsReview: false, problems: [] });

// --- Saving and following ---

test('a clear new notice is saved as one window', async () => {
  for (const source of [{}, AI]) {
    const query = await setUp();
    const result = await save(query, { ...FIRST, ...source, circuitRefs: ['nw-lee-014', 'DUCT-7'] });
    assert.deepEqual(answer(result), applied('new', null));
    assert.equal(result.notice.maintenanceId, 'MX-1');
    const [window, ...others] = await windows(query);
    assert.deepEqual(others, []);
    assert.deepEqual(window, {
      id: window.id, provider: 'Northwind Fiber', maintenanceId: 'MX-1', circuitIds: ['c1'], partIds: ['p1'],
      start: FIRST.start, end: FIRST.end, impact: 'OUTAGE', status: 'CONFIRMED', issueKey: 'NET-1', needsReview: false,
    });
    assert.deepEqual(Object.keys(window).sort(), Object.keys(demoPortfolio(Date.now()).windows[0]).sort());
    assert.deepEqual(await findWaiting('NET-1', query), []);
  }
});

for (const [name, changes, expected, windowChanges] of [
  ['new times', MOVED, 'rescheduled', MOVED],
  ['new times under another carrier name', { ...MOVED, provider: 'northwind.example' }, 'rescheduled', MOVED],
  ['a new impact', { impact: 'DEGRADED' }, 'updated', { impact: 'DEGRADED' }],
  ['one circuit fewer', { circuitRefs: ['NW-LEE-014'] }, 'updated', { circuitIds: ['c1'] }],
  ['a start', { status: 'IN-PROCESS' }, 'started', { status: 'IN-PROCESS' }],
  ['a cancellation', { status: 'CANCELLED' }, 'cancelled', { status: 'CANCELLED' }],
  ['a completion', { status: 'COMPLETED' }, 'completed', { status: 'COMPLETED' }],
  ['a cancellation without facts', { ...NO_FACTS, status: 'CANCELLED' }, 'cancelled', { status: 'CANCELLED' }],
  ['a completion without facts', { ...NO_FACTS, status: 'COMPLETED' }, 'completed', { status: 'COMPLETED' }],
]) {
  test(`a newer standard notice changes the one saved window at once: ${name}`, async () => {
    for (const source of [{}, AI]) {
      const query = await setUp([{ ...FIRST, ...source }]);
      const [old] = await windows(query);
      assert.deepEqual(answer(await save(query, next(changes), { issueKey: 'NET-2' })), applied(expected));
      const now = await windows(query);
      assert.equal(now.length, 1);
      // Which ticket and which spelling of the carrier the window keeps is not described, so they are not compared.
      const { issueKey, provider } = now[0];
      assert.deepEqual(now[0], { ...old, ...windowChanges, issueKey, provider });
      assert.deepEqual(await findWaiting('NET-2', query), []);
    }
  });
}

for (const [name, saved, incoming, expected, needsReview = false] of [
  ['lower sequence', {}, { ...MOVED, sequence: 4 }, 'out-of-date'],
  ['lower sequence, cancelled', {}, { status: 'CANCELLED', sequence: 4 }, 'out-of-date'],
  ['same sequence and facts', {}, { sequence: 5 }, 'duplicate'],
  ['same facts in another order', {}, { sequence: 5, circuitRefs: FIRST.circuitRefs.toReversed() }, 'duplicate'],
  ['same sequence, other facts', {}, { ...MOVED, sequence: 5 }, 'conflict', true],
  ['AI, same facts', {}, AI, 'duplicate'],
  ['AI, other facts, earlier', {}, { ...AI, ...MOVED, receivedAt: 50 }, 'out-of-date'],
  ['AI, other facts, same moment', {}, { ...AI, ...MOVED, receivedAt: 100 }, 'out-of-date'],
  ['AI cancels, earlier', {}, { ...AI_CANCELS, receivedAt: 50 }, 'out-of-date'],
  ['AI cancels what is cancelled', { status: 'CANCELLED' }, AI_CANCELS, 'duplicate'],
  ['AI saved, standard earlier', AI, { ...MOVED, receivedAt: 50 }, 'out-of-date'],
  ['cancels only one circuit', {}, { status: 'CANCELLED', circuitRefs: ['NW-LEE-014'] }, 'conflict', true],
  ['completes only one circuit', {}, { status: 'COMPLETED', circuitRefs: ['BP-LEE-220'] }, 'conflict', true],
  ['AI cancels only one circuit', {}, { ...AI_CANCELS, circuitRefs: ['NW-LEE-014'] }, 'conflict', true],
]) {
  test(`the saved window is left alone: ${name}`, async () => {
    const query = await setUp([{ ...FIRST, ...saved }]);
    const before = await windows(query);
    const result = await save(query, next(incoming), { issueKey: 'NET-2' });
    assert.deepEqual([result.change, result.needsReview], [expected, needsReview]);
    assert.equal(result.problems.length > 0, needsReview);
    assert.deepEqual(accepted(await windows(query)), before);
    assert.equal((await findWaiting('NET-2', query)).length, needsReview ? 1 : 0);
  });
}

test('standard notices about unknown maintenance are new, even when already cancelled', async () => {
  const query = await setUp([FIRST]);
  for (const [maintenanceId, status] of [['MX-2', 'CONFIRMED'], ['MX-3', 'CANCELLED']]) {
    const result = await save(query, next({ maintenanceId, status }), { issueKey: maintenanceId });
    assert.deepEqual(answer(result), applied('new', null));
    assert.equal((await windows(query)).find((window) => window.maintenanceId === maintenanceId).status, status);
  }
  assert.equal((await windows(query)).length, 3);
});

// --- Unclear notices ---

for (const [name, unclear, circuitIds] of [
  ['a problem from reading', NO_ZONE, ['c1', 'c2']],
  ['an unknown circuit', { circuitRefs: ['NW-LEE-014', 'XX-404'] }, ['c1']],
  ['two circuits with this reference', { circuitRefs: ['SAME-01'] }, ['c3', 'c4']],
  ['no carrier', { provider: null, problems: ['No carrier'] }, ['c1', 'c2']],
  ['no ID', { maintenanceId: null, problems: ['No maintenance ID'] }, ['c1', 'c2']],
  ['no times', { start: null, end: null, ...NO_ZONE }, ['c1', 'c2']],
]) {
  test(`an unclear notice waits and never touches an accepted one: ${name}`, async () => {
    for (const saved of [[], [FIRST]]) {
      for (const status of ['CONFIRMED', 'CANCELLED']) {
        for (const source of [{}, AI]) {
          const label = JSON.stringify([saved.length, status, source]);
          const query = await setUp(saved);
          const before = await windows(query);
          const notice = next({ ...MOVED, ...unclear, status, ...source });
          const result = await save(query, notice);
          assert.equal(result.needsReview, true, label);
          assert.notDeepEqual(result.problems, [], label);

          const after = await windows(query);
          assert.deepEqual(accepted(after), before, label);
          // A closed notice that waits is not shown as maintenance.
          const shown = status === 'CANCELLED' ? [] : [circuitIds];
          assert.deepEqual(inReview(after).map((window) => window.circuitIds), shown, label);

          // The waiting notice is kept as it was read.
          const waiting = await findWaiting('NET-1', query);
          assert.deepEqual(waiting.map((item) => [item.issueKey, item.needsReview]), [['NET-1', true]], label);
          for (const fact of ['provider', 'maintenanceId', 'circuitRefs', 'start', 'end', 'impact', 'status', 'source', 'sequence', 'receivedAt']) {
            assert.deepEqual(waiting[0].notice[fact], notice[fact], `${label} ${fact}`);
          }
        }
      }
    }
  });
}

test('a notice that fits two saved ones goes to a person', async () => {
  const query = await setUp([
    { ...FIRST, circuitRefs: ['NW-LEE-014'] },
    { ...FIRST, provider: 'Bluepeak Telecom', circuitRefs: ['BP-LEE-220'] },
  ]);
  const before = await windows(query);
  assert.equal(before.length, 2);
  const result = await save(query, next({ ...MOVED, provider: 'Harbor Networks' }));
  assert.equal(result.needsReview, true);
  assert.notDeepEqual(result.problems, []);
  const after = await windows(query);
  assert.deepEqual(accepted(after), before);
  assert.equal(inReview(after).length, 1);
});

test('reading the same ticket again replaces the waiting notice', async () => {
  const query = await setUp();
  const unclear = { ...FIRST, ...NO_ZONE };
  await save(query, unclear);
  await save(query, { ...unclear, ...MOVED, receivedAt: 200 });
  assert.deepEqual((await windows(query)).map(({ start, needsReview }) => [start, needsReview]), [[MOVED.start, true]]);
  assert.equal((await findWaiting('NET-1', query)).length, 1);

  // A second notice in the same email, and another ticket, are separate.
  await save(query, { ...unclear, maintenanceId: 'MX-2' }, { position: 1 });
  await save(query, { ...unclear, maintenanceId: 'MX-3' }, { issueKey: 'NET-2' });
  assert.equal((await findWaiting('NET-1', query)).length, 2);
  assert.equal((await windows(query)).length, 3);

  assert.deepEqual(answer(await save(query, { ...FIRST, receivedAt: 300 })), applied('new', null));
  assert.deepEqual((await findWaiting('NET-1', query)).map(({ notice }) => notice.maintenanceId), ['MX-2']);
  const after = await windows(query);
  assert.deepEqual(accepted(after).map((window) => window.maintenanceId), ['MX-1']);
  assert.equal(after.length, 3);
});

// --- A person confirms a change read by AI ---

for (const [name, changes, expected, windowChanges] of [
  ['new times', MOVED, 'rescheduled', MOVED],
  ['a new impact', { impact: 'DEGRADED' }, 'updated', { impact: 'DEGRADED' }],
  ['one circuit fewer', { circuitRefs: ['NW-LEE-014'] }, 'updated', { circuitIds: ['c1'] }],
  ['a start', { status: 'IN-PROCESS' }, 'started', { status: 'IN-PROCESS' }],
]) {
  test(`a change read by AI waits next to the old window until a person confirms it: ${name}`, async () => {
    for (const source of [{}, AI]) {
      const query = await setUp([{ ...FIRST, ...source }]);
      const before = await windows(query);
      const asked = await save(query, next({ ...AI, ...changes }));
      assert.deepEqual([asked.needsReview, asked.problems, canConfirm(asked)], [true, [], true]);
      const during = await windows(query);
      assert.deepEqual(accepted(during), before);
      const [waiting, ...others] = inReview(during);
      assert.deepEqual(others, []);
      const { id, issueKey } = waiting;
      assert.deepEqual(waiting, { ...before[0], ...windowChanges, id, issueKey, needsReview: true });
      assert.equal((await findWaiting('NET-1', query)).length, 1);

      assert.deepEqual(answer(await confirm(query)), applied(expected));
      const after = await windows(query);
      assert.deepEqual(after, [{ ...before[0], ...windowChanges, issueKey: after[0]?.issueKey }]);
      assert.deepEqual(await findWaiting('NET-1', query), []);
    }
  });
}

test('an AI cancellation changes nothing until a person confirms it', async () => {
  const { circuitRefs, start, end, impact } = FIRST;
  for (const [status, expected] of [['CANCELLED', 'cancelled'], ['COMPLETED', 'completed']]) {
    for (const facts of [{}, { circuitRefs: circuitRefs.toReversed() }, { circuitRefs, start, end, impact }]) {
      const query = await setUp([FIRST]);
      const before = await windows(query);
      const asked = await save(query, next({ ...AI_CANCELS, ...facts, status }));
      assert.deepEqual([asked.needsReview, asked.problems, canConfirm(asked)], [true, [], true]);
      assert.deepEqual(await windows(query), before);
      assert.equal((await findWaiting('NET-1', query)).length, 1);

      assert.deepEqual(answer(await confirm(query)), applied(expected));
      const after = await windows(query);
      assert.deepEqual(after, [{ ...before[0], status, issueKey: after[0]?.issueKey }]);
      assert.deepEqual(await findWaiting('NET-1', query), []);
    }
  }
});

test('a confirmation that comes after newer news changes nothing', async () => {
  for (const changes of [AI_CANCELS, { ...AI, start: at(13, 1), end: at(13, 4) }, { ...AI, impact: 'DEGRADED' }]) {
    const query = await setUp([FIRST]);
    assert.equal((await save(query, next(changes))).needsReview, true);
    await save(query, next({ ...MOVED, receivedAt: 300 }), { issueKey: 'NET-2' });
    const before = accepted(await windows(query));
    assert.deepEqual(before.map((window) => window.start), [MOVED.start]);
    assert.equal((await confirm(query)).change, 'out-of-date');
    assert.deepEqual(await windows(query), before);
    assert.deepEqual(await findWaiting('NET-1', query), []);
  }
});

test('an AI cancellation of unknown maintenance cannot be confirmed', async () => {
  const { circuitRefs, start, end, impact } = FIRST;
  for (const facts of [{}, { circuitRefs, start, end, impact }]) {
    const query = await setUp();
    const asked = await save(query, next({ ...AI_CANCELS, ...facts }));
    for (const result of [asked, await confirm(query)]) {
      assert.equal(result.needsReview, true);
      assert.notDeepEqual(result.problems, []);
      assert.equal(canConfirm(result), false);
      assert.deepEqual(await windows(query), []);
    }
  }
});

test('confirming does not push an unclear cancellation through', async () => {
  for (const unclear of [NO_ZONE, { circuitRefs: ['NW-LEE-014', 'XX-404'] }, { circuitRefs: ['NW-LEE-014'] }]) {
    const label = JSON.stringify(unclear);
    const query = await setUp([FIRST]);
    const before = await windows(query);
    await save(query, next({ ...AI_CANCELS, ...unclear }));
    const result = await confirm(query);
    assert.deepEqual([result.needsReview, canConfirm(result)], [true, false], label);
    assert.deepEqual(await windows(query), before, label);
  }
});

// --- A person corrects a notice ---

const SOURCES = [['standard', {}], ['AI', AI]];

for (const [name, source] of SOURCES) {
  const first = { ...FIRST, ...source };
  const unclear = { start: null, end: null, ...NO_ZONE };

  test(`a waiting notice corrected by a person is accepted: ${name}`, async () => {
    for (const [saved, expected] of [[[], applied('new', null)], [[first], applied('rescheduled')]]) {
      const query = await setUp(saved);
      const [old] = await windows(query);
      const waiting = next({ ...source, ...unclear });
      assert.equal((await save(query, waiting)).needsReview, true);
      assert.deepEqual(answer(await save(query, { ...waiting, ...MOVED, problems: [] }, { confirmed: true })), expected);
      const [window, ...others] = await windows(query);
      assert.deepEqual(others, []);
      assert.deepEqual([window.start, window.end, window.needsReview], [MOVED.start, MOVED.end, false]);
      if (old) assert.equal(window.id, old.id);
      assert.deepEqual(await findWaiting('NET-1', query), []);
    }
  });

  test(`an accepted notice can be corrected again and again: ${name}`, async () => {
    const query = await setUp();
    await save(query, first);
    const [old] = await windows(query);
    for (const [facts, expected] of [
      [MOVED, MOVED],
      [{ ...MOVED, impact: 'DEGRADED' }, { ...MOVED, impact: 'DEGRADED' }],
      [{ circuitRefs: ['NW-LEE-014'] }, { circuitIds: ['c1'] }],
      [{}, {}], // back to what was read first
    ]) {
      const label = JSON.stringify(facts);
      const result = await correct(query, { ...first, ...facts });
      assert.deepEqual([result.change, result.needsReview, result.problems], ['corrected', false, []], label);
      assert.deepEqual(await windows(query), [{ ...old, ...expected }], label);
      const history = await loadChanges(old.id, query);
      await correct(query, { ...first, ...facts });
      assert.deepEqual(await windows(query), [{ ...old, ...expected }], label);
      assert.deepEqual(await loadChanges(old.id, query), history, label);
    }
  });

  test(`a correction can cancel, and a wrong cancellation can be corrected: ${name}`, async () => {
    const other = { ...FIRST, provider: 'Bluepeak Telecom', maintenanceId: 'CHG-2', circuitRefs: ['BP-LEE-220'] };
    const mine = { ...first, circuitRefs: ['NW-LEE-014'] };
    const query = await setUp([other]);
    await save(query, mine);
    const before = await windows(query);
    assert.deepEqual(await dark(query), ['s1']);
    for (let i = 0; i < 2; i += 1) {
      assert.equal((await correct(query, { ...mine, status: 'CANCELLED' })).change, 'cancelled');
      assert.deepEqual(await dark(query), []);
      assert.equal((await windows(query)).length, 2);
      assert.equal((await correct(query, mine)).change, 'corrected');
      assert.deepEqual(await windows(query), before);
      assert.deepEqual(await dark(query), ['s1']);
    }
  });

  test(`a correction older than accepted news changes nothing: ${name}`, async () => {
    const query = await setUp();
    await save(query, first);
    await save(query, next({ ...source, ...MOVED }), { issueKey: 'NET-2', confirmed: true });
    const before = await windows(query);
    for (const facts of [{ impact: 'DEGRADED' }, { status: 'CANCELLED' }]) {
      assert.equal((await correct(query, { ...first, ...facts })).change, 'out-of-date');
      assert.deepEqual(await windows(query), before);
    }
    // The ticket with the newest news can still be corrected.
    const newest = next({ ...source, ...MOVED, impact: 'DEGRADED' });
    assert.equal((await correct(query, newest, { issueKey: 'NET-2' })).change, 'corrected');
    assert.deepEqual(await windows(query), [{ ...before[0], impact: 'DEGRADED' }]);
  });

  test(`correcting an accepted notice leaves the waiting ones alone: ${name}`, async () => {
    for (const maintenanceId of ['MX-2', 'MX-1']) {
      const query = await setUp();
      await save(query, { ...first, ...unclear, maintenanceId }, { position: 0 });
      await save(query, first, { position: 1 });
      const waiting = await findWaiting('NET-1', query);
      assert.deepEqual(waiting.map((item) => item.id), ['NET-1:0']);
      for (const facts of [MOVED, { status: 'CANCELLED' }]) {
        await correct(query, { ...first, ...facts });
        assert.deepEqual(await findWaiting('NET-1', query), waiting, maintenanceId);
      }
    }
  });

  test(`a person cannot push an unclear notice through: ${name}`, async () => {
    for (const bad of [NO_ZONE, unclear, { circuitRefs: ['NW-LEE-014', 'XX-404'] }]) {
      for (const saved of [[], [first]]) {
        for (const options of [{ confirmed: true }, CORRECTING]) {
          const label = JSON.stringify([bad, saved.length, options]);
          const query = await setUp();
          for (const notice of saved) await save(query, notice);
          const before = await windows(query);
          const result = await save(query, { ...first, ...MOVED, ...bad }, options);
          assert.equal(result.needsReview, true, label);
          assert.notDeepEqual(result.problems, [], label);
          assert.deepEqual(accepted(await windows(query)), before, label);
        }
      }
    }
  });
}

test('a standard notice that conflicts replaces the saved facts once a person saves it', async () => {
  for (const [facts, expected] of [[MOVED, 'rescheduled'], [{ impact: 'DEGRADED' }, 'updated'], [{ status: 'CANCELLED' }, 'cancelled']]) {
    const query = await setUp([FIRST]);
    const [old] = await windows(query);
    const notice = next({ ...facts, sequence: 5 });
    const asked = await save(query, notice);
    assert.deepEqual([asked.change, asked.needsReview], ['conflict', true]);
    assert.deepEqual(answer(await save(query, notice, { confirmed: true })), applied(expected));
    const after = await windows(query);
    assert.deepEqual(after, [{ ...old, ...facts, issueKey: after[0].issueKey }]);
    assert.deepEqual(await findWaiting('NET-1', query), []);
  }
});

test('AI reading the same ticket again does not undo a correction', async () => {
  const wrong = { ...FIRST, ...AI };
  for (const facts of [MOVED, { impact: 'DEGRADED' }, { circuitRefs: ['NW-LEE-014'] }, { status: 'CANCELLED' }]) {
    const query = await setUp();
    await save(query, wrong);
    await correct(query, { ...wrong, ...facts });
    const corrected = await windows(query);
    for (let i = 0; i < 2; i += 1) {
      await save(query, wrong);
      assert.deepEqual(await windows(query), corrected, JSON.stringify(facts));
    }
  }
});

// --- What a ticket did ---

test('a ticket finds what waits on it and every notice it created or changed', async () => {
  const query = await setUp([{ ...FIRST, maintenanceId: 'MX-0' }]);
  const found = async (issueKey) => (await findByTicket(issueKey, query))
    .map((item) => [item.id, item.issueKey, item.needsReview, item.notice.maintenanceId, item.notice.start]);
  await save(query, FIRST);
  const { id } = (await windows(query)).find((window) => window.maintenanceId === 'MX-1');
  const mine = (issueKey, start) => [id, issueKey, false, 'MX-1', start];
  assert.deepEqual(await found('NET-1'), [mine('NET-1', FIRST.start)]);

  await save(query, { ...FIRST, ...NO_ZONE, maintenanceId: 'MX-2' }, { position: 1 });
  await save(query, { ...FIRST, ...NO_ZONE, maintenanceId: 'MX-3' }, { issueKey: 'NET-10' });
  await save(query, { ...FIRST, maintenanceId: 'MX-4' }, { issueKey: 'NET-10', position: 1 });
  const waits = ['NET-1:1', 'NET-1', true, 'MX-2', FIRST.start];
  assert.deepEqual(await found('NET-1'), [waits, mine('NET-1', FIRST.start)]);

  await save(query, next(MOVED), { issueKey: 'NET-2' });
  await correct(query, next({ ...MOVED, impact: 'DEGRADED' }), { issueKey: 'NET-2' });
  assert.deepEqual(await found('NET-1'), [waits, mine('NET-2', MOVED.start)]);
  assert.deepEqual(await found('NET-2'), [mine('NET-2', MOVED.start)]);

  assert.deepEqual(await found('NET-9'), []);
  assert.deepEqual((await found('NET-10')).map((item) => item[3]), ['MX-3', 'MX-4']);
});

test('a ticket whose email was resent or late still finds the notice, which stays with its own ticket', async () => {
  for (const [change, notice] of [['duplicate', next({ sequence: 5 })], ['out-of-date', next({ ...MOVED, sequence: 4 })]]) {
    const query = await setUp([FIRST]);
    assert.equal((await save(query, notice)).change, change);
    const found = (await findByTicket('NET-1', query)).map((item) => [item.issueKey, item.needsReview, item.notice.start]);
    assert.deepEqual(found, [['OLD-0', false, FIRST.start]], change);
  }
});

test('the history of a notice names every ticket, oldest first', async () => {
  const query = await setUp([{ ...FIRST, maintenanceId: 'MX-0' }]);
  await save(query, FIRST);
  const { id } = (await windows(query)).find((window) => window.maintenanceId === 'MX-1');
  await save(query, next(MOVED), { issueKey: 'NET-2', now: NOW + 1 });
  await save(query, next({ ...MOVED, status: 'CANCELLED', sequence: 7, receivedAt: 300 }), { issueKey: 'NET-3', now: NOW + 2 });
  const history = (await loadChanges(id, query)).map(({ change, previous, issueKey, at: when }) => ({ change, previous, issueKey, at: when }));
  assert.deepEqual(history, [
    { change: 'new', previous: null, issueKey: 'NET-1', at: NOW },
    { change: 'rescheduled', previous: PREVIOUS, issueKey: 'NET-2', at: NOW + 1 },
    { change: 'cancelled', previous: { ...MOVED, status: 'CONFIRMED' }, issueKey: 'NET-3', at: NOW + 2 },
  ]);
  assert.deepEqual(await loadChanges('no-such-notice', query), []);
});

// --- Retries and interruptions ---

const saving = (notice, options) => (query) => save(query, notice, options);
// [name, what happened before, the call that is repeated or stopped]
const ACTIONS = [
  ['new', [], saving(FIRST)],
  ['new, next to another', [saving({ ...FIRST, maintenanceId: 'MX-0' }, { issueKey: 'OLD' })], saving(FIRST)],
  ...[
    ['rescheduled', next(MOVED)],
    ['AI move, not confirmed', next({ ...AI, ...MOVED })],
    ['updated', next({ circuitRefs: ['NW-LEE-014'] })],
    ['started', next({ status: 'IN-PROCESS' })],
    ['cancelled', next({ ...NO_FACTS, status: 'CANCELLED' })],
    ['completed', next({ status: 'COMPLETED' })],
    ['duplicate', next({ sequence: 5 })],
    ['out-of-date', next({ ...MOVED, sequence: 4 })],
    ['conflict', next({ ...MOVED, sequence: 5 })],
    ['AI cancellation, not confirmed', next(AI_CANCELS)],
  ].map(([name, notice]) => [name, [saving(FIRST, { issueKey: 'OLD' })], saving(notice)]),
  ['unclear', [], saving({ ...FIRST, ...NO_ZONE })],
  ['clear after unclear', [saving({ ...FIRST, ...NO_ZONE })], saving({ ...FIRST, receivedAt: 200 })],
  ...[['AI cancellation', AI_CANCELS], ['AI move', { ...AI, ...MOVED }]].map(([name, changes]) => [
    `${name}, confirmed`, [saving(FIRST, { issueKey: 'OLD' }), saving(next(changes))], saving(next(changes), { confirmed: true }),
  ]),
  ['waiting, then corrected', [saving({ ...FIRST, ...NO_ZONE })], saving({ ...FIRST, ...MOVED }, { confirmed: true })],
  [
    'conflict, then confirmed', [saving(FIRST, { issueKey: 'OLD' }), saving(next({ ...MOVED, sequence: 5 }))],
    saving(next({ ...MOVED, sequence: 5 }), { confirmed: true }),
  ],
];
// What a repeated correction answers is not described, only what is saved.
const CORRECTIONS = [
  ['corrected', [saving(FIRST)], saving({ ...FIRST, ...MOVED }, CORRECTING)],
  ['corrected after AI', [saving({ ...FIRST, ...AI })], saving({ ...FIRST, ...AI, ...MOVED }, CORRECTING)],
  ['corrected twice', [saving(FIRST), saving({ ...FIRST, ...MOVED }, CORRECTING)], saving({ ...FIRST, impact: 'DEGRADED' }, CORRECTING)],
  ['corrected to cancelled', [saving(FIRST)], saving({ ...FIRST, status: 'CANCELLED' }, CORRECTING)],
  ['corrected back from cancelled', [saving({ ...FIRST, status: 'CANCELLED' })], saving(FIRST, CORRECTING)],
];
const prepare = async (before) => {
  const query = await setUp();
  for (const act of before) await act(query);
  return query;
};
// Windows and waiting notices without their IDs, to compare two databases.
const state = async (query) => ({
  windows: (await windows(query)).map(({ id, ...window }) => JSON.stringify(window)).sort(),
  waiting: (await findWaiting('NET-1', query)).map(({ notice }) => [notice.maintenanceId, notice.status, notice.start]),
});

for (const action of [...ACTIONS, ...CORRECTIONS]) {
  const [name, before, act] = action;
  const sameAnswer = !CORRECTIONS.includes(action);
  test(`the same call again gives the same answer and changes nothing: ${name}`, async () => {
    const query = await prepare(before);
    const first = answer(await act(query));
    const saved = [await windows(query), await state(query)];
    for (let i = 0; i < 2; i += 1) {
      const again = answer(await act(query));
      if (sameAnswer) assert.deepEqual(again, first);
      assert.deepEqual([await windows(query), await state(query)], saved);
    }
  });

  test(`a stopped save never loses a window, and running it again finishes the job: ${name}`, async () => {
    const whole = await prepare(before);
    const expected = await act(whole);
    const end = await state(whole);

    for (let stop = 1, failed = true; failed; stop += 1) {
      assert.ok(stop < 100, 'the save never finished');
      const label = `stopped at call ${stop}`;
      const query = await prepare(before);
      const old = await windows(query);
      const start = await state(query);
      let calls = 0;
      failed = false;
      const failing = async (text, params) => {
        calls += 1;
        if (calls === stop) {
          failed = true;
          throw new Error('stopped');
        }
        return query(text, params);
      };
      await act(failing).catch((error) => { if (!failed) throw error; });

      // Every accepted window is still there, and each window is all old or all new, never a mixture.
      const during = await windows(query);
      for (const { id } of accepted(old)) assert.ok(during.some((window) => window.id === id), `${label}: ${id} is gone`);
      if (old.length) assert.ok(during.length, `${label}: nothing is left`);
      for (const window of (await state(query)).windows) {
        assert.ok([...start.windows, ...end.windows].includes(window), `${label}: ${window}`);
      }

      const { change } = await act(query);
      if (sameAnswer) assert.equal(change, expected.change, label);
      assert.deepEqual(await state(query), end, label);
      const finished = await windows(query);
      for (const { id } of accepted(old)) assert.ok(finished.some((window) => window.id === id), `${label}: ${id} has a new ID`);
    }
  });
}

test('an old call repeated after newer news changes nothing', async () => {
  const query = await setUp();
  await save(query, FIRST);
  await save(query, next(MOVED), { issueKey: 'NET-2' });
  const moved = await windows(query);
  assert.equal((await save(query, FIRST)).change, 'out-of-date');
  assert.deepEqual(await windows(query), moved);
});

test('SQL inside a notice is stored as plain text', async () => {
  const sql = "x'); DROP TABLE circuits; --";
  const query = await setUp();
  await save(query, { ...FIRST, provider: sql, maintenanceId: `${sql}1` }, { issueKey: sql });
  await save(query, {
    ...FIRST, provider: sql, maintenanceId: `${sql}2`, circuitRefs: [sql], problems: [sql], quotes: { start: sql },
  }, { issueKey: sql, position: 1 });
  const saved = await windows(query);
  assert.deepEqual(saved.map((window) => window.maintenanceId).sort(), [`${sql}1`, `${sql}2`]);
  for (const window of saved) assert.deepEqual([window.provider, window.issueKey], [sql, sql]);
  const [{ notice }] = await findWaiting(sql, query);
  assert.deepEqual([notice.circuitRefs, notice.quotes.start], [[sql], sql]);
  assert.equal((await loadPortfolio(query, NOW)).circuits.length, NETWORK.circuits.length);
});

// --- Loading ---

test('circuits are matched when loading, so they may be replaced', async () => {
  const query = await setUp([{ ...FIRST, circuitRefs: ['NW-LEE-014'] }]);
  const loaded = async () => (await windows(query))[0].circuitIds;
  await deleteItem('circuit', 'c1', query);
  assert.deepEqual(await loaded(), []);
  await addItems('circuit', [{ ...NETWORK.circuits[0], id: 'c8' }], query);
  assert.deepEqual(await loaded(), ['c8']);
  await addItems('circuit', [{ ...NETWORK.circuits[0], id: 'c9', carrier: 'Harbor Networks' }], query);
  assert.deepEqual(await loaded(), ['c8', 'c9']);
});

test('windows that ended more than 30 days ago are left out', async () => {
  const query = await setUp([FIRST, { ...FIRST, maintenanceId: 'MX-2', status: 'CANCELLED' }]);
  await save(query, { ...FIRST, maintenanceId: 'MX-3', end: null, problems: ['No end time'] });
  const left = async (days) => (await windows(query, FIRST.end + days * DAY)).map((window) => window.maintenanceId).sort();
  assert.deepEqual(await left(-60), ['MX-1', 'MX-2', 'MX-3']);
  assert.deepEqual(await left(29), ['MX-1', 'MX-2', 'MX-3']);
  assert.deepEqual(await left(31), ['MX-3']);
});

// --- From notice to warning ---

test('two overlapping outages make a site dark until one is really cancelled', async () => {
  const one = { ...FIRST, circuitRefs: ['NW-LEE-014'] };
  const two = {
    ...FIRST, provider: 'Bluepeak Telecom', maintenanceId: 'CHG-2', circuitRefs: ['BP-LEE-220'], start: at(12, 3), end: at(12, 6),
  };
  const query = await setUp([one, two]);
  assert.deepEqual(await dark(query), ['s1']);
  await save(query, { ...two, ...AI_CANCELS });
  assert.deepEqual(await dark(query), ['s1'], 'a cancellation nobody confirmed');
  await confirm(query);
  assert.deepEqual(await dark(query), [], 'confirmed');

  const standard = await setUp([one, two]);
  await save(standard, { ...two, sequence: 6, status: 'CANCELLED' });
  assert.deepEqual(await dark(standard), [], 'standard cancellation');
});

test('a move read by AI keeps the warning and makes the site unknown until it is confirmed', async () => {
  const one = { ...FIRST, circuitRefs: ['NW-LEE-014'] };
  const two = { ...FIRST, provider: 'Bluepeak Telecom', maintenanceId: 'CHG-2', circuitRefs: ['BP-LEE-220'] };
  const unknown = async (query) => {
    const { circuits, windows: saved } = await loadPortfolio(query, NOW);
    return [...findRisks(circuits, saved).unknownSiteIds];
  };
  const query = await setUp([one, two]);
  assert.deepEqual([await dark(query), await unknown(query)], [['s1'], []]);
  await save(query, { ...two, ...AI, ...MOVED, receivedAt: 200 });
  assert.deepEqual([await dark(query), await unknown(query)], [['s1'], ['s1']]);
  await confirm(query);
  assert.deepEqual([await dark(query), await unknown(query)], [[], []]);
});

test('an unclear notice that names a known circuit makes its site unknown', async () => {
  const query = await setUp();
  await save(query, { ...FIRST, circuitRefs: ['NW-LEE-014'], start: null, end: null, ...NO_ZONE });
  const { circuits, windows: saved } = await loadPortfolio(query, NOW);
  assert.deepEqual([...findRisks(circuits, saved).unknownSiteIds], ['s1']);
});

test('the sample files are planned, moved and cancelled', async () => {
  const read = (name) => readFileSync(new URL(`./notices/${name}`, import.meta.url), 'utf8');
  const expected = JSON.parse(read('expected.json'));
  const empty = { sites: [], parts: [], circuits: [], windows: [], freezes: [] };
  const { sites, parts, circuits } = readNetworkCsv(read('network.csv'), empty, newId);
  for (const [files, statusAfterwards] of [
    [['01-plain.ics', '02-reschedule.ics', '03-cancellation.ics'], 'CANCELLED'],
    [['11-plain.txt', '12-reschedule.txt', '13-cancellation.txt'], 'CONFIRMED'], // nobody confirmed it yet
  ]) {
    const query = await setUp([], { sites, parts, circuits });
    const results = [];
    for (const [i, name] of files.entries()) {
      const [notice] = name.endsWith('.ics')
        ? await readNotice({ text: '', icsFiles: [read(name)] })
        : [checkReading(read(name), expected[name].reading)];
      const options = { issueKey: `NET-${i}`, receivedAt: NOW + i, circuits, parts };
      const before = await windows(query);
      let result = await save(query, notice, options);
      if (name === '12-reschedule.txt') {
        assert.equal(canConfirm(result), true);
        assert.deepEqual(accepted(await windows(query)), before);
        result = await save(query, notice, { ...options, confirmed: true });
      }
      results.push(result);
    }
    assert.deepEqual(
      results.slice(0, 2).map((result) => [result.change, result.needsReview]), [['new', false], ['rescheduled', false]],
    );
    assert.equal(canConfirm(results[2]), statusAfterwards === 'CONFIRMED');
    const saved = await windows(query);
    assert.deepEqual(
      saved.map((window) => [new Date(window.start).toISOString(), window.status]),
      [[expected[files[1]].notices[0].start, statusAfterwards]],
    );
  }
});
