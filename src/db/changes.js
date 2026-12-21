// Saves which lines a change takes down, as a person picked them. The times and the status
// stay in Jira and are read there each time. This file only talks to the database.
//
// change: { issueKey, circuitIds }. An empty list means that somebody checked it, and that
// the change touches no line.
import { runQuery } from './query.js';

const toChange = (row) => ({ issueKey: row.issue_key, circuitIds: JSON.parse(row.circuit_ids) });

// The change of this ticket, or null when nobody has picked its lines yet.
export async function findChange(issueKey, query = runQuery) {
  const [row] = await query('SELECT issue_key, circuit_ids FROM changes WHERE issue_key = ?', [issueKey]);
  return row ? toChange(row) : null;
}

export const loadSavedChanges = async (query = runQuery) =>
  (await query('SELECT issue_key, circuit_ids FROM changes ORDER BY issue_key')).map(toChange);

// Adds the change, or replaces the one of the same ticket.
export async function putChange({ issueKey, circuitIds }, query = runQuery) {
  const isSaved = (await findChange(issueKey, query)) !== null;
  await query(
    isSaved ? 'UPDATE changes SET circuit_ids = ? WHERE issue_key = ?' : 'INSERT INTO changes (circuit_ids, issue_key) VALUES (?, ?)',
    [JSON.stringify(circuitIds), issueKey],
  );
}

export const deleteChange = (issueKey, query = runQuery) =>
  query('DELETE FROM changes WHERE issue_key = ?', [issueKey]);
