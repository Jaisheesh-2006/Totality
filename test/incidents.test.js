import { test } from 'node:test';
import assert from 'node:assert/strict';
import { describeCause, findNamed, kindOfWork, likelyCauses, whomToAsk } from '../src/core/incidents.js';
import { reportIncident } from '../src/core/risk-report.js';

const HOUR = 60 * 60 * 1000;
const T = Date.UTC(2027, 0, 12, 2);

// Frozen all the way down, so any function that changes its input fails.
const freeze = (value) => {
  if (value && typeof value === 'object') Object.values(Object.freeze(value)).forEach(freeze);
  return value;
};
const site = (id, name, timeZone) => ({ id, name, timeZone, allowedFrom: 22, allowedTo: 6 });
const circuit = (id, siteId, carrier, ref, dependsOn = []) => ({ id, siteId, carrier, ref, dependsOn });
const NETWORK = freeze({
  sites: [
    site('leeds', 'Leeds', 'Europe/London'), site('pune', 'Pune', 'Asia/Kolkata'),
    site('austin', 'Austin', 'America/Chicago'), site('clinic', 'Austin clinic', 'America/Chicago'),
  ],
  parts: [
    { id: 'duct', name: 'Canal Street duct', ref: 'DUCT-7', kind: 'other' },
    { id: 'pit', name: 'Mill pit', ref: 'PIT-9', kind: 'other' },
    { id: 'box', name: 'Quay box', ref: 'BX-1', kind: 'other' },
    { id: 'mast', name: 'Hill mast', ref: null, kind: 'other' },
  ],
  circuits: [
    circuit('l1', 'leeds', 'Northwind Fiber', 'NW-LEE-014', ['duct']),
    circuit('l2', 'leeds', 'Bluepeak Telecom', 'BP-LEE-220', ['duct']),
    circuit('l3', 'leeds', 'Harbor Networks', 'HB.LEE+3(A)', ['pit', 'box', 'mast']),
    circuit('p1', 'pune', 'Northwind Fiber', 'NW-PUN-001', ['duct']),
    circuit('a1', 'austin', 'Harbor Networks', 'HB-AUS-1'),
    circuit('a2', 'austin', 'Bluepeak Telecom', 'BP-2'),
  ],
});
const work = (changes = {}) => ({
  id: 'w1', provider: 'Northwind Fiber', maintenanceId: 'MX-1', circuitIds: ['l1'], partIds: [],
  start: T - HOUR, end: T + HOUR, impact: 'OUTAGE', status: 'CONFIRMED', issueKey: 'NET-1', needsReview: false, ...changes,
});
const portfolio = (...windows) => freeze({ ...NETWORK, windows, freezes: [] });
const incident = (changes = {}) => freeze({
  issueKey: 'NET-9', createdAt: T, siteIds: ['leeds'], circuitIds: [], linked: [], ...changes,
});
// Order inside an id list is not promised.
const causes = (windows, changes) => likelyCauses(incident(changes), portfolio(...windows))
  .map((cause) => ({ ...cause, circuitIds: cause.circuitIds.toSorted() }));
const cause = (siteId, certain, circuitIds, windowId = 'w1') => ({ windowId, siteId, circuitIds, certain });

// --- What a ticket's text names ---

