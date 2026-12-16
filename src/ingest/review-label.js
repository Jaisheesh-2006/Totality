// Keeps the label that marks a ticket a person must still look at, so a team can list
// these tickets in a normal JSM queue.
import { findWaiting } from '../db/notices.js';
import { setLabel } from './jira.js';

const LABEL = 'totality-needs-review';

// `isUnread` means: it looks like a notice, but nobody has read it yet. A project can be
// set up without labels. That must never stop a notice from being saved, so an error is
// only logged.
export async function updateReviewLabel(issueKey, isUnread = false) {
  try {
    await setLabel(issueKey, LABEL, isUnread || (await findWaiting(issueKey)).length > 0);
  } catch (error) {
    console.error(`Could not change the label on ${issueKey}`, error);
  }
}
