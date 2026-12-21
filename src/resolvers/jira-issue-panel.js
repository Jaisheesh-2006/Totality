// What the Totality panel on a ticket can ask the backend to do. The ticket always comes
// from Atlassian's context, never from the browser's request.
import api from '@forge/api';
import Resolver from '@forge/resolver';
import { canConfirm, claimedChange, describeOutcome, maintenanceName } from '../core/outcome-text.js';
import { checkReview } from '../core/review.js';
import { findChange, putChange } from '../db/changes.js';
import { findIncident, putIncident } from '../db/incidents.js';
import { deleteWaiting, findByTicket, findWaiting, loadChanges } from '../db/notices.js';
import { loadPortfolio } from '../db/portfolio.js';
import { getNoticeProject } from '../db/settings.js';
import { isReady, queueSetup } from '../db/setup.js';
import { loadChangeTicket } from '../ingest/change-ticket.js';
import { addInternalComment, readLatestReply, readTicket } from '../ingest/jira.js';
import { queueIncident } from '../ingest/process-ticket.js';
import { updateReviewLabel } from '../ingest/review-label.js';
import { saveNotice } from '../ingest/save-notice.js';
import { findRunbook, writeRunbook } from '../ingest/write-runbook.js';
import { canEditTicket } from './permissions.js';
import { defineTimeline } from './timeline.js';

const resolver = new Resolver();
const refuse = (message, errors = {}) => ({ ok: false, message, errors });

// Only decides whether to offer a button, so an error must not break the whole panel.
const hasReply = (issueKey) => readLatestReply(issueKey, api.asUser()).then(Boolean, (error) => {
  console.error(`Could not read the replies on ${issueKey}`, error);
  return false;
});

const isConfirmable = ({ needsReview, notice }) => canConfirm({ needsReview, problems: notice.problems, notice });
// A waiting notice has the id "<ticket>:<position>".
const positionOf = ({ id }) => id.split(':').at(-1);

// A saved incident stays one when an admin changes the work types later.
const isIncident = (issue, noticeProject, saved) =>
  Boolean(saved) || Boolean(noticeProject?.incidentTypeIds?.includes(String(issue.typeId)));

const isOwnChange = (issue, noticeProject, saved) =>
  Boolean(saved) || Boolean(noticeProject?.changeTypeIds?.includes(String(issue.typeId)));

// Runs `action` with the ticket key, but only for a person who may edit that ticket, in
// the project whose notices Totality reads. Anyone can call a resolver from their browser.
const change = (action) => async ({ payload, context }) => {
  const { issue, project } = context.extension;
  if (!(await isReady())) return refuse('Totality is still setting up. Try again in a minute.');
  if ((await getNoticeProject())?.id !== String(project.id)) return refuse('Totality does not read notices in this project.');
  if (!(await canEditTicket(issue.key))) return refuse('You need permission to edit this ticket.');
  return action(issue.key, payload ?? {}, issue);
};

