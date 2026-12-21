import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CSV_COLUMNS, MAX_ROWS, readNetworkCsv } from '../src/core/network-csv.js';

const HEADER = 'site,time zone,allowed from,allowed to,carrier,reference,shared parts';
const OSLO = 'Oslo,Europe/Oslo,22,5';
const saved = () => ({
  sites: [{ id: 's1', name: 'Pune Office', timeZone: 'Asia/Kolkata', allowedFrom: 22, allowedTo: 5 }],
  parts: [{ id: 'p1', name: 'Hub North', ref: 'HN', kind: 'hub' }],
  circuits: [{ id: 'c1', siteId: 's1', carrier: 'Nordwave', ref: 'NW-1', dependsOn: ['p1'] }],
  windows: [],
  freezes: [],
});

const read = (text, portfolio = saved()) => {
  let next = 0;
  return readNetworkCsv(text, portfolio, () => `new-${next += 1}`);
};
const rows = (...lines) => read([HEADER, ...lines].join('\n'));
const counts = ({ sites, parts, circuits }) => [sites.length, parts.length, circuits.length];
const lines = (result) => result.rejected.map(({ line }) => line);
const clean = (result, expected) => {
  assert.deepEqual(result.rejected, []);
  assert.deepEqual(counts(result), expected);
};

test('rows build new sites, parts and circuits, and reuse known ones', () => {
  const result = rows(
    `${OSLO},Nordwave,NW-2,Hub North; Duct 9`,
    'OSLO ,Europe/Oslo,22,5,Bluefin,NW-2,duct9;HUB north;Duct 9',
    'pune office,Asia/Calcutta,22,5,Bluefin,BF-1,',
  );
  clean(result, [1, 1, 3]);
  const { sites: [oslo], parts: [duct], circuits } = result;
  assert.deepEqual(oslo, { id: oslo.id, name: 'Oslo', timeZone: 'Europe/Oslo', allowedFrom: 22, allowedTo: 5 });
  assert.deepEqual(duct, { id: duct.id, name: 'Duct 9', ref: null, kind: 'other' });
  assert.deepEqual(circuits.map(({ id, dependsOn, ...rest }) => ({ ...rest, dependsOn: dependsOn.toSorted() })), [
    { siteId: oslo.id, carrier: 'Nordwave', ref: 'NW-2', dependsOn: [duct.id, 'p1'].sort() },
    { siteId: oslo.id, carrier: 'Bluefin', ref: 'NW-2', dependsOn: [duct.id, 'p1'].sort() },
    { siteId: 's1', carrier: 'Bluefin', ref: 'BF-1', dependsOn: [] },
  ]);
  const ids = [oslo, duct, ...circuits].map(({ id }) => id);
  assert.ok(ids.every(Boolean));
  assert.equal(new Set(ids).size, 5);
});

test('reads the usual spreadsheet formats', () => {
  clean(read(`${CSV_COLUMNS.join(',')}\n${OSLO},Nordwave,NW-2,Duct 9`), [1, 1, 1]);
  clean(read(`\uFEFF${HEADER}\r\n${OSLO},Nordwave,NW-2,Duct 9\r\n`), [1, 1, 1]);
  clean(read(`,,,,,,\n,,,,,,\n${HEADER}\n${OSLO},Nordwave,NW-2,Duct 9`), [1, 1, 1]);
  clean(read(' Shared Parts,REFERENCE,carrier,Allowed To,Allowed  From,TimeZone,Site\nDuct 9,NW-2,Nordwave,5,22,Europe/Oslo,Oslo'), [1, 1, 1]);

  const tabs = read(`${HEADER}\n${OSLO},Nordwave,NW-2,Duct 9`.replaceAll(',', '\t').replace('Nordwave', 'Nord, Wave'));
  clean(tabs, [1, 1, 1]);
  assert.equal(tabs.circuits[0].carrier, 'Nord, Wave');

  const quoted = rows(`${OSLO},"Nord, ""Wave""",NW-2,"Duct 8;\nDuct 9"`);
  clean(quoted, [1, 2, 1]);
  assert.equal(quoted.circuits[0].carrier, 'Nord, "Wave"');
  assert.deepEqual(quoted.parts.map(({ name }) => name).sort(), ['Duct 8', 'Duct 9']);
});

