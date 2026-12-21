// Small facts that need no table: which Jira project holds the notices, which
// tickets are already done, where the runbooks are, and how far the demo loader is.
import { kvs } from '@forge/kvs';

const PROJECT_KEY = 'notice-project';
const DEMO_KEY = 'demo-status';
const SPACE_KEY = 'runbook-space';
const runbookKey = (noticeId) => `runbook:${noticeId}`;
const handledKey = (issueKey) => `handled:${issueKey}`;

// { id, key, name, issueTypeId, incidentTypeIds, changeTypeIds }, or null until an admin has
// chosen. `issueTypeId` is the work type for pasted notices. The two lists are the work types
// that count as incidents and as changes: missing when the choice was made before that
// question existed.
export const getNoticeProject = async () => (await kvs.get(PROJECT_KEY)) ?? null;
export const setNoticeProject = (project) => kvs.set(PROJECT_KEY, project);

export const isHandled = async (issueKey) => (await kvs.get(handledKey(issueKey))) !== undefined;
export const markHandled = (issueKey) => kvs.set(handledKey(issueKey), Date.now());
export const forgetHandled = (issueKey) => kvs.delete(handledKey(issueKey));

// The Confluence space for runbooks, { id, name }, or null until an admin has chosen.
export const getRunbookSpace = async () => (await kvs.get(SPACE_KEY)) ?? null;
export const setRunbookSpace = (space) => kvs.set(SPACE_KEY, space);

// The runbook of one maintenance: { url, title, facts }, or null. `facts` is what the page
// said when it was written (src/core/runbook.js).
export const getRunbook = async (noticeId) => (await kvs.get(runbookKey(noticeId))) ?? null;
export const setRunbook = (noticeId, runbook) => kvs.set(runbookKey(noticeId), runbook);
export const forgetRunbook = (noticeId) => kvs.delete(runbookKey(noticeId));

// Written by src/demo/job.js, which describes the shape. Null when there is no demo data.
export const getDemoStatus = async () => (await kvs.get(DEMO_KEY)) ?? null;
export const setDemoStatus = (status) => kvs.set(DEMO_KEY, status);
export const clearDemoStatus = () => kvs.delete(DEMO_KEY);
