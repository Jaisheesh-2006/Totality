import { test } from 'node:test';
import assert from 'node:assert/strict';
import { classifyUpdate, keepKnownFacts, maintenanceKey } from '../src/core/lifecycle.js';

const base = {
  provider: 'northwind.example',
  maintenanceId: 'MX-1234',
  circuitRefs: ['A', 'B'],
  start: 100,
  end: 200,
  impact: 'OUTAGE',
  status: 'CONFIRMED',
  sequence: 1,
  receivedAt: 10,
};
const change = (incoming, current = base) => classifyUpdate(current, { ...base, ...incoming });

test('matches the same maintenance but not another carrier with the same ID', () => {
  assert.equal(maintenanceKey(base), maintenanceKey({ ...base, provider: ' Northwind.example' }));
  assert.notEqual(maintenanceKey(base), maintenanceKey({ ...base, provider: 'other.example' }));
});

test('follows a maintenance through its life', () => {
  assert.deepEqual(change({}, null), { change: 'new', apply: true });
  assert.deepEqual(change({ sequence: 2, start: 300, end: 400 }), { change: 'rescheduled', apply: true });
  assert.deepEqual(change({ sequence: 2, status: 'CANCELLED' }), { change: 'cancelled', apply: true });
  assert.deepEqual(change({ sequence: 2, status: 'IN-PROCESS' }), { change: 'started', apply: true });
  assert.deepEqual(change({ sequence: 2, status: 'COMPLETED' }), { change: 'completed', apply: true });
  assert.deepEqual(change({ sequence: 2, circuitRefs: ['A'] }), { change: 'updated', apply: true });
});

test('the same email twice does nothing, even with circuits in another order', () => {
  assert.deepEqual(change({ circuitRefs: ['B', 'A'] }), { change: 'duplicate', apply: false });
});

test('an older notice arriving late does not overwrite a newer one', () => {
  assert.deepEqual(change({ sequence: 0, start: 1 }), { change: 'out-of-date', apply: false });
});

test('two different notices with the same version go to a person', () => {
  assert.deepEqual(change({ start: 150 }), { change: 'conflict', apply: false });
});

test('emails without a sequence number are ordered by arrival', () => {
  const current = { ...base, sequence: null };
  assert.equal(change({ sequence: null, receivedAt: 20 }, current).change, 'duplicate');
  assert.equal(change({ sequence: null, receivedAt: 20, start: 150 }, current).change, 'rescheduled');
  assert.equal(change({ sequence: null, receivedAt: 5, start: 150 }, current).change, 'out-of-date');
});

test('arrival decides when only one of the two notices has a sequence number', () => {
  const unnumbered = { ...base, sequence: null };
  const moved = { start: 300, end: 400 };
  for (const [current, sequence] of [[base, null], [unnumbered, 7]]) {
    assert.deepEqual(change({ ...moved, sequence, receivedAt: 20 }, current), { change: 'rescheduled', apply: true });
    assert.deepEqual(change({ ...moved, sequence, receivedAt: 5 }, current), { change: 'out-of-date', apply: false });
  }
});

test('no key without both a carrier and a reference', () => {
  assert.equal(typeof maintenanceKey(base), 'string');
  for (const missing of [null, undefined, '', '   ']) {
    assert.equal(maintenanceKey({ ...base, provider: missing }), null);
    assert.equal(maintenanceKey({ ...base, maintenanceId: missing }), null);
  }
});

// --- Closing notices: often only "MX-1234 is cancelled", with no other facts ---

const closing = (status, extra = {}) => ({
  ...base, status, circuitRefs: [], start: null, end: null, impact: null, sequence: null, receivedAt: 20, ...extra,
});

test('a closing notice keeps the facts it does not repeat', () => {
  for (const status of ['CANCELLED', 'COMPLETED']) {
    assert.deepEqual(keepKnownFacts(base, closing(status)), { ...base, status, sequence: null, receivedAt: 20 });
  }
});

test('facts the closing notice does give are kept', () => {
  const full = closing('CANCELLED', { circuitRefs: ['A'], start: 300, end: 400, impact: 'DEGRADED' });
  assert.deepEqual(keepKnownFacts(base, full), full);
});

test('start and end are only ever taken as a pair', () => {
  for (const half of [{ start: 150 }, { end: 250 }]) {
    const { start, end } = keepKnownFacts(base, closing('CANCELLED', half));
    assert.deepEqual([start, end], [100, 200]);
  }
});

test('first notices and ordinary updates are not filled in', () => {
  assert.deepEqual(keepKnownFacts(null, closing('CANCELLED')), closing('CANCELLED'));
  for (const status of ['TENTATIVE', 'CONFIRMED', 'IN-PROCESS']) {
    assert.deepEqual(keepKnownFacts(base, closing(status)), closing(status));
  }
});

test('filling in facts changes neither notice', () => {
  const current = structuredClone(base);
  const incoming = closing('CANCELLED');
  keepKnownFacts(current, incoming);
  assert.deepEqual(current, base);
  assert.deepEqual(incoming, closing('CANCELLED'));
});

test('a bare closing notice is applied once, then seen as a duplicate', () => {
  for (const [status, expected] of [['CANCELLED', 'cancelled'], ['COMPLETED', 'completed']]) {
    for (const sequence of [1, null]) {
      const saved = { ...base, sequence };
      const first = keepKnownFacts(saved, closing(status));
      assert.deepEqual(classifyUpdate(saved, first), { change: expected, apply: true });
      const again = keepKnownFacts(first, closing(status, { receivedAt: 30 }));
      assert.deepEqual(classifyUpdate(first, again), { change: 'duplicate', apply: false });
    }
  }
});

test('closing only some of the circuits goes to a person', () => {
  for (const [status, expected] of [['CANCELLED', 'cancelled'], ['COMPLETED', 'completed']]) {
    const some = keepKnownFacts(base, closing(status, { circuitRefs: ['A'] }));
    assert.deepEqual(classifyUpdate(base, some), { change: 'conflict', apply: false });
    assert.deepEqual(change({ sequence: 2, status, circuitRefs: ['B'] }), { change: 'conflict', apply: false });
    // All of them, in another order, is an ordinary closing notice, even with other times.
    assert.deepEqual(
      change({ sequence: 2, status, circuitRefs: ['B', 'A'], start: 300, end: 400 }),
      { change: expected, apply: true },
    );
  }
});
