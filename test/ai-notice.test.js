import test from 'node:test';
import assert from 'node:assert/strict';
import { checkReading } from '../src/core/ai-notice.js';
import { SAMPLE_EMAIL, SAMPLE_EXPECTED } from './fixtures/sample-email.js';

const good = {
  provider: 'Bluepeak Telecom',
  maintenance_id: 'CHG-55120',
  circuit_refs: 'BP-PUN-7741',
  start: '2026-12-15T23:30 | 11:30 PM on Tuesday 15 December 2026',
  end: '2026-12-16T03:30 | 3:30 AM the following morning',
  time_zone: 'Asia/Kolkata | India time (Asia/Kolkata)',
  impact: 'OUTAGE | completely unavailable',
};

test('a faithful reading has no problems and the right UTC times', () => {
  const notice = checkReading(SAMPLE_EMAIL, good);
  assert.deepEqual(notice.problems, []);
  assert.equal(notice.start, SAMPLE_EXPECTED.start);
  assert.equal(notice.end, SAMPLE_EXPECTED.end);
  assert.deepEqual(notice.circuitRefs, SAMPLE_EXPECTED.circuitRefs);
});

test('quotes may be wrapped differently but not invented', () => {
  const wrapped = { ...good, start: '2026-12-15T23:30 | 11:30 PM on\n  Tuesday 15 December 2026' };
  assert.deepEqual(checkReading(SAMPLE_EMAIL, wrapped).problems, []);
  const invented = { ...good, start: '2026-12-15T23:30 | 10 PM on Friday' };
  assert.match(checkReading(SAMPLE_EMAIL, invented).problems.join(), /Start time could not be found/);
});

test('a fact without its quote is a problem', () => {
  assert.match(checkReading(SAMPLE_EMAIL, { ...good, end: '2026-12-16T03:30' }).problems.join(), /End time could not be found/);
});

test('an invented circuit is caught', () => {
  const notice = checkReading(SAMPLE_EMAIL, { ...good, circuit_refs: 'BP-XXX-1' });
  assert.match(notice.problems.join(), /Circuit BP-XXX-1 could not be found/);
});

test('several circuits arrive as one comma-separated text', () => {
  const email = SAMPLE_EMAIL.replace('BP-PUN-7741', 'BP-PUN-7741 and BP-PUN-7742');
  const notice = checkReading(email, { ...good, circuit_refs: 'BP-PUN-7741, BP-PUN-7742' });
  assert.deepEqual(notice.circuitRefs, ['BP-PUN-7741', 'BP-PUN-7742']);
  assert.deepEqual(notice.problems, []);
});

test('a missing time zone is never guessed', () => {
  const notice = checkReading(SAMPLE_EMAIL, { ...good, time_zone: '' });
  assert.equal(notice.start, null);
  assert.match(notice.problems.join(), /No time zone/);
});

test('bad zones, impossible times and reversed windows are problems', () => {
  assert.match(checkReading(SAMPLE_EMAIL, { ...good, time_zone: 'Mars/Base | India time' }).problems.join(), /unknown time zone/);
  assert.match(checkReading(SAMPLE_EMAIL, { ...good, start: '2026-02-31T10:00 | 11:30 PM' }).problems.join(), /Start/);
  assert.match(checkReading(SAMPLE_EMAIL, { ...good, end: '2026-12-15T22:00 | 3:30 AM' }).problems.join(), /not after start/);
});

test('unclear impact is treated as an outage; an empty answer does not crash', () => {
  assert.equal(checkReading(SAMPLE_EMAIL, { ...good, impact: 'UNKNOWN | unavailable' }).impact, 'OUTAGE');
  assert.ok(checkReading(SAMPLE_EMAIL, undefined).problems.length > 3);
});

// --- status, sequence and quotes ---

test('no status in the reading means confirmed', () => {
  for (const status of [undefined, '', '   ', 'CONFIRMED']) {
    const notice = checkReading(SAMPLE_EMAIL, { ...good, status });
    assert.equal(notice.status, 'CONFIRMED');
    assert.equal(notice.sequence, null);
    assert.deepEqual(notice.problems, []);
  }
});

test('a status is accepted when the email really says it', () => {
  const email = `${SAMPLE_EMAIL}\nThis is a provisional date. Our crew has started.`;
  for (const [status, quote] of [['TENTATIVE', 'provisional date'], ['IN-PROCESS', 'crew has started']]) {
    const reading = { ...good, status: `${status} | ${quote}` };
    const notice = checkReading(email, reading);
    assert.equal(notice.status, status);
    assert.equal(notice.quotes.status, quote);
    assert.deepEqual(notice.problems, []);
    // It is still an ordinary notice, so its facts are still required.
    assert.match(checkReading(email, { ...reading, time_zone: '' }).problems.join(), /No time zone/);
  }
});

