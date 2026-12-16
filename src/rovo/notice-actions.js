// What our Rovo agent can do with a free-text notice: get its text, and hand over the
// facts it copied. The app checks every fact before saving anything.
import api from '@forge/api';
import { checkReading } from '../core/ai-notice.js';
import { describeOutcome } from '../core/outcome-text.js';
import { loadPortfolio } from '../db/portfolio.js';
import { getNoticeProject } from '../db/settings.js';
import { isReady, queueSetup } from '../db/setup.js';
import { addInternalComment, readTicket } from '../ingest/jira.js';
import { updateReviewLabel } from '../ingest/review-label.js';
import { saveNotice } from '../ingest/save-notice.js';
import { canEditTicket } from '../resolvers/permissions.js';

const NO_TICKET = 'No ticket is open. Open one and ask again.';

// Only trust the ticket Atlassian supplies, never one the AI typed.
const openTicket = (payload) => payload.context?.jira?.issueKey ?? null;

export async function getNoticeText(payload) {
  const issueKey = openTicket(payload);
  if (!issueKey) return { ticket: null, note: NO_TICKET };
  const { text } = await readTicket(issueKey, api.asUser());
  return { ticket: issueKey, text };
}

// Why this ticket cannot be read now, or null.
async function refusal(issueKey, projectId) {
  if (!(await isReady())) {
    await queueSetup();
    return 'Totality is still setting up. Try again in a minute.';
  }
  const project = await getNoticeProject();
  if (!project) return 'A Jira admin must first choose the project for notices, on the Totality page under Notices.';
  if (project.id !== projectId) return `Totality only reads notices in the project ${project.name}.`;
  if (!(await canEditTicket(issueKey))) return 'You need permission to edit this ticket.';
  return null;
}

export async function readNotice(payload) {
  const issueKey = openTicket(payload);
  if (!issueKey) return { ticket: null, note: NO_TICKET };
  // The app reads the ticket again here, so quotes are checked against the real
  // email and not against whatever the AI says the email contains.
  const ticket = await readTicket(issueKey, api.asUser());
  const note = await refusal(issueKey, ticket.projectId);
  if (note) return { ticket: issueKey, saved: false, note };

  const { circuits, parts } = await loadPortfolio();
  const outcome = await saveNotice(checkReading(ticket.text, payload), {
    issueKey, receivedAt: ticket.createdAt, circuits, parts,
  });
  const result = describeOutcome(outcome);
  await updateReviewLabel(issueKey);
  await addInternalComment(issueKey, [result]);
  return { ticket: issueKey, saved: !outcome.needsReview, result };
}
