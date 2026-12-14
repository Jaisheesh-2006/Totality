import test from 'node:test';
import assert from 'node:assert/strict';
import { checkReading } from '../src/core/ai-notice.js';
import { SAMPLE_EMAIL, SAMPLE_EXPECTED } from '../src/checks/sample-email.js';

const good = {
  provider: 'Bluepeak Telecom',
  maintenance_id: 'CHG-55120',
  circuit_refs: ['BP-PUN-7741'],
  start_local: '2026-12-15T23:30',
  start_quote: '11:30 PM on Tuesday 15 December 2026',
  end_local: '2026-12-16T03:30',
  end_quote: '3:30 AM the following morning',
  time_zone: 'Asia/Kolkata',
  time_zone_quote: 'India time (Asia/Kolkata)',
  impact: 'OUTAGE',
  impact_quote: 'completely unavailable',
};

test('a faithful reading has no problems and the right UTC times', () => {
  const notice = checkReading(SAMPLE_EMAIL, good);
  assert.deepEqual(notice.problems, []);
  assert.equal(notice.start, SAMPLE_EXPECTED.start);
  assert.equal(notice.end, SAMPLE_EXPECTED.end);
  assert.deepEqual(notice.circuitRefs, SAMPLE_EXPECTED.circuitRefs);
});

test('quotes may be wrapped differently but not invented', () => {
  const wrapped = { ...good, start_quote: '11:30 PM on\n  Tuesday 15 December 2026' };
  assert.deepEqual(checkReading(SAMPLE_EMAIL, wrapped).problems, []);
  const invented = { ...good, start_quote: '10 PM on Friday' };
  assert.match(checkReading(SAMPLE_EMAIL, invented).problems.join(), /Start time could not be found/);
});

test('an invented circuit is caught', () => {
  const notice = checkReading(SAMPLE_EMAIL, { ...good, circuit_refs: ['BP-XXX-1'] });
  assert.match(notice.problems.join(), /Circuit BP-XXX-1 could not be found/);
});

test('a missing time zone is never guessed', () => {
  const notice = checkReading(SAMPLE_EMAIL, { ...good, time_zone: '' });
  assert.equal(notice.start, null);
  assert.match(notice.problems.join(), /No time zone/);
});

test('bad zones, impossible times and reversed windows are problems', () => {
  assert.match(checkReading(SAMPLE_EMAIL, { ...good, time_zone: 'Mars/Base' }).problems.join(), /unknown time zone/);
  assert.match(checkReading(SAMPLE_EMAIL, { ...good, start_local: '2026-02-31T10:00' }).problems.join(), /Start/);
  assert.match(checkReading(SAMPLE_EMAIL, { ...good, end_local: '2026-12-15T22:00' }).problems.join(), /not after start/);
});

test('unclear impact is treated as an outage; an empty answer does not crash', () => {
  assert.equal(checkReading(SAMPLE_EMAIL, { ...good, impact: 'UNKNOWN' }).impact, 'OUTAGE');
  assert.ok(checkReading(SAMPLE_EMAIL, undefined).problems.length > 3);
});
