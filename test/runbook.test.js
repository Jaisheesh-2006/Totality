import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildRunbook } from '../src/core/runbook.js';
import { periodLabel } from '../src/core/time.js';
import { demoPortfolio } from '../src/demo/portfolio.js';

const HOUR = 60 * 60 * 1000;
const now = Date.UTC(2026, 11, 14, 9, 7);
const options = { issueKey: 'NET-42', ticketUrl: 'https://example.test/browse/NET-42', now };
const NO_LINE = 'no line is sure to stay up';
const BLANK = '________';
const [w1, w2, w3, w4, w5] = demoPortfolio(now).windows;

// Frozen all the way down, so every test also fails if the portfolio is changed.
function deepFreeze(value) {
  if (value && typeof value === 'object') Object.values(Object.freeze(value)).forEach(deepFreeze);
  return value;
}
// The demo portfolio after `change` was made to it.
function demo(change = () => {}) {
  const portfolio = demoPortfolio(now);
  change(portfolio);
  return portfolio;
}
const withWindow = (id, fields) => demo((p) => Object.assign(p.windows.find((w) => w.id === id), fields));
const build = (portfolio, id, extra) => buildRunbook(deepFreeze(portfolio), id, { ...options, ...extra });

const textNodes = (node) => (node.type === 'text' ? [node] : (node.content ?? []).flatMap(textNodes));
const textOf = (node) => textNodes(node).map((n) => n.text).join('');

// { 'The work': ['line', ...], ... }: one line per paragraph or list item, in reading order.
function sectionsOf({ content }) {
  const sections = {};
  let lines = [];
  for (const node of content) {
    if (node.type === 'heading') sections[textOf(node)] = lines = [];
    else lines.push(...(node.type === 'paragraph' ? [node] : node.content).map(textOf));
  }
  return sections;
}
const sections = (portfolio, id) => sectionsOf(build(portfolio, id));
function siteLines(portfolio, id, site) {
  const found = Object.entries(sections(portfolio, id)).find(([heading]) => heading.startsWith(`${site}: `));
  assert.ok(found, `a section for ${site}`);
  return found[1];
}
function has(lines, ...expected) {
  for (const text of expected) assert.ok(lines.join('\n').includes(text), `"${text}" in:\n${lines.join('\n')}`);
}
function hasNot(lines, ...unexpected) {
  for (const text of unexpected) assert.ok(!lines.join('\n').includes(text), `no "${text}" in:\n${lines.join('\n')}`);
}
function circuitLine(lines, start) {
  const found = lines.filter((line) => line.startsWith(`${start}: `));
  assert.equal(found.length, 1, `one line for ${start} in:\n${lines.join('\n')}`);
  return found;
}
// The steps under "Before" that name one site.
function beforeSteps(portfolio, id, site) {
  const found = sections(portfolio, id).Before.filter((line) => line.includes(site));
  assert.ok(found.length > 0, `a step for ${site}`);
  return found;
}

test('the content is made of valid document nodes', () => {
  for (const id of ['w1', 'w3', 'w4', 'w6']) {
    const { content } = build(demo(), id);
    for (const node of content) {
      assert.ok(['paragraph', 'heading', 'bulletList', 'orderedList'].includes(node.type), node.type);
      if (node.type === 'heading') assert.equal(node.attrs.level, 2);
      if (node.type.endsWith('List')) {
        assert.ok(node.content.length > 0);
        for (const item of node.content) {
          assert.equal(item.type, 'listItem');
          assert.ok(item.content.length > 0 && item.content.every((n) => n.type === 'paragraph'));
        }
      }
    }
    for (const { text } of content.flatMap(textNodes)) assert.ok(typeof text === 'string' && text.length > 0);
  }
});

test('the first paragraph says when it was written and links to the ticket', () => {
  const [first] = build(demo(), 'w1').content;
  assert.equal(first.type, 'paragraph');
  has([textOf(first)], '09:07', 'UTC');
  const link = textNodes(first).find((node) => node.text === 'NET-42').marks.find((mark) => mark.type === 'link');
  assert.equal(link.attrs.href, options.ticketUrl);
});

