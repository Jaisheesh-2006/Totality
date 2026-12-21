// The Confluence calls that a runbook needs. All of them run as the person who pressed the
// button, so Confluence decides what they may see and create.
//
// Confluence is optional. Where the app is not connected to it, Atlassian answers 403. Do not
// catch what asUser() itself throws: Forge needs that error to ask the person for access.
import api, { route } from '@forge/api';

const NOT_CONNECTED = 'Confluence is not connected to Totality.';

const failure = async (response) =>
  new Error(`Confluence answered ${response.status}: ${(await response.text()).slice(0, 300)}`);

// The spaces this person can see, as [{ id, name }], or null when Confluence is not connected.
// Personal spaces are left out: the night team must be able to read the page.
export async function loadSpaces() {
  const spaces = [];
  let path = route`/wiki/api/v2/spaces?status=current&sort=name&limit=250`;
  while (path) {
    const response = await api.asUser().requestConfluence(path);
    if (response.status === 403) return null;
    if (!response.ok) throw await failure(response);
    const { results, _links: links } = await response.json();
    spaces.push(...results.filter(({ type }) => type !== 'personal').map(({ id, name }) => ({ id, name })));
    // The rest of the list is behind a cursor in a relative link.
    const cursor = links?.next && new URL(links.next, 'https://confluence.example').searchParams.get('cursor');
    path = cursor ? route`/wiki/api/v2/spaces?status=current&sort=name&limit=250&cursor=${cursor}` : null;
  }
  return spaces;
}

const PROBLEMS = {
  400: 'Confluence refused the page. If somebody just made this runbook, reload the panel.',
  403: NOT_CONNECTED,
  404: 'You may not create pages in the space for runbooks, or the space is gone.',
};

// `content` is a list of Atlassian Document Format nodes. Returns { url }, or { problem } when a
// person can do something about it.
export async function createPage({ spaceId, title, content }) {
  const response = await api.asUser().requestConfluence(route`/wiki/api/v2/pages`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      spaceId,
      status: 'current',
      title,
      body: { representation: 'atlas_doc_format', value: JSON.stringify({ type: 'doc', version: 1, content }) },
    }),
  });
  if (PROBLEMS[response.status]) {
    console.error(`Could not create a runbook: ${(await failure(response)).message}`);
    return { problem: PROBLEMS[response.status] };
  }
  if (!response.ok) throw await failure(response);
  const { _links: links } = await response.json();
  return { url: `${links.base}${links.webui}` };
}
