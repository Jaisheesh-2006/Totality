import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  PART_KINDS, matchKey, circuitKey, standardZone, readHour, checkSite, checkPart, checkCircuit, checkFreeze,
} from '../src/core/network.js';

const portfolio = {
  sites: [
    { id: 's1', name: 'Pune Office', timeZone: 'Asia/Kolkata', allowedFrom: 22, allowedTo: 5 },
    { id: 's2', name: 'Leeds', timeZone: 'Europe/London', allowedFrom: 22, allowedTo: 5 },
  ],
  parts: [
    { id: 'p1', name: 'Hub North', ref: null, kind: 'hub' },
    { id: 'p2', name: 'Duct 7', ref: 'D7', kind: 'building-entry' },
  ],
  circuits: [
    { id: 'c1', siteId: 's1', carrier: 'Nordwave', ref: 'NW-1', dependsOn: ['p1'] },
    { id: 'c2', siteId: 's2', carrier: 'Bluefin', ref: 'BF-1', dependsOn: [] },
  ],
  windows: [],
  freezes: [{ id: 'f1', siteId: 's1', start: 1, end: 2, reason: 'Audit' }],
};

const site = { name: 'Oslo', timeZone: 'Europe/Oslo', allowedFrom: 22, allowedTo: 5 };
const part = { name: 'Hub South', ref: 'HS', kind: 'hub' };
const circuit = { siteId: 's1', carrier: 'Nordwave', ref: 'NW-2', dependsOn: ['p1', 'p2'] };
const freeze = { siteId: 's2', start: '2027-01-10T08:00', end: '2027-01-11T08:00', timeZone: '', reason: 'Launch' };
const CHECKS = [[checkSite, site, 's1'], [checkPart, part, 'p1'], [checkCircuit, circuit, 'c1'], [checkFreeze, freeze, 'f1']];
const long = 'x'.repeat(101);

const accepts = (check, input) => {
  const { value, errors } = check(input, portfolio);
  assert.deepEqual(errors, {}, JSON.stringify(input));
  return value;
};
// The only field with an error must be the named one, and it must carry a message.
const rejects = (check, input, field) => {
  const { value, errors } = check(input, portfolio);
  const label = `${check.name} ${JSON.stringify(input)}`;
  assert.deepEqual(Object.keys(errors), [field], label);
  assert.ok(typeof errors[field] === 'string' && errors[field], label);
  assert.equal(value, null, label);
};

test('keys ignore capitals and spaces', () => {
  assert.deepEqual([...PART_KINDS], ['last-mile', 'building-entry', 'hub', 'other']);
  assert.equal(matchKey('  Pune \t OFFICE\n'), 'puneoffice');
  const key = circuitKey({ carrier: 'Nord Wave', ref: 'NW-1' });
  assert.equal(circuitKey({ carrier: ' nordwave', ref: 'nw - 1' }), key);
  assert.notEqual(circuitKey({ carrier: 'Bluefin', ref: 'NW-1' }), key);
  // The border between carrier and reference matters.
  assert.notEqual(circuitKey({ carrier: 'AB', ref: 'C' }), circuitKey({ carrier: 'A', ref: 'BC' }));
});

test('standardZone accepts real zones only', () => {
  assert.equal(standardZone('Europe/London'), 'Europe/London');
  assert.ok(standardZone('UTC'));
  assert.ok(standardZone('Asia/Kolkata'));
  assert.equal(standardZone('Asia/Kolkata'), standardZone('Asia/Calcutta'));
  for (const bad of ['IST', 'EST', '+05:30', '', 'Nope/Nowhere', undefined, null, 5, {}, ['Europe/London']]) {
    assert.equal(standardZone(bad), null, JSON.stringify(bad));
  }
});

test('readHour accepts whole hours 0 to 23 only', () => {
  for (const [input, hour] of [[0, 0], [23, 23], ['0', 0], ['08', 8], ['23', 23]]) assert.equal(readHour(input), hour);
  for (const bad of [24, -1, 2.5, NaN, '24', '-1', '2.5', '', ' ', '22:00', null, undefined, true, [5], {}]) {
    assert.equal(readHour(bad), null, JSON.stringify(bad));
  }
});

test('valid new items come back cleaned', () => {
  assert.deepEqual(accepts(checkSite, { ...site, name: ' Oslo ', allowedFrom: '22', allowedTo: '5' }), site);
  assert.equal(accepts(checkSite, { ...site, allowedFrom: 3, allowedTo: 3 }).allowedTo, 3);
  assert.equal(accepts(checkSite, { ...site, name: ` ${long.slice(1)} ` }).name.length, 100);
  assert.deepEqual(accepts(checkPart, { ...part, name: ' Hub South ' }), part);
  for (const kind of PART_KINDS) assert.equal(accepts(checkPart, { ...part, kind }).kind, kind);
  for (const ref of ['', '  ', undefined, null]) assert.equal(accepts(checkPart, { ...part, ref }).ref, null);
  assert.deepEqual(accepts(checkCircuit, { ...circuit, ref: ' NW-2 ', dependsOn: ['p1', 'p2', 'p1'] }), circuit);
  assert.deepEqual(accepts(checkCircuit, { ...circuit, dependsOn: undefined }).dependsOn, []);
  // The same reference at another carrier is another circuit.
  accepts(checkCircuit, { ...circuit, carrier: 'Bluefin', ref: 'NW-1' });
});

