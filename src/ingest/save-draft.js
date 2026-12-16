// Saves the draft email to the carrier on the ticket. The timeline, the ticket panel and
// the agent all end up here.
import { draftReschedule } from '../core/draft-email.js';
import { loadPortfolio } from '../db/portfolio.js';
import { isReady } from '../db/setup.js';
import { canEditTicket } from '../resolvers/permissions.js';
import { addInternalComment } from './jira.js';

const refuse = (message) => ({ ok: false, message });

// The caller only says which maintenance and which time. The ticket and the text come from
// saved data, so nobody, and no AI, can make the app post their own words.
export async function saveDraft({ windowId, start, end }) {
  if (!(await isReady())) return refuse('Totality is still setting up. Try again in a minute.');
  const portfolio = await loadPortfolio();
  const issueKey = portfolio.windows.find(({ id }) => id === windowId)?.issueKey;
  if (!issueKey) return refuse('This maintenance has no ticket.');
  if (!(await canEditTicket(issueKey))) return refuse('You need permission to edit this ticket.');

  const draft = draftReschedule(portfolio, windowId, start, Date.now(), end);
  if (!draft.ok) return draft;
  await addInternalComment(issueKey, [
    'Draft email to the carrier. Totality wrote it and has not sent it.',
    ...draft.text.split('\n').filter(Boolean), // Jira refuses an empty line of text.
  ]);
  return { ok: true, message: `Saved to ${issueKey} as an internal comment.` };
}
