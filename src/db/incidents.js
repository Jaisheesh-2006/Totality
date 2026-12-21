// Saves which sites and lines an incident is about, and which maintenance it was linked
// to. This file only talks to the database.
//
// incident: { issueKey, createdAt, siteIds, circuitIds, linked: [{ windowId, circuitIds }] }
import { runQuery } from './query.js';

const toIncident = (row) => ({ issueKey: row.issue_key, createdAt: Number(row.created_utc), ...JSON.parse(row.incident) });

// The incident of this ticket, or null.
export async function findIncident(issueKey, query = runQuery) {
  const [row] = await query('SELECT issue_key, created_utc, incident FROM incidents WHERE issue_key = ?', [issueKey]);
  return row ? toIncident(row) : null;
}

export const loadIncidentsSince = async (since, query = runQuery) =>
  (await query('SELECT issue_key, created_utc, incident FROM incidents WHERE created_utc >= ? ORDER BY created_utc, issue_key', [since]))
    .map(toIncident);

// Adds the incident, or replaces the one of the same ticket.
export async function putIncident({ issueKey, createdAt, siteIds, circuitIds, linked }, query = runQuery) {
  const isSaved = (await findIncident(issueKey, query)) !== null;
  await query(
    isSaved
      ? 'UPDATE incidents SET created_utc = ?, incident = ? WHERE issue_key = ?'
      : 'INSERT INTO incidents (created_utc, incident, issue_key) VALUES (?, ?, ?)',
    [createdAt, JSON.stringify({ siteIds, circuitIds, linked }), issueKey],
  );
}

export const deleteIncident = (issueKey, query = runQuery) =>
  query('DELETE FROM incidents WHERE issue_key = ?', [issueKey]);
