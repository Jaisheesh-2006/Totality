import { test } from 'node:test';
import assert from 'node:assert/strict';
import { circuitLevelsAt, findBlackouts, findFreezeClashes, findRisks } from '../src/core/redundancy.js';
import { findSafeWindows } from '../src/core/safe-window.js';

const at = (day, hour, minute = 0) => Date.UTC(2026, 11, day, hour, minute);
const A = { id: 'A', siteId: 'pune', dependsOn: ['mile-1'] };
const B = { id: 'B', siteId: 'pune', dependsOn: ['mile-2'] };
const C = { id: 'C', siteId: 'pune', dependsOn: [] };
const window = (id, circuitId, start, end, extra = {}) => ({
  id, start, end, impact: 'OUTAGE', status: 'CONFIRMED', circuitIds: [circuitId], ...extra,
});
const wa = window('wa', 'A', at(15, 1), at(15, 4));
const wb = window('wb', 'B', at(15, 2), at(15, 5));
const brief = (list) => list.map((b) => [b.severity, b.start, b.end]);

test('finds exactly the hours both legs are down', () => {
  assert.deepEqual(brief(findBlackouts([A, B], [wa, wb])), [['dark', at(15, 2), at(15, 4)]]);
});

test('one leg down, or back-to-back windows, is not a blackout', () => {
  assert.deepEqual(findBlackouts([A, B], [wa]), []);
  assert.deepEqual(findBlackouts([A, B], [wa, { ...wb, start: wa.end, end: at(15, 6) }]), []);
});

test('a third working circuit keeps the site online', () => {
  assert.deepEqual(findBlackouts([A, B, C], [wa, wb]), []);
  const wc = window('wc', 'C', at(15, 3), at(15, 9));
  assert.deepEqual(brief(findBlackouts([A, B, C], [wa, wb, wc])), [['dark', at(15, 3), at(15, 4)]]);
});

test('cancelled, completed and harmless maintenance is ignored', () => {
  for (const extra of [{ status: 'CANCELLED' }, { status: 'COMPLETED' }, { impact: 'NO-IMPACT' }, { impact: 'REDUCED-REDUNDANCY' }]) {
    assert.deepEqual(findBlackouts([A, B], [wa, { ...wb, ...extra }]), []);
  }
});

test('one notice on a secretly shared last mile is a possible blackout', () => {
  const hidden = { ...B, dependsOn: ['mile-1'] };
  const [blackout] = findBlackouts([A, hidden], [wa]);
  assert.deepEqual(brief([blackout]), [['possible', at(15, 1), at(15, 4)]]);
  assert.deepEqual(blackout.causes.find((c) => c.circuitId === 'B'), {
    circuitId: 'B', windowId: 'wa', certain: false, sharedPartId: 'mile-1',
  });
});

test('work on the shared part itself is a certain blackout', () => {
  const hidden = { ...B, dependsOn: ['mile-1'] };
  const work = { ...wa, circuitIds: [], partIds: ['mile-1'] };
  assert.deepEqual(brief(findBlackouts([A, hidden], [work])), [['dark', at(15, 1), at(15, 4)]]);
});

test('a degraded last path is only a possible blackout', () => {
  assert.equal(findBlackouts([A, B], [wa, { ...wb, impact: 'DEGRADED' }])[0].severity, 'possible');
});

test('sites do not affect each other', () => {
  assert.deepEqual(findBlackouts([A, { ...B, siteId: 'delhi' }, { ...C, siteId: 'delhi' }, { id: 'D', siteId: 'pune' }], [wa, wb]), []);
});

test('suggests the closest safe times, and they really are safe', () => {
  const options = findSafeWindows({
    circuits: [A, B], windows: [wa, wb], windowId: 'wb', earliest: at(14, 0), latest: at(20, 0),
  });
  assert.deepEqual(options[0], { start: at(15, 4), end: at(15, 7) });
  assert.equal(options.length, 3);
  for (const slot of options) assert.deepEqual(findBlackouts([A, B], [wa, { ...wb, ...slot }]), []);
});

