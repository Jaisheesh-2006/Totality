// What the "Notices" tab can ask the backend to do: choose the project that holds the
// notices and the space for runbooks, and turn pasted text into a ticket.
import { noticeTitle } from '../core/notice-title.js';
import { loadPortfolio } from '../db/portfolio.js';
import { getNoticeProject, getRunbookSpace, setNoticeProject, setRunbookSpace } from '../db/settings.js';
import { isReady, queueSetup } from '../db/setup.js';
import { loadSpaces } from '../ingest/confluence.js';
import { createTicket, readProject } from '../ingest/jira.js';
import { queueTicket } from '../ingest/process-ticket.js';
import { readNotice } from '../ingest/read-notice.js';
import { isJiraAdmin } from './permissions.js';

const MAX_TEXT = 30000; // Jira allows 32,767 characters in a description.

const refuse = (message) => ({ ok: false, message });

async function getNoticeSetup() {
  if (!(await isReady())) {
    await queueSetup();
    return { ready: false };
  }
  const [project, canChoose, { circuits }, runbookSpace] = await Promise.all([
    getNoticeProject(), isJiraAdmin(), loadPortfolio(), getRunbookSpace(),
  ]);
  return { ready: true, project, canChoose, runbookSpace, hasCircuits: circuits.length > 0 };
}

async function saveNoticeProject({ payload }) {
  if (!(await isJiraAdmin())) return refuse('Only Jira admins can choose the project.');
  const { projectId, issueTypeId, incidentTypeIds, changeTypeIds } = payload ?? {};
  const project = await readProject(String(projectId));
  // Comments stay hidden from customers only in a service project.
  if (!project?.isServiceDesk) return refuse('Choose a Jira Service Management project.');
  if (!project.issueTypeIds.includes(issueTypeId)) return refuse('Choose a work type of this project.');
  const areTypes = (ids) => Array.isArray(ids) && ids.every((id) => project.issueTypeIds.includes(id));
  if (!areTypes(incidentTypeIds)) return refuse('Choose work types of this project for incidents.');
  if (!areTypes(changeTypeIds)) return refuse('Choose work types of this project for changes.');
  const chosen = [issueTypeId, ...new Set(incidentTypeIds), ...new Set(changeTypeIds)];
  if (new Set(chosen).size < chosen.length) return refuse('Pasted notices, incidents and changes need different work types.');
  await setNoticeProject({ id: project.id, key: project.key, name: project.name, issueTypeId, incidentTypeIds, changeTypeIds });
  return { ok: true };
}

// `spaces` is null when Confluence is not connected. Asked for only when an admin wants to
// choose, so the tab never waits for Confluence.
async function getSpaces() {
  if (!(await isJiraAdmin())) return refuse('Only Jira admins can choose the space.');
  return { ok: true, spaces: await loadSpaces() };
}

async function saveRunbookSpace({ payload }) {
  if (!(await isJiraAdmin())) return refuse('Only Jira admins can choose the space.');
  const space = (await loadSpaces())?.find(({ id }) => id === payload?.spaceId);
  if (!space) return refuse('This space is gone. Choose another one.');
  await setRunbookSpace(space);
  return { ok: true };
}

async function pasteNotice({ payload }) {
  const text = typeof payload?.text === 'string' ? payload.text : '';
  if (!text.trim()) return refuse('Paste the text of a notice first.');
  if (text.length > MAX_TEXT) return refuse(`This text is too long. Totality can read up to ${MAX_TEXT} characters.`);
  const project = await getNoticeProject();
  if (!project) return refuse('A Jira admin must choose a project for notices first.');

  const [notice] = await readNotice({ text, icsFiles: [] });
  const issueKey = await createTicket({
    projectId: project.id, issueTypeId: project.issueTypeId, summary: noticeTitle(text, notice), text,
  });
  // Our own tickets do not reach the trigger (ignoreSelf in manifest.yml).
  await queueTicket({ issueKey, pasted: true });
  return { ok: true, issueKey, isStandard: Boolean(notice) };
}

export function defineNotices(resolver) {
  resolver.define('getNoticeSetup', getNoticeSetup);
  resolver.define('saveNoticeProject', saveNoticeProject);
  resolver.define('getSpaces', getSpaces);
  resolver.define('saveRunbookSpace', saveRunbookSpace);
  resolver.define('pasteNotice', pasteNotice);
}
