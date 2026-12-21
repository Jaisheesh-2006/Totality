// Finding two lines that keep failing together, so may share a hidden part.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LOOK_BACK, newSharedPart, pairKey, suggestSharedParts, withSharedPart } from '../src/core/shared-parts.js';

const HOUR = 60 * 60 * 1000;
const MINUTE = 60 * 1000;
const DAY = 24 * HOUR;
const NOW = Date.UTC(2027, 0, 12, 2);
const ago = (days) => NOW - days * DAY;

// Frozen all the way down, so any function that changes its input fails.
const freeze = (value) => {
  if (value && typeof value === 'object') Object.values(Object.freeze(value)).forEach(freeze);
  return value;
};
const circuit = (id, siteId, carrier, dependsOn = []) => ({ id, siteId, carrier, ref: `REF-${id}`, dependsOn });
const A = circuit('a', 'leeds', 'Northwind Fiber', ['duct']);
const B = circuit('b', 'leeds', 'Bluepeak Telecom', ['mast']);
const C = circuit('c', 'leeds', 'Harbor Networks');
const PUNE = circuit('p', 'pune', 'Harbor Networks', ['duct']);
const portfolio = (windows = [], circuits = [A, B, PUNE]) => freeze({
  sites: ['leeds', 'pune'].map((id) => ({ id, name: id, timeZone: 'Europe/London', allowedFrom: 22, allowedTo: 6 })),
  parts: ['duct', 'mast', 'pit'].map((id) => ({ id, name: `The ${id}`, ref: null, kind: 'other' })),
  circuits, windows, freezes: [],
});

let count = 0;
// Two hours of work on one circuit.
const work = (circuitId, start, changes = {}) => ({
  id: `w${count += 1}`, provider: 'Northwind Fiber', maintenanceId: `MX-${count}`, circuitIds: [circuitId], partIds: [],
  start, end: start + 2 * HOUR, impact: 'OUTAGE', status: 'COMPLETED', issueKey: null, needsReview: false, ...changes,
});
const incident = (circuitIds, createdAt, changes = {}) => ({
  issueKey: `INC-${count += 1}`, createdAt, siteIds: ['leeds'], circuitIds, linked: [], ...changes,
});
const linked = (...circuitIds) => ({ linked: circuitIds.map((id) => ({ windowId: 'other', circuitIds: [id] })) });
// One ticket for each line, the second one `gap` later.
const tickets = (start, gap = 5 * MINUTE, [first, second] = ['a', 'b']) => [incident([first], start), incident([second], start + gap)];
const both = (...starts) => starts.flatMap((start) => [work('a', start), work('b', start)]);

// Order inside a pair and inside issueKeys is not promised.
const suggest = (windows, incidents = [], { circuits, dismissed = [] } = {}) =>
  suggestSharedParts(portfolio(windows, circuits), freeze(incidents), freeze(dismissed), NOW)
    .map((found) => ({ ...found, circuitIds: found.circuitIds.toSorted(), issueKeys: found.issueKeys.toSorted() }));
const times = (...args) => suggest(...args).map((found) => found.times);
const pairs = (...args) => suggest(...args).map((found) => found.circuitIds.join(''));

test('a pair has one key in both orders, and its own key', () => {
  assert.equal(pairKey(['x', 'y']), pairKey(['y', 'x']));
  assert.equal(new Set([['a', 'b'], ['a', 'c'], ['b', 'c'], ['ab', 'c'], ['a', 'bc']].map(pairKey)).size, 5);
});

test('three times together is a suggestion, twice is not, and nothing gives nothing', () => {
  assert.equal(LOOK_BACK, 365 * DAY);
  assert.deepEqual(suggest([]), []);
  assert.deepEqual(suggest(both(ago(30), ago(20))), []);
  // Newest first in, oldest first out.
  assert.deepEqual(suggest(both(ago(10), ago(20), ago(30))), [
    { siteId: 'leeds', circuitIds: ['a', 'b'], times: [ago(30), ago(20), ago(10)], issueKeys: [] },
  ]);
});

// --- What counts as a time together: each case is the third one, after two clear ones ---