test('an unproven or unknown status is a problem and stays tentative', () => {
  for (const status of ['CANCELLED', 'CANCELLED | has been cancelled', 'COMPLETED | all done', 'IN-PROCESS', 'TENTATIVE', 'POSTPONED | begin at 11:30 PM']) {
    const notice = checkReading(SAMPLE_EMAIL, { ...good, status });
    assert.equal(notice.status, 'TENTATIVE', status);
    assert.match(notice.problems.join(), /Status/, status);
  }
  // Not proven to be a cancellation, so missing facts are not excused.
  const bare = checkReading(SAMPLE_EMAIL, { ...good, time_zone: '', status: 'CANCELLED | has been cancelled' });
  assert.match(bare.problems.join(), /No time zone/);
});

const CLOSING_EMAIL = 'Maintenance CHG-55120 by Bluepeak Telecom has been cancelled. The earlier work on BP-PUN-7741 is complete.';
const bareClosing = { provider: 'Bluepeak Telecom', maintenance_id: 'CHG-55120', status: 'CANCELLED | has been cancelled' };

test('a closing email needs only the carrier and the reference', () => {
  const blank = { circuit_refs: '', start: '', end: '', time_zone: '', impact: '' };
  for (const [status, quote] of [['CANCELLED', 'has been cancelled'], ['COMPLETED', 'is complete']]) {
    const reading = { ...bareClosing, status: `${status} | ${quote}` };
    for (const given of [reading, { ...reading, ...blank }]) { // facts absent, or present but empty
      const notice = checkReading(CLOSING_EMAIL, given);
      assert.deepEqual(notice.problems, []);
      assert.equal(notice.status, status);
      assert.deepEqual([notice.start, notice.end, notice.impact], [null, null, null]);
      assert.deepEqual(notice.circuitRefs, []);
      assert.deepEqual(notice.quotes, { status: quote });
    }
  }
});

test('a closing email must still name the right maintenance', () => {
  for (const wrong of [{ provider: 'Harbor Networks' }, { provider: '' }, { maintenance_id: 'CHG-99999' }, { maintenance_id: '' }]) {
    assert.notDeepEqual(checkReading(CLOSING_EMAIL, { ...bareClosing, ...wrong }).problems, [], JSON.stringify(wrong));
  }
});

test('circuits given in a closing email must really be there', () => {
  const read = (circuit_refs) => checkReading(CLOSING_EMAIL, { ...bareClosing, circuit_refs });
  assert.deepEqual(read('BP-PUN-7741').circuitRefs, ['BP-PUN-7741']);
  assert.deepEqual(read('BP-PUN-7741').problems, []);
  assert.match(read('BP-PUN-7741, BP-XXX-1').problems.join(), /BP-XXX-1/);
});

// The full sample notice, but cancelled.
const readCancelled = (extra) => checkReading(
  `${SAMPLE_EMAIL}\nThis work has been cancelled.`,
  { ...good, status: 'CANCELLED | has been cancelled', ...extra },
);

test('a closing email returns its times as a pair or not at all', () => {
  const full = readCancelled({});
  assert.deepEqual([full.start, full.end, full.impact], [SAMPLE_EXPECTED.start, SAMPLE_EXPECTED.end, 'OUTAGE']);

  for (const unusable of [
    { end: '' }, // missing
    { time_zone: '' },
    { time_zone: 'Asia/Kolkata | Pune local time' }, // invented quotes
    { start: '2026-12-15T23:30 | 10 PM on Friday' },
    { start: '2026-02-31T10:00 | 11:30 PM' }, // impossible date
    { end: '2026-12-15T22:00 | 3:30 AM' }, // ends before it starts
  ]) {
    const notice = readCancelled(unusable);
    assert.deepEqual([notice.start, notice.end], [null, null], JSON.stringify(unusable));
    assert.deepEqual(notice.problems, [], JSON.stringify(unusable));
  }
});

test('a closing email never guesses an impact', () => {
  for (const impact of ['', 'UNKNOWN | unavailable', 'OUTAGE | total blackout', 'OUTAGE']) {
    const notice = readCancelled({ impact });
    assert.equal(notice.impact, null, impact);
    assert.deepEqual(notice.problems, [], impact);
  }
});