test('each broken field is named', () => {
  for (const [check, good, changes] of [
    [checkSite, site, {
      name: ['', '  ', undefined, 5, long, 'PUNE office', 'puneoffice'],
      timeZone: ['', 'IST', undefined, 5],
      allowedFrom: [24, '', '22:00', undefined],
      allowedTo: [-1, 2.5, null],
    }],
    [checkPart, part, { name: ['', undefined, 5, long, 'hubnorth'], kind: ['', 'Hubs', undefined, 5], ref: [long] }],
    [checkCircuit, circuit, {
      siteId: ['', 'nope', undefined, 5],
      carrier: ['', undefined, 5, long],
      ref: ['', undefined, 5, long, ' nw-1'],
      dependsOn: ['p1', 5, ['nope'], ['p1', 'nope'], [5], [null]],
    }],
    [checkFreeze, freeze, { siteId: ['nope', 5], reason: ['', '  ', undefined, 5, long] }],
  ]) {
    for (const [field, values] of Object.entries(changes)) {
      for (const bad of values) rejects(check, { ...good, [field]: bad }, field);
    }
  }
});

test('junk input gives errors and never throws', () => {
  for (const [check, good] of CHECKS) {
    const filled = (junk) => Object.fromEntries(Object.keys(good).map((field) => [field, junk]));
    for (const input of [undefined, null, 5, 'text', [], {}, filled(5), filled({}), filled([]), filled(true)]) {
      const { value, errors } = check(input, portfolio);
      assert.equal(value, null);
      assert.ok(Object.keys(errors).length > 0, `${check.name} ${JSON.stringify(input)}`);
    }
  }
});

test('an edit keeps its id, does not clash with itself, and needs a known id', () => {
  for (const [check, good, id] of CHECKS) {
    assert.equal(accepts(check, { ...good, id }).id, id);
    rejects(check, { ...good, id: 'nope' }, 'id');
  }
  assert.deepEqual(accepts(checkSite, portfolio.sites[1]), portfolio.sites[1]);
  accepts(checkSite, { ...portfolio.sites[0], name: 'PUNE OFFICE' });
  accepts(checkPart, portfolio.parts[0]);
  accepts(checkCircuit, portfolio.circuits[0]);
  rejects(checkSite, { ...portfolio.sites[0], name: 'leeds' }, 'name');
  rejects(checkPart, { ...portfolio.parts[0], name: 'duct7' }, 'name');
  rejects(checkCircuit, { ...portfolio.circuits[0], carrier: 'bluefin', ref: 'bf-1' }, 'ref');
});

test('freeze times are read in the right time zone', () => {
  // 01:30 is skipped in London that night, but is a normal time in Pune.
  const pune = { siteId: 's1', start: '2027-03-28T01:30', end: '2027-03-28T05:30', timeZone: 'Europe/London', reason: ' Audit ' };
  assert.deepEqual(accepts(checkFreeze, pune), {
    siteId: 's1', start: Date.UTC(2027, 2, 27, 20), end: Date.UTC(2027, 2, 28), reason: 'Audit',
  });
  accepts(checkFreeze, { ...pune, timeZone: undefined });

  const everywhere = { siteId: null, start: '2027-07-01T08:00', end: '2027-12-01T08:00', timeZone: 'Europe/London', reason: 'Peak' };
  assert.deepEqual(accepts(checkFreeze, everywhere), {
    siteId: null, start: Date.UTC(2027, 6, 1, 7), end: Date.UTC(2027, 11, 1, 8), reason: 'Peak',
  });
  for (const timeZone of [undefined, '', 'IST']) rejects(checkFreeze, { ...everywhere, timeZone }, 'timeZone');
});

test('bad freeze times are refused on their own field', () => {
  const wide = { ...freeze, start: '2026-01-01T00:00', end: '2028-01-01T00:00' };
  accepts(checkFreeze, wide);
  for (const field of ['start', 'end']) {
    for (const bad of [
      '', 'tomorrow', undefined, 5, '2027-03-01', '2027-01-01T10:00Z', '2027-02-31T10:00', '2027-13-01T10:00', '2027-01-01T25:00',
      '2027-03-28T01:30', // skipped: clocks go forward
      '2027-10-31T01:30', // repeated: clocks go back
    ]) rejects(checkFreeze, { ...wide, [field]: bad }, field);
  }
  rejects(checkFreeze, { ...freeze, end: freeze.start }, 'end');
  rejects(checkFreeze, { ...freeze, end: '2027-01-09T08:00' }, 'end');
});
