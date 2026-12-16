import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkReview } from '../src/core/review.js';

const saved = {
  circuits: [
    { id: 'c1', siteId: 's1', carrier: 'Nordwave', ref: 'NW-1', dependsOn: ['p1'] },
    { id: 'c2', siteId: 's2', carrier: 'Bluefin', ref: 'BF-1', dependsOn: [] },
    // The same reference at two carriers, and one that a circuit and a part share.
    { id: 'c3', siteId: 's1', carrier: 'Nordwave', ref: 'TWIN', dependsOn: [] },
    { id: 'c4', siteId: 's2', carrier: 'Bluefin', ref: 'twin', dependsOn: [] },
    { id: 'c5', siteId: 's2', carrier: 'Bluefin', ref: 'MIX 1', dependsOn: [] },
  ],
  parts: [
    { id: 'p1', name: 'Hub North', ref: null, kind: 'hub' },
    { id: 'p2', name: 'Duct 7', ref: 'D7', kind: 'building-entry' },
    { id: 'p3', name: 'Duct 8', ref: 'mix1', kind: 'building-entry' },
  ],
};

const original = {
  provider: 'Nordwave', maintenanceId: 'M-1', circuitRefs: ['nw - 1', 'D7'],
  start: Date.UTC(2027, 0, 10, 16, 30), end: Date.UTC(2027, 0, 10, 20, 30),
  impact: 'OUTAGE', status: 'CONFIRMED', sequence: 3, source: 'ai',
  quotes: { start: '10 Jan, 22:00 IST' }, problems: ['No time zone'], receivedAt: 1799000000000,
};
// What the form sends when the person changes nothing.
const input = {
  provider: 'Nordwave', maintenanceId: 'M-1', circuitRefs: ['NW-1', 'D7'],
  start: '2027-01-10T22:00', end: '2027-01-11T02:00', timeZone: 'Asia/Kolkata', impact: 'OUTAGE', status: 'CONFIRMED',
};
const FIELDS = ['circuitRefs', 'end', 'impact', 'maintenanceId', 'provider', 'start', 'status', 'timeZone'];
const CLOSING = ['CANCELLED', 'COMPLETED'];
const JUNK = [undefined, null, 5, true, {}, []];
const noTimes = { start: '', end: '', timeZone: '' };

const accepts = (change = {}, from = original, isAccepted = false) => {
  const { value, errors } = checkReview({ ...input, ...change }, from, { ...saved, isAccepted });
  assert.deepEqual(errors, {}, JSON.stringify(change));
  return value;
};
// Exactly the named fields must have an error, each with a message.
const rejects = (change, fields, from = original, isAccepted = false) => {
  const { value, errors } = checkReview({ ...input, ...change }, from, { ...saved, isAccepted });
  const label = JSON.stringify(change);
  assert.deepEqual(Object.keys(errors).sort(), [fields].flat().sort(), label);
  for (const message of Object.values(errors)) assert.ok(typeof message === 'string' && message.trim(), label);
  assert.equal(value, null, label);
};
const corrected = (...args) => [...accepts(...args).corrected].sort();

test('an unchanged notice keeps everything and has no problems left', () => {
  assert.deepEqual(accepts(), { ...original, problems: [], corrected: [] });
});

test('a notice typed in whole comes from a person', () => {
  const value = accepts({}, null);
  assert.equal(value.source, 'person');
  assert.equal(value.sequence, null);
  assert.deepEqual([value.quotes, value.problems, value.corrected], [{}, [], []]);
  assert.deepEqual([value.provider, value.maintenanceId, value.start, value.end, value.impact, value.status],
    ['Nordwave', 'M-1', original.start, original.end, 'OUTAGE', 'CONFIRMED']);
});

test('provider and maintenance ID are trimmed, required and at most 100 characters', () => {
  for (const field of ['provider', 'maintenanceId']) {
    assert.equal(accepts({ [field]: '  New name \n' })[field], 'New name');
    assert.equal(accepts({ [field]: ` ${'x'.repeat(100)} ` })[field], 'x'.repeat(100));
    for (const bad of ['', '  ', 'x'.repeat(101), ...JUNK]) rejects({ [field]: bad }, field);
  }
});

test('an accepted notice keeps its provider and maintenance ID', () => {
  for (const typed of ['Bluefin', '', 'x'.repeat(101), ...JUNK]) {
    const value = accepts({ provider: typed, maintenanceId: typed }, original, true);
    assert.deepEqual([value.provider, value.maintenanceId, value.corrected], ['Nordwave', 'M-1', []]);
  }
});

