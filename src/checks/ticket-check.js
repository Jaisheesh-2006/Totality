// Checks 3 and 4: does a new ticket reach the app, did it come from email, and
// can the app read its .ics attachment?
import api, { route } from '@forge/api';
import { Queue } from '@forge/events';
import { parseMaintnote } from '../core/maintnote.js';
import { errorText, updateTicket } from './store.js';

const queue = new Queue({ key: 'ticket-queue' });
const WAIT_SECONDS = 20;

async function getJson(path) {
  const response = await api.asApp().requestJira(path);
  if (!response.ok) throw new Error(`Jira answered ${response.status}: ${(await response.text()).slice(0, 200)}`);
  return response.json();
}

const readAttachments = async (issueKey) =>
  (await getJson(route`/rest/api/3/issue/${issueKey}?fields=attachment`)).fields.attachment ?? [];

// JSM records how a request arrived. Plain Jira issues do not have this.
async function readChannel(issueKey) {
  const response = await api.asApp().requestJira(route`/rest/api/3/issue/${issueKey}/properties/request.channel.type`);
  if (response.status === 404) return 'not recorded';
  if (!response.ok) return `unknown (Jira answered ${response.status})`;
  return (await response.json()).value?.value ?? 'unknown';
}

async function readIcs(attachment) {
  const response = await api.asApp().requestJira(route`/rest/api/3/attachment/content/${attachment.id}?redirect=false`);
  if (!response.ok) return { name: attachment.filename, error: `Download failed: ${response.status}` };
  const notices = parseMaintnote(await response.text());
  return {
    name: attachment.filename,
    notices: notices.length,
    circuitRefs: notices.flatMap((notice) => notice.circuitRefs),
    problems: notices.flatMap((notice) => notice.problems),
  };
}

// Runs the moment a ticket is created.
export async function onIssueCreated(event) {
  const issueKey = event.issue.key;
  await updateTicket(issueKey, { seenAt: Date.now() });
  try {
    await updateTicket(issueKey, { filesAtOnce: (await readAttachments(issueKey)).length });
  } catch (error) {
    await updateTicket(issueKey, { error: errorText(error) });
  }
  await queue.push({ body: { issueKey }, delayInSeconds: WAIT_SECONDS });
}

// Runs a little later, in case Jira adds attachments after creating the ticket.
export async function onTicketQueued(event) {
  const { issueKey } = event.body;
  try {
    const attachments = await readAttachments(issueKey);
    const icsFiles = attachments.filter(({ filename }) => filename.toLowerCase().endsWith('.ics'));
    await updateTicket(issueKey, {
      channel: await readChannel(issueKey),
      filesLater: attachments.length,
      ics: await Promise.all(icsFiles.map(readIcs)),
      checkedAt: Date.now(),
      error: null,
    });
  } catch (error) {
    console.error(`Could not check ${issueKey}`, error);
    await updateTicket(issueKey, { error: errorText(error), checkedAt: Date.now() });
  }
}
