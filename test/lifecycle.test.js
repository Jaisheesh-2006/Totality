import { test } from 'node:test';
import assert from 'node:assert/strict';
import { classifyUpdate, maintenanceKey } from '../src/core/lifecycle.js';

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
