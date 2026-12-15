import test from 'node:test';
import assert from 'node:assert/strict';
import { demoPortfolio } from '../src/demo/portfolio.js';
import { findBlackouts, findRisks } from '../src/core/redundancy.js';
import { findSafeWindows } from '../src/core/safe-window.js';
import { summarise } from '../src/core/summary.js';

const HOUR = 60 * 60 * 1000;
const now = Date.UTC(2026, 11, 14, 9);
const { circuits, windows, sites, freezes } = demoPortfolio(now);

test('demo story: Pune goes dark, Leeds might, Austin stays online', () => {
  const blackouts = findBlackouts(circuits, windows);
  assert.deepEqual(blackouts.map((b) => [b.siteId, b.severity]), [['pune', 'dark'], ['leeds', 'possible']]);
  assert.equal(blackouts[0].end - blackouts[0].start, 2 * HOUR);
  assert.ok(blackouts[1].causes.some((cause) => cause.sharedPartId === 'leeds-duct'));
});

test('demo story: the Bluepeak work can move somewhere safe', () => {
  const pune = sites.find((site) => site.id === 'pune');
  const options = findSafeWindows({
    circuits, windows, freezes, windowId: 'w2', earliest: now, latest: now + 14 * 24 * HOUR,
    allowedHours: [{ timeZone: pune.timeZone, from: pune.allowedFrom, to: pune.allowedTo }],
  });
  assert.equal(options.length, 3);
  for (const slot of options) {
    const moved = windows.map((w) => (w.id === 'w2' ? { ...w, ...slot } : w));
    assert.ok(!findBlackouts(circuits, moved).some((b) => b.siteId === 'pune'));
  }
});

test('demo story: the two-week summary', () => {
  // Last path: Pune for 1 + 2 hours around its blackout, and Austin for 2.
  const { risks } = findRisks(circuits, windows);
  assert.deepEqual(summarise(risks, now, now + 14 * 24 * HOUR), { darkWindows: 1, possibleWindows: 1, lastPathHours: 5 });
});
