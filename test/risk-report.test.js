import { test } from 'node:test';
import assert from 'node:assert/strict';
import { reportNetwork, reportWork } from '../src/core/risk-report.js';
import { periodLabel } from '../src/core/time.js';
import { demoPortfolio } from '../src/demo/portfolio.js';

const HOUR = 60 * 60 * 1000;
const now = Date.UTC(2026, 11, 14, 9);
const on = (day, hour) => Date.UTC(2026, 11, day, hour);

// The demo portfolio, with some fields of its windows changed.
function demo(changes = {}) {
  const portfolio = demoPortfolio(now);
  for (const window of portfolio.windows) Object.assign(window, changes[window.id]);
  return portfolio;
}
const report = (portfolio, options) => reportNetwork(portfolio, { now, ...options });
const levels = ({ sites }) => sites.map(({ site, level }) => [site, level]);
const hasRisk = (entry, ...words) => assert.ok(
  entry.risks.some((risk) => words.every((word) => risk.includes(word))), `${words}\n${entry.risks.join('\n')}`,
);

test('the demo: headline, worst site first, each risk in local time with its reasons', () => {
  const portfolio = demo();
  portfolio.sites.reverse();
  const before = structuredClone(portfolio);
  const result = report(portfolio);
  assert.match(result.headline, /1 dark, 1 possibly dark, 5 last-path hours/);
  assert.match(result.headline, /\b14\b/);
  assert.deepEqual(levels(result), [['Pune store', 'Dark'], ['Leeds depot', 'Possibly dark'], ['Austin clinic', 'Last path']]);
  assert.deepEqual([result.safeSites, result.reviews], [0, []]);
  const [pune, leeds, austin] = result.sites;
  hasRisk(pune, periodLabel({ start: on(16, 19), end: on(16, 21) }, 'Asia/Kolkata'), 'MX-1234', 'CHG-55120');
  hasRisk(leeds, periodLabel({ start: on(18, 23), end: on(19, 2) }, 'Europe/London'), 'MX-1301', 'Mill Lane duct');
  hasRisk(austin, periodLabel({ start: on(20, 7), end: on(20, 9) }, 'America/Chicago'), 'MX-1340', 'CHG-55203');
  assert.deepEqual(portfolio, before);
});

test('only the asked days count, and a safe site is only counted unless asked for', () => {
  const soon = report(demo(), { days: 3 });
  assert.match(soon.headline, /1 dark, 0 possibly dark, 3 last-path hours/);
  assert.match(soon.headline, /\b3 days/);
  assert.deepEqual([levels(soon), soon.safeSites], [[['Pune store', 'Dark']], 2]);
  assert.deepEqual(levels(report(demo(), { days: 3, siteName: 'Leeds depot' })), [['Leeds depot', 'OK']]);
});

test('a notice in review is listed with its ticket, not counted, and makes its site unknown', () => {
  for (const times of [{}, { start: null, end: null }]) {
    const result = report(demo({ w1: { needsReview: true, issueKey: 'NET-7', ...times } }));
    assert.match(result.headline, /\b0 dark, 1 possibly dark/);
    assert.equal(result.reviews.length, 1);
    assert.match(result.reviews[0], /NET-7/);
    assert.deepEqual(levels(result), [['Leeds depot', 'Possibly dark'], ['Pune store', 'Unknown'], ['Austin clinic', 'Last path']]);
  }
});

test('a site is found by its exact name, or by a part that fits only one', () => {
  for (const siteName of ['PUNE STORE', 'pune']) assert.deepEqual(levels(report(demo(), { siteName })), [['Pune store', 'Dark']]);
  const portfolio = demo();
  portfolio.sites.push({ ...portfolio.sites[1], id: 'pune-2', name: 'Pune' });
  portfolio.circuits.push({ id: 'p2', siteId: 'pune-2', carrier: 'Harbor Networks', ref: 'HN-PUN-9', dependsOn: [] });
  assert.deepEqual(levels(report(portfolio, { siteName: 'pune' })), [['Pune', 'OK']]);
  for (const siteName of ['Oslo', 'e']) { // none, several
    const { note, knownSites, ...rest } = report(demo(), { siteName });
    assert.ok(note.trim());
    assert.ok(knownSites.includes('Pune store') && knownSites.includes('Leeds depot'));
    assert.deepEqual(rest, {});
  }
});

test('no sites at all gives only a note', () => {
  for (const siteName of ['', 'Pune']) {
    const { note, ...rest } = report({ sites: [], parts: [], circuits: [], windows: [], freezes: [] }, { siteName });
    assert.ok(note.trim());
    assert.deepEqual(rest, {});
  }
});

test('reportWork: one entry per id, in order, with the sites it reaches', () => {
  const entries = reportWork(demo(), ['w3', 'w1'], now);
  assert.deepEqual(entries.map(levels), [[['Leeds depot', 'Possibly dark']], [['Pune store', 'Dark']]]);
  const [w3, w1] = entries;
  assert.match(w3.maintenance, /MX-1301/);
  assert.match(w1.maintenance, /MX-1234/);
  assert.ok(!w1.note);
  // `workRuns` is the whole work; the risk is only the part in which Pune is dark.
  assert.equal(w1.sites[0].workRuns, periodLabel({ start: on(16, 18), end: on(16, 21) }, 'Asia/Kolkata'));
  hasRisk(w1.sites[0], periodLabel({ start: on(16, 19), end: on(16, 21) }, 'Asia/Kolkata'), 'CHG-55120');
});

test('reportWork: a freeze the work overlaps is a risk', () => {
  const risksOf = (end) => reportWork(demo({ w2: { end } }), ['w2'], now)[0].sites[0].risks.join('\n');
  assert.match(risksOf(on(17, 1)), /Quarter-end sales/);
  assert.doesNotMatch(risksOf(on(17, 0)), /Quarter-end sales/); // only touches
});

test('reportWork: a note when there is nothing to warn about', () => {
  for (const fields of [{ status: 'CANCELLED' }, { status: 'COMPLETED' }, { start: now - 2 * HOUR, end: now - HOUR }, { id: 'other' }]) {
    const [entry, ...rest] = reportWork(demo({ w1: fields }), ['w1'], now);
    assert.deepEqual([rest, entry.sites], [[], []]);
    assert.ok(entry.note.trim());
  }
});