test('a rejected row adds nothing and the good rows stay', () => {
  for (const bad of [
    ',Europe/Rome,22,5,Nordwave,NW-9,Duct 1', // no site
    'Rome,IST,22,5,Nordwave,NW-9,Duct 1', // bad time zone
    'Rome,Europe/Rome,24,5,Nordwave,NW-9,Duct 1', // bad hour
    'Rome,Europe/Rome,22,,Nordwave,NW-9,Duct 1', // no hour
    'Rome,Europe/Rome,22,5,,NW-9,Duct 1', // no carrier
    'Rome,Europe/Rome,22,5,Nordwave,,Duct 1', // no reference
    'Rome,Europe/Rome,22,5,nordwave,nw-1,Duct 1', // circuit already saved
    'Rome,Europe/Rome,22,5,nordwave,nw - 2,Duct 1', // circuit earlier in the file
    'Rome,Europe/Rome,22,5,Nordwave,NW-9,Duct 1,extra', // too many cells
    `Rome,Europe/Rome,22,5,Nordwave,NW-9,Duct 1;${'x'.repeat(101)}`, // part name too long
    'Pune Office,Europe/Rome,22,5,Nordwave,NW-9,Duct 1', // saved site, other time zone
    'Pune Office,Asia/Kolkata,21,5,Nordwave,NW-9,Duct 1', // saved site, other hours
    'oslo,Europe/Oslo,22,6,Nordwave,NW-9,Duct 1', // site earlier in the file, other hours
  ]) {
    const result = rows(`${OSLO},Nordwave,NW-2,`, bad, 'Rome,Europe/London,1,2,Nordwave,NW-3,');
    assert.deepEqual(lines(result), [3], bad);
    assert.ok(typeof result.rejected[0].reason === 'string' && result.rejected[0].reason, bad);
    // The last row may still set up Rome in its own way.
    assert.deepEqual(result.sites.map(({ name, timeZone }) => [name, timeZone]), [['Oslo', 'Europe/Oslo'], ['Rome', 'Europe/London']], bad);
    assert.deepEqual(result.parts, [], bad);
    assert.deepEqual(result.circuits.map(({ ref }) => ref), ['NW-2', 'NW-3'], bad);
  }
});

test('line numbers count empty lines and line breaks inside quotes', () => {
  const bad = 'Rome,IST,22,5,Nordwave,NW-9,';
  for (const newline of ['\n', '\r\n']) {
    const text = [HEADER, '', bad, `${OSLO},Nordwave,NW-2,"Duct 8;`, 'Duct 9"', '', bad, `Rome,IST,22,5,Nordwave,NW-9,"Duct 1;`, '"', bad];
    const result = read(text.join(newline));
    assert.deepEqual(lines(result), [3, 7, 8, 10]);
    assert.deepEqual(counts(result), [1, 2, 1]);
  }
});

test('an unusable file is refused as a whole', () => {
  const many = (count) => [HEADER, ...Array.from({ length: count }, (_, i) => `${OSLO},Nordwave,X-${i},`)].join('\n');
  assert.equal(MAX_ROWS, 1000);
  clean(read(many(1000)), [1, 0, 1000]);
  // Separators, empty quotes and line breaks, but no content in any cell.
  const blank = ['', ',,', ',,,,,,\n,,,,,,', ' , ,\r\n', '\t\t\t', '""', '"",""\n', '\uFEFF,,'];
  for (const text of blank) {
    assert.doesNotThrow(() => assert.match(read(text).rejected[0].reason, /nothing to import/i), JSON.stringify(text));
  }
  for (const text of [
    ...blank, ' \n\n', HEADER, `${HEADER}\n\n`, many(1001),
    `${HEADER}\n${OSLO},Nordwave,NW-2,\n${OSLO},Nordwave,"NW-3,`,
  ]) {
    const result = read(text);
    assert.deepEqual(counts(result), [0, 0, 0], text.slice(0, 200));
    assert.equal(result.rejected.length, 1, text.slice(0, 200));
    assert.ok(result.rejected[0].reason);
  }
  for (const column of HEADER.split(',')) {
    const result = read(`${HEADER.replace(column, 'colour')}\n${OSLO},Nordwave,NW-2,`);
    assert.deepEqual(counts(result), [0, 0, 0]);
    assert.equal(result.rejected.length, 1);
    assert.ok(result.rejected[0].reason.toLowerCase().includes(column), `${column}: ${result.rejected[0].reason}`);
  }
});

test('the portfolio is not changed, and importing the same file again adds nothing', () => {
  const text = `${HEADER}\n${OSLO},Nordwave,NW-2,Duct 9;Hub North\n${OSLO},Bluefin,BF-2,Duct 9`;
  const portfolio = saved();
  const first = read(text, portfolio);
  assert.deepEqual(portfolio, saved());
  clean(first, [1, 1, 2]);
  for (const type of ['sites', 'parts', 'circuits']) portfolio[type].push(...first[type]);
  assert.deepEqual(counts(read(text, portfolio)), [0, 0, 0]);
});
