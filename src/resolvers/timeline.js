// What the timeline frame can ask the backend to save. It loads its data with
// `getNetwork`, and a moved bar is never saved.
import { draftReschedule } from '../core/draft-email.js';
import { loadPortfolio } from '../db/portfolio.js';
import { isReady } from '../db/setup.js';
import { addInternalComment } from '../ingest/jira.js';
import { canEditTicket } from './permissions.js';

const refuse = (message) => ({ ok: false, message });

// The browser only says which maintenance and which time. The ticket and the text come
// from saved data, so nobody can make the app post their own words.
async function saveDraft({ payload }) {
  if (!(await isReady())) return refuse('Totality is still setting up. Try again in a minute.');
  const { windowId, start } = payload ?? {};
  const portfolio = await loadPortfolio();
  const issueKey = portfolio.windows.find(({ id }) => id === windowId)?.issueKey;
  if (!issueKey) return refuse('This maintenance has no ticket.');
  if (!(await canEditTicket(issueKey))) return refuse('You need permission to edit this ticket.');

  const draft = draftReschedule(portfolio, windowId, start, Date.now());
  if (!draft.ok) return draft;
  await addInternalComment(issueKey, [
    'Draft email to the carrier. Totality wrote it and has not sent it.',
    ...draft.text.split('\n').filter(Boolean), // Jira refuses an empty line of text.
  ]);
  return { ok: true, message: `Saved to ${issueKey} as an internal comment.` };
}

export function defineTimeline(resolver) {
  resolver.define('saveDraft', saveDraft);
}
