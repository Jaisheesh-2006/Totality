import { test } from 'node:test';
import assert from 'node:assert/strict';
import { matchRefs, namesKnownRef } from '../src/core/match-refs.js';

const circuits = [
  { id: 'c1', siteId: 's1', carrier: 'Northwind Fiber', ref: 'NW-LEE-014', dependsOn: [] },
  { id: 'c2', siteId: 's1', carrier: 'Bluepeak Telecom', ref: 'SAME-01', dependsOn: [] },
  { id: 'c3', siteId: 's2', carrier: 'Harbor Networks', ref: 'same - 01', dependsOn: [] },
  { id: 'c4', siteId: 's2', carrier: 'Harbor Networks', ref: 'HN-7', dependsOn: [] },
  { id: 'c5', siteId: 's2', carrier: 'Harbor Networks', ref: 'HN.(A+B)*1', dependsOn: [] },
];
const parts = [
  { id: 'p1', name: 'Canal Street duct', ref: 'DUCT-7', kind: 'other' },
  { id: 'p2', name: 'Hub', ref: null, kind: 'hub' },
  { id: 'p3', name: 'Exchange', ref: 'HN-7', kind: 'hub' },
];
const SAME = ['c2', 'c3'];

test('each reference leads to its circuits and shared parts', () => {
  // [refs, circuit ids, part ids, the references that need a problem]
  for (const [refs, circuitIds, partIds, unclear] of [
    [[], [], [], []],
    [['NW-LEE-014'], ['c1'], [], []],
    [[' nw - lee-0 14 '], ['c1'], [], []],
    [['duct-7'], [], ['p1'], []],
    [['NW-LEE-014', 'DUCT-7'], ['c1'], ['p1'], []],
    [['NW-LEE-014', 'nw-lee-014'], ['c1'], [], []],
    [['XX-404'], [], [], ['XX-404']],
    [['NW-LEE-01'], [], [], ['NW-LEE-01']],
    [['NW-LEE-014', 'XX-404', 'YY-404'], ['c1'], [], ['XX-404', 'YY-404']],
    [['SAME-01'], SAME, [], ['SAME-01']], // two circuits
    [['HN-7'], ['c4'], ['p3'], ['HN-7']], // a circuit and a part
    [['null'], [], [], ['null']],
    [[''], [], [], ['']],
    [['   '], [], [], ['']],
  ]) {
    const label = JSON.stringify(refs);
    const found = matchRefs(refs, circuits, parts);
    assert.deepEqual(found.circuitIds.toSorted(), circuitIds, label);
    assert.deepEqual(found.partIds.toSorted(), partIds, label);
    assert.equal(found.problems.length, unclear.length, `${label}: ${found.problems}`);
    unclear.forEach((ref, i) => assert.ok(found.problems[i].includes(ref), `${label}: ${found.problems[i]}`));
  }
});

test('ids are not repeated when an unclear reference is given twice', () => {
  assert.deepEqual(matchRefs(['SAME-01', 'same-01'], circuits, parts).circuitIds.toSorted(), SAME);
});

test('a known reference is spotted in text only as a whole word', () => {
  for (const [text, expected] of [
    ['Work on NW-LEE-014 tonight', true],
    ['nw-lee-014', true],
    ['Circuit:NW-LEE-014.', true],
    ['line one\nNW-LEE-014\nline three', true],
    ['The DUCT-7, near the canal', true],
    ['NW-LEE-0145', false],
    ['XNW-LEE-014', false],
    ['NW-LEE-0145 and also NW-LEE-014', true],
    ['HN-7 is down', false], // too short to be sure
    ['null', false],
    ['HN.(A+B)*1 is down', true],
    ['HNx(A+B)*1 is down', false],
    ['HN.AAB1 is down', false],
    ['Your invoice is ready', false],
    ['', false],
  ]) {
    assert.equal(namesKnownRef(text, circuits, parts), expected, text);
  }
  assert.equal(namesKnownRef('NW-LEE-014', [], []), false);
});

test('references of exactly 5 characters count, shorter ones do not', () => {
  const only = (ref) => [{ ...circuits[0], ref }];
  assert.equal(namesKnownRef('see AB-12 now', only('AB-12'), []), true);
  assert.equal(namesKnownRef('see AB-1 now', only('AB-1'), []), false);
});
