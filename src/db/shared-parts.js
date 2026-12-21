// Saves what a person decided about two lines that keep going down together. This file only
// talks to the database.
import { addItems } from './network.js';
import { runQuery } from './query.js';

// [[circuitId, circuitId]]: the pairs that must not be suggested again.
export const loadDismissedPairs = async (query = runQuery) =>
  (await query('SELECT circuit_a, circuit_b FROM dismissed_pairs')).map((row) => [row.circuit_a, row.circuit_b]);

// Deletes first, so doing it twice is harmless. The ids are sorted, so there is one row
// whatever the order.
export async function dismissPair(circuitIds, query = runQuery) {
  const pair = [...circuitIds].sort();
  await query('DELETE FROM dismissed_pairs WHERE circuit_a = ? AND circuit_b = ?', pair);
  await query('INSERT INTO dismissed_pairs (circuit_a, circuit_b) VALUES (?, ?)', pair);
}

// Links first, and both at once: a part without its links would look saved but warn about
// nothing, while links without a part are ignored.
export async function addInferredPart(part, [first, second], query = runQuery) {
  await query(
    "INSERT INTO circuit_parts (circuit_id, part_id, source) VALUES (?, ?, 'inferred'), (?, ?, 'inferred')",
    [first, part.id, second, part.id],
  );
  await addItems('part', [part], query);
}