test('quotes hold only words that are really in the email', () => {
  assert.deepEqual(checkReading(SAMPLE_EMAIL, good).quotes, {
    start: '11:30 PM on Tuesday 15 December 2026',
    end: '3:30 AM the following morning',
    timeZone: 'India time (Asia/Kolkata)',
    impact: 'completely unavailable',
  });
  const partly = { ...good, start: '2026-12-15T23:30 | 10 PM on Friday', end: '2026-12-16T03:30', status: 'CANCELLED | is off' };
  assert.deepEqual(Object.keys(checkReading(SAMPLE_EMAIL, partly).quotes).sort(), ['impact', 'timeZone']);
  assert.deepEqual(checkReading(SAMPLE_EMAIL, undefined).quotes, {});
});

test('a quote keeps its own line breaks and loses only its outer spaces', () => {
  const wrapped = { ...good, start: '2026-12-15T23:30 |   11:30 PM on\n  Tuesday 15 December 2026  ' };
  assert.equal(checkReading(SAMPLE_EMAIL, wrapped).quotes.start, '11:30 PM on\n  Tuesday 15 December 2026');
});

// --- The words quoted for the time zone must say which zone is meant ---

// The sample email with other words about the time zone, read faithfully.
const readZone = (zone, words, closing) => checkReading(
  `${SAMPLE_EMAIL.replace('All times are India time (Asia/Kolkata).', `Please note: ${words}.`)}\n${closing ? `This work ${closing.quote}.` : ''}`,
  { ...good, time_zone: `${zone} | ${words}`, status: closing ? `${closing.status} | ${closing.quote}` : '' },
);
const UNCLEAR_ZONES = [
  ['Asia/Kolkata', 'IST'],
  ['Europe/Dublin', 'IST'],
  ['America/Chicago', 'CST'],
  ['Asia/Shanghai', 'CST'],
  ['Europe/London', 'BST'],
  ['America/New_York', 'EST'],
  ['America/Los_Angeles', 'PST'],
  ['Asia/Kolkata', '21-Jan-2027 23:30 IST'],
  ['Asia/Kolkata', 'All times are IST'],
  ['Asia/Kolkata', 'Local time'],
  ['Asia/Kolkata', 'all times are local'],
  ['Asia/Kolkata', 'ist'],
  ['Asia/Kolkata', '11:30 pm ist'],
  ['America/Chicago', 'CDT'],
  ['America/New_York', 'EDT'],
  ['America/Los_Angeles', 'PDT'],
  ['Europe/Paris', 'CET'],
  ['Australia/Sydney', 'AEST'],
];

test('a time zone guessed from a short name is a problem, not a time', () => {
  for (const [zone, words] of UNCLEAR_ZONES) {
    const notice = readZone(zone, words);
    const label = `${zone} | ${words}`;
    assert.deepEqual([notice.start, notice.end], [null, null], label);
    assert.ok(notice.problems.some((problem) => /time zone/i.test(problem) && problem.includes(words)), `${label}: ${notice.problems}`);
  }
});

test('in a closing email an unclear time zone only costs the times', () => {
  for (const closing of [{ status: 'CANCELLED', quote: 'has been cancelled' }, { status: 'COMPLETED', quote: 'is complete' }]) {
    for (const [zone, words] of UNCLEAR_ZONES) {
      const notice = readZone(zone, words, closing);
      assert.deepEqual([notice.status, notice.start, notice.end, notice.problems], [closing.status, null, null, []], `${zone} | ${words}`);
    }
  }
});

test('a time zone the email makes clear is accepted', () => {
  const INDIA = Date.UTC(2026, 11, 15, 18);
  const UK = Date.UTC(2026, 11, 15, 23, 30);
  const CENTRAL = Date.UTC(2026, 11, 16, 5, 30);
  for (const [zone, words, start] of [
    ['Asia/Kolkata', 'India time', INDIA],
    ['Asia/Kolkata', 'India time (Asia/Kolkata)', INDIA],
    ['Asia/Kolkata', 'Indian Standard Time (IST)', INDIA],
    ['Europe/London', 'UK local time (Europe/London)', UK],
    ['Europe/London', 'UK time', UK],
    ['America/Chicago', 'US Central Time (America/Chicago)', CENTRAL],
    ['America/Chicago', 'Central Time', CENTRAL],
    ['UTC', 'UTC', UK],
    ['UTC', 'GMT', UK],
    ['UTC', '04:30 UTC', UK],
    ['Europe/London', 'uk time', UK],
    ['UTC', 'utc', UK],
    ['Asia/Kolkata', 'INDIA TIME', INDIA],
  ]) {
    const notice = readZone(zone, words);
    assert.deepEqual([notice.problems, notice.start, notice.end], [[], start, start + 4 * 60 * 60 * 1000], `${zone} | ${words}`);
  }
});
