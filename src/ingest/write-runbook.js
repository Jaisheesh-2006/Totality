// Turns an accepted notice into a runbook: a Confluence page, or an internal comment where
// Confluence cannot be used. src/core/runbook.js writes the text.
import { buildRunbook } from '../core/runbook.js';
import { loadPortfolio } from '../db/portfolio.js';
import { getRunbook, getRunbookSpace, setRunbook } from '../db/settings.js';
import { createPage } from './confluence.js';
import { addInternalComment, linkPage, readSiteUrl } from './jira.js';

const refuse = (message, canComment = false) => ({ ok: false, message, canComment });

// What the panel shows about the runbook of one notice: { url, title, isCurrent }, or null.
// `isCurrent` is false once something on the page is no longer true. This is worked out here
// and not in the browser, because browsers write some dates differently.
export async function findRunbook(portfolio, { id, issueKey }) {
  const saved = await getRunbook(id);
  if (!saved) return null;
  // Work that ended over 30 days ago is not loaded any more, so there is nothing to compare.
  const isLoaded = portfolio.windows.some((window) => window.id === id);
  const facts = buildRunbook(portfolio, id, { issueKey, ticketUrl: '', now: Date.now() })?.facts;
  return { url: saved.url, title: saved.title, isCurrent: !isLoaded || facts === saved.facts };
}

// `item` is a saved notice (src/db/notices.js). Returns { ok, message, runbook } or
// { ok, message, canComment }, where `canComment` offers the internal comment instead.
export async function writeRunbook({ id, issueKey }, { asComment = false } = {}) {
  const now = Date.now();
  const [portfolio, siteUrl] = await Promise.all([loadPortfolio(), readSiteUrl()]);
  const written = buildRunbook(portfolio, id, { issueKey, ticketUrl: `${siteUrl}/browse/${issueKey}`, now });
  if (!written || portfolio.windows.find((window) => window.id === id).end <= now) {
    return refuse('This maintenance is over, cancelled or not checked yet, so it needs no runbook.');
  }
  const { title, facts, content } = written;

  if (asComment) {
    await addInternalComment(issueKey, [title, ...content]);
    return { ok: true, message: `The runbook is saved on ${issueKey} as an internal comment.` };
  }

  const existing = await findRunbook(portfolio, { id, issueKey });
  if (existing?.isCurrent) return { ok: true, message: 'This maintenance already has a runbook.', runbook: existing };

  const space = await getRunbookSpace();
  if (!space) return refuse('A Jira admin must first choose a Confluence space for runbooks, on the Totality page under Notices.', true);
  const { url, problem } = await createPage({ spaceId: space.id, title, content });
  if (problem) return refuse(problem, true);

  // The address comes first: without it, the next press would make a second page.
  await setRunbook(id, { url, title, facts });
  const runbook = { url, title, isCurrent: true };
  const isLinked = await linkPage(issueKey, { noticeId: id, url, title });
  return {
    ok: true,
    message: `The runbook is in the space ${space.name}${isLinked ? ` and linked to ${issueKey}` : `. Jira did not let you link it to ${issueKey}, but this panel keeps the link`}.`,
    runbook,
  };
}