test('demo stories: headings, risk period and lines', () => {
  const stories = [
    { id: 'w1', site: 'Pune store', level: 'Dark', zone: 'Asia/Kolkata', risk: { start: w2.start, end: w1.end }, up: [NO_LINE],
      lines: { 'BP-PUN-8810 (Bluepeak Telecom)': ['Not part of this work'], 'NW-PUN-105 (Northwind Fiber)': [] } },
    { id: 'w2', site: 'Pune store', level: 'Dark', zone: 'Asia/Kolkata', risk: { start: w2.start, end: w1.end }, up: [NO_LINE],
      lines: { 'NW-PUN-105 (Northwind Fiber)': ['Not part of this work'], 'BP-PUN-8810 (Bluepeak Telecom)': [] } },
    { id: 'w3', site: 'Leeds depot', level: 'Possibly dark', zone: 'Europe/London', risk: w3, up: [NO_LINE],
      lines: { 'HN-LEE-240 (Harbor Networks)': ['Might stop too', 'Mill Lane duct'], 'NW-LEE-140 (Northwind Fiber)': [] } },
    { id: 'w4', site: 'Austin clinic', level: 'Last path', zone: 'America/Chicago', risk: { start: w5.start, end: w4.end }, up: ['HN-AUS-402'],
      lines: { 'BP-AUS-118 (Bluepeak Telecom)': ['Not part of this work'], 'HN-AUS-402 (Harbor Networks)': ['Not part of this work'], 'NW-AUS-031 (Northwind Fiber)': [] } },
  ];
  for (const { id, site, level, zone, risk, up, lines } of stories) {
    const all = sections(demo(), id);
    assert.deepEqual(Object.keys(all), ['The work', `${site}: ${level}`, 'Before', 'After', 'If it goes wrong', 'Who to call']);
    const own = all[`${site}: ${level}`];
    has(own, periodLabel(risk, zone));
    hasNot(own, 'review', 'Quarter-end sales');
    for (const [start, expected] of Object.entries(lines)) {
      const line = circuitLine(own, start);
      has(line, ...expected);
      if (!expected.length) hasNot(line, 'Not part of this work', 'Might stop too');
    }
    has(beforeSteps(demo(), id, site), ...up);
  }
  hasNot(beforeSteps(demo(), 'w4', 'Austin clinic'), NO_LINE, 'BP-AUS-118', 'NW-AUS-031');
});

test('a site that keeps two lines is OK, and other sites are never mentioned', () => {
  assert.ok('Austin clinic: OK' in sections(demo(), 'w6'));
  const { sites, circuits } = demo();
  const others = [...sites.filter((s) => s.id !== 'pune').map((s) => s.name), ...circuits.filter((c) => c.siteId !== 'pune').map((c) => c.ref)];
  hasNot(build(demo(), 'w1').content.map(textOf), ...others);
});

test('work at three sites: worst first, every time zone, a step and a contact each', () => {
  const all = sections(withWindow('w1', { circuitIds: ['aus-1', 'aus-2', 'lee-1', 'pun-1'] }), 'w1');
  assert.deepEqual(Object.keys(all).slice(1, 4), ['Pune store: Dark', 'Leeds depot: Possibly dark', 'Austin clinic: Last path']);
  has(all['The work'], ...['Asia/Kolkata', 'Europe/London', 'America/Chicago', 'UTC'].map((zone) => periodLabel(w1, zone)));
  for (const site of ['Pune store', 'Leeds depot', 'Austin clinic']) {
    has(all.Before, site);
    has(all['Who to call'], site);
  }
});

test('the work has the carrier, reference, impact and whether it is confirmed', () => {
  has(sections(demo(), 'w1')['The work'], 'Northwind Fiber', 'MX-1234');
  const impacts = ['OUTAGE', 'DEGRADED', 'NO-IMPACT', 'REDUCED-REDUNDANCY'];
  const texts = impacts.map((impact) => sections(withWindow('w1', { impact }), 'w1')['The work'].join('\n'));
  assert.equal(new Set(texts).size, impacts.length, 'every impact reads differently');
  for (const status of ['CONFIRMED', 'IN-PROCESS', 'TENTATIVE']) {
    const check = status === 'TENTATIVE' ? has : hasNot;
    check(sections(withWindow('w1', { status }), 'w1')['The work'], 'has not confirmed');
  }
});