for (const [name, text, siteIds, circuitIds] of [
  ['a site', 'The office in Leeds is offline.', ['leeds'], []],
  ['a site in other capitals, next to punctuation', '(LEEDS): down', ['leeds'], []],
  ['no site inside a longer word', 'Leedsville and NorthLeeds are down', [], []],
  ['a circuit and its site', 'nw-lee-014 lost signal', ['leeds'], ['l1']],
  ['no circuit inside a longer reference', 'NW-LEE-0145 and XNW-LEE-014 lost signal', [], []],
  ['two circuits of one site, without duplicates', 'Leeds: NW-LEE-014, BP-LEE-220, NW-LEE-014', ['leeds'], ['l1', 'l2']],
  ['every circuit on a named part', 'Digger hit duct-7!', ['leeds', 'pune'], ['l1', 'l2', 'p1']],
  ['a circuit once, when its part is named too', 'DUCT-7 cut, NW-LEE-014 down', ['leeds', 'pune'], ['l1', 'l2', 'p1']],
  ['a reference of exactly five characters', 'PIT-9 is flooded', ['leeds'], ['l3']],
  ['no reference shorter than five characters', 'BP-2 and BX-1 are down', [], []],
  ['nothing for a missing reference', 'null undefined', [], []],
  ['nothing for the name of a part', 'Canal Street duct', [], []],
  ['a reference with special characters', 'HB.LEE+3(A) is down', ['leeds'], ['l3']],
  ['special characters as plain text', 'HBxLEE+3(A) and HB.LEEE3A are down', [], []],
  ['only the longer of two site names', 'Austin clinic is dark', ['clinic'], []],
  ['the shorter site name on its own', 'Austin is dark', ['austin'], []],
  ['two sites, one name inside the other', 'Austin and Austin clinic are dark', ['austin', 'clinic'], []],
  ['a name broken over lines and spaces', 'Outage at austin \n   clinic today', ['clinic'], []],
  ['the site of a named circuit, next to a longer name', 'HB-AUS-1 and Austin clinic', ['austin', 'clinic'], ['a1']],
  ['nothing in unrelated text', 'The printer is out of paper', [], []],
  ['nothing in empty text', '', [], []],
]) {
  test(`a ticket names ${name}`, () => {
    const found = findNamed(text, NETWORK);
    assert.deepEqual({ siteIds: found.siteIds.toSorted(), circuitIds: found.circuitIds.toSorted() }, { siteIds, circuitIds });
  });
}

// --- Which maintenance is a likely cause ---

for (const [name, windowChanges, incidentChanges, expected] of [
  ['work on a circuit is certain, and lists only that circuit', {}, {}, [cause('leeds', true, ['l1'])]],
  ['work on a shared part is certain for every circuit on it', { circuitIds: [], partIds: ['duct'] }, {}, [cause('leeds', true, ['l1', 'l2'])]],
  ['work on a circuit elsewhere that shares a part is not certain', { circuitIds: ['p1'] }, {}, [cause('leeds', false, ['l1', 'l2'])]],
  ['degraded work is not certain, and lists every reached circuit', { impact: 'DEGRADED' }, {}, [cause('leeds', false, ['l1', 'l2'])]],
  ['work that reaches nothing at the site is no cause', { circuitIds: ['a1'] }, {}, []],
  ['a named circuit that is worked on is certain', {}, { circuitIds: ['l1'] }, [cause('leeds', true, ['l1'])]],
  ['a named circuit reached through a shared part is not certain', {}, { circuitIds: ['l2'] }, [cause('leeds', false, ['l2'])]],
  ['work on the other circuits of the site is no cause', {}, { circuitIds: ['l3'] }, []],
  ['a circuit named at another site does not narrow this site', {}, { circuitIds: ['a1'] }, [cause('leeds', true, ['l1'])]],
  ['one entry per site, certain first', {}, { siteIds: ['pune', 'leeds'] }, [cause('leeds', true, ['l1']), cause('pune', false, ['p1'])]],
  ['no site means no cause', {}, { siteIds: [] }, []],
  ['starts at that very moment', { start: T }, {}, [cause('leeds', true, ['l1'])]],
  ['starts a millisecond later', { start: T + 1 }, {}, []],
  ['ends at that very moment', { end: T }, {}, []],
  ['ends a millisecond later', { end: T + 1 }, {}, [cause('leeds', true, ['l1'])]],
]) {
  test(`likely cause: ${name}`, () => assert.deepEqual(causes([work(windowChanges)], incidentChanges), expected));
}

test('only live, checked and harmful work can be a cause', () => {
  for (const changes of [{ status: 'CANCELLED' }, { needsReview: true }, { impact: 'NO-IMPACT' }, { impact: 'REDUCED-REDUNDANCY' }]) {
    assert.deepEqual(causes([work(changes)]), [], JSON.stringify(changes));
  }
  for (const status of ['COMPLETED', 'TENTATIVE', 'IN-PROCESS']) {
    assert.deepEqual(causes([work({ status })]), [cause('leeds', true, ['l1'])], status);
  }
});