test('safe times respect freezes and local night hours across midnight', () => {
  const options = findSafeWindows({
    circuits: [A, B], windows: [wa, wb], windowId: 'wb', earliest: at(14, 12), latest: at(18, 0),
    freezes: [{ start: at(15, 0), end: at(16, 0) }],
    allowedHours: [{ timeZone: 'Asia/Kolkata', from: 23, to: 5 }], // 17:30 to 23:30 UTC
  });
  assert.deepEqual(options[0], { start: at(14, 20, 30), end: at(14, 23, 30) });
  for (const slot of options) assert.ok(slot.end <= at(15, 0) || slot.start >= at(16, 0));
});

test('says so when no safe time exists', () => {
  assert.deepEqual(findSafeWindows({
    circuits: [A, B], windows: [{ ...wa, start: at(14, 0), end: at(20, 0) }, wb], windowId: 'wb', earliest: at(14, 0), latest: at(20, 0),
  }), []);
});

test('offers no safe times for a window that still needs review', () => {
  const ask = (target) => findSafeWindows({
    circuits: [A, B], windows: [wa, target], windowId: 'wb', earliest: at(14, 0), latest: at(20, 0),
  });
  assert.ok(ask(wb).length > 0);
  assert.deepEqual(ask({ ...wb, needsReview: true }), []);
});

// --- findRisks ---

// findRisks may split one continuous period into adjacent pieces. This joins
// them again, so a test only depends on what happened and when.
function joined(risks) {
  const result = [];
  for (const { siteId, severity, start, end } of risks) {
    const previous = result.find((r) => r[0] === siteId && r[1] === severity && r[3] === start);
    if (previous) previous[3] = end;
    else result.push([siteId, severity, start, end]);
  }
  return result;
}
const risksOf = (circuits, windows) => joined(findRisks(circuits, windows).risks);

test('reports the last working path before and after a blackout', () => {
  assert.deepEqual(risksOf([A, B], [wa, wb]), [
    ['pune', 'last-path', at(15, 1), at(15, 2)],
    ['pune', 'dark', at(15, 2), at(15, 4)],
    ['pune', 'last-path', at(15, 4), at(15, 5)],
  ]);
});

test('back-to-back windows on two circuits leave one path up throughout', () => {
  const next = { ...wb, start: wa.end, end: at(15, 6) };
  assert.deepEqual(risksOf([A, B], [wa, next]), [['pune', 'last-path', at(15, 1), at(15, 6)]]);
});

test('two circuits still up is not worth reporting', () => {
  assert.deepEqual(findRisks([A, B, C], [wa]), { risks: [], unknownSiteIds: [] });
  assert.deepEqual(findRisks([], []), { risks: [], unknownSiteIds: [] });
});

test('a site with one circuit is dark or possible, never on its last path', () => {
  assert.deepEqual(risksOf([A], []), []);
  assert.deepEqual(risksOf([A], [wa]), [['pune', 'dark', at(15, 1), at(15, 4)]]);
  assert.deepEqual(risksOf([A], [{ ...wa, impact: 'DEGRADED' }]), [['pune', 'possible', at(15, 1), at(15, 4)]]);
});

test('a degraded circuit does not count as a working path', () => {
  assert.deepEqual(risksOf([A, B], [{ ...wa, impact: 'DEGRADED' }]), [['pune', 'last-path', at(15, 1), at(15, 4)]]);
});

test('the worst state wins when two windows hit the same circuit', () => {
  const degraded = { ...wa, id: 'degraded', impact: 'DEGRADED' };
  assert.deepEqual(risksOf([A], [degraded, wa]), [['pune', 'dark', at(15, 1), at(15, 4)]]);
});

