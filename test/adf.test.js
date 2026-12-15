import test from 'node:test';
import assert from 'node:assert/strict';
import { adfToText } from '../src/core/adf.js';

const text = (value) => ({ type: 'text', text: value });
const paragraph = (...content) => ({ type: 'paragraph', content });

test('words split by formatting stay together, and blocks go on separate lines', () => {
  const doc = {
    type: 'doc',
    content: [
      paragraph(text('Circuit BP-'), { ...text('PUN-7741'), marks: [{ type: 'strong' }] }, { type: 'hardBreak' }, text('is down')),
      { type: 'bulletList', content: [{ type: 'listItem', content: [paragraph(text('From 11 PM'))] }] },
      paragraph({ type: 'inlineCard', attrs: { url: 'https://bluepeak.example/CHG-55120' } }),
    ],
  };
  assert.deepEqual(adfToText(doc).split('\n').filter(Boolean), [
    'Circuit BP-PUN-7741', 'is down', 'From 11 PM', 'https://bluepeak.example/CHG-55120',
  ]);
});

test('an empty description is empty text', () => {
  assert.equal(adfToText(null), '');
});
