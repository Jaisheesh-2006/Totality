import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { noticeTitle } from '../src/core/notice-title.js';

test('a standard notice is named after its carrier and maintenance id, not its text', () => {
  for (const [provider, maintenanceId, expected] of [
    ['Northwind Fiber', 'NWF-80415', 'Maintenance notice: Northwind Fiber NWF-80415'],
    ['Northwind Fiber', null, 'Maintenance notice: Northwind Fiber'],
    ['', 'NWF-80415', 'Maintenance notice: NWF-80415'],
    [null, '', 'Maintenance notice'],
    [' Northwind\r\nFiber ', 'NWF-80415\n', 'Maintenance notice: Northwind Fiber NWF-80415'],
  ]) {
    assert.equal(noticeTitle('Subject: Ignored', { provider, maintenanceId }), expected);
  }
});

test('a free text notice is named after its subject, else its first line', () => {
  for (const [text, expected] of [
    ['Subject: CANCELLED: NWF-80415\n\nNo work will take place.', 'CANCELLED: NWF-80415'],
    ['From: works@bluepeak.example\r\nSubject: Fiber work\r\n\r\nHi', 'Fiber work'],
    ['\n  sUBJECT:   Fiber \t  work  \nHi', 'Fiber work'],
    ['SUBJECT:Fiber work', 'Fiber work'],
    ['\r\n  \r\n  Fiber   work tonight \r\nBye', 'Fiber work tonight'],
    ['Fiber work\nThe Subject: line is missing', 'Fiber work'],
    ['Note the Subject: field\nBye', 'Note the Subject: field'],
  ]) {
    assert.equal(noticeTitle(text, undefined), expected, JSON.stringify(text));
  }
});

test('an empty subject still gives a one-line title', () => {
  for (const text of ['Subject:', 'Subject:  \r\n\r\nFiber work tonight', 'Hello\nSubject:\nFiber work']) {
    assert.match(noticeTitle(text, undefined), /^\S(.*\S)?$/, JSON.stringify(text));
  }
});

test('a title has at most 200 characters and no space at the cut', () => {
  const long = 'x'.repeat(300);
  for (const [title, expected] of [
    ['x'.repeat(200), 'x'.repeat(200)],
    [long, /^x{1,199}.$/],
    [`${'x'.repeat(199)} ${long}`, /^x{199}\S?$/],
  ]) {
    for (const text of [`Subject: ${title}`, title]) {
      const found = noticeTitle(text, undefined);
      if (typeof expected === 'string') assert.equal(found, expected);
      else assert.match(found, expected);
    }
  }
  const standard = noticeTitle('', { provider: long, maintenanceId: 'NWF-80415' });
  assert.match(standard, /^Maintenance notice: x+/);
  assert.ok(standard.length <= 200, `${standard.length} characters`);
});

test('every sample notice gets its own title', () => {
  const folder = new URL('./notices/', import.meta.url);
  const files = readdirSync(folder).filter((name) => name.endsWith('.txt'));
  const titles = files.map((name) => noticeTitle(readFileSync(new URL(name, folder), 'utf8'), undefined));
  assert.ok(files.length > 0);
  assert.ok(titles.every(Boolean), titles.join('\n'));
  assert.equal(new Set(titles).size, files.length, titles.join('\n'));
});