test('work in progress is live; finished or harmless work is not', () => {
  assert.equal(risksOf([A], [{ ...wa, status: 'IN-PROCESS' }])[0][1], 'dark');
  for (const extra of [{ status: 'CANCELLED' }, { status: 'COMPLETED' }, { impact: 'NO-IMPACT' }, { impact: 'REDUCED-REDUNDANCY' }]) {
    assert.deepEqual(risksOf([A], [{ ...wa, ...extra }]), []);
  }
});

test('a shared part carries doubt to a circuit at another site', () => {
  const far = { id: 'far', siteId: 'delhi', dependsOn: ['mile-1'] };
  for (const impact of ['OUTAGE', 'DEGRADED']) {
    const { risks } = findRisks([A, B, C, far], [{ ...wa, impact }]);
    assert.deepEqual(joined(risks), [['delhi', 'possible', at(15, 1), at(15, 4)]]);
    assert.deepEqual(risks[0].causes, [{ circuitId: 'far', windowId: 'wa', certain: false, sharedPartId: 'mile-1' }]);
  }
});

test('doubt does not spread further than the part being worked on', () => {
  // The work is on mile-1. "both" uses mile-1 and mile-2, "next" only mile-2.
  const both = { id: 'both', siteId: 'delhi', dependsOn: ['mile-1', 'mile-2'] };
  const next = { id: 'next', siteId: 'leeds', dependsOn: ['mile-2'] };
  const work = { ...wa, circuitIds: [], partIds: ['mile-1'] };
  assert.deepEqual(risksOf([both, next], [work]), [['delhi', 'dark', at(15, 1), at(15, 4)]]);
});

test('a cause names the part only when the window reached the circuit through one', () => {
  const causesOf = (extra) => findRisks([A], [{ ...wa, ...extra }]).risks[0].causes;
  const cause = { circuitId: 'A', windowId: 'wa', certain: true, sharedPartId: null };
  assert.deepEqual(causesOf({}), [cause]);
  assert.deepEqual(causesOf({ impact: 'DEGRADED' }), [{ ...cause, certain: false }]);
  assert.deepEqual(causesOf({ circuitIds: [], partIds: ['mile-1'] }), [{ ...cause, sharedPartId: 'mile-1' }]);
});

test('causes say which circuits are certainly down', () => {
  const { risks } = findRisks([A, B], [wa, { ...wb, impact: 'DEGRADED' }]);
  const possible = risks.find((risk) => risk.severity === 'possible');
  const certain = Object.fromEntries(possible.causes.map((cause) => [cause.circuitId, cause.certain]));
  assert.deepEqual(certain, { A: true, B: false });
});

test('a risk is unconfirmed while a tentative window is one of its causes', () => {
  const unconfirmedAt = (risks, time) => risks.find((risk) => risk.start <= time && time < risk.end).unconfirmed;
  const { risks } = findRisks([A, B], [wa, { ...wb, status: 'TENTATIVE' }]);
  assert.equal(unconfirmedAt(risks, at(15, 1)), false); // only the confirmed window
  assert.equal(unconfirmedAt(risks, at(15, 3)), true); // both
  assert.equal(unconfirmedAt(risks, at(15, 4)), true); // only the tentative window

  // Also when a confirmed window already takes the same circuit down.
  const maybe = { ...wa, id: 'maybe', status: 'TENTATIVE', impact: 'DEGRADED' };
  assert.equal(unconfirmedAt(findRisks([A], [wa, maybe]).risks, at(15, 2)), true);
});

test('risks are sorted by start, then by site', () => {
  const circuits = ['pune', 'delhi', 'austin'].map((siteId) => ({ id: siteId, siteId }));
  const list = [
    window('late', 'austin', at(16, 1), at(16, 2)),
    window('same-1', 'pune', at(15, 1), at(15, 2)),
    window('same-2', 'delhi', at(15, 1), at(15, 2)),
  ];
  assert.deepEqual(risksOf(circuits, list).map((risk) => risk[0]), ['delhi', 'pune', 'austin']);
});

