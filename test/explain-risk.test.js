import { test } from 'node:test';
import assert from 'node:assert/strict';
import { explainRisk } from '../src/core/explain-risk.js';
import { circuitLevelsAt, findRisks } from '../src/core/redundancy.js';

const HOUR = 60 * 60 * 1000;
const start = Date.UTC(2026, 11, 18, 18);
const parts = [{ id: 'duct', name: 'Canal Street duct', ref: 'CSD-09', kind: 'last-mile' }];
// A circuit's ref is its id in capitals.
const circuit = (id, siteId, ...dependsOn) => ({ id, siteId, carrier: 'Any', ref: id.toUpperCase(), dependsOn });
const work = (maintenanceId, fields) => ({
  id: maintenanceId, provider: 'Northwind', maintenanceId, circuitIds: [], partIds: [], start, end: start + HOUR,
  impact: 'OUTAGE', status: 'CONFIRMED', issueKey: null, needsReview: false, ...fields,
});

// All windows share one period, so a site has at most one risk.
function explain(siteId, severity, circuits, ...windows) {
  const risks = findRisks(circuits, windows).risks.filter((risk) => risk.siteId === siteId);
  assert.deepEqual(risks.map((risk) => risk.severity), [severity]);
  return explainRisk(risks[0], { circuits, windows, parts });
}

test('a named circuit stops, or may be unreliable', () => {
  assert.deepEqual(explain('s', 'dark', [circuit('c1', 's')], work('MX-1', { circuitIds: ['c1'] })), ['Northwind MX-1 stops C1.']);
  assert.deepEqual(
    explain('s', 'possible', [circuit('c1', 's')], work('MX-1', { circuitIds: ['c1'], impact: 'DEGRADED' })),
    ['Northwind MX-1 may make C1 unreliable.'],
  );
});

test('two carriers give a sentence each', () => {
  const sentences = explain(
    's', 'dark', [circuit('c1', 's'), circuit('c2', 's')],
    work('MX-1', { circuitIds: ['c1'] }), work('CHG-2', { provider: 'Bluepeak', circuitIds: ['c2'] }),
  );
  assert.deepEqual(sentences.toSorted(), ['Bluepeak CHG-2 stops C2.', 'Northwind MX-1 stops C1.']);
});

test('a named part is explained for each circuit that uses it', () => {
  const circuits = [circuit('c1', 's', 'duct'), circuit('c2', 's', 'duct')];
  assert.deepEqual(explain('s', 'dark', circuits, work('MX-1', { partIds: ['duct'] })).toSorted(), [
    'Northwind MX-1 affects Canal Street duct, which C1 uses, so C1 stops.',
    'Northwind MX-1 affects Canal Street duct, which C2 uses, so C2 stops.',
  ]);
  assert.deepEqual(explain('s', 'possible', circuits, work('MX-1', { partIds: ['duct'], impact: 'DEGRADED' })).toSorted(), [
    'Northwind MX-1 affects Canal Street duct, which C1 uses, so C1 may be unreliable.',
    'Northwind MX-1 affects Canal Street duct, which C2 uses, so C2 may be unreliable.',
  ]);
});

test('a circuit that shares a part with the named one, here or at another site', () => {
  const shared = 'C2 shares Canal Street duct with C1, so Northwind MX-1 might stop it too.';
  const named = work('MX-1', { circuitIds: ['c1'] });
  assert.deepEqual(
    explain('s', 'possible', [circuit('c1', 's', 'duct'), circuit('c2', 's', 'duct')], named),
    ['Northwind MX-1 stops C1.', shared],
  );
  assert.deepEqual(explain('s', 'possible', [circuit('c1', 'other', 'duct'), circuit('c2', 's', 'duct')], named), [shared]);
});

test('certain causes come first, whatever the order of the windows', () => {
  const circuits = [circuit('c1', 's'), circuit('c2', 's')];
  const certain = work('MX-1', { circuitIds: ['c2'] });
  const uncertain = work('MX-2', { circuitIds: ['c1'], impact: 'DEGRADED' });
  const expected = ['Northwind MX-1 stops C2.', 'Northwind MX-2 may make C1 unreliable.'];
  assert.deepEqual(explain('s', 'possible', circuits, uncertain, certain), expected);
  assert.deepEqual(explain('s', 'possible', circuits, certain, uncertain), expected);
});

test('last path names the circuit that is left, then unconfirmed work', () => {
  const circuits = [circuit('c1', 's'), circuit('c2', 's'), circuit('c3', 's')];
  assert.deepEqual(
    explain(
      's', 'last-path', circuits,
      work('MX-1', { circuitIds: ['c1'], status: 'TENTATIVE' }), work('MX-2', { circuitIds: ['c3'], impact: 'DEGRADED' }),
    ),
    [
      'Northwind MX-1 stops C1.', 'Northwind MX-2 may make C3 unreliable.',
      'Only C2 is left.', 'The carrier has not confirmed Northwind MX-1 yet.',
    ],
  );
});

test('unconfirmed work is mentioned once, even when it hits two circuits', () => {
  const sentences = explain(
    's', 'dark', [circuit('c1', 's'), circuit('c2', 's')],
    work('MX-1', { circuitIds: ['c1', 'c2'], status: 'TENTATIVE' }),
  );
  assert.equal(sentences.length, 3);
  assert.equal(sentences[2], 'The carrier has not confirmed Northwind MX-1 yet.');
});

test('a moment that is no risk gets only the sentences for its causes', () => {
  // One of three circuits is down: two are left, so nothing may say "Only ... is left".
  const circuits = [circuit('c1', 's'), circuit('c2', 's'), circuit('c3', 's')];
  const windows = [work('MX-1', { circuitIds: ['c1'] })];
  const explainAt = (time) => explainRisk(
    { severity: null, siteId: 's', causes: circuitLevelsAt(circuits, windows, time).flatMap((level) => level.causes) },
    { circuits, windows, parts },
  );
  assert.deepEqual(explainAt(start), ['Northwind MX-1 stops C1.']);
  assert.deepEqual(explainAt(start - 1), []); // everything works, so there is nothing to say
});
