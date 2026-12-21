// Reads a pasted or uploaded list of circuits, one per row. It only decides what
// would be added; saving is done elsewhere. It never changes something already
// saved, so importing the same file twice adds nothing the second time.
import { checkCircuit, checkPart, checkSite, circuitKey, matchKey, readHour, standardZone } from './network.js';

export const CSV_COLUMNS = [
  'site', 'time zone', 'allowed from', 'allowed to', 'carrier', 'reference', 'shared parts',
];
export const MAX_ROWS = 1000;

const refuse = (reason, line = 1) => ({ sites: [], parts: [], circuits: [], rejected: [{ line, reason }] });

// Split text into rows of cells. A cell in "quotes" may contain commas and line
// breaks, and "" inside it means one quote. Each row remembers the line it starts on.
// `openLine` is the line of a quote that is never closed, or null.
function splitRows(text, separator) {
  const rows = [];
  let cells = [];
  let cell = '';
  let quoteLine = null;
  let line = 1;
  let rowLine = 1;

  const endCell = () => {
    cells.push(cell.trim());
    cell = '';
  };
  const endRow = () => {
    endCell();
    if (cells.some(Boolean)) rows.push({ line: rowLine, cells }); // Skip empty rows.
    cells = [];
  };

  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    if (quoteLine !== null) {
      if (char === '"' && text[i + 1] === '"') {
        cell += '"';
        i += 1;
      } else if (char === '"') {
        quoteLine = null;
      } else {
        cell += char;
      }
    } else if (char === '"' && cell.trim() === '') {
      quoteLine = line;
      cell = '';
    } else if (char === separator) {
      endCell();
    } else if (char === '\n') {
      endRow();
      rowLine = line + 1;
    } else {
      cell += char;
    }
    if (char === '\n') line += 1;
  }
  endRow();
  return { rows, openLine: quoteLine };
}

// Returns { sites, parts, circuits, rejected }. The first three hold only new items,
// each with an id from `newId`. `rejected` is [{ line, reason }].
export function readNetworkCsv(text, portfolio, newId) {
  // Excel starts a file with an invisible mark and ends lines with \r\n.
  const plain = String(text ?? '').replace(/^﻿/, '').replace(/\r\n?/g, '\n');
  if (!plain.trim()) return refuse('There is nothing to import.');
  // Cells copied straight out of a spreadsheet are separated by tabs.
  const separator = plain.split('\n').find((line) => line.trim()).includes('\t') ? '\t' : ',';
  const { rows, openLine } = splitRows(plain, separator);
  if (openLine !== null) return refuse('A quote (") on this line is never closed.', openLine);
  if (rows.length === 0) return refuse('There is nothing to import.'); // Only commas or empty quotes.

  const [header, ...dataRows] = rows;
  const names = header.cells.map(matchKey);
  const missing = CSV_COLUMNS.filter((column) => !names.includes(matchKey(column)));
  if (missing.length > 0) return refuse(`The first row must name every column. Missing: ${missing.join(', ')}.`, header.line);
  if (dataRows.length === 0) return refuse('There are no rows under the column names.');
  if (dataRows.length > MAX_ROWS) return refuse(`A file can have at most ${MAX_ROWS} rows. This one has ${dataRows.length}.`);

  const added = { sites: [], parts: [], circuits: [] };
  const rejected = [];
  // Everything saved plus everything accepted so far, so rows can build on each other.
  // Looked up by key: comparing every row with every saved circuit takes seconds.
  const keyOf = { sites: (site) => matchKey(site.name), parts: (part) => matchKey(part.name), circuits: circuitKey };
  const byKey = (type) => new Map(portfolio[type].map((item) => [keyOf[type](item), item]));
  const known = { sites: byKey('sites'), parts: byKey('parts'), circuits: byKey('circuits') };

  for (const { line, cells } of dataRows) {
    const get = (column) => cells[names.indexOf(matchKey(column))] ?? '';
    const reasons = [];
    // An unquoted comma shifts every later cell, so the row cannot be trusted.
    if (cells.length > names.length) reasons.push('This row has more cells than the first row. Put text that contains a comma in quotes.');

    const fields = {
      name: get('site'), timeZone: get('time zone'), allowedFrom: get('allowed from'), allowedTo: get('allowed to'),
    };
    let site = known.sites.get(matchKey(fields.name));
    const isNewSite = !site;
    if (isNewSite) {
      const { value, errors } = checkSite(fields, { sites: [] });
      reasons.push(...Object.values(errors));
      site = { id: newId(), ...value };
    } else if (
      (site.timeZone !== fields.timeZone && standardZone(site.timeZone) !== standardZone(fields.timeZone)) ||
      site.allowedFrom !== readHour(fields.allowedFrom) ||
      site.allowedTo !== readHour(fields.allowedTo)
    ) {
      reasons.push(`${site.name} already has the time zone ${site.timeZone} and the hours ${site.allowedFrom} to ${site.allowedTo}. An import never changes a site.`);
    }

    const rowParts = new Map(); // Two spellings of one part in a row are still one part.
    const newParts = [];
    for (const name of get('shared parts').split(';').filter((part) => part.trim())) {
      const key = matchKey(name);
      if (rowParts.has(key)) continue;
      let part = known.parts.get(key);
      if (!part) {
        const { value, errors } = checkPart({ name, kind: 'other' }, { parts: [] });
        reasons.push(...Object.values(errors));
        part = { id: newId(), ...value };
        newParts.push(part);
      }
      rowParts.set(key, part);
    }

    // The checks above and below only need what this row could clash with.
    const typed = { siteId: site.id, carrier: get('carrier'), ref: get('reference'), dependsOn: [...rowParts.values()].map(({ id }) => id) };
    const clash = known.circuits.get(circuitKey(typed));
    const { value, errors } = checkCircuit(typed, {
      sites: [site], parts: [...rowParts.values()], circuits: clash ? [clash] : [],
    });
    reasons.push(...Object.values(errors));
    if (reasons.length > 0) {
      rejected.push({ line, reason: reasons.join(' ') });
      continue;
    }

    // Only a fully valid row adds anything, so a bad row never leaves half a site.
    const accepted = { sites: isNewSite ? [site] : [], parts: newParts, circuits: [{ id: newId(), ...value }] };
    for (const type of Object.keys(accepted)) {
      added[type].push(...accepted[type]);
      for (const item of accepted[type]) known[type].set(keyOf[type](item), item);
    }
  }
  return { ...added, rejected };
}