test('a window that needs review makes its site unknown, not at risk', () => {
  const { risks, unknownSiteIds } = findRisks([A, B], [wa, { ...wb, needsReview: true }]);
  assert.deepEqual(joined(risks), [['pune', 'last-path', at(15, 1), at(15, 4)]]);
  assert.deepEqual(unknownSiteIds, ['pune']);
});

test('unknown sites are found through circuits, parts and shared parts', () => {
  const circuits = [A, { id: 'far', siteId: 'delhi', dependsOn: ['mile-1'] }, { id: 'other', siteId: 'leeds' }];
  const unclear = { ...wa, needsReview: true, start: null, end: null };
  const unknown = (...windows) => findRisks(circuits, windows).unknownSiteIds;
  assert.deepEqual(unknown(wa), []);
  assert.deepEqual(unknown(unclear), ['delhi', 'pune']);
  assert.deepEqual(unknown({ ...unclear, circuitIds: [], partIds: ['mile-1'] }), ['delhi', 'pune']);
  assert.deepEqual(unknown(unclear, { ...unclear, id: 'again', circuitIds: ['other', 'A'] }), ['delhi', 'leeds', 'pune']);
  // Its status and impact make no difference: nobody has checked them yet.
  assert.deepEqual(unknown({ ...unclear, status: 'CANCELLED', impact: 'NO-IMPACT' }), ['delhi', 'pune']);
});

test('blackouts are the risks without the last-path ones', () => {
  const circuits = [A, B, { id: 'far', siteId: 'delhi', dependsOn: ['mile-1'] }];
  const { risks } = findRisks(circuits, [wa, wb]);
  assert.deepEqual(findBlackouts(circuits, [wa, wb]), risks.filter((risk) => risk.severity !== 'last-path'));
});

// --- findFreezeClashes ---

const freeze = { id: 'f1', siteId: 'pune', start: at(15, 2), end: at(15, 10) };

test('a freeze clash is only the overlapping part', () => {
  assert.deepEqual(findFreezeClashes([A, B], [wa], [freeze]), [
    { freezeId: 'f1', windowId: 'wa', siteId: 'pune', start: at(15, 2), end: at(15, 4) },
  ]);
});

test('touching the edge of a freeze is not a clash', () => {
  const before = { ...wa, end: freeze.start };
  const after = { ...wb, start: freeze.end, end: at(15, 12) };
  assert.deepEqual(findFreezeClashes([A, B], [before, after], [freeze]), []);
});

test('even harmless work clashes, but finished or unclear work does not', () => {
  assert.equal(findFreezeClashes([A], [{ ...wa, impact: 'NO-IMPACT' }], [freeze]).length, 1);
  for (const extra of [{ status: 'CANCELLED' }, { status: 'COMPLETED' }, { needsReview: true }, { needsReview: true, start: null, end: null }]) {
    assert.deepEqual(findFreezeClashes([A], [{ ...wa, ...extra }], [freeze]), []);
  }
});

test('a freeze covers its own site, or every site when it names none', () => {
  // The window names only A, but Delhi shares mile-1 with it. Leeds is untouched.
  const circuits = [A, { id: 'far', siteId: 'delhi', dependsOn: ['mile-1'] }, { id: 'other', siteId: 'leeds' }];
  const sitesFor = (siteId) => findFreezeClashes(circuits, [wa], [{ ...freeze, siteId }]).map((clash) => clash.siteId);
  assert.deepEqual(sitesFor('delhi'), ['delhi']);
  assert.deepEqual(sitesFor('leeds'), []);
  assert.deepEqual(sitesFor(null), ['delhi', 'pune']);
  assert.deepEqual(sitesFor(undefined), ['delhi', 'pune']);
});

test('one clash per freeze and window, however many circuits are named', () => {
  const work = { ...wa, circuitIds: ['A', 'B'], partIds: ['mile-1'] };
  const second = { ...freeze, id: 'f2', start: at(15, 3) };
  const clashes = findFreezeClashes([A, B], [work], [second, freeze]);
  assert.deepEqual(clashes.map((clash) => clash.freezeId), ['f1', 'f2']); // sorted by start
});

