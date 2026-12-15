// Small facts that need no table: which Jira project holds the notices, and which
// tickets are already done.
import { kvs } from '@forge/kvs';

const PROJECT_KEY = 'notice-project';
const handledKey = (issueKey) => `handled:${issueKey}`;

// { id, key, name, issueTypeId }, or null until an admin has chosen. `issueTypeId` is
// the work type for pasted notices.
export const getNoticeProject = async () => (await kvs.get(PROJECT_KEY)) ?? null;
export const setNoticeProject = (project) => kvs.set(PROJECT_KEY, project);

export const isHandled = async (issueKey) => (await kvs.get(handledKey(issueKey))) !== undefined;
export const markHandled = (issueKey) => kvs.set(handledKey(issueKey), Date.now());