const START = ago(10);
const END = START + 2 * HOUR;
const EDGE = NOW - LOOK_BACK;
const onA = work('a', START);
for (const [name, counts, windows, incidents] of [
  ...['CONFIRMED', 'IN-PROCESS', 'COMPLETED'].map((status) => [`${status} work`, true, [onA, work('b', START, { status })]]),
  ...['TENTATIVE', 'CANCELLED'].map((status) => [`${status} work`, false, [onA, work('b', START, { status })]]),
  ...['DEGRADED', 'REDUCED-REDUNDANCY', 'NO-IMPACT'].map((impact) => [`${impact} work`, false, [onA, work('b', START, { impact })]]),
  ['work that needs a check', false, [onA, work('b', START, { needsReview: true })]],
  ['work without times', false, [onA, work('b', START, { needsReview: true, start: null, end: null })]],
  ['windows that only touch', false, [onA, work('b', END)]],
  ['windows that overlap by a millisecond', true, [onA, work('b', END - 1)]],
  ['one window inside the other', true, [onA, work('b', START + HOUR, { end: START + HOUR + 1 })]],
  ['work that ends now', true, [work('a', NOW - 3 * HOUR), work('b', NOW - 2 * HOUR)]],
  ['work that ends a millisecond from now', false, [work('a', NOW - 3 * HOUR), work('b', NOW - 2 * HOUR + 1)]],
  ['work that ended 365 days ago', false, [work('a', EDGE - 2 * HOUR), work('b', EDGE - HOUR)]],
  ['work that ended a millisecond later than that', true, [work('a', EDGE - 2 * HOUR + 1), work('b', EDGE - HOUR)]],
  ['work on a part of the line', true, [work('a', START, { circuitIds: [], partIds: ['duct'] }), work('b', START)]],
  ['work on another line that shares a part', false, [work('p', START), work('b', START)]],
  ['an incident at the start of work', true, [onA], [incident(['b'], START)]],
  ['an incident a millisecond before work', false, [onA], [incident(['b'], START - 1)]],
  ['an incident a millisecond before the end', true, [onA], [incident(['b'], END - 1)]],
  ['an incident at the end of work', false, [onA], [incident(['b'], END)]],
  ['an incident linked to the line', true, [onA], [incident([], START, linked('b'))]],
  ['an incident that names no line', false, [onA], [incident([], START)]],
  ['one incident that names both lines', true, [], [incident(['a', 'b'], START)]],
  ['one incident linked to both lines', true, [], [incident([], START, linked('a', 'b'))]],
  ['one incident that names one line and is linked to the other', true, [], [incident(['a'], START, linked('b'))]],
  ...[['a', 'b'], ['b', 'a']].flatMap((order) => [
    [`two incidents at once, ${order}`, true, [], tickets(START, 0, order)],
    [`two incidents exactly an hour apart, ${order}`, true, [], tickets(START, HOUR, order)],
    [`two incidents a millisecond further apart, ${order}`, false, [], tickets(START, HOUR + 1, order)],
  ]),
  ['two incidents linked to one line each', true, [], [incident([], START, linked('a')), incident([], START + HOUR, linked('b'))]],
  ['two incidents on the same line', false, [], [incident(['a'], START), incident(['a'], START + MINUTE)]],
  ['an incident minutes before work', false, [onA], [incident(['b'], START - 5 * MINUTE)]],
  ['an incident minutes after work', false, [onA], [incident(['b'], END + 5 * MINUTE)]],
  ['windows minutes apart', false, [onA, work('b', END + 5 * MINUTE)]],
  ['two incidents, the last one now', true, [], tickets(NOW - HOUR, HOUR)],
  ['two incidents, the last one in the future', false, [], tickets(NOW - HOUR + 1, HOUR)],
  ['two incidents, the first one 365 days ago', false, [], tickets(EDGE, MINUTE)],
  ['two incidents, both a little later than that', true, [], tickets(EDGE + 1, MINUTE)],
  ['an incident of now', true, [], [incident(['a', 'b'], NOW)]],
  ['an incident from the future', false, [], [incident(['a', 'b'], NOW + 1)]],
  ['an incident of 365 days ago', false, [], [incident(['a', 'b'], EDGE)]],
  ['an incident a millisecond later than that', true, [], [incident(['a', 'b'], EDGE + 1)]],
]) {
  test(`${counts ? 'counts' : 'does not count'}: ${name}`, () => {
    const found = times([...both(ago(30), ago(20)), ...windows], incidents);
    assert.deepEqual(found.map((list) => list.length), counts ? [3] : []);
  });
}

// --- Separate events ---

test('times less than 24 hours after the previous one are the same event', () => {
  const first = [ago(30), ago(20)];
  for (const [offsets, separate] of [
    [[0, DAY - 1], [0]],
    [[0, DAY], [0, DAY]],
    [[0, 23 * HOUR, 46 * HOUR, 69 * HOUR], [0]],
    [[0, 23 * HOUR, 47 * HOUR], [0, 47 * HOUR]],
  ]) {
    const at = (list) => list.map((offset) => START + offset);
    assert.deepEqual(times(both(...at(offsets), ...first)), [[...first, ...at(separate)]], `${offsets}`);
  }
});

