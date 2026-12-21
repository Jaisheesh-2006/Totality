// The smaller checks from PLAN.md, phase 0. Each one does the smallest real
// thing that a later feature depends on, then saves whether it worked.
import api, { route } from '@forge/api';
import { runCheck } from './store.js';

const TEST_TITLE = 'Totality check - safe to delete';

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