test('each reference must match exactly one saved circuit or part', () => {
  const key = (ref) => ref.toLowerCase().replace(/\s/g, '');
  const read = (circuitRefs) => accepts({ circuitRefs }, null).circuitRefs.map(key);
  assert.deepEqual(read([' bf - 1 ']), ['bf-1']);
  assert.deepEqual(read(['d 7']), ['d7']);
  assert.deepEqual(read(['NW-1', 'nw-1', ' Nw - 1', 'BF-1']), ['nw-1', 'bf-1']);
  for (const bad of [['XX-9'], ['NW-1', 'XX-9'], ['TWIN'], ['MIX1'], ['Hub North'], ['null'], [''], [null], [5], ...JUNK]) {
    rejects({ circuitRefs: bad }, 'circuitRefs');
  }
  // Already in the notice does not make it known.
  rejects({ circuitRefs: ['XX-9'] }, 'circuitRefs', { ...original, circuitRefs: ['XX-9'] });
});

test('a reference keeps the spelling of the original', () => {
  assert.deepEqual(accepts({ circuitRefs: ['NW-1'] }).circuitRefs, ['nw - 1']);
  assert.deepEqual(accepts({ circuitRefs: ['d7', 'NW-1', 'nw - 1'] }).circuitRefs.sort(), ['D7', 'nw - 1']);
});

test('a closing notice may have no circuits, but not unknown ones', () => {
  for (const status of CLOSING) {
    for (const from of [original, null]) assert.deepEqual(accepts({ status, circuitRefs: [] }, from).circuitRefs, []);
    rejects({ status, circuitRefs: ['XX-9'] }, 'circuitRefs');
    rejects({ status, circuitRefs: ['TWIN'] }, 'circuitRefs');
  }
});

test('closing an accepted notice keeps exactly its circuits', () => {
  const from = { ...original, circuitRefs: ['nw - 1', 'XX-9'] };
  for (const status of CLOSING) {
    for (const circuitRefs of [['BF-1'], ['TWIN'], ['NW-1'], ...JUNK]) {
      const value = accepts({ status, circuitRefs }, from, true);
      assert.deepEqual(value.circuitRefs, from.circuitRefs);
      assert.ok(!value.corrected.includes('circuitRefs'));
    }
  }
  // Any other status follows the normal rules.
  assert.deepEqual(accepts({ circuitRefs: ['NW-1'] }, from, true).circuitRefs, ['nw - 1']);
  rejects({ circuitRefs: [] }, 'circuitRefs', from, true);
});

test('times are read in a full time zone name or UTC', () => {
  const { start, end } = accepts({ timeZone: 'UTC' });
  assert.deepEqual([start, end], [Date.UTC(2027, 0, 10, 22), Date.UTC(2027, 0, 11, 2)]);
  // London is an hour ahead of UTC in July.
  assert.equal(accepts({ start: '2027-07-10T22:00', end: '2027-07-10T23:00', timeZone: 'Europe/London' }).start, Date.UTC(2027, 6, 10, 21));
  for (const bad of ['IST', '+05:30', '', 'Nope/Nowhere', ...JUNK]) rejects({ timeZone: bad }, 'timeZone');
});

test('a missing, malformed or impossible time is refused', () => {
  for (const bad of ['', 'soon', '2027-01-10', '2027-13-10T22:00', '2027-02-30T22:00', '2027-01-10T25:00', '2027-01-10T22:60', ...JUNK]) {
    rejects({ start: bad }, 'start');
    rejects({ end: bad }, 'end');
  }
});

test('a time that a clock change skips or repeats is refused', () => {
  const timeZone = 'Europe/London';
  for (const day of ['2027-03-28', '2027-10-31']) {
    rejects({ timeZone, start: `${day}T01:30`, end: `${day}T05:00` }, 'start');
    rejects({ timeZone, start: `${day}T00:30`, end: `${day}T01:30` }, 'end');
    // The hours around it are fine.
    accepts({ timeZone, start: `${day}T00:30`, end: `${day}T02:30` });
  }
});

test('the end must be after the start', () => {
  rejects({ end: input.start }, 'end');
  rejects({ end: '2027-01-10T21:59' }, 'end');
  accepts({ end: '2027-01-10T22:01' });
});

test('a closing notice may leave out both times, but not one', () => {
  for (const status of CLOSING) {
    for (const empty of ['', null, undefined]) {
      for (const timeZone of ['', undefined, 'IST']) {
        const value = accepts({ status, start: empty, end: empty, timeZone });
        assert.deepEqual([value.start, value.end], [null, null]);
      }
    }
    assert.equal(accepts({ status }).start, original.start);
    rejects({ status, end: '' }, 'end');
    rejects({ status, start: '' }, 'start');
    rejects({ status, timeZone: 'IST' }, 'timeZone');
    rejects({ status, end: input.start }, 'end');
  }
  rejects({ start: '', end: '' }, ['start', 'end']);
});

