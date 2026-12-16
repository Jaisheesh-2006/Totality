// The smaller checks from PLAN.md, phase 0. Each one does the smallest real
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
