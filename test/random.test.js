// Compares findRisks with a slow but obvious checker on many random networks.
// The checker looks at every site and every hour on its own, straight from the rules.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { circuitLevelsAt, findRisks } from '../src/core/redundancy.js';

const HOUR = 60 * 60 * 1000;
const HOURS = 24; // every window lies inside hours 0 to 24
const NETWORKS = 600;

// A tiny random generator (mulberry32): the same seed always gives the same numbers.
function randomFrom(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
}

function randomNetwork(seed) {
  const random = randomFrom(seed);
  const whole = (from, to) => from + Math.floor(random() * (to - from + 1)); // both ends included
  const pick = (list) => list[whole(0, list.length - 1)];
  const some = (list, chance) => list.filter(() => random() < chance);

  const parts = ['p1', 'p2', 'p3', 'p4', 'p5'];
  const circuits = [];
  for (const siteId of ['s1', 's2', 's3'].slice(0, whole(1, 3))) {
    for (let i = whole(1, 4); i > 0; i--) {
      const circuit = { id: `${siteId}-c${i}`, siteId, dependsOn: some(parts, 0.2) };
      if (random() < 0.1) delete circuit.dependsOn; // the field is optional
      circuits.push(circuit);
    }
  }

  const windows = [];
  for (let i = whole(1, 8); i > 0; i--) {
    const start = whole(0, HOURS - 1);
    const window = {
      id: `w${i}`,
      start: start * HOUR,
      end: whole(start + 1, Math.min(HOURS, start + 12)) * HOUR,
      impact: pick(['NO-IMPACT', 'REDUCED-REDUNDANCY', 'DEGRADED', 'OUTAGE', 'OUTAGE']),
      status: pick(['TENTATIVE', 'CONFIRMED', 'CONFIRMED', 'IN-PROCESS', 'CANCELLED', 'COMPLETED']),
      circuitIds: some(circuits, 0.25).map((circuit) => circuit.id),
      partIds: some(parts, 0.1),
    };
    if (random() < 0.1) delete window.partIds; // optional too
    if (random() < 0.1) {
      window.needsReview = true;
      if (random() < 0.5) window.start = window.end = null;
    }
    windows.push(window);
  }
  return { circuits, windows };
}

// --- The rules, one small function each ---

const partsOf = (circuit) => circuit.dependsOn ?? [];
const names = (window, circuit) => window.circuitIds.includes(circuit.id)
  || partsOf(circuit).some((part) => (window.partIds ?? []).includes(part));
const namesNeighbour = (window, circuit, circuits) => circuits.some((other) => other.id !== circuit.id
  && window.circuitIds.includes(other.id)
  && partsOf(other).some((part) => partsOf(circuit).includes(part)));

const isActive = (w) => !w.needsReview && w.status !== 'CANCELLED' && w.status !== 'COMPLETED';

// What one window does to one circuit while it is live.
function effectOf(window, circuit, circuits) {
  if (window.impact === 'OUTAGE' && names(window, circuit)) return 'down';
  const harmful = window.impact === 'OUTAGE' || window.impact === 'DEGRADED';
  return harmful && (names(window, circuit) || namesNeighbour(window, circuit, circuits)) ? 'maybe' : 'up';
}

function severityOf(states) {
  const up = states.filter((state) => state === 'up').length;
  if (states.every((state) => state === 'down')) return 'dark';
  if (up === 0) return 'possible';
  return up === 1 && states.length >= 2 ? 'last-path' : 'none';
}

// { s1: ['none', 'dark', ...one per hour], s2: ... }
function expectedHours(circuits, windows) {
  const result = {};
  for (const siteId of new Set(circuits.map((circuit) => circuit.siteId))) {
    const own = circuits.filter((circuit) => circuit.siteId === siteId);
    result[siteId] = Array.from({ length: HOURS }, (_, hour) => {
      const live = windows.filter((w) => isActive(w) && w.start <= hour * HOUR && hour * HOUR < w.end);
      return severityOf(own.map((circuit) => {
        const effects = live.map((w) => effectOf(w, circuit, circuits));
        return ['down', 'maybe'].find((state) => effects.includes(state)) ?? 'up'; // the worst wins
      }));
    });
  }
  return result;
}

