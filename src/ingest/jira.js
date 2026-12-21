// The Jira calls that taking in a notice or an incident needs.
import api, { route } from '@forge/api';
import { adfToText } from '../core/adf.js';
import { findDateFields } from '../core/changes.js';

const MAX_FILE_BYTES = 1024 * 1024; // A real notice file is a few kilobytes.

const post = (body) => ({
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
});

async function getJson(response) {
  if (!response.ok) throw new Error(`Jira answered ${response.status}: ${(await response.text()).slice(0, 300)}`);
  return response.json();
}

// `as` is api.asUser() when a person asked for this, so Jira checks that they may see
// the ticket. The background job has no person, so it reads as the app.
export async function readTicket(issueKey, as = api.asApp()) {
  const { fields } = await getJson(
    await as.requestJira(route`/rest/api/3/issue/${issueKey}?fields=summary,description,created,project,attachment`),
  );
  return {
    projectId: fields.project.id,
    createdAt: Date.parse(fields.created),
    summary: fields.summary,
    text: adfToText(fields.description),
    attachments: fields.attachment ?? [],
  };
}

// The newest comment that the carrier can see, or null: { author, at, text }. Our own drafts
// are internal and contain times, so they must never be read as an offer from the carrier.
export async function readLatestReply(issueKey, as) {
  const { comments } = await getJson(
    await as.requestJira(route`/rest/api/3/issue/${issueKey}/comment?orderBy=-created&maxResults=50`),
  );
  const reply = comments.find(({ jsdPublic }) => jsdPublic === true);
  return reply ? { author: reply.author?.displayName ?? null, at: Date.parse(reply.created), text: adfToText(reply.body) } : null;
}

// The contents of the calendar files on a ticket.
export const readIcsFiles = (attachments) => Promise.all(
  attachments
    .filter(({ filename, size }) => filename.toLowerCase().endsWith('.ics') && size <= MAX_FILE_BYTES)
    .map(async ({ id, filename }) => {
      const response = await api.asApp().requestJira(route`/rest/api/3/attachment/content/${id}?redirect=false`);
      if (!response.ok) throw new Error(`Could not download ${filename}: Jira answered ${response.status}`);
      return response.text();
    }),
);

// A line is text, or a ready node in the Atlassian Document Format.
const addComment = async (issueKey, lines, extra = {}) =>
  getJson(await api.asApp().requestJira(route`/rest/api/3/issue/${issueKey}/comment`, post({
    body: {
      type: 'doc',
      version: 1,
      content: lines.map((line) => (typeof line === 'string' ? { type: 'paragraph', content: [{ type: 'text', text: line }] } : line)),
    },
    ...extra,
  })));

// Customers of the ticket can see it. Only the demo loader uses this, on its own tickets.
export const addPublicComment = (issueKey, lines) => addComment(issueKey, lines);

// The carrier is the customer of an emailed ticket, and would get a public comment by
// email. The property makes it internal.
export async function addInternalComment(issueKey, lines) {
  const comment = await addComment(issueKey, lines, {
    properties: [{ key: 'sd.public.comment', value: { internal: true } }],
  });
  if (comment.jsdPublic !== false) console.error(`The comment on ${issueKey} may be visible to customers`);
}

// Jira accepts a link that is already there. Returns false when it refuses: linking is
// turned off on this site, or one of the tickets is gone.
export async function linkTickets(issueKey, otherKey) {
  const response = await api.asApp().requestJira(route`/rest/api/3/issueLink`, post({
    type: { name: 'Relates' }, inwardIssue: { key: issueKey }, outwardIssue: { key: otherKey },
  }));
  if (response.ok) return true;
  if (response.status === 404) return false;
  throw new Error(`Could not link ${issueKey} to ${otherKey}: Jira answered ${response.status}`);
}

// Puts a runbook under the links of a ticket. The id belongs to the maintenance, so a newer
// runbook takes the place of the older one. Returns false when Jira refuses: linking is
// turned off, or this person may not link.
export async function linkPage(issueKey, { noticeId, url, title }) {
  const response = await api.asUser().requestJira(route`/rest/api/3/issue/${issueKey}/remotelink`, post({
    globalId: `totality-runbook:${noticeId}`, relationship: 'runbook', object: { url, title },
  }));
  if (!response.ok) console.error(`Could not link the runbook to ${issueKey}: Jira answered ${response.status}`);
  return response.ok;
}

// "https://example.atlassian.net", for links that are read outside Jira.
export const readSiteUrl = async () =>
  (await getJson(await api.asUser().requestJira(route`/rest/api/3/serverInfo`))).baseUrl;

// Adds or removes one label and leaves the others alone.
export async function setLabel(issueKey, label, isOn) {
  const response = await api.asApp().requestJira(route`/rest/api/3/issue/${issueKey}`, {
    ...post({ update: { labels: [{ [isOn ? 'add' : 'remove']: label }] } }),
    method: 'PUT',
  });
  if (!response.ok) throw new Error(`Jira answered ${response.status}: ${(await response.text()).slice(0, 300)}`);
}

export const readDateFields = async () =>
  findDateFields(await getJson(await api.asApp().requestJira(route`/rest/api/3/field`)));

// The planned times and the status of these change tickets, as { dateFields, tickets }, where
// `tickets` maps a ticket key to its fields. A ticket that was deleted is missing. Any other
// failure is an error, because leaving a change out would hide a risk.
export async function readChanges(issueKeys) {
  const dateFields = await readDateFields();
  const { issues, issueErrors = [] } = await getJson(await api.asApp().requestJira(route`/rest/api/3/issue/bulkfetch`, post({
    issueIdsOrKeys: issueKeys, fields: ['status', ...dateFields.startIds, ...dateFields.endIds],
  })));
  if (issueErrors.length > 0) throw new Error(`Jira could not read ${issueErrors.length} of the changes`);
  return { dateFields, tickets: new Map(issues.map(({ key, fields }) => [key, fields])) };
}

// Created as the person who pasted it, so Jira decides whether they may. Only the demo
// loader, which runs without a person, passes the app as `as`. A code block keeps every
// space and line break, which the standard format depends on.
export async function createTicket({ projectId, issueTypeId, summary, text, fields = {} }, as = api.asUser()) {
  const response = await as.requestJira(route`/rest/api/3/issue`, post({
    fields: {
      ...fields,
      project: { id: projectId },
      issuetype: { id: issueTypeId },
      summary,
      description: { type: 'doc', version: 1, content: [{ type: 'codeBlock', content: [{ type: 'text', text }] }] },
    },
  }));
  return (await getJson(response)).key;
}

// Returns false when Jira refuses: the app may not delete it, or a person added subtasks
// to it. A ticket that is already gone counts as deleted.
export async function deleteTicket(issueKey) {
  const response = await api.asApp().requestJira(route`/rest/api/3/issue/${issueKey}`, { method: 'DELETE' });
  if (response.ok || response.status === 404) return true;
  if (response.status === 400 || response.status === 403) return false;
  throw new Error(`Could not delete ${issueKey}: Jira answered ${response.status}`);
}

// { id, key, name, isServiceDesk, issueTypeIds }, or null when this person cannot see it.
export async function readProject(projectId) {
  const response = await api.asUser().requestJira(route`/rest/api/3/project/${projectId}`);
  if (response.status === 404) return null;
  const { id, key, name, projectTypeKey, issueTypes } = await getJson(response);
  return {
    id, key, name,
    isServiceDesk: projectTypeKey === 'service_desk',
    issueTypeIds: issueTypes.filter((type) => !type.subtask).map((type) => type.id),
  };
}
