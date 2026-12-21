// Takes a ticket from "just created" to "notice saved", without a person. Emailed and
// pasted notices both go through the same queue, and so do incidents.
import { InvocationError, InvocationErrorCode, Queue } from '@forge/events';
import { namesKnownRef } from '../core/match-refs.js';
import { describeOutcome } from '../core/outcome-text.js';
import { loadPortfolio } from '../db/portfolio.js';
import { getNoticeProject, isHandled, markHandled } from '../db/settings.js';
import { isReady, queueSetup } from '../db/setup.js';
import { addInternalComment, readIcsFiles, readTicket } from './jira.js';
import { processIncident, recheckIncidents } from './process-incident.js';
import { readNotice } from './read-notice.js';
import { updateReviewLabel } from './review-label.js';
import { saveNotice } from './save-notice.js';

const ATTACHMENT_WAIT_SECONDS = 20; // Jira can add the files after creating the ticket.
const RETRY_SECONDS = 60;
const MAX_RETRIES = 4; // Forge allows no more.

const queue = new Queue({ key: 'ticket-queue' });

// One at a time, so two emails about the same maintenance can never be saved at the same
// moment, and an incident is never linked twice.
const push = (body, delayInSeconds = 0) =>
  queue.push({ body, delayInSeconds, concurrency: { key: 'notices', limit: 1 } });

// `pasted` is true when a person told us that this is a notice.
export const queueTicket = ({ issueKey, pasted, delayInSeconds }) => push({ kind: 'notice', issueKey, pasted }, delayInSeconds);
export const queueIncident = (issueKey) => push({ kind: 'incident', issueKey });
// Runs every hour.
export async function queueRecheck() {
  await push({ kind: 'recheck' });
}

// Runs for every ticket that is created anywhere on the site.
export async function onIssueCreated({ issue }) {
  const project = await getNoticeProject();
  if (!project || issue.fields.project.id !== project.id) return;
  const typeId = issue.fields.issuetype.id;
  // Our own change can name a line, but it is no notice. Its panel asks a person.
  if (project.changeTypeIds?.includes(typeId)) return;
  if (project.incidentTypeIds?.includes(typeId)) await queueIncident(issue.key);
  else await queueTicket({ issueKey: issue.key, pasted: false, delayInSeconds: ATTACHMENT_WAIT_SECONDS });
}

// The demo loader calls this directly, because its tickets must be read in order.
export async function processTicket({ issueKey, pasted }) {
  if (await isHandled(issueKey)) return;
  if (!(await isReady())) {
    await queueSetup();
    throw new Error('The database is not ready yet');
  }
  const [ticket, { circuits, parts }] = await Promise.all([readTicket(issueKey), loadPortfolio()]);
  const notices = await readNotice({ text: ticket.text, icsFiles: await readIcsFiles(ticket.attachments) });

  const lines = [];
  for (const [position, notice] of notices.entries()) {
    const outcome = await saveNotice(notice, { issueKey, position, receivedAt: ticket.createdAt, circuits, parts });
    lines.push(describeOutcome(outcome));
  }
  // Other tickets get no comment, so the app stays quiet where it has nothing to say.
  const isUnread = notices.length === 0 && (pasted || namesKnownRef(`${ticket.summary}\n${ticket.text}`, circuits, parts));
  if (isUnread) {
    lines.push('This looks like a maintenance notice, but not in the standard format. Open the Totality panel on this ticket and press "Read this notice".');
  }
  if (lines.length > 0) {
    await updateReviewLabel(issueKey, isUnread);
    await addInternalComment(issueKey, lines);
  }
  // Last, so that a retry repeats whatever did not finish. Saving twice is harmless.
  await markHandled(issueKey);
}

const JOBS = { notice: processTicket, incident: processIncident, recheck: recheckIncidents };

export async function onTicketQueued(event) {
  const { kind = 'notice', issueKey } = event.body; // Older queue entries have no kind.
  try {
    await JOBS[kind](event.body);
  } catch (error) {
    console.error(`Could not process ${issueKey ?? kind}`, error);
    if ((event.retryContext?.retryCount ?? 0) < MAX_RETRIES) {
      return new InvocationError({ retryAfter: RETRY_SECONDS, retryReason: InvocationErrorCode.FUNCTION_RETRY_REQUEST });
    }
    // Never miss a notice silently. An incident needs no comment: its panel lets a person
    // pick the site, and the hourly check comes back to it.
    if (kind === 'notice') await addInternalComment(issueKey, ['Totality could not read this ticket. If it is a maintenance notice, paste it on the Totality page, under Notices.']);
  }
}
