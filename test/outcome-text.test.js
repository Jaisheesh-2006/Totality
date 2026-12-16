import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canConfirm, claimedChange, describeOutcome } from '../src/core/outcome-text.js';

const notice = {
  provider: 'Northwind Fiber', maintenanceId: 'MX-1234', circuitRefs: ['NW-LEE-014', 'NW-PUN-001'],
  start: Date.UTC(2026, 11, 15, 1), end: Date.UTC(2026, 11, 15, 4),
  impact: 'OUTAGE', status: 'CONFIRMED', sequence: 1, source: 'maintnote', quotes: {}, problems: [], receivedAt: 1,
};
const previous = { start: Date.UTC(2026, 11, 10, 22, 30), end: Date.UTC(2026, 11, 11, 2, 45), status: 'CONFIRMED' };
const NO_FACTS = { circuitRefs: [], start: null, end: null, impact: null };
const NOTHING = { ...NO_FACTS, provider: null, maintenanceId: null };
const STATUS = { cancelled: 'CANCELLED', completed: 'COMPLETED', started: 'IN-PROCESS' };
const SAVED = ['new', 'updated', 'started', 'rescheduled', 'cancelled', 'completed', 'corrected'];
const CLOSED = ['CANCELLED', 'COMPLETED'];
const OPEN = ['TENTATIVE', 'CONFIRMED', 'IN-PROCESS'];

const outcome = (change, noticeChanges = {}, rest = {}) => ({
  change, needsReview: false, problems: [],
  notice: { ...notice, status: STATUS[change] ?? 'CONFIRMED', ...noticeChanges },
  previous: change === 'new' ? null : previous,
  ...rest,
});
const says = (result, ...patterns) => {
  const text = describeOutcome(result);
  for (const pattern of patterns) assert.match(text, pattern, text);
};

// Every kind of outcome that saving a notice can return.
const possible = () => {
  const list = SAVED.map((change) => outcome(change));
  for (const change of ['new', 'duplicate', 'out-of-date']) {
    for (const status of [...OPEN, ...CLOSED]) list.push(outcome(change, { status }));
    for (const status of CLOSED) list.push(outcome(change, { ...NO_FACTS, status }));
  }
  for (const change of ['cancelled', 'completed']) {
    for (const facts of [{}, NO_FACTS]) list.push(outcome(change, facts, { needsReview: true }));
  }
  for (const change of ['rescheduled', 'updated', 'started']) list.push(outcome(change, {}, { needsReview: true }));
  for (const change of [...SAVED, 'conflict']) {
    for (const missing of [{}, NO_FACTS, NOTHING, { provider: null }, { maintenanceId: null }, { start: null }, { end: null }]) {
      for (const before of [previous, null]) {
        if (change === 'rescheduled' && !before) continue;
        list.push(outcome(change, missing, { needsReview: true, problems: ['No time zone was given'], previous: before }));
      }
    }
  }
  return list;
};

test('whatever waits with nothing in doubt can be confirmed', () => {
  for (const status of [...OPEN, ...CLOSED]) {
    for (const needsReview of [true, false]) {
      for (const problems of [[], ['Unknown circuit']]) {
        const expected = needsReview && problems.length === 0;
        const result = outcome('cancelled', { status }, { needsReview, problems });
        assert.equal(canConfirm(result), expected, `${status} ${needsReview} ${problems}`);
      }
    }
  }
});

test('every outcome reads well and names the carrier and ID it has', () => {
  for (const result of possible()) {
    const text = describeOutcome(result);
    const label = `${text}\n${JSON.stringify(result)}`;
    assert.ok(text.trim(), label);
    // Also no gaps where a missing fact should have been.
    assert.doesNotMatch(text, /undefined|null|NaN|Invalid|\(\s*\)|""|\S {2,}\S| [,.;]/, label);
    for (const name of [result.notice.provider, result.notice.maintenanceId]) {
      if (name) assert.ok(text.includes(name), label);
    }
  }
});

test('saved notices name their circuits', () => {
  const silent = SAVED.filter((change) => !/NW-LEE-014.*NW-PUN-001/s.test(describeOutcome(outcome(change))));
  assert.deepEqual(silent, [], 'these do not name the circuits');
});

test('times are said in UTC', () => {
  for (const change of ['new', 'updated', 'rescheduled', 'corrected']) says(outcome(change), /15 Dec 2026, 01:00/, /04:00/, /UTC/);
});

test('a reschedule shows the old and the new times', () => {
  says(outcome('rescheduled'), /10 Dec 2026, 22:30/, /02:45/, /15 Dec 2026, 01:00/, /04:00/, /UTC/);
});

test('each kind of outcome says what happened', () => {
  const unconfirmed = /not (yet )?(been )?confirmed/i;
  says(outcome('new', { status: 'TENTATIVE' }), unconfirmed);
  assert.doesNotMatch(describeOutcome(outcome('new')), unconfirmed);
  says(outcome('started'), /started|under ?way|in progress|begun/i);
  says(outcome('cancelled'), /cancelled/i);
  says(outcome('completed'), /complete|finished/i);
  says(outcome('corrected'), /corrected/i);
  for (const change of ['duplicate', 'out-of-date']) says(outcome(change), /nothing (has |was )?changed/i);
});

test('a first notice that is already closed says so, with or without facts', () => {
  for (const facts of [{}, NO_FACTS]) {
    says(outcome('new', { ...facts, status: 'CANCELLED' }), /cancelled/i);
    says(outcome('new', { ...facts, status: 'COMPLETED' }), /complete|finished/i);
  }
});

test('a review lists every problem and asks for a person', () => {
  const problems = ['No time zone was given', 'Circuit XX-404 is not in your network'];
  for (const change of ['new', 'conflict', 'cancelled']) {
    for (const facts of [{}, NOTHING]) {
      says(
        outcome(change, facts, { needsReview: true, problems }),
        /No time zone was given/, /XX-404 is not in your network/, /person/i, /check/i,
      );
    }
  }
});

test('the claimed change is a short phrase without a full stop', () => {
  for (const facts of [{}, NO_FACTS]) {
    assert.equal(claimedChange({ ...notice, ...facts, status: 'CANCELLED' }), 'is cancelled');
    assert.equal(claimedChange({ ...notice, ...facts, status: 'COMPLETED' }), 'is completed');
  }
  for (const status of OPEN) {
    const text = claimedChange({ ...notice, status });
    assert.match(text, status === 'IN-PROCESS' ? /^has started: .*[^.\s]$/s : /^has changed: .*[^.\s]$/s);
    for (const fact of [/NW-LEE-014/, /NW-PUN-001/, /15 Dec 2026, 01:00/, /04:00/, /UTC/]) assert.match(text, fact);
  }
});

test('a change waiting for Confirm says what the email claims, not that it happened', () => {
  for (const change of ['rescheduled', 'updated', 'started']) {
    const result = outcome(change, {}, { needsReview: true });
    says(
      result, /email/i, /seems/i, /NW-LEE-014.*NW-PUN-001/s, /15 Dec 2026, 01:00/, /04:00/, /UTC/,
      /nothing (has |was )?changed/i, /\bConfirm\b/,
    );
    assert.doesNotMatch(describeOutcome(result), /\b(moved|rescheduled)\b/i);
  }
});

test('a closing notice waiting for Confirm says nothing has changed yet', () => {
  for (const change of ['cancelled', 'completed']) {
    for (const facts of [{}, NO_FACTS]) {
      says(outcome(change, facts, { needsReview: true }), /nothing (has |was )?changed/i, /\bConfirm\b/);
    }
  }
});
