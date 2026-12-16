import { test } from 'node:test';
import assert from 'node:assert/strict';
import { classifyUpdate, findSaved, keepKnownFacts, maintenanceKey } from '../src/core/lifecycle.js';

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

// --- A person checked the incoming notice ---

const checked = (incoming, current = base) => classifyUpdate(current, { ...base, ...incoming }, { confirmed: true });
const UNNUMBERED = { ...base, sequence: null };

test('a checked notice with the same version is applied under its normal name', () => {
  for (const [current, unchecked] of [[base, 'conflict'], [UNNUMBERED, 'out-of-date']]) {
    for (const [facts, expected] of [
      [{ start: 150 }, 'rescheduled'],
      [{ status: 'CANCELLED' }, 'cancelled'],
      [{ status: 'CANCELLED', circuitRefs: ['B', 'A'] }, 'cancelled'],
      [{ impact: 'DEGRADED' }, 'updated'],
      [{ circuitRefs: ['A'] }, 'updated'],
    ]) {
      const incoming = { ...facts, sequence: current.sequence };
      const label = JSON.stringify(incoming);
      assert.deepEqual(checked(incoming, current), { change: expected, apply: true }, label);
      for (const options of [undefined, {}, { confirmed: false }]) {
        assert.deepEqual(
          classifyUpdate(current, { ...base, ...incoming }, options), { change: unchecked, apply: false }, label,
        );
      }
    }
  }
});

test('checking a notice does not make it newer, whole or different', () => {
  for (const [incoming, expected, current] of [
    [{ sequence: 0, start: 150 }, 'out-of-date', base],
    [{ sequence: 0, start: 150, receivedAt: 20 }, 'out-of-date', base],
    [{ sequence: null, start: 150, receivedAt: 5 }, 'out-of-date', UNNUMBERED],
    [{ status: 'CANCELLED', circuitRefs: ['A'] }, 'conflict', base],
    [{ status: 'COMPLETED', circuitRefs: ['B'] }, 'conflict', base],
    [{ status: 'CANCELLED', circuitRefs: ['A'], sequence: 2 }, 'conflict', base],
    [{}, 'duplicate', base],
    [{ circuitRefs: ['B', 'A'] }, 'duplicate', base],
    [{ sequence: null }, 'duplicate', UNNUMBERED],
  ]) {
    assert.deepEqual(checked(incoming, current), { change: expected, apply: false }, JSON.stringify(incoming));
  }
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

// --- Finding the saved notice that an incoming one is about ---

const savedItem = (id, changes = {}) => {
  const notice = { ...base, ...changes };
  return { id, key: maintenanceKey(notice), notice };
};
const OTHER = 'bluepeak.example';

test('finds the saved notice about the same maintenance', () => {
  const one = [savedItem('w1')];
  const sameId = [savedItem('w1', { circuitRefs: ['A'] }), savedItem('w2', { provider: OTHER, circuitRefs: ['B'] })];
  for (const [name, saved, incoming, id, unsure = false] of [
    ['nothing saved', [], {}, null],
    ['same carrier and ID', one, {}, 'w1'],
    ['capitals and outer spaces', one, { provider: ' NORTHWIND.example', maintenanceId: ' mx-1234 ' }, 'w1'],
    ['same carrier, no circuit in common', one, { circuitRefs: ['Z'] }, 'w1'],
    ['same carrier, no circuits given', one, { circuitRefs: [] }, 'w1'],
    ['other ID', one, { maintenanceId: 'MX-1235' }, null],
    ['other carrier name, circuit in common', one, { provider: 'Northwind Fiber', circuitRefs: ['Z', ' b '] }, 'w1'],
    ['no carrier, circuit in common', one, { provider: null }, 'w1'],
    ['other carrier, no circuit in common', one, { provider: OTHER, circuitRefs: ['Z'] }, null],
    ['other carrier, no circuits given', one, { provider: OTHER, circuitRefs: [] }, null],
    ['other carrier and ID, circuit in common', one, { provider: OTHER, maintenanceId: 'MX-9' }, null],
    ['same carrier wins over a circuit in common', sameId, { circuitRefs: ['B'] }, 'w1'],
    ['same carrier wins, in the other order', sameId.toReversed(), { circuitRefs: ['B'] }, 'w1'],
    ['two fit by circuit only', sameId, { provider: 'harbor.example' }, null, true],
    ['one of two fits by circuit', sameId, { provider: 'harbor.example', circuitRefs: ['B'] }, 'w2'],
    ['no ID', one, { maintenanceId: null }, null],
    ['empty ID', one, { maintenanceId: '  ' }, null],
    ['no ID on either side', [savedItem('w1', { maintenanceId: null })], { maintenanceId: null }, null],
  ]) {
    const found = findSaved(saved, { ...base, ...incoming });
    assert.equal(found.current?.id ?? null, id, name);
    assert.equal(found.unsure, unsure, name);
  }
});

test('finds it by the carrier name it was first saved under', () => {
  // A later notice from the same carrier used another spelling, so the saved notice no longer has the first one.
  const saved = [{ ...savedItem('w1'), notice: { ...base, provider: 'Northwind Fiber' } }];
  assert.equal(findSaved(saved, { ...base, circuitRefs: [] }).current?.id, 'w1');
});
