import { test } from 'node:test';
import assert from 'node:assert/strict';
import { periodLabel } from '../src/core/time.js';

const period = { start: Date.UTC(2026, 11, 18, 18), end: Date.UTC(2026, 11, 18, 21) };

test('a period within one local day shows the date once', () => {
  assert.equal(periodLabel(period, 'UTC'), 'Fri, 18 Dec 2026, 18:00 to 21:00 (UTC)');
});

test('a period ending on another local day shows both dates', () => {
  const overnight = { start: Date.UTC(2026, 11, 18, 16, 30), end: Date.UTC(2026, 11, 18, 20, 30) };
  assert.equal(periodLabel(overnight, 'Asia/Kolkata'), 'Fri, 18 Dec 2026, 22:00 to Sat, 19 Dec 2026, 02:00 (Asia/Kolkata)');
});

test('midnight is 00:00 of the next day', () => {
  const toMidnight = { start: Date.UTC(2026, 11, 18, 22), end: Date.UTC(2026, 11, 19) };
  assert.equal(periodLabel(toMidnight, 'UTC'), 'Fri, 18 Dec 2026, 22:00 to Sat, 19 Dec 2026, 00:00 (UTC)');
});

test('every call uses its own zone, with summer time', () => {
  assert.equal(periodLabel(period, 'America/Chicago'), 'Fri, 18 Dec 2026, 12:00 to 15:00 (America/Chicago)');
  assert.equal(periodLabel(period, 'UTC'), 'Fri, 18 Dec 2026, 18:00 to 21:00 (UTC)');
  const summer = { start: Date.UTC(2026, 6, 10, 18), end: Date.UTC(2026, 6, 10, 20) };
  assert.equal(periodLabel(summer, 'Europe/London'), 'Fri, 10 Jul 2026, 19:00 to 21:00 (Europe/London)');
});

test('an unknown zone throws', () => {
  assert.throws(() => periodLabel(period, 'Mars/Olympus'), RangeError);
});
