// Saves and deletes sites, shared parts, circuits and freezes. The items must have
// passed the checks in src/core/network.js first.
//
// Forge SQL cannot group statements into a transaction, so any of these functions
// can stop halfway. The order of the statements is chosen so that this may warn too
// much, but never hides a risk (docs/decisions/safe-write-order.md).
import { circuitKey, matchKey } from '../core/network.js';
import { runQuery } from './query.js';

const ROWS_PER_INSERT = 200; // One request to Forge SQL can be at most 1 MiB.

// How each type of item becomes a database row.
const TABLES = {
  site: {
    table: 'sites',
    toRow: ({ id, name, timeZone, allowedFrom, allowedTo }) => ({
      id, name, name_key: matchKey(name), time_zone: timeZone, allowed_from: allowedFrom, allowed_to: allowedTo,
    }),
  },
  part: {
    table: 'parts',
    toRow: ({ id, name, ref, kind }) => ({ id, name, name_key: matchKey(name), ref, kind }),
  },
  circuit: {
    table: 'circuits',
    toRow: ({ id, siteId, carrier, ref }) => ({ id, site_id: siteId, carrier, ref, match_key: circuitKey({ carrier, ref }) }),
  },
  freeze: {
    table: 'freezes',
    toRow: ({ id, siteId, start, end, reason }) => ({ id, site_id: siteId, start_utc: start, end_utc: end, reason }),
  },
};

const marks = (values) => values.map(() => '?').join(', ');

// Table and column names come only from this file, never from a person.
async function insertRows(query, table, rows) {
  for (let i = 0; i < rows.length; i += ROWS_PER_INSERT) {
    const batch = rows.slice(i, i + ROWS_PER_INSERT);
    const columns = Object.keys(batch[0]);
    await query(
      `INSERT INTO ${table} (${columns.join(', ')}) VALUES ${batch.map(() => `(${marks(columns)})`).join(', ')}`,
      batch.flatMap((row) => columns.map((column) => row[column])),
    );
  }
}

const linkRows = (circuitId, partIds) => partIds.map((partId) => ({ circuit_id: circuitId, part_id: partId }));

// `type` is 'site', 'part', 'circuit' or 'freeze'.
export async function addItems(type, items, query = runQuery) {
  const { table, toRow } = TABLES[type];
  // Links first: a circuit without its links would look safer than it is, while
  // links without a circuit are ignored.
  if (type === 'circuit') {
    await insertRows(query, 'circuit_parts', items.flatMap(({ id, dependsOn }) => linkRows(id, dependsOn)));
  }
  // Only the demo loader sets `demo`. The checks in src/core/network.js drop it from
  // anything a browser sends.
  await insertRows(query, table, items.map((item) => ({ ...toRow(item), demo: item.demo ? 1 : 0 })));
}

export async function updateItem(type, item, query = runQuery) {
  const { table, toRow } = TABLES[type];
  const { id, ...columns } = toRow(item);
  let removed = [];
  if (type === 'circuit') {
    const links = await query('SELECT part_id FROM circuit_parts WHERE circuit_id = ?', [id]);
    const saved = links.map((link) => link.part_id);
    removed = saved.filter((partId) => !item.dependsOn.includes(partId));
    await insertRows(query, 'circuit_parts', linkRows(id, item.dependsOn.filter((partId) => !saved.includes(partId))));
  }
  const names = Object.keys(columns);
  await query(
    `UPDATE ${table} SET ${names.map((name) => `${name} = ?`).join(', ')} WHERE id = ?`,
    [...Object.values(columns), id],
  );
  if (removed.length > 0) {
    await query(`DELETE FROM circuit_parts WHERE circuit_id = ? AND part_id IN (${marks(removed)})`, [id, ...removed]);
  }
}

// Everything that only says something about this one circuit.
async function deleteCircuitDetails(id, query) {
  await query('DELETE FROM circuit_parts WHERE circuit_id = ?', [id]);
  await query('DELETE FROM dismissed_pairs WHERE circuit_a = ? OR circuit_b = ?', [id, id]);
}

// Deleting a site also deletes its circuits and freezes. The site itself goes last,
// so it stays on the screen and can be deleted again if this stops halfway. For a
// part or circuit its links go last. A link can stay behind if this stops at exactly
// the wrong moment; it is never read, because it leads to an id that is never reused.
export async function deleteItem(type, id, query = runQuery) {
  if (type === 'site') {
    const circuits = await query('SELECT id FROM circuits WHERE site_id = ?', [id]);
    await query('DELETE FROM circuits WHERE site_id = ?', [id]);
    for (const circuit of circuits) await deleteCircuitDetails(circuit.id, query);
    await query('DELETE FROM freezes WHERE site_id = ?', [id]);
  }
  await query(`DELETE FROM ${TABLES[type].table} WHERE id = ?`, [id]);
  if (type === 'circuit') await deleteCircuitDetails(id, query);
  if (type === 'part') await query('DELETE FROM circuit_parts WHERE part_id = ?', [id]);
}

// The shared parts a person confirmed for two demo circuits. They have no `demo` mark, but
// mean nothing without those circuits.
const findInferredForDemo = (query) => query(
  `SELECT DISTINCT p.id, p.name FROM parts p
    JOIN circuit_parts cp ON cp.part_id = p.id
    JOIN circuits c ON c.id = cp.circuit_id
    WHERE c.demo = 1 AND p.demo = 0 AND cp.source = 'inferred'`,
);

// Deletes everything the demo loader added, also after a person edited it. Can be
// repeated when it stops halfway.
export async function deleteDemo(query = runQuery) {
  // Before the circuits, which are the only way to find them.
  for (const { id } of await findInferredForDemo(query)) await deleteItem('part', id, query);
  for (const type of ['circuit', 'freeze', 'site', 'part']) {
    const rows = await query(`SELECT id FROM ${TABLES[type].table} WHERE demo = 1`);
    for (const { id } of rows) await deleteItem(type, id, query);
  }
}

// The names of what deleteDemo() would delete, to show before a person agrees.
export async function listDemo(query = runQuery) {
  const names = async (column, table) =>
    (await query(`SELECT ${column} AS name FROM ${table} WHERE demo = 1 ORDER BY ${column}`)).map(({ name }) => name);
  const [sites, parts, inferred, freezes] = await Promise.all([
    names('name', 'sites'), names('name', 'parts'), findInferredForDemo(query), names('reason', 'freezes'),
  ]);
  return { sites, parts: [...parts, ...inferred.map(({ name }) => name)], freezes };
}

// `items` is what readNetworkCsv() accepted. Circuits go last because they point to
// the rest. If this stops halfway, importing the same file again adds what is missing.
export async function addImport({ sites, parts, circuits }, query = runQuery) {
  await addItems('site', sites, query);
  await addItems('part', parts, query);
  await addItems('circuit', circuits, query);
}