test('a time together is the earlier start of the two', () => {
  for (const [early, late] of [['a', 'b'], ['b', 'a']]) {
    const windows = [30, 20, 10].flatMap((days) => [work(early, ago(days) - HOUR), work(late, ago(days))]);
    assert.deepEqual(times(windows), [[ago(30) - HOUR, ago(20) - HOUR, ago(10) - HOUR]]);
  }
});

test('one long window counts once, however many incidents fall in it', () => {
  const long = work('a', ago(90), { end: ago(50) });
  const incidents = [85, 75, 65, 55].map((days) => incident(['b'], ago(days)));
  assert.deepEqual(times([long], incidents), []);
  assert.deepEqual(times([long, ...both(ago(30), ago(20))], incidents), [[ago(90), ago(30), ago(20)]]);
});

test('three nights with a ticket per line give one suggestion with every ticket', () => {
  const incidents = [10, 20, 30].flatMap((days) => tickets(ago(days), 5 * MINUTE, days === 20 ? ['b', 'a'] : ['a', 'b']));
  const [found, ...others] = suggest([], incidents);
  assert.deepEqual(others, []);
  assert.deepEqual(found, {
    siteId: 'leeds', circuitIds: ['a', 'b'], times: [ago(30), ago(20), ago(10)], issueKeys: incidents.map(({ issueKey }) => issueKey).sort(),
  });
  // A later ticket of the same night, but not within an hour of the other line, is not proof.
  assert.deepEqual(suggest([], [...incidents, incident(['a'], ago(10) + 3 * HOUR)])[0], found);
});

test('many tickets in one night are one event', () => {
  const night = (days) => Array.from({ length: 5 }, (_, i) => tickets(ago(days) + i * 10 * MINUTE)).flat();
  assert.deepEqual(times([], night(30)), []);
  assert.deepEqual(times([], [30, 20].flatMap(night)), []);
  assert.deepEqual(times([], [30, 20, 10].flatMap(night)), [[ago(30), ago(20), ago(10)]]);
});

test('incidents and windows add up to three nights', () => {
  const windows = [work('a', ago(20)), work('b', ago(20) + HOUR), work('b', ago(10))];
  assert.deepEqual(times(windows, [...tickets(ago(30)), incident(['a'], ago(10) + HOUR)]), [[ago(30), ago(20), ago(10)]]);
});

test('lone incidents count against the line with fewer events only', () => {
  const lone = (id, from, extra) => Array.from({ length: extra }, (_, i) => incident([id], ago(from + 2 * i)));
  const nights = [30, 20, 10].flatMap((days) => tickets(ago(days)));
  for (const [extraA, extraB, suggested] of [[40, 0, true], [40, 3, true], [40, 4, false], [4, 40, false]]) {
    const incidents = [...nights, ...lone('a', 100, extraA), ...lone('b', 200, extraB)];
    assert.equal(suggest([], incidents).length, suggested ? 1 : 0, `${extraA} and ${extraB} alone`);
  }
});

test('together at least half of the times of the line with fewer events', () => {
  const alone = (id, from, extra) => Array.from({ length: extra }, (_, i) => work(id, ago(from + 5 * i)));
  for (const [extraA, extraB, suggested] of [
    [3, 3, true], [4, 4, false], [4, 3, true], [3, 4, true], [0, 12, true], [12, 0, true], [12, 4, false],
  ]) {
    const windows = [...both(ago(30), ago(20), ago(10)), ...alone('a', 100, extraA), ...alone('b', 200, extraB)];
    assert.equal(suggest(windows).length, suggested ? 1 : 0, `${extraA} and ${extraB} alone`);
  }
  // The fourth one alone is within a day of another, so it is the same event.
  const close = ['a', 'b'].flatMap((id, i) => [...alone(id, 100 + 100 * i, 3), work(id, ago(100 + 100 * i) + 23 * HOUR)]);
  assert.equal(suggest([...both(ago(30), ago(20), ago(10)), ...close]).length, 1);
});

// --- Which pairs ---

for (const [name, change, dismissed, suggested] of [
  ['lines at two sites', { siteId: 'pune' }, [], false],
  ['the same carrier in other capitals and spaces', { carrier: ' NORTHWIND  fi ber' }, [], false],
  ['lines with a part in common', { dependsOn: ['mast', 'duct'] }, [], false],
  ['lines without parts', { dependsOn: [] }, [], true],
  ['a dismissed pair', {}, [['a', 'b']], false],
  ['a pair dismissed in the other order', {}, [['b', 'a']], false],
  ['a pair when only others are dismissed', {}, [['a', 'c'], ['p', 'b']], true],
]) {
  test(`${suggested ? 'suggests' : 'never suggests'} ${name}`, () => {
    const options = { circuits: [A, { ...B, ...change }, C, PUNE], dismissed };
    const nights = [ago(30), ago(20), ago(10)];
    assert.deepEqual(pairs(both(...nights), [], options), suggested ? ['ab'] : []);
    assert.deepEqual(pairs([], nights.flatMap((start) => tickets(start)), options), suggested ? ['ab'] : []);
  });
}