// --- circuitLevelsAt ---

const up = (circuitId) => ({ circuitId, level: 'up', causes: [] });

test('outage work takes down the circuit it names, and circuits keep their order', () => {
  assert.deepEqual(circuitLevelsAt([B, A, C], [wa], at(15, 1)), [
    up('B'),
    { circuitId: 'A', level: 'down', causes: [{ circuitId: 'A', windowId: 'wa', certain: true, sharedPartId: null }] },
    up('C'),
  ]);
});

test('outage work on a part takes down every circuit that uses it', () => {
  const far = { id: 'far', siteId: 'delhi', dependsOn: ['mile-1'] };
  const work = { ...wa, circuitIds: [], partIds: ['mile-1'] };
  const down = (circuitId) => ({
    circuitId, level: 'down', causes: [{ circuitId, windowId: 'wa', certain: true, sharedPartId: 'mile-1' }],
  });
  assert.deepEqual(circuitLevelsAt([A, B, far], [work], at(15, 2)), [down('A'), up('B'), down('far')]);
});

test('a circuit that shares a part with the named one is possibly down, also at another site', () => {
  const near = { ...B, dependsOn: ['mile-1'] };
  const far = { id: 'far', siteId: 'delhi', dependsOn: ['mile-1'] };
  const levels = circuitLevelsAt([A, near, far, { id: 'bare', siteId: 'pune' }], [wa], at(15, 2));
  const possible = (circuitId) => ({
    circuitId, level: 'possible', causes: [{ circuitId, windowId: 'wa', certain: false, sharedPartId: 'mile-1' }],
  });
  assert.equal(levels[0].level, 'down');
  assert.deepEqual(levels.slice(1), [possible('B'), possible('far'), up('bare')]);
});

test('degraded work makes a circuit possible, however it reaches it', () => {
  const far = { id: 'far', siteId: 'delhi', dependsOn: ['mile-1'] };
  const reach = (fields) => circuitLevelsAt([A, far], [{ ...wa, impact: 'DEGRADED', ...fields }], at(15, 2))
    .map(({ level, causes }) => [level, ...causes.map((cause) => [cause.certain, cause.sharedPartId])]);
  assert.deepEqual(reach({}), [['possible', [false, null]], ['possible', [false, 'mile-1']]]);
  assert.deepEqual(reach({ circuitIds: [], partIds: ['mile-1'] }), [['possible', [false, 'mile-1']], ['possible', [false, 'mile-1']]]);
});

test('harmless, finished or unclear work leaves a circuit up', () => {
  for (const extra of [
    { impact: 'NO-IMPACT' }, { impact: 'REDUCED-REDUNDANCY' }, { status: 'CANCELLED' }, { status: 'COMPLETED' },
    { needsReview: true }, { needsReview: true, start: null, end: null },
  ]) {
    assert.deepEqual(circuitLevelsAt([A], [{ ...wa, ...extra }], at(15, 2)), [up('A')]);
  }
});

test('a circuit is down from the exact start until just before the exact end', () => {
  const levels = [wa.start - 1, wa.start, wa.end - 1, wa.end].map((time) => circuitLevelsAt([A], [wa], time)[0].level);
  assert.deepEqual(levels, ['up', 'down', 'down', 'up']);
});

test('the worst level wins, and every live window that hits the circuit is a cause', () => {
  const degraded = { ...wa, id: 'degraded', impact: 'DEGRADED' };
  const later = { ...wa, id: 'later', start: at(15, 3) };
  for (const windows of [[degraded, wa, later, wb], [wb, later, wa, degraded]]) {
    const [{ level, causes }] = circuitLevelsAt([A, B], windows, at(15, 2));
    assert.equal(level, 'down');
    assert.deepEqual(causes.map((cause) => [cause.windowId, cause.certain]).sort(), [['degraded', false], ['wa', true]]);
  }
});
