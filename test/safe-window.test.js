import { test } from 'node:test';
import assert from 'node:assert/strict';
import { suggestTimes, whyNotMovable } from '../src/core/safe-window.js';
import { findRisks } from '../src/core/redundancy.js';
import { demoPortfolio } from '../src/demo/portfolio.js';

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const now = Date.UTC(2026, 11, 14, 9);
const earliest = now + 7 * DAY;
const latest = now + 28 * DAY;

const site = (id, timeZone = 'UTC', allowedFrom = 0, allowedTo = 0) => ({ id, name: id, timeZone, allowedFrom, allowedTo });
const circuit = (id, siteId, ...dependsOn) => ({ id, siteId, carrier: 'Any', ref: id, dependsOn });
const work = (id, circuitIds, start, end, fields) => ({
  id, provider: 'Northwind', maintenanceId: id, circuitIds, partIds: [], start, end,
  impact: 'OUTAGE', status: 'CONFIRMED', issueKey: null, needsReview: false, ...fields,
});
const freeze = (siteId, start = now, end = latest) => ({ id: 'f', siteId, start, end, reason: 'Sales' });

// a2 and b1 share part X. The target takes a1 down for two hours, tomorrow.
const target = work('target', ['a1'], now + DAY, now + DAY + 2 * HOUR);
const portfolio = (fields) => ({
  sites: [site('a'), site('b')],
  parts: [{ id: 'X', name: 'X', ref: 'X', kind: 'last-mile' }],
  circuits: [circuit('a1', 'a'), circuit('a2', 'a', 'X'), circuit('b1', 'b', 'X'), circuit('b2', 'b')],
  windows: [target], freezes: [], ...fields,
});
const overlaps = (p, q) => p.start < q.end && q.start < p.end;

