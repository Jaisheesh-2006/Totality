// The sample notices in test/notices, compared with expected.json.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { readNotice } from '../src/ingest/read-notice.js';
import { checkReading } from '../src/core/ai-notice.js';
import { readNetworkCsv } from '../src/core/network-csv.js';
import { matchRefs } from '../src/core/match-refs.js';

const folder = new URL('./notices/', import.meta.url);
const read = (name) => readFileSync(new URL(name, folder), 'utf8');
const expected = JSON.parse(read('expected.json'));
const names = (ending) => Object.keys(expected).filter((name) => name.endsWith(ending));

const iso = (time) => (time === null ? null : new Date(time).toISOString());
const facts = ({ provider, maintenanceId, circuitRefs, start, end, impact, status, problems }) => ({
  provider, maintenanceId, circuitRefs, start: iso(start), end: iso(end), impact, status, hasProblems: problems.length > 0,
});

test('every sample file has expected facts', () => {
  const files = readdirSync(folder).filter((name) => /\.(ics|txt)$/.test(name));
  assert.deepEqual(files.sort(), Object.keys(expected).sort());
});

for (const name of names('.ics')) {
  test(`standard notice ${name} is read exactly`, async () => {
    const unix = read(name).replaceAll('\r\n', '\n');
    const windows = unix.replaceAll('\n', '\r\n');
    for (const input of [
      { text: '', icsFiles: [unix] },
      { text: '', icsFiles: [windows] },
      { text: unix, icsFiles: [] }, // pasted into the email
    ]) {
      const notices = await readNotice(input);
      assert.deepEqual(notices.map(facts), expected[name].notices);
      for (const notice of notices) assert.equal(notice.source, 'maintnote');
    }
  });
}

for (const name of names('.txt')) {
  test(`email ${name}: a correct AI reading is accepted`, async () => {
    const text = read(name);
    const notice = checkReading(text, expected[name].reading);
    assert.deepEqual([facts(notice)], expected[name].notices, notice.problems.join('; '));
    assert.equal(notice.source, 'ai');
    assert.deepEqual(await readNotice({ text, icsFiles: [] }), [], 'free text is not a standard notice');
  });
}

test('attached files win over the text, and files without a notice are skipped', async () => {
  const [plain, two, tentative] = ['01-plain.ics', '08-two-events.ics', '09-tentative.ics'].map(read);
  const ids = async (text, ...icsFiles) => (await readNotice({ text, icsFiles })).map((notice) => notice.maintenanceId).sort();
  const PLAIN = 'NWF-70211';
  const TWO = ['HBR-2027-0051', 'HBR-2027-0052'];
  const meeting = 'BEGIN:VCALENDAR\nBEGIN:VEVENT\nSUMMARY:Lunch\nDTSTART:20270101T120000Z\nEND:VEVENT\nEND:VCALENDAR';
  assert.deepEqual(await ids('', plain, two), [...TWO, PLAIN]);
  assert.deepEqual(await ids(tentative, plain), [PLAIN]);
  assert.deepEqual(await ids('', meeting, plain), [PLAIN]);
  assert.deepEqual(await ids(plain, meeting, ''), [PLAIN]);
  assert.deepEqual(await ids('Hello', meeting, 'not a calendar'), []);
  assert.deepEqual(await ids(''), []);
});

test('network.csv imports cleanly and holds every sample circuit but the unknown one', () => {
  let next = 0;
  const empty = { sites: [], parts: [], circuits: [], windows: [], freezes: [] };
  const { circuits, parts, rejected } = readNetworkCsv(read('network.csv'), empty, () => `n${next += 1}`);
  assert.deepEqual(rejected, []);
  for (const [name, { notices }] of Object.entries(expected)) {
    for (const { circuitRefs } of notices) {
      const { problems } = matchRefs(circuitRefs, circuits, parts);
      if (name.startsWith('10-')) assert.match(problems.join(), /HN-ZZZ-999/);
      else assert.deepEqual(problems, [], name);
    }
  }
});

test('guessing India time from "IST" in the sample email is a problem', () => {
  const name = '14-ambiguous-time-zone.txt';
  const notice = checkReading(read(name), { ...expected[name].reading, time_zone: 'Asia/Kolkata | IST' });
  assert.deepEqual([notice.start, notice.end], [null, null]);
  assert.match(notice.problems.join(), /IST/);
});