// The same table, filled in from what findRisks returned.
function actualHours(circuits, risks, message) {
  const result = {};
  for (const { siteId } of circuits) result[siteId] = Array(HOURS).fill('none');
  for (const risk of risks) {
    const [from, to] = [risk.start / HOUR, risk.end / HOUR];
    assert.ok(Number.isInteger(from) && Number.isInteger(to) && from >= 0 && from < to && to <= HOURS, `${message}: risk times`);
    for (let hour = from; hour < to; hour++) {
      assert.equal(result[risk.siteId][hour], 'none', `${message}: two risks for one site at the same time`);
      result[risk.siteId][hour] = risk.severity;
    }
  }
  return result;
}

// Every window that hits a circuit of the site during the risk, as "circuit window certain".
// This holds whether or not findRisks splits a period when its causes change.
function expectedCauses(risk, circuits, windows) {
  const during = windows.filter((w) => isActive(w) && w.start < risk.end && risk.start < w.end);
  return circuits.filter((circuit) => circuit.siteId === risk.siteId).flatMap((circuit) => during
    .map((w) => [circuit.id, w.id, effectOf(w, circuit, circuits)])
    .filter(([, , effect]) => effect !== 'up')
    .map(([circuitId, windowId, effect]) => `${circuitId} ${windowId} ${effect === 'down'}`)).sort();
}

test(`agrees with an hour-by-hour check on ${NETWORKS} random networks`, () => {
  const seen = new Set();
  for (let seed = 1; seed <= NETWORKS; seed++) {
    const message = `seed ${seed}`;
    const { circuits, windows } = randomNetwork(seed);
    const { risks, unknownSiteIds } = findRisks(circuits, windows);

    const expected = expectedHours(circuits, windows);
    assert.deepEqual(actualHours(circuits, risks, message), expected, message);
    for (const severity of Object.values(expected).flat()) seen.add(severity);

    for (const risk of risks) {
      const causes = new Set(risk.causes.map((c) => `${c.circuitId} ${c.windowId} ${c.certain}`));
      assert.deepEqual([...causes].sort(), expectedCauses(risk, circuits, windows), `${message}: causes`);
      const tentative = risk.causes.some((c) => windows.find((w) => w.id === c.windowId).status === 'TENTATIVE');
      assert.equal(risk.unconfirmed, tentative, `${message}: unconfirmed`);
    }

    const unclear = windows.filter((w) => w.needsReview);
    const touched = circuits.filter((c) => unclear.some((w) => names(w, c) || namesNeighbour(w, c, circuits)));
    assert.deepEqual(unknownSiteIds, [...new Set(touched.map((c) => c.siteId))].sort(), `${message}: unknown sites`);

    const sorted = risks.toSorted((a, b) => a.start - b.start || (a.siteId < b.siteId ? -1 : 1));
    assert.deepEqual(risks, sorted, `${message}: order`);
  }
  // Without this, a generator that never made trouble would pass silently.
  assert.deepEqual([...seen].sort(), ['dark', 'last-path', 'none', 'possible']);
});

test(`circuit levels agree with the same check on ${NETWORKS} random networks`, () => {
  const seen = new Set();
  for (let seed = 1; seed <= NETWORKS; seed++) {
    const { circuits, windows } = randomNetwork(seed);
    for (let hour = 0; hour <= HOURS; hour++) {
      const live = windows.filter((w) => isActive(w) && w.start <= hour * HOUR && hour * HOUR < w.end);
      const expected = circuits.map((circuit) => {
        const hits = live.map((w) => [w.id, effectOf(w, circuit, circuits)]).filter(([, effect]) => effect !== 'up');
        const level = hits.some(([, effect]) => effect === 'down') ? 'down' : hits.length ? 'possible' : 'up';
        return [circuit.id, level, hits.map(([id, effect]) => `${circuit.id} ${id} ${effect === 'down'}`).sort()];
      });
      const actual = circuitLevelsAt(circuits, windows, hour * HOUR).map(({ circuitId, level, causes }) => (
        [circuitId, level, causes.map((c) => `${c.circuitId} ${c.windowId} ${c.certain}`).sort()]));
      assert.deepEqual(actual, expected, `seed ${seed}, hour ${hour}`);
      for (const [, level] of expected) seen.add(level);
    }
  }
  assert.deepEqual([...seen].sort(), ['down', 'possible', 'up']);
});
