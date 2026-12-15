// The seven smaller checks from PLAN.md, phase 0. Each one does the smallest real
// thing that a later feature depends on, then saves whether it worked.
import api, { route } from '@forge/api';
import { runCheck, saveResult } from './store.js';

const TEST_TITLE = 'Totality check - safe to delete';
const BLOCK_WORDS = 'totality block test';

const post = (body) => ({
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
});

// Some calls, such as creating a link, succeed with an empty answer.
async function read(response) {
  const text = await response.text();
  if (!response.ok) throw new Error(`Atlassian answered ${response.status}: ${text.slice(0, 300)}`);
  return text ? JSON.parse(text) : null;
}

// Sites name these fields differently ("Planned start" or "Planned start date").
async function readChangeDates(projectId) {
  const fields = await read(await api.asUser().requestJira(route`/rest/api/3/field`));
  const named = (pattern) => fields.filter((field) => field.schema?.customId && pattern.test(field.name));
  const starts = named(/^planned start/i);
  const ends = named(/^planned end/i);
  if (!starts.length || !ends.length) return { pass: false, detail: 'This site has no planned start and end fields.' };

  const filled = starts.map((field) => `cf[${field.schema.customId}] is not EMPTY`).join(' OR ');
  const { issues } = await read(await api.asUser().requestJira(route`/rest/api/3/search/jql`, post({
    jql: `project = ${projectId} AND (${filled}) ORDER BY created DESC`,
    fields: [...starts, ...ends].map((field) => field.id),
    maxResults: 50,
  })));
  const valueOf = (issue, candidates) => candidates.map((field) => issue.fields[field.id]).find(Boolean);
  const change = issues.find((issue) => valueOf(issue, starts) && valueOf(issue, ends));
  return change
    ? { pass: true, detail: `${change.key} is planned from ${valueOf(change, starts)} to ${valueOf(change, ends)}.` }
    : { pass: false, detail: 'No change in this space has both a planned start and a planned end.' };
}

// Started from the ticket panel, on the ticket that is open.
export async function runTicketChecks(issueKey) {
  const { fields } = await read(await api.asUser().requestJira(route`/rest/api/3/issue/${issueKey}?fields=project,issuetype`));
  const { permissions } = await read(await api.asUser().requestJira(
    route`/rest/api/3/mypermissions?issueKey=${issueKey}&permissions=ADD_COMMENTS,LINK_ISSUES`,
  ));
  // The app comments and links as itself below, so the person must be allowed to do both.
  if (!permissions.ADD_COMMENTS.havePermission || !permissions.LINK_ISSUES.havePermission) {
    throw new Error('You need permission to comment on and link this ticket.');
  }

  let newKey;
  await runCheck('create', async () => {
    newKey = (await read(await api.asUser().requestJira(route`/rest/api/3/issue`, post({
      fields: { project: { id: fields.project.id }, issuetype: { id: fields.issuetype.id }, summary: TEST_TITLE },
    })))).key;
    return { pass: true, detail: `Created ${newKey}. You can delete it when all checks are done.` };
  });

  await runCheck('link', async () => {
    if (!newKey) return { pass: false, detail: 'There was no new ticket to link, because creating one failed.' };
    await read(await api.asApp().requestJira(route`/rest/api/3/issueLink`, post({
      type: { name: 'Relates' }, inwardIssue: { key: newKey }, outwardIssue: { key: issueKey },
    })));
    return { pass: true, detail: `Linked ${newKey} to ${issueKey}.` };
  });

  await runCheck('comment', async () => {
    const comment = await read(await api.asApp().requestJira(
      route`/rest/servicedeskapi/request/${issueKey}/comment`,
      post({ body: 'Totality check: customers must not see this comment.', public: false }),
    ));
    return comment.public === false
      ? { pass: true, detail: `Jira saved the comment on ${issueKey} as internal. Open the ticket in the portal to confirm it is hidden.` }
      : { pass: false, detail: `The comment on ${issueKey} is public. Delete it.` };
  });

  await runCheck('dates', () => readChangeDates(fields.project.id));
}

export const checkPage = (accountId) => runCheck('page', async () => {
  const { results } = await read(await api.asUser().requestConfluence(route`/wiki/api/v2/spaces?type=personal&limit=250`));
  const space = results.find((item) => item.spaceOwnerId === accountId);
  if (!space) return { pass: false, detail: 'Confluence answered, but you have no personal space to put a test page in.' };
  await read(await api.asUser().requestConfluence(route`/wiki/api/v2/pages`, post({
    spaceId: space.id,
    status: 'current',
    title: `${TEST_TITLE} ${new Date().toISOString()}`,
    body: { representation: 'storage', value: '<p>Created by the Totality app.</p>' },
  })));
  return { pass: true, detail: `Created a page in your personal space, ${space.name}.` };
});

// Runs on every workflow step an admin adds it to. It blocks only tickets that
// have the test words in the title. If our code fails, the change is allowed.
export async function changeGate({ issue }) {
  try {
    const { fields } = await read(await api.asApp().requestJira(route`/rest/api/3/issue/${issue.key}?fields=summary`));
    if (!fields.summary.toLowerCase().includes(BLOCK_WORDS)) return { result: true };
    await saveResult('gate', { pass: true, detail: `Blocked ${issue.key} from moving.` });
    return { result: false, errorMessage: 'Totality blocked this change. This is only a test.' };
  } catch (error) {
    console.error('Change gate failed, so the change was allowed', error);
    return { result: true };
  }
}

// Offered only through MCP, so a saved result proves that an outside tool called us.
export async function checkConnection() {
  await saveResult('mcp', { pass: true, detail: 'An outside AI tool called the app.' });
  return { connected: true };
}