function isAllowed(time, { timeZone, allowedFrom: from, allowedTo: to }) {
  const hour = Number(new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', hourCycle: 'h23' }).format(time));
  if (from === to) return true;
  return from < to ? hour >= from && hour < to : hour >= from || hour < to;
}

// Gets the slots and checks every promise that holds for all of them. `siteIds` are the sites the work reaches.
function slotsFor(data, siteIds = ['a'], id = 'target') {
  const { slots } = suggestTimes(data, id, now);
  const original = data.windows.find((w) => w.id === id);
  const distances = slots.map((slot) => Math.abs(slot.start - original.start));
  assert.ok(slots.length <= 3);
  assert.deepEqual(distances, distances.toSorted((p, q) => p - q), 'closest first');
  slots.forEach((slot, i) => {
    assert.equal(slot.end - slot.start, original.end - original.start);
    assert.ok(slot.start >= earliest && slot.end <= latest, 'within 7 to 28 days');
    assert.ok(!slots.some((other, j) => i !== j && overlaps(slot, other)), 'slots overlap each other');
    const moved = data.windows.map((w) => (w.id === id ? { ...w, ...slot } : w));
    const bad = findRisks(data.circuits, moved).risks
      .filter((risk) => siteIds.includes(risk.siteId) && risk.severity !== 'last-path' && overlaps(risk, slot));
    assert.deepEqual(bad, []);
    for (const reached of data.sites.filter((s) => siteIds.includes(s.id))) {
      for (let time = slot.start; time < slot.end; time += HOUR / 4) assert.ok(isAllowed(time, reached), `hours of ${reached.id}`);
      for (const f of data.freezes) if (!f.siteId || f.siteId === reached.id) assert.ok(!overlaps(f, slot), 'in a freeze');
    }
  });
  return slots;
}

test('demo story: the Bluepeak work gets three safe nights', () => {
  assert.equal(slotsFor(demoPortfolio(now), ['pune'], 'w2').length, 3);
});

test('with nothing in the way, the first slot is the earliest one allowed', () => {
  const slots = slotsFor(portfolio());
  assert.equal(slots.length, 3);
  assert.equal(slots[0].start, earliest);
});

test('the closest time can also be before the original one', () => {
  const start = now + 14 * DAY;
  const windows = [work('target', ['a1'], start, start + 2 * HOUR), work('w2', ['a2'], start - HOUR, start + 5 * DAY)];
  const [first] = slotsFor(portfolio({ windows }));
  assert.equal(first.end, start - HOUR);
});

test('work on a circuit that only shares a part with this site is avoided', () => {
  const other = work('w2', ['b1'], earliest - DAY, earliest + DAY);
  const slots = slotsFor(portfolio({ windows: [target, other] }));
  assert.equal(slots.length, 3);
  assert.ok(slots.every((slot) => !overlaps(slot, other)));
  // Without the shared part that work does not matter.
  const circuits = [circuit('a1', 'a'), circuit('a2', 'a'), circuit('b1', 'b'), circuit('b2', 'b')];
  assert.equal(slotsFor(portfolio({ windows: [target, other], circuits }))[0].start, earliest);
});

test('the work may not endanger another site through a shared part either', () => {
  // Naming a2 might stop b1 too, so it has to stay away from work on b2.
  const windows = [{ ...target, circuitIds: ['a2'] }, work('w2', ['b2'], now, earliest + DAY)];
  assert.equal(slotsFor(portfolio({ windows }), ['a', 'b'])[0].start, earliest + DAY);
});

test('the last two free hours are found, one hour is not enough', () => {
  const busy = (hoursLeft) => portfolio({ windows: [target, work('w2', ['a2'], now, latest - hoursLeft * HOUR)] });
  assert.deepEqual(slotsFor(busy(2)), [{ start: latest - 2 * HOUR, end: latest }]);
  assert.deepEqual(slotsFor(busy(1)), []);
});

test('no slot when the work stops the only circuit', () => {
  assert.deepEqual(slotsFor(portfolio({ circuits: [circuit('a1', 'a')] })), []);
});

test('slots fit the local hours of every site the work reaches', () => {
  // 22:00 to 06:00 in both places leaves 22:00 to 00:30 UTC.
  const sites = [site('a', 'Asia/Kolkata', 22, 6), site('b', 'Europe/London', 22, 6)];
  const hours = (length, circuitIds) => portfolio({ sites, windows: [work('target', circuitIds, now + DAY, now + DAY + length * HOUR)] });
  assert.equal(slotsFor(hours(2, ['a1', 'b2']), ['a', 'b']).length, 3);
  assert.deepEqual(slotsFor(hours(3, ['a1', 'b2']), ['a', 'b']), []);
  // Naming a2 reaches site b too, through part X.
  assert.equal(slotsFor(hours(2, ['a2']), ['a', 'b']).length, 3);
  assert.deepEqual(slotsFor(hours(3, ['a2']), ['a', 'b']), []);
  assert.equal(slotsFor(hours(3, ['a1'])).length, 3);
});

test('daytime hours work too', () => {
  assert.equal(slotsFor(portfolio({ sites: [site('a', 'America/Chicago', 9, 17), site('b')] })).length, 3);
});

test('freezes of the reached sites are avoided, others change nothing', () => {
  const { siteId, ...everywhere } = freeze();
  for (const whole of [freeze('a'), freeze(null), everywhere]) assert.deepEqual(slotsFor(portfolio({ freezes: [whole] })), []);
  assert.deepEqual(slotsFor(portfolio({ freezes: [freeze('b')] })), slotsFor(portfolio()));
  assert.equal(slotsFor(portfolio({ freezes: [freeze('a', now, now + 9 * DAY)] }))[0].start, now + 9 * DAY);
});

test('unclear work gets no slots and an unknown one throws', () => {
  for (const times of [{}, { start: null, end: null }]) {
    const windows = [{ ...target, ...times, needsReview: true }];
    assert.deepEqual(suggestTimes(portfolio({ windows }), 'target', now).slots, []);
  }
  assert.throws(() => suggestTimes(portfolio(), 'nope', now));
});

test('reached sites with unclear work are named, other sites are not', () => {
  const unsure = (circuitIds) => suggestTimes(
    portfolio({ windows: [target, work('r', circuitIds, null, null, { needsReview: true })] }), 'target', now,
  ).unsureSiteIds;
  assert.deepEqual(suggestTimes(portfolio(), 'target', now).unsureSiteIds, []);
  assert.deepEqual(unsure(['a2']), ['a']);
  assert.deepEqual(unsure(['b1']), ['a']); // through part X
  assert.deepEqual(unsure(['b2']), []);
});

// --- The team's own changes ---

const change = (circuitIds, start, end, fields) => work('change:ITO-1', circuitIds, start, end, { provider: 'Change', isChange: true, ...fields });

test('a time that goes dark together with an own change is avoided', () => {
  const own = change(['a2'], earliest - DAY, earliest + DAY);
  const slots = slotsFor(portfolio({ windows: [target, own] }));
  assert.equal(slots.length, 3);
  assert.equal(slots[0].start, own.end);
});

test('an own change is moved in Jira, not with the carrier', () => {
  const answer = 'This is your own change. Move it in Jira.';
  assert.equal(whyNotMovable(change(['a1'], now + DAY, now + DAY + HOUR), now), answer);
  assert.equal(whyNotMovable(change(['a1'], now - HOUR, now + HOUR), now), answer);
  assert.notEqual(whyNotMovable(target, now), answer);
});

test('an own change that is completed, cancelled or unclear is no longer planned', () => {
  for (const fields of [{ status: 'COMPLETED' }, { status: 'CANCELLED' }, { needsReview: true }]) {
    assert.equal(whyNotMovable(change(['a1'], now + DAY, now + DAY + HOUR, fields), now), 'This maintenance is no longer planned.');
  }
});