test('a change freeze is named only when the work overlaps it', () => {
  const lines = (siteId, start, id = 'w1') =>
    siteLines(demo((p) => p.freezes.push({ id: 'f', siteId, start, end: start + HOUR, reason: 'Diwali sales' })), id, 'Pune store');
  for (const siteId of ['pune', null]) has(lines(siteId, w1.start + HOUR), 'Diwali sales');
  hasNot(lines('leeds', w1.start), 'Diwali sales');
  hasNot(lines('pune', w1.end), 'Diwali sales'); // only touches
});

test('another notice that needs review is mentioned at its own site', () => {
  const lines = (fields) => siteLines(demo((p) => p.windows.push({ ...w2, id: 'r', needsReview: true, ...fields })), 'w1', 'Pune store').join('\n');
  assert.match(lines({}), /review/i);
  assert.match(lines({ start: null, end: null }), /review/i);
  assert.doesNotMatch(lines({ circuitIds: ['lee-1'] }), /review/i);
});

test('work without impact does not spread through a shared part', () => {
  for (const impact of ['NO-IMPACT', 'REDUCED-REDUNDANCY']) {
    const portfolio = withWindow('w3', { impact });
    const line = circuitLine(siteLines(portfolio, 'w3', 'Leeds depot'), 'HN-LEE-240 (Harbor Networks)');
    has(line, 'Not part of this work');
    hasNot(line, 'Might stop too');
    has(beforeSteps(portfolio, 'w3', 'Leeds depot'), 'HN-LEE-240');
  }
});

test('a line stays up only if no other work can stop it at any moment', () => {
  // w4 stops NW-AUS-031 from 06:00 to 09:00. `other` is work on BP-AUS-118.
  const step = (other, change = () => {}) => beforeSteps(demo((p) => {
    p.windows = [p.windows.find((w) => w.id === 'w4'), { ...w5, start: w4.start + HOUR, end: w4.end - HOUR, ...other }];
    change(p);
  }), 'w4', 'Austin clinic');

  for (const other of [
    {}, { end: w4.end + HOUR }, { start: w4.start - HOUR }, { start: w4.end - 60_000 },
    { impact: 'DEGRADED' }, { status: 'TENTATIVE' }, { status: 'IN-PROCESS' },
  ].map((fields) => ({ ...fields, ...(fields.start === w4.end - 60_000 && { end: w4.end + HOUR }) }))) {
    hasNot(step(other), 'BP-AUS-118', NO_LINE);
    has(step(other), 'HN-AUS-402');
  }
  for (const other of [
    { start: w4.end, end: w4.end + HOUR }, { start: w4.start - HOUR, end: w4.start },
    { status: 'CANCELLED' }, { status: 'COMPLETED' }, { impact: 'NO-IMPACT' }, { impact: 'REDUCED-REDUNDANCY' },
  ]) has(step(other), 'BP-AUS-118', 'HN-AUS-402');

  // The other two lines share a duct, so work on one of them may stop both.
  const shared = step({}, (p) => p.circuits.filter((c) => c.siteId === 'austin' && c.id !== 'aus-1').forEach((c) => c.dependsOn.push('leeds-duct')));
  has(shared, NO_LINE);
  hasNot(shared, 'BP-AUS-118', 'HN-AUS-402');
});

test('a line that an unreviewed notice reaches is never sure to stay up, whatever its times are', () => {
  // w4 stops NW-AUS-031. `onDuct` are the lines in a new duct, `notice` is what the unclear notice names.
  const cases = [
    { name: 'the line', onDuct: [], notice: { circuitIds: ['aus-2'] }, up: ['HN-AUS-402'], notUp: ['BP-AUS-118', NO_LINE] },
    { name: 'its part', onDuct: ['aus-2'], notice: { circuitIds: [], partIds: ['duct'] }, up: ['HN-AUS-402'], notUp: ['BP-AUS-118', NO_LINE] },
    { name: 'a line in the same duct', onDuct: ['aus-2', 'aus-3'], notice: { circuitIds: ['aus-3'] }, up: [NO_LINE], notUp: ['BP-AUS-118', 'HN-AUS-402'] },
    { name: 'a line elsewhere', onDuct: [], notice: { circuitIds: ['pun-1'] }, up: ['BP-AUS-118', 'HN-AUS-402'], notUp: [NO_LINE] },
  ];
  const far = w4.end + 90 * 24 * HOUR;
  for (const times of [{ start: w4.start, end: w4.end }, { start: null, end: null }, { start: far, end: far + HOUR }]) {
    for (const { name, onDuct, notice, up, notUp } of cases) {
      const steps = beforeSteps(demo((p) => {
        p.parts.push({ id: 'duct', name: 'Elm Street duct', ref: 'ESD-01', kind: 'last-mile' });
        p.circuits.filter((c) => onDuct.includes(c.id)).forEach((c) => c.dependsOn.push('duct'));
        p.windows = [w4, { ...w5, id: 'r', needsReview: true, ...notice, ...times }];
      }), 'w4', 'Austin clinic').map((step) => `[${name}, start ${times.start}] ${step}`);
      has(steps, ...up);
      hasNot(steps, ...notUp);
    }
  }
});