test('three lines give up to three pairs, most times first', () => {
  const windows = [...[30, 20, 10].map((days) => work('a', ago(days))), ...[40, 30, 20, 10].flatMap((days) => [work('b', ago(days)), work('c', ago(days))])];
  const options = { circuits: [A, B, C, PUNE] };
  const found = suggest(windows, [], options);
  assert.deepEqual(found.map((pair) => pair.times.length), [4, 3, 3]);
  assert.deepEqual(found.map((pair) => pair.circuitIds.join('')).sort(), ['ab', 'ac', 'bc']);
  assert.equal(found[0].circuitIds.join(''), 'bc');
  assert.deepEqual(pairs(windows, [], { ...options, dismissed: [['c', 'b']] }).sort(), ['ab', 'ac']);
});

test('names each ticket of the times together once, and no other ticket', () => {
  const night = (days, keyA, keyB) => [work('a', ago(days), { issueKey: keyA }), work('b', ago(days), { issueKey: keyB })];
  const windows = [...night(30, 'NET-1', 'NET-2'), ...night(20, 'NET-1', null), ...night(10, 'NET-3', null), work('a', ago(60), { issueKey: 'NET-8' })];
  const incidents = [incident(['b'], ago(10), { issueKey: 'NET-4' }), incident(['a'], ago(70), { issueKey: 'NET-9' })];
  assert.deepEqual(suggest(windows, incidents).map((found) => found.issueKeys), [['NET-1', 'NET-2', 'NET-3', 'NET-4']]);
});

// --- Confirming ---

test('the new part is named after both lines and fits its column', () => {
  const { name, ...rest } = newSharedPart(['b', 'a'], freeze([A, B, C]));
  assert.deepEqual(rest, { ref: null, kind: 'other' });
  for (const ref of [A.ref, B.ref]) assert.ok(name.includes(ref), name);
  assert.ok(!name.includes(C.ref), name);
  const long = newSharedPart(['a', 'b'], [{ ...A, ref: 'X'.repeat(100) }, { ...B, ref: 'Y'.repeat(100) }]).name;
  assert.ok(long.trim() && long.length <= 100, long);
});

test('a confirmed part is added to both lines only, and ends the suggestion', () => {
  const windows = both(ago(30), ago(20), ago(10));
  const before = portfolio(windows, [A, B, C, PUNE]);
  const part = { id: 'new', ...newSharedPart(['a', 'b'], before.circuits) };
  const after = withSharedPart(before, freeze(['a', 'b']), freeze(part));
  assert.deepEqual(after, {
    ...before,
    parts: [...before.parts, part],
    circuits: [{ ...A, dependsOn: ['duct', 'new'] }, { ...B, dependsOn: ['mast', 'new'] }, C, PUNE],
  });
  assert.equal(suggestSharedParts(before, [], [], NOW).length, 1);
  assert.deepEqual(suggestSharedParts(after, [], [], NOW), []);
});

// --- The team's own changes ---

const NIGHTS = [ago(30), ago(20), ago(10)];
const onBoth = (changes) => NIGHTS.flatMap((start) => [work('a', start), work('b', start, changes)]);

test('own changes are no proof, the same carrier work is', () => {
  assert.deepEqual(pairs(onBoth()), ['ab']);
  assert.deepEqual(pairs(onBoth({ isChange: true })), []);
});

test('an incident during an own change is no proof either', () => {
  const incidents = NIGHTS.map((start) => incident(['b'], start + HOUR));
  const during = (changes) => NIGHTS.map((start) => work('a', start, changes));
  assert.deepEqual(pairs(during(), incidents), ['ab']);
  assert.deepEqual(pairs(during({ isChange: true }), incidents), []);
});

test('own changes on one line do not count against the pair', () => {
  const alone = (changes) => ['a', 'b'].flatMap((id, i) => [0, 1, 2, 3].map((n) => work(id, ago(100 + 100 * i + 5 * n), changes)));
  assert.deepEqual(pairs([...onBoth(), ...alone()]), []);
  assert.deepEqual(pairs([...onBoth(), ...alone({ isChange: true })]), ['ab']);
});
