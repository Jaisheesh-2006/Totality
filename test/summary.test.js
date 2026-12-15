import { test } from 'node:test';
import assert from 'node:assert/strict';
import { summarise } from '../src/core/summary.js';

const HOUR = 60 * 60 * 1000;
// Times are written as hours; the summary always covers hours 10 to 20.
const risk = (siteId, severity, start, end) => ({
  siteId, severity, start: start * HOUR, end: end * HOUR, causes: [], unconfirmed: false,
});
const summary = (...risks) => summarise(risks, 10 * HOUR, 20 * HOUR);

test('nothing at risk gives zeros', () => {
  assert.deepEqual(summary(), { darkWindows: 0, possibleWindows: 0, lastPathHours: 0 });
});

test('counts windows and adds up last-path hours over all sites', () => {
  assert.deepEqual(summary(
    risk('leeds', 'last-path', 11, 11.5),
    risk('pune', 'last-path', 11, 12),
    risk('pune', 'dark', 12, 13),
    risk('leeds', 'possible', 14, 15),
    risk('pune', 'dark', 16, 17),
  ), { darkWindows: 2, possibleWindows: 1, lastPathHours: 1.5 });
});

test('periods crossing an edge are cut there', () => {
  assert.equal(summary(risk('pune', 'last-path', 8, 11), risk('pune', 'last-path', 18, 25)).lastPathHours, 3);
  assert.equal(summary(risk('pune', 'last-path', 0, 30)).lastPathHours, 10);
  assert.equal(summary(risk('pune', 'dark', 8, 11), risk('pune', 'dark', 19, 25)).darkWindows, 2);
});

test('periods outside, or only touching the edge, do not count', () => {
  for (const severity of ['dark', 'possible', 'last-path']) {
    assert.deepEqual(
      summary(risk('pune', severity, 1, 2), risk('pune', severity, 5, 10), risk('pune', severity, 20, 22)),
      { darkWindows: 0, possibleWindows: 0, lastPathHours: 0 },
    );
  }
});

test('adjacent pieces of one period count once', () => {
  assert.equal(summary(risk('pune', 'dark', 11, 12), risk('pune', 'dark', 12, 13), risk('pune', 'dark', 13, 14)).darkWindows, 1);
  assert.equal(summary(risk('pune', 'possible', 11, 12), risk('pune', 'possible', 12, 13)).possibleWindows, 1);
  // Another site's risk sits between the two pieces in the list: Pune 1, Leeds 1.
  assert.equal(summary(risk('pune', 'dark', 11, 13), risk('leeds', 'dark', 12, 15), risk('pune', 'dark', 13, 14)).darkWindows, 2);
});

test('a gap, another severity or another site starts a new window', () => {
  assert.equal(summary(risk('pune', 'dark', 11, 12), risk('pune', 'dark', 13, 14)).darkWindows, 2);
  assert.equal(summary(risk('pune', 'dark', 11, 12), risk('leeds', 'dark', 12, 13)).darkWindows, 2);
  assert.deepEqual(
    summary(risk('pune', 'dark', 11, 12), risk('pune', 'possible', 12, 13), risk('pune', 'dark', 13, 14)),
    { darkWindows: 2, possibleWindows: 1, lastPathHours: 0 },
  );
});
