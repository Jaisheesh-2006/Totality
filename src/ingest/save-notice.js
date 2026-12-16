// Decides what a newly read notice does to the saved ones, and saves it. Standard
// notices, AI readings and the Confirm button all end up here.
import { randomUUID } from 'node:crypto';
import { classifyUpdate, findSaved, isClosed, keepKnownFacts, maintenanceKey, referenceKey } from '../core/lifecycle.js';
import { matchRefs } from '../core/match-refs.js';
import { addHistory, deleteWaiting, findByReference, loadHistory, putNotice } from '../db/notices.js';
import { runQuery } from '../db/query.js';

const MAX_KEY = 255; // The size of the database column.

// `position` is the place of the notice within its ticket, starting at 0. `confirmed`
// is true only when a person pressed Confirm or corrected the notice. `circuits` and `parts` are the saved
// network. Returns an outcome; describeOutcome() puts it into words:
//   { change, needsReview, problems, notice, previous }
export async function saveNotice(incoming, {
  issueKey, position = 0, receivedAt, confirmed = false, circuits, parts,
  query = runQuery, newId = randomUUID, now = Date.now(),
}) {
  const received = { ...incoming, receivedAt };
  const reference = referenceKey(received);
  const saved = reference ? await findByReference(reference, query) : [];
  const { current, unsure } = findSaved(saved, received);
  const notice = keepKnownFacts(current?.notice ?? null, received);
  const { change: found, apply } = classifyUpdate(current?.notice ?? null, notice, { confirmed });
  // The carrier did not change its plan; a person changed what this ticket said.
  const isCorrection = confirmed && apply && current?.issueKey === issueKey && !isClosed(notice.status);
  const change = isCorrection ? 'corrected' : found;
  const previous = current && { start: current.notice.start, end: current.notice.end, status: current.notice.status };
  const waitingId = `${issueKey}:${position}`;

  // Nothing new. A retry of the same ticket also ends here: then answer what we
  // answered the first time.
  if (!apply && change !== 'conflict') {
    const before = (await loadHistory(current.id, issueKey, query)).at(-1);
    if (!before) await addHistory({ noticeId: current.id, issueKey, change, previous, at: now }, query);
    await deleteWaiting(waitingId, query);
    return { needsReview: false, problems: [], notice, change, previous, ...(change === 'duplicate' && before) };
  }

  const problems = [...received.problems];
  const key = maintenanceKey(received);
  const closesSaved = current && isClosed(notice.status);
  // Closing a window needs no match: classifyUpdate() made sure it names every circuit.
  if (!closesSaved) problems.push(...matchRefs(notice.circuitRefs, circuits, parts).problems);
  if (change === 'conflict') problems.push('It does not agree with the saved notice');
  if (unsure) problems.push('Several saved notices have this maintenance reference');
  if (key?.length > MAX_KEY) problems.push('The carrier name or maintenance reference is too long');
  // The words are in the email, but the AI may have misunderstood them: "we can offer
  // Friday" is not a move. So a person confirms every change to what is saved.
  const closedByAi = received.source === 'ai' && isClosed(notice.status);
  const changedByAi = received.source === 'ai' && (closedByAi || Boolean(current));
  if (closedByAi && !current) problems.push('No saved notice has this maintenance reference, so there is nothing to close');

  if (problems.length > 0 || key === null || (changedByAi && !confirmed)) {
    // Saved as it was read, so that Confirm later compares it with what is saved then.
    await putNotice({ id: waitingId, key: null, issueKey, needsReview: true, notice: { ...received, problems } }, query);
    return { change, needsReview: true, problems, notice, previous };
  }

  // History goes first: if this stops before the notice is saved, the retry finds the
  // old notice again and repeats the rest (docs/decisions/safe-write-order.md).
  const id = current?.id ?? newId();
  const history = await loadHistory(id, issueKey, query);
  if (!history.some((entry) => entry.change === change)) {
    await addHistory({ noticeId: id, issueKey, change, previous, at: now }, query);
  }
  await putNotice({ id, key: current?.key ?? key, issueKey, needsReview: false, notice }, query);
  await deleteWaiting(waitingId, query);
  return { change, needsReview: false, problems: [], notice, previous };
}