// Everything the panel shows. The panel works out the verdict and the safe times itself,
// with the same code as the timeline.
resolver.define('getTicket', async ({ context }) => {
  const { issue, project } = context.extension;
  if (!(await isReady())) {
    await queueSetup();
    return { ready: false };
  }
  const [noticeProject, canEdit, portfolio, items, isAnswered, incident, savedChange] = await Promise.all([
    getNoticeProject(), canEditTicket(issue.key), loadPortfolio(), findByTicket(issue.key), hasReply(issue.key),
    findIncident(issue.key), findChange(issue.key),
  ]);
  const isNoticeProject = noticeProject?.id === String(project.id);
  return {
    ready: true,
    issueKey: issue.key,
    projectName: noticeProject?.name ?? null,
    isNoticeProject,
    isIncident: isNoticeProject && isIncident(issue, noticeProject, incident),
    incident,
    change: isNoticeProject && isOwnChange(issue, noticeProject, savedChange) ? await loadChangeTicket(issue.key, portfolio) : null,
    canEdit,
    hasReply: isAnswered,
    portfolio,
    notices: await Promise.all(items.map(async (item) => ({
      id: item.id,
      issueKey: item.issueKey,
      needsReview: item.needsReview,
      canConfirm: isConfirmable(item),
      notice: item.notice,
      changes: await loadChanges(item.id),
      runbook: await findRunbook(portfolio, item),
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

// The only place that can apply a change read by AI (docs/decisions/ai-cancellations.md).
resolver.define('confirmChange', change(async (issueKey, { id }) => {
  const waiting = (await findWaiting(issueKey)).find((item) => item.id === id && isConfirmable(item));
  if (!waiting) return refuse('There is nothing left to confirm. Somebody may have done it already.');
  return saveDecision(issueKey, waiting.notice, {
    position: positionOf(waiting),
    receivedAt: waiting.notice.receivedAt,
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
    ? `A person decided that the email does not say that ${maintenanceName(item.notice)} ${claimedChange(item.notice)}. Nothing has changed.`
    : 'A person decided that this is not a maintenance notice. Totality no longer waits for a review.';
  await addInternalComment(issueKey, [message]);
  return { ok: true, message };
}));

// The ticket did not name a site that we know, or it named the wrong one. The panel shows
// the cause right away. The queue links the tickets, so it never happens twice.
resolver.define('setIncidentSite', change(async (issueKey, { siteId }, issue) => {
  const [saved, noticeProject, { sites, circuits }] = await Promise.all([findIncident(issueKey), getNoticeProject(), loadPortfolio()]);
  if (!isIncident(issue, noticeProject, saved)) return refuse('This ticket is not an incident.');
  const site = sites.find(({ id }) => id === siteId);
  if (!site) return refuse('This site is gone. Reload the panel.');
  // Lines that the ticket names at another site no longer count.
  const isHere = (id) => circuits.some((circuit) => circuit.id === id && circuit.siteId === siteId);
  await putIncident({
    issueKey,
    createdAt: saved?.createdAt ?? (await readTicket(issueKey)).createdAt,
    siteIds: [siteId],
    circuitIds: saved?.circuitIds.filter(isHere) ?? [],
    linked: saved?.linked ?? [],
  });
  await queueIncident(issueKey);
  return { ok: true, message: `Saved. This incident is about ${site.name}.` };
}));

// Which lines our own change takes down. From now on it counts like carrier maintenance.
resolver.define('saveChange', change(async (issueKey, { circuitIds }, issue) => {
  const [saved, noticeProject, { circuits }] = await Promise.all([findChange(issueKey), getNoticeProject(), loadPortfolio()]);
  if (!isOwnChange(issue, noticeProject, saved)) return refuse('This ticket is not a change.');
  if (!Array.isArray(circuitIds) || !circuitIds.every((id) => circuits.some((circuit) => circuit.id === id))) {
    return refuse('One of these lines is gone. Reload the panel.');
  }
  await putChange({ issueKey, circuitIds: [...new Set(circuitIds)] });
  return { ok: true, message: circuitIds.length > 0 ? 'Saved. This change now counts on the timeline.' : 'Saved. This change takes no line down.' };
}));

// One click approves the plan for the night and writes it down. The page belongs to the person
// who pressed the button (docs/decisions/runbook.md).
resolver.define('createRunbook', change(async (issueKey, { id, asComment }) => {
  const item = (await findByTicket(issueKey)).find((other) => other.id === id);
  if (!item) return refuse('This notice is gone. Somebody may have changed it. Reload the panel.');
  if (item.issueKey !== issueKey) return refuse(`The newest facts about this maintenance come from ${item.issueKey}. Create the runbook there.`);
  return writeRunbook(item, { asComment: asComment === true });
}));

defineTimeline(resolver); // saveDraft

export const handler = resolver.getDefinitions();
