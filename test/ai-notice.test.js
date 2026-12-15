import test from 'node:test';
import assert from 'node:assert/strict';
import { checkReading } from '../src/core/ai-notice.js';
import { SAMPLE_EMAIL, SAMPLE_EXPECTED } from '../src/checks/sample-email.js';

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
