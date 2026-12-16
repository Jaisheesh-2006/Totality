// The Jira calls that taking in a notice needs.
import api, { route } from '@forge/api';
import { adfToText } from '../core/adf.js';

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

// The carrier is the customer of an emailed ticket, and would get a public comment by
// email. The property makes it internal.
export async function addInternalComment(issueKey, lines) {
  const comment = await getJson(await api.asApp().requestJira(route`/rest/api/3/issue/${issueKey}/comment`, post({
    body: {
      type: 'doc',
      version: 1,
      content: lines.map((text) => ({ type: 'paragraph', content: [{ type: 'text', text }] })),
    },
    properties: [{ key: 'sd.public.comment', value: { internal: true } }],
  })));
  if (comment.jsdPublic !== false) console.error(`The comment on ${issueKey} may be visible to customers`);
}

// Adds or removes one label and leaves the others alone.
export async function setLabel(issueKey, label, isOn) {
  const response = await api.asApp().requestJira(route`/rest/api/3/issue/${issueKey}`, {
    ...post({ update: { labels: [{ [isOn ? 'add' : 'remove']: label }] } }),
    method: 'PUT',
  });
  if (!response.ok) throw new Error(`Jira answered ${response.status}: ${(await response.text()).slice(0, 300)}`);
}

// Created as the person who pasted it, so Jira decides whether they may. Only the demo
// loader, which runs without a person, passes the app as `as`. A code block keeps every
// space and line break, which the standard format depends on.
export async function createTicket({ projectId, issueTypeId, summary, text }, as = api.asUser()) {
  const response = await as.requestJira(route`/rest/api/3/issue`, post({
    fields: {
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
