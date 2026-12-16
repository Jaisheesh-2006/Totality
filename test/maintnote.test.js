import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseMaintnote } from '../src/core/maintnote.js';

const ics = readFileSync(new URL('./fixtures/initial.ics', import.meta.url), 'utf8');
const one = (text) => {
  const notices = parseMaintnote(text);
  assert.equal(notices.length, 1);
  return notices[0];
};

test('reads every field of a standard notice', () => {
  const notice = one(ics);
  assert.deepEqual(notice.problems, []);
  assert.equal(notice.summary, 'Fibre splice work, Pune ring');
  assert.equal(notice.maintenanceId, 'MX-1234');
  assert.deepEqual(notice.circuitRefs, ['NW-PUN-001']);
  assert.equal(notice.start, Date.UTC(2026, 11, 15, 1));
  assert.equal(notice.end, Date.UTC(2026, 11, 15, 4));
  assert.equal(notice.sequence, 0);
});

test('reads the same notice with Windows line endings', () => {
  assert.deepEqual(one(ics.replace(/\r?\n/g, '\r\n')), one(ics));
});

test('converts local times using the named time zone', () => {
  const notice = one(
    ics.replace('DTSTART:20261215T010000Z', 'DTSTART;TZID=Asia/Kolkata:20261215T063000'),
  );
  assert.equal(notice.start, Date.UTC(2026, 11, 15, 1));
});

test('quotes the whole line behind each fact', () => {
  const quotes = {
    start: 'DTSTART:20261215T010000Z',
    end: 'DTEND:20261215T040000Z',
    impact: 'X-MAINTNOTE-IMPACT:OUTAGE',
    status: 'X-MAINTNOTE-STATUS:CONFIRMED',
  };
  assert.deepEqual(one(ics).quotes, quotes);
  // A long line is folded in the file, and quoted in one piece.
  const folded = ics.replace(quotes.start, 'DTSTART;TZID=Europe/\n London:20270112T220000');
  assert.equal(one(folded).quotes.start, 'DTSTART;TZID=Europe/London:20270112T220000');

  for (const [key, line] of Object.entries(quotes)) {
    const { [key]: missing, ...others } = quotes;
    assert.deepEqual(one(ics.replace(`${line}\n`, '')).quotes, others, key);
  }
});

test('flags times it cannot be sure about instead of guessing', () => {
  const cases = {
    'DTSTART:20261215T010000': /no time zone/,
    'DTSTART;VALUE=DATE:20261215': /not an exact date and time/,
    'DTSTART;TZID=Mars/Base:20261215T010000': /unknown time zone/,
    'DTSTART:20260231T010000Z': /not a real date/,
    'DTSTART;TZID=America/New_York:20261101T013000': /clock change/, // happens twice
    'DTSTART;TZID=America/New_York:20260308T023000': /clock change/, // never happens
  };
  for (const [line, expected] of Object.entries(cases)) {
    const notice = one(ics.replace('DTSTART:20261215T010000Z', line));
    assert.equal(notice.start, null, line);
    assert.match(notice.problems.join('; '), expected, line);
  }
});

test('flags an end before the start', () => {
  const notice = one(ics.replace('DTEND:20261215T040000Z', 'DTEND:20261215T000000Z'));
  assert.match(notice.problems.join('; '), /End is not after start/);
});

test('treats an unrecognised impact as an outage, as the standard requires', () => {
  assert.equal(one(ics.replace('IMPACT:OUTAGE', 'IMPACT:X-FLAPPING')).impact, 'OUTAGE');
});

test('returns nothing for text that is not in this format', () => {
  assert.deepEqual(parseMaintnote('Dear customer, we will work on your circuit Tuesday.'), []);
  assert.deepEqual(parseMaintnote(ics.replace(/^X-MAINTNOTE.*\n/gm, '')), []);
});