test('the seconds of the original stay when the minute is the same', () => {
  const from = { ...original, start: Date.UTC(2027, 0, 10, 16, 30, 5), end: Date.UTC(2027, 0, 10, 18, 29, 59, 250) };
  const same = accepts({ end: '2027-01-10T23:59' }, from);
  assert.deepEqual([same.start, same.end, same.corrected], [from.start, from.end, []]);
  // Another minute is a correction, and starts on the minute.
  const moved = accepts({ start: '2027-01-10T22:01', end: '2027-01-10T23:58' }, from);
  assert.deepEqual([moved.start, moved.end], [Date.UTC(2027, 0, 10, 16, 31), Date.UTC(2027, 0, 10, 18, 28)]);
  assert.deepEqual([...moved.corrected].sort(), ['end', 'start']);
});

test('impact and status accept the known words only', () => {
  for (const impact of ['OUTAGE', 'DEGRADED', 'REDUCED-REDUNDANCY', 'NO-IMPACT']) assert.equal(accepts({ impact }).impact, impact);
  for (const status of ['TENTATIVE', 'CONFIRMED', 'IN-PROCESS', ...CLOSING]) assert.equal(accepts({ status }).status, status);
  for (const bad of ['', 'BROKEN', 'toString', ...JUNK, ['OUTAGE'], ['CONFIRMED']]) {
    rejects({ impact: bad }, 'impact');
    rejects({ status: bad }, 'status');
    for (const status of CLOSING) assert.equal(accepts({ status, impact: bad }).impact, null);
  }
});

test('every mistake is reported at once', () => {
  rejects({ provider: '', circuitRefs: ['XX-9'], end: 'soon', impact: 'BROKEN' }, ['provider', 'circuitRefs', 'end', 'impact']);
  rejects(Object.fromEntries(FIELDS.map((field) => [field, ''])), FIELDS);
});

test('input of any shape gets errors, never a crash', () => {
  for (const bad of [...JUNK, 'text']) {
    for (const from of [original, null]) {
      const { value, errors } = checkReview(bad, from, saved);
      assert.deepEqual([value, Object.keys(errors).sort()], [null, FIELDS], JSON.stringify(bad));
    }
    assert.deepEqual(Object.keys(checkReview(bad, original, { ...saved, isAccepted: true }).errors).sort(),
      FIELDS.filter((field) => !['provider', 'maintenanceId'].includes(field)));
  }
});

test('corrected lists the facts that differ from the original', () => {
  const changes = {
    provider: 'Bluefin', maintenanceId: 'M-2', circuitRefs: ['NW-1'], start: '2027-01-10T22:30', end: '2027-01-11T03:00',
    impact: 'DEGRADED', status: 'TENTATIVE',
  };
  for (const [field, typed] of Object.entries(changes)) assert.deepEqual(corrected({ [field]: typed }), [field]);
  assert.deepEqual(corrected(changes), Object.keys(changes).sort());
  // The same number of circuits, but another one.
  assert.deepEqual(corrected({ circuitRefs: ['NW-1', 'BF-1'] }), ['circuitRefs']);
  assert.deepEqual(corrected({ circuitRefs: ['d 7', 'nw-1'] }), []);
  assert.deepEqual(corrected({}, { ...original, start: null, end: null, impact: null }), ['end', 'impact', 'start']);
});

test('facts left empty when closing are not corrections', () => {
  for (const status of CLOSING) {
    assert.deepEqual(corrected({ status, ...noTimes, impact: '', circuitRefs: [] }), ['status']);
    assert.deepEqual(corrected({ status, impact: 'DEGRADED', circuitRefs: ['BF-1'] }), ['circuitRefs', 'impact', 'status']);
  }
});

test('earlier corrections stay listed, each once', () => {
  const from = { ...original, corrected: ['end', 'impact'] };
  assert.deepEqual(corrected({}, from), ['end', 'impact']);
  assert.deepEqual(corrected({ impact: 'DEGRADED', provider: 'Bluefin' }, from), ['end', 'impact', 'provider']);
});

test('the input and the original are not changed', () => {
  const typed = { ...input, provider: ' Bluefin ', circuitRefs: ['D7', 'd7', 'BF-1'] };
  const from = { ...original, corrected: ['end'] };
  const before = structuredClone([typed, from, saved]);
  for (const status of ['CONFIRMED', 'CANCELLED', 'BROKEN']) {
    for (const isAccepted of [false, true]) {
      typed.status = status;
      before[0].status = status;
      checkReview(typed, from, { ...saved, isAccepted });
      assert.deepEqual([typed, from, saved], before);
    }
  }
});
