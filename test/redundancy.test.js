import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findBlackouts } from '../src/core/redundancy.js';
import { findSafeWindows } from '../src/core/safe-window.js';

const at = (day, hour, minute = 0) => Date.UTC(2026, 11, day, hour, minute);
const A = { id: 'A', siteId: 'pune', dependsOn: ['mile-1'] };
const B = { id: 'B', siteId: 'pune', dependsOn: ['mile-2'] };
const C = { id: 'C', siteId: 'pune', dependsOn: [] };
const window = (id, circuitId, start, end, extra = {}) => ({
  id, start, end, impact: 'OUTAGE', status: 'CONFIRMED', circuitIds: [circuitId], ...extra,
});
const wa = window('wa', 'A', at(15, 1), at(15, 4));
const wb = window('wb', 'B', at(15, 2), at(15, 5));
const brief = (list) => list.map((b) => [b.severity, b.start, b.end]);

test('finds exactly the hours both legs are down', () => {
  assert.deepEqual(brief(findBlackouts([A, B], [wa, wb])), [['dark', at(15, 2), at(15, 4)]]);
});

test('one leg down, or back-to-back windows, is not a blackout', () => {
  assert.deepEqual(findBlackouts([A, B], [wa]), []);
  assert.deepEqual(findBlackouts([A, B], [wa, { ...wb, start: wa.end, end: at(15, 6) }]), []);
});

test('a third working circuit keeps the site online', () => {
  assert.deepEqual(findBlackouts([A, B, C], [wa, wb]), []);
  const wc = window('wc', 'C', at(15, 3), at(15, 9));
  assert.deepEqual(brief(findBlackouts([A, B, C], [wa, wb, wc])), [['dark', at(15, 3), at(15, 4)]]);
});

test('cancelled, completed and harmless maintenance is ignored', () => {
  for (const extra of [{ status: 'CANCELLED' }, { status: 'COMPLETED' }, { impact: 'NO-IMPACT' }, { impact: 'REDUCED-REDUNDANCY' }]) {
    assert.deepEqual(findBlackouts([A, B], [wa, { ...wb, ...extra }]), []);
  }
});

test('one notice on a secretly shared last mile is a possible blackout', () => {
  const hidden = { ...B, dependsOn: ['mile-1'] };
  const [blackout] = findBlackouts([A, hidden], [wa]);
  assert.deepEqual(brief([blackout]), [['possible', at(15, 1), at(15, 4)]]);
  assert.deepEqual(blackout.causes.find((c) => c.circuitId === 'B'), {
    circuitId: 'B', windowId: 'wa', certain: false, sharedPartId: 'mile-1',
  });
});

test('work on the shared part itself is a certain blackout', () => {
  const hidden = { ...B, dependsOn: ['mile-1'] };
  const work = { ...wa, circuitIds: [], partIds: ['mile-1'] };
  assert.deepEqual(brief(findBlackouts([A, hidden], [work])), [['dark', at(15, 1), at(15, 4)]]);
});

test('a degraded last path is only a possible blackout', () => {
  assert.equal(findBlackouts([A, B], [wa, { ...wb, impact: 'DEGRADED' }])[0].severity, 'possible');
});

test('sites do not affect each other', () => {
  assert.deepEqual(findBlackouts([A, { ...B, siteId: 'delhi' }, { ...C, siteId: 'delhi' }, { id: 'D', siteId: 'pune' }], [wa, wb]), []);
});

test('suggests the closest safe times, and they really are safe', () => {
  const options = findSafeWindows({
    circuits: [A, B], windows: [wa, wb], windowId: 'wb', earliest: at(14, 0), latest: at(20, 0),
  });
  assert.deepEqual(options[0], { start: at(15, 4), end: at(15, 7) });
  assert.equal(options.length, 3);
  for (const slot of options) assert.deepEqual(findBlackouts([A, B], [wa, { ...wb, ...slot }]), []);
});

test('safe times respect freezes and local night hours across midnight', () => {
  const options = findSafeWindows({
    circuits: [A, B], windows: [wa, wb], windowId: 'wb', earliest: at(14, 12), latest: at(18, 0),
    freezes: [{ start: at(15, 0), end: at(16, 0) }],
    allowedHours: [{ timeZone: 'Asia/Kolkata', from: 23, to: 5 }], // 17:30 to 23:30 UTC
  });
  assert.deepEqual(options[0], { start: at(14, 20, 30), end: at(14, 23, 30) });
  for (const slot of options) assert.ok(slot.end <= at(15, 0) || slot.start >= at(16, 0));
});

test('says so when no safe time exists', () => {
  assert.deepEqual(findSafeWindows({
    circuits: [A, B], windows: [{ ...wa, start: at(14, 0), end: at(20, 0) }, wb], windowId: 'wb', earliest: at(14, 0), latest: at(20, 0),
  }), []);
});
