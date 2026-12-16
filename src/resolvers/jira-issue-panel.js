// What the Totality panel on a ticket can ask the backend to do. The ticket always comes
// from Atlassian's context, never from the browser's request.
import Resolver from '@forge/resolver';
import { canConfirm, describeOutcome, maintenanceName } from '../core/outcome-text.js';
import { checkReview } from '../core/review.js';
import { deleteWaiting, findByTicket, findWaiting, loadChanges } from '../db/notices.js';
import { loadPortfolio } from '../db/portfolio.js';
import { getNoticeProject } from '../db/settings.js';
import { isReady, queueSetup } from '../db/setup.js';
import { addInternalComment, readTicket } from '../ingest/jira.js';
import { updateReviewLabel } from '../ingest/review-label.js';
import { saveNotice } from '../ingest/save-notice.js';
import { canEditTicket } from './permissions.js';
import { defineTimeline } from './timeline.js';

const resolver = new Resolver();
const refuse = (message, errors = {}) => ({ ok: false, message, errors });

const isConfirmable = ({ needsReview, notice }) => canConfirm({ needsReview, problems: notice.problems, notice });
// A waiting notice has the id "<ticket>:<position>".
const positionOf = ({ id }) => id.split(':').at(-1);

// Runs `action` with the ticket key, but only for a person who may edit that ticket, in
// the project whose notices Totality reads. Anyone can call a resolver from their browser.
const change = (action) => async ({ payload, context }) => {
  const { issue, project } = context.extension;
  if (!(await isReady())) return refuse('Totality is still setting up. Try again in a minute.');
  if ((await getNoticeProject())?.id !== String(project.id)) return refuse('Totality does not read notices in this project.');
  if (!(await canEditTicket(issue.key))) return refuse('You need permission to edit this ticket.');
  return action(issue.key, payload ?? {});
};

// Everything the panel shows. The panel works out the verdict and the safe times itself,
// with the same code as the timeline.
resolver.define('getTicket', async ({ context }) => {
  const { issue, project } = context.extension;
  if (!(await isReady())) {
    await queueSetup();
    return { ready: false };
  }
  const [noticeProject, canEdit, portfolio, items] = await Promise.all([
    getNoticeProject(), canEditTicket(issue.key), loadPortfolio(), findByTicket(issue.key),
  ]);
  return {
    ready: true,
    issueKey: issue.key,
    projectName: noticeProject?.name ?? null,
    isNoticeProject: noticeProject?.id === String(project.id),
    canEdit,
    portfolio,
    notices: await Promise.all(items.map(async (item) => ({
      id: item.id,
      issueKey: item.issueKey,
      needsReview: item.needsReview,
      canConfirm: isConfirmable(item),
      notice: item.notice,
      changes: await loadChanges(item.id),
    }))),
  };
});

// Saves what a person decided about a notice, and says so on the ticket.
async function saveDecision(issueKey, notice, { position, receivedAt, network, prefix }) {
  const outcome = await saveNotice(notice, { issueKey, position, receivedAt, confirmed: true, ...network });
  const message = describeOutcome(outcome);
  await updateReviewLabel(issueKey);
  await addInternalComment(issueKey, [`${prefix} ${message}`]);
  return { ok: !outcome.needsReview, message, errors: {} };
}

const loadNetwork = async () => {
  const { circuits, parts } = await loadPortfolio();
  return { circuits, parts };
};

// The only place that can apply a cancellation read by AI
// (docs/decisions/ai-cancellations.md).
resolver.define('confirmClosing', change(async (issueKey, { id }) => {
  const closing = (await findWaiting(issueKey)).find((item) => item.id === id && isConfirmable(item));
  if (!closing) return refuse('There is nothing left to confirm. Somebody may have done it already.');
  return saveDecision(issueKey, closing.notice, {
    position: positionOf(closing),
    receivedAt: closing.notice.receivedAt,
    network: await loadNetwork(),
    prefix: 'Confirmed by a person.',
  });
}));

// Corrects a notice of this ticket. Without an `id`, a person typed in the whole notice.
resolver.define('saveReview', change(async (issueKey, { item: typed }) => {
  const id = typed?.id;
  const saved = await findByTicket(issueKey);
  const item = id ? saved.find((other) => other.id === id) : null;
  if (id && !item) return refuse('This notice is gone. Somebody may have changed it. Reload the panel.');
  if (!id && saved.length > 0) return refuse('This ticket already has a notice. Reload the panel and correct that one.');
  if (item && item.issueKey !== issueKey) return refuse(`The newest facts about this maintenance come from ${item.issueKey}. Correct it there.`);

  const network = await loadNetwork();
  const isAccepted = Boolean(item) && !item.needsReview;
  const { value, errors } = checkReview(typed, item?.notice ?? null, { ...network, isAccepted });
  if (!value) return refuse('Some fields need another look.', errors);
  return saveDecision(issueKey, value, {
    // An accepted notice has no position. Without its own word here, saving it could
    // delete another notice that still waits on this ticket.
    position: item ? (isAccepted ? 'accepted' : positionOf(item)) : 0,
    receivedAt: item ? item.notice.receivedAt : (await readTicket(issueKey)).createdAt,
    network,
    prefix: item ? 'Checked by a person.' : 'Typed in by a person.',
  });
}));

// Throws away one reading that waits for a person. Without an `id`, the ticket only looked
// like a notice. An accepted notice is never touched.
resolver.define('dismissNotice', change(async (issueKey, { id }) => {
  const item = id ? (await findWaiting(issueKey)).find((other) => other.id === id) : null;
  if (id && !item) return refuse('This notice no longer waits for a review. Reload the panel.');
  if (item) await deleteWaiting(item.id);
  await updateReviewLabel(issueKey);
  const message = item && isConfirmable(item)
    ? `A person decided that ${maintenanceName(item.notice)} is not ${item.notice.status.toLowerCase()}. Nothing has changed.`
    : 'A person decided that this is not a maintenance notice. Totality no longer waits for a review.';
  await addInternalComment(issueKey, [message]);
  return { ok: true, message };
}));

defineTimeline(resolver); // saveDraft

export const handler = resolver.getDefinitions();
