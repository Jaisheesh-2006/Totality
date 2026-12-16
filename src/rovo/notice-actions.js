// What our Rovo agent can do with a free-text notice: get its text, and hand over the
// facts it copied. The app checks every fact before saving anything.
import api from '@forge/api';
import { checkReading } from '../core/ai-notice.js';
import { describeOutcome } from '../core/outcome-text.js';
import { reportWork } from '../core/risk-report.js';
import { findByTicket } from '../db/notices.js';
import { loadPortfolio } from '../db/portfolio.js';
import { getNoticeProject } from '../db/settings.js';
import { addInternalComment, readLatestReply, readTicket } from '../ingest/jira.js';
import { updateReviewLabel } from '../ingest/review-label.js';
import { saveNotice } from '../ingest/save-notice.js';
import { canEditTicket } from '../resolvers/permissions.js';
import { NO_TICKET, openTicket, whyNotReady } from './open-ticket.js';

export async function getNoticeText(payload) {
  const issueKey = openTicket(payload);
  if (!issueKey) return { ticket: null, note: NO_TICKET };
  const [{ text }, reply] = await Promise.all([readTicket(issueKey, api.asUser()), readLatestReply(issueKey, api.asUser())]);
  // The date lets the agent work out "Friday" or "tomorrow" in the reply.
  const latestReply = reply && { ...reply, at: new Date(reply.at).toUTCString() };
  return { ticket: issueKey, text, latestReply };
}

// Why this ticket cannot be read now, or null.
async function refusal(issueKey, projectId) {
  const note = await whyNotReady();
  if (note) return note;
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
  if (outcome.needsReview) return { ticket: issueKey, saved: false, result };
  // What it means for the sites comes with it, because the agent may forget to ask.
  const accepted = (await findByTicket(issueKey)).filter(({ needsReview }) => !needsReview).map(({ id }) => id);
  return { ticket: issueKey, saved: true, result, risk: reportWork(await loadPortfolio(), accepted, Date.now()) };
}
