// Saves and finds carrier notices. The rules about which notice may replace which are
// in src/ingest/save-notice.js; this file only talks to the database.
import { referenceKey } from '../core/lifecycle.js';
import { runQuery } from './query.js';

const toItem = (row) => ({
  id: row.id,
  key: row.maintenance_key,
  issueKey: row.issue_key,
  needsReview: Boolean(row.needs_review),
  notice: JSON.parse(row.notice),
});

const COLUMNS = 'id, maintenance_key, issue_key, needs_review, notice';

// Every notice that ends after `endsAfter`, and those whose end is not known.
export const loadNotices = async (endsAfter, query = runQuery) =>
  (await query(`SELECT ${COLUMNS} FROM notices WHERE end_utc IS NULL OR end_utc > ? ORDER BY end_utc, id`, [endsAfter])).map(toItem);

// Accepted notices with this carrier's ID for the work.
export const findByReference = async (reference, query = runQuery) =>
  (await query(`SELECT ${COLUMNS} FROM notices WHERE reference_key = ? AND needs_review = 0`, [reference])).map(toItem);

// What a person must still look at on this ticket.
export const findWaiting = async (issueKey, query = runQuery) =>
  (await query(`SELECT ${COLUMNS} FROM notices WHERE issue_key = ? AND needs_review = 1 ORDER BY id`, [issueKey])).map(toItem);

// Everything about this ticket: what waits for a person, and every accepted notice that
// its email was about, also when another ticket holds the newest facts.
export const findByTicket = async (issueKey, query = runQuery) =>
  (await query(
    `SELECT ${COLUMNS} FROM notices WHERE issue_key = ? OR id IN (SELECT notice_id FROM notice_history WHERE issue_key = ?) ORDER BY needs_review DESC, id`,
    [issueKey, issueKey],
  )).map(toItem);

// Adds the notice, or replaces the one with the same id. An update is one statement,
// so other people see either the old notice or the new one, never half of each.
export async function putNotice({ id, key, issueKey, needsReview, notice }, query = runQuery) {
  const values = [key, needsReview ? null : referenceKey(notice), issueKey, needsReview ? 1 : 0, notice.end, JSON.stringify(notice), id];
  const [saved] = await query('SELECT id FROM notices WHERE id = ?', [id]);
  await query(
    saved
      ? 'UPDATE notices SET maintenance_key = ?, reference_key = ?, issue_key = ?, needs_review = ?, end_utc = ?, notice = ? WHERE id = ?'
      : 'INSERT INTO notices (maintenance_key, reference_key, issue_key, needs_review, end_utc, notice, id) VALUES (?, ?, ?, ?, ?, ?, ?)',
    values,
  );
}

export const deleteWaiting = (id, query = runQuery) =>
  query('DELETE FROM notices WHERE id = ? AND needs_review = 1', [id]);

// Forgets everything this ticket told us, before the ticket itself is deleted. The
// notices go first: they lead to their history, so this can be repeated.
export async function deleteByTicket(issueKey, query = runQuery) {
  for (const { id } of await findByTicket(issueKey, query)) {
    await query('DELETE FROM notices WHERE id = ?', [id]);
    await query('DELETE FROM notice_history WHERE notice_id = ?', [id]);
  }
  await query('DELETE FROM notice_history WHERE issue_key = ?', [issueKey]);
}

const toChange = (row) => ({
  change: row.change_type,
  previous: row.old_status === null
    ? null
    : { start: Number(row.old_start_utc), end: Number(row.old_end_utc), status: row.old_status },
});

// What this ticket did to this notice, oldest first.
export const loadHistory = async (noticeId, issueKey, query = runQuery) =>
  (await query('SELECT * FROM notice_history WHERE notice_id = ? AND issue_key = ? ORDER BY at_utc', [noticeId, issueKey]))
    .map(toChange);

// What every ticket did to this notice, oldest first.
export const loadChanges = async (noticeId, query = runQuery) =>
  (await query('SELECT * FROM notice_history WHERE notice_id = ? ORDER BY at_utc, issue_key', [noticeId]))
    .map((row) => ({ ...toChange(row), issueKey: row.issue_key, at: Number(row.at_utc) }));

export const addHistory = ({ noticeId, issueKey, change, previous, at }, query = runQuery) =>
  query(
    'INSERT INTO notice_history (notice_id, issue_key, change_type, old_start_utc, old_end_utc, old_status, at_utc) VALUES (?, ?, ?, ?, ?, ?, ?)',
    [noticeId, issueKey, change, previous?.start ?? null, previous?.end ?? null, previous?.status ?? null, at],
  );