test('certain causes come before uncertain ones of other maintenance', () => {
  assert.deepEqual(causes([work({ id: 'w0', circuitIds: ['p1'] }), work()]).map((c) => [c.windowId, c.certain]), [['w1', true], ['w0', false]]);
});

// --- The words ---

test('describes a cause with its carrier, circuits, site and time zone', () => {
  for (const [certain, circuitIds, refs, words, wrongWords] of [
    [true, ['l1'], ['NW-LEE-014'], 'planned to take down', 'might have affected'],
    [false, ['l1', 'l2'], ['NW-LEE-014', 'BP-LEE-220'], 'might have affected', 'planned to take down'],
  ]) {
    const text = describeCause(cause('leeds', certain, circuitIds), portfolio(work()));
    for (const part of ['Northwind Fiber', 'MX-1', 'Leeds', 'Europe/London', words, ...refs]) assert.ok(text.includes(part), `${part}: ${text}`);
    assert.match(text, /incident started/i);
    assert.ok(!text.includes(wrongWords));
    for (const { ref } of NETWORK.circuits) assert.equal(text.includes(ref), refs.includes(ref), `${ref}: ${text}`);
  }
});

test('the agent asks for a site when none is saved for the incident', () => {
  for (const siteIds of [[], ['deleted-site']]) {
    const report = reportIncident(portfolio(work()), incident({ siteIds }));
    assert.deepEqual(Object.keys(report), ['note']);
    assert.match(report.note, /choose/i);
    assert.match(report.note, /site/i);
    assert.match(report.note, /Totality panel/i);
  }
});

test('the agent reports likely causes in the same words, and says they are not certain', () => {
  const saved = portfolio(work());
  const asked = incident({ siteIds: ['leeds', 'pune'] });
  const { sites, likelyCauses: reported, note } = reportIncident(saved, asked);
  assert.deepEqual(sites.toSorted(), ['Leeds', 'Pune']);
  assert.deepEqual(reported, likelyCauses(asked, saved).map((c) => ({ reason: describeCause(c, saved), ticket: 'NET-1' })));
  assert.equal(reported.length, 2);
  assert.match(note, /not certain/i);
});

test('the agent reports a site without causes', () => {
  const report = reportIncident(portfolio(), incident());
  assert.deepEqual(Object.keys(report).sort(), ['likelyCauses', 'note', 'sites']);
  assert.deepEqual([report.sites, report.likelyCauses], [['Leeds'], []]);
  assert.ok(report.note.length > 0);
});

// --- Carrier work or the team's own change ---

const ownChange = (changes = {}) => work({ id: 'change:OPS-1', issueKey: 'OPS-1', isChange: true, ...changes });

test('a live change of the team is found like any other work', () => {
  assert.deepEqual(causes([ownChange()]), [cause('leeds', true, ['l1'], 'change:OPS-1')]);
  assert.deepEqual(causes([ownChange({ status: 'CANCELLED' })]), []);
});

for (const [name, windows, kind, ask] of [
  ['only carrier work', [work()], 'carrier maintenance', 'Timing is not proof: please check with the carrier.'],
  ['only an own change', [ownChange()], 'planned work', 'Timing is not proof: please check with the people who did the work.'],
  ['carrier work and an own change', [work(), ownChange()], 'planned work', 'Timing is not proof: please check with the people who did the work.'],
  ['only carrier work, while an own change is no cause', [work(), ownChange({ circuitIds: ['a1'] })], 'carrier maintenance', 'Timing is not proof: please check with the carrier.'],
]) {
  test(`the words for ${name}`, () => {
    const saved = portfolio(...windows);
    const found = likelyCauses(incident(), saved);
    assert.deepEqual([kindOfWork(found, saved), whomToAsk(found, saved)], [kind, ask]);
  });
}
