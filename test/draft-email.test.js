import { test } from 'node:test';
import assert from 'node:assert/strict';
import { draftReschedule } from '../src/core/draft-email.js';
import { periodLabel } from '../src/core/time.js';
import { demoPortfolio } from '../src/demo/portfolio.js';

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const now = Date.UTC(2026, 11, 14, 9);
const free = Date.UTC(2026, 11, 22, 17); // 22:30 in Pune, nothing else planned

// The demo portfolio, with some fields of w2 (Bluepeak CHG-55120 on BP-PUN-7741) changed.
function demo(fields = {}) {
  const portfolio = demoPortfolio(now);
  Object.assign(portfolio.windows.find((w) => w.id === 'w2'), fields);
  return portfolio;
}
const w2 = demo().windows.find((w) => w.id === 'w2');

function accepted(portfolio) {
  const result = draftReschedule(portfolio, 'w2', free, now);
  assert.equal(result.ok, true, result.message);
  return result.text;
}
function refused(portfolio, { id = 'w2', start } = { start: free }) {
  const result = draftReschedule(portfolio, id, start, now);
  assert.equal(result.ok, false);
  assert.ok(typeof result.message === 'string' && result.message.trim());
}
function assertPeriods(text, timeZones) {
  for (const timeZone of timeZones) {
    const before = text.indexOf(periodLabel(w2, timeZone));
    const after = text.indexOf(periodLabel({ start: free, end: free + w2.end - w2.start }, timeZone));
    assert.ok(before >= 0 && after > before, `old, then new period in ${timeZone}:\n${text}`);
  }
}

test('the email has the work, its circuit and both periods', () => {
  const text = accepted(demo());
  for (const expected of ['Bluepeak Telecom', 'CHG-55120', 'BP-PUN-7741']) assert.ok(text.includes(expected), expected);
  assertPeriods(text, ['UTC', 'Asia/Kolkata']);
});

test('the email tells the carrier nothing about the rest of the network', () => {
  const { sites, circuits } = demo();
  const text = accepted(demo());
  const secrets = [
    ...sites.map((site) => site.name), 'Northwind Fiber', 'Harbor Networks',
    ...circuits.map((circuit) => circuit.ref).filter((ref) => ref !== 'BP-PUN-7741'),
  ];
  for (const secret of secrets) assert.ok(!text.includes(secret), secret);
});

test('work at two sites shows both time zones and every named circuit', () => {
  const text = accepted(demo({ circuitIds: ['pun-2', 'aus-2'] }));
  for (const ref of ['BP-PUN-7741', 'BP-AUS-118']) assert.ok(text.includes(ref), ref);
  assertPeriods(text, ['UTC', 'Asia/Kolkata', 'America/Chicago']);
});

test('a named part is written with its ref, not the circuits that use it', () => {
  const portfolio = demo({ circuitIds: [], partIds: ['leeds-duct'] });
  portfolio.circuits.push({ id: 'lee-3', siteId: 'leeds', carrier: 'Bluepeak Telecom', ref: 'BP-LEE-9', dependsOn: [] });
  const text = accepted(portfolio);
  assert.ok(text.includes('CSD-09'));
  for (const ref of ['NW-LEE-014', 'HN-LEE-220', 'BP-LEE-9']) assert.ok(!text.includes(ref), ref);
  assertPeriods(text, ['UTC']);
});

test('refuses work that is unknown, unclear, over or already started', () => {
  refused(demo(), { id: 'nope', start: free });
  for (const fields of [
    { needsReview: true }, { needsReview: true, start: null, end: null }, { status: 'CANCELLED' }, { status: 'COMPLETED' },
    { start: now - HOUR, end: now + HOUR }, { start: now, end: now + HOUR },
  ]) refused(demo(fields));
});

test('refuses a new time that is no time, in the past or the current one', () => {
  for (const start of [undefined, null, NaN, Infinity, String(free), now - 1, w2.start]) refused(demo(), { start });
});

test('refuses a new time that still leaves the site dark or possibly dark', () => {
  const [w1] = demo().windows;
  const withW1 = (fields) => ({ ...demo(), windows: [w2, { ...w1, start: free + HOUR, end: free + 2 * HOUR, ...fields }] });
  refused(withW1());
  refused(withW1({ impact: 'DEGRADED' }));
  accepted(withW1({ status: 'CANCELLED' }));
  accepted(withW1({ start: free - HOUR, end: free })); // only touches
  accepted(withW1({ circuitIds: ['aus-1', 'aus-2', 'aus-3'] })); // another site goes dark, not because of w2
});

test('refuses a new time in a freeze of this site or of every site', () => {
  const withFreeze = (siteId, start = free + HOUR) => ({ ...demo(), freezes: [{ id: 'f', siteId, start, end: start + DAY, reason: 'Sales' }] });
  for (const siteId of ['pune', null, undefined]) refused(withFreeze(siteId));
  accepted(withFreeze('leeds'));
  accepted(withFreeze('pune', free + 4 * HOUR)); // only touches
});
