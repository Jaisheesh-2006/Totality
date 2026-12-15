import Resolver from '@forge/resolver';
import { runTicketChecks } from '../checks/small-checks.js';
import { canConfirm, describeOutcome } from '../core/outcome-text.js';
import { findWaiting } from '../db/notices.js';
import { loadPortfolio } from '../db/portfolio.js';
import { isReady } from '../db/setup.js';
import { addInternalComment } from '../ingest/jira.js';
import { saveNotice } from '../ingest/save-notice.js';
import { canEditTicket } from './permissions.js';

const resolver = new Resolver();

// The ticket comes from Atlassian's context, not from the browser's request.
const ticketOf = (context) => context.extension.issue.key;

// The cancellation or completion that waits for Confirm on this ticket, if any.
async function findClosing(issueKey) {
  if (!(await isReady())) return null;
  const waiting = await findWaiting(issueKey);
  return waiting.find(({ needsReview, notice }) => canConfirm({ needsReview, problems: notice.problems, notice })) ?? null;
}

// The answer is always an object: Forge turns a bare null into {} on its way to the screen.
resolver.define('getClosing', async ({ context }) => {
  const closing = await findClosing(ticketOf(context));
  if (!closing) return { closing: null };
  const { provider, maintenanceId, status, quotes } = closing.notice;
  return { closing: { name: `${provider} ${maintenanceId}`, status: status.toLowerCase(), words: quotes.status } };
});

// The only place that can apply a cancellation read by AI
// (docs/decisions/ai-cancellations.md).
resolver.define('confirmClosing', async ({ context }) => {
  const issueKey = ticketOf(context);
  if (!(await canEditTicket(issueKey))) return { ok: false, message: 'You need permission to edit this ticket.' };
  const closing = await findClosing(issueKey);
  if (!closing) return { ok: false, message: 'There is nothing left to confirm. Somebody may have done it already.' };

  const { circuits, parts } = await loadPortfolio();
  const outcome = await saveNotice(closing.notice, {
    issueKey,
    position: Number(closing.id.split(':').at(-1)),
    receivedAt: closing.notice.receivedAt,
    confirmed: true,
    circuits,
    parts,
  });
  const message = describeOutcome(outcome);
  await addInternalComment(issueKey, [`Confirmed by a person. ${message}`]);
  return { ok: true, message };
});

resolver.define('runTicketChecks', ({ context }) => runTicketChecks(ticketOf(context)));

export const handler = resolver.getDefinitions();