test('contacts are blanks for a person to fill in', () => {
  const all = sections(demo(), 'w1');
  for (const heading of ['If it goes wrong', 'Who to call']) {
    assert.ok(all[heading].length > 0);
    for (const line of all[heading]) assert.ok(line.endsWith(BLANK), line);
    assert.doesNotMatch(all[heading].join('\n'), /\d[\d ()-]{5,}\d/); // no phone number
  }
  has(all['Who to call'], 'Northwind Fiber', 'Pune store');
});

test('the title is unique per minute and fits in 255 characters', () => {
  const title = (portfolio, extra) => build(portfolio, 'w1', extra).title;
  assert.ok(title(demo()).startsWith('Runbook NET-42, '));
  has([title(demo())], '09:07', 'Northwind Fiber', 'MX-1234');
  assert.notEqual(title(demo()), title(demo(), { now: now + 60_000 }));
  const long = withWindow('w1', { maintenanceId: 'X'.repeat(400) });
  assert.ok(title(long).length <= 255);
  assert.ok(title(long).startsWith('Runbook NET-42, '));
  assert.notEqual(title(long), title(long, { now: now + 60_000 }));
});

test('no runbook for work that is unknown, unclear, over or about nothing we know', () => {
  assert.equal(build(demo(), 'nope'), null);
  for (const fields of [
    { needsReview: true }, { needsReview: true, start: null, end: null }, { status: 'CANCELLED' }, { status: 'COMPLETED' },
    { circuitIds: [] }, { circuitIds: ['nope'] }, { circuitIds: [], partIds: ['nope'] },
  ]) assert.equal(build(withWindow('w1', fields), 'w1'), null, JSON.stringify(fields));
});

test('the facts change with the plan, not with the clock', () => {
  const facts = (portfolio, extra) => build(portfolio, 'w1', extra).facts;
  const add = (list, item) => demo((p) => p[list].push(item));
  const base = facts(demo());
  assert.equal(typeof base, 'string');
  for (const time of [now + 60_000, w1.start + HOUR, w1.end + 48 * HOUR]) assert.equal(facts(demo(), { now: time }), base);
  assert.equal(facts(demo(), { ticketUrl: 'https://example.test/other' }), base);
  assert.equal(facts(add('windows', { ...w1, id: 'x', circuitIds: ['aus-2'] })), base); // an unrelated site

  const changed = {
    start: withWindow('w1', { start: w1.start + HOUR / 2 }),
    end: withWindow('w1', { end: w1.end + HOUR / 2 }),
    impact: withWindow('w1', { impact: 'DEGRADED' }),
    status: withWindow('w1', { status: 'TENTATIVE' }),
    circuits: withWindow('w1', { circuitIds: ['pun-1', 'pun-2'] }),
    clash: demo((p) => { p.windows = p.windows.filter((w) => w.id !== 'w2'); }), // w2 is the clash
    freeze: add('freezes', { id: 'f', siteId: 'pune', start: w1.start, end: w1.end, reason: 'Diwali sales' }),
    review: add('windows', { ...w2, id: 'r', needsReview: true }),
  };
  for (const [name, portfolio] of Object.entries(changed)) assert.notEqual(facts(portfolio), base, name);
});

test('markup in a notice stays plain text', () => {
  const provider = '<script>alert(1)</script> & Co';
  const nodes = build(withWindow('w1', { provider }), 'w1').content.flatMap(textNodes);
  assert.ok(nodes.some((node) => node.text.includes(provider)));
});
