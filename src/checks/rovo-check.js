// Check 5: does the Rovo agent call the app, and does it pass the open ticket?
// Check 2: can the agent read an email and pass us the facts correctly?
import api, { route } from '@forge/api';
import { adfToText } from '../core/adf.js';
import { checkReading } from '../core/ai-notice.js';
import { SAMPLE_EXPECTED } from './sample-email.js';
import { runCheck, saveResult } from './store.js';

const NO_TICKET = 'No ticket is open. Open one and ask again.';

// Only trust the ticket Atlassian supplies, never one the AI typed.
const openTicket = (payload) => payload.context?.jira?.issueKey ?? null;

// asUser() reads the ticket as the person chatting, so nobody can read a ticket
// through the agent that they cannot open themselves.
async function readDescription(issueKey) {
  const response = await api.asUser().requestJira(route`/rest/api/3/issue/${issueKey}?fields=description`);
  if (!response.ok) throw new Error(`Jira answered ${response.status} for ${issueKey}`);
  return adfToText((await response.json()).fields.description);
}

export async function checkTicketLink(payload) {
  const issueKey = openTicket(payload);
  await saveResult('rovo', {
    pass: Boolean(issueKey),
    detail: issueKey
      ? `The agent called the app and passed ticket ${issueKey}.`
      : 'The agent called the app, but without a ticket. Ask again from inside a ticket.',
  });
  return issueKey ? { connected: true, ticket: issueKey } : { connected: true, ticket: null, note: NO_TICKET };
}

export async function getNoticeText(payload) {
  const issueKey = openTicket(payload);
  return issueKey ? { ticket: issueKey, text: await readDescription(issueKey) } : { ticket: null, note: NO_TICKET };
}

// The app reads the ticket again here, so quotes are checked against the real
// email and not against whatever the AI says the email contains.
export async function readNotice(payload) {
  const issueKey = openTicket(payload);
  if (!issueKey) return { ticket: null, note: NO_TICKET };
  // Outside runCheck on purpose: if Forge must ask the person for permission, it
  // does so through an error that runCheck would swallow.
  const email = await readDescription(issueKey);

  return runCheck('ai', () => {
    const notice = checkReading(email, payload);
    const wrong = [...notice.problems];
    if (notice.start !== SAMPLE_EXPECTED.start) wrong.push('wrong start');
    if (notice.end !== SAMPLE_EXPECTED.end) wrong.push('wrong end');
    if (notice.circuitRefs.join() !== SAMPLE_EXPECTED.circuitRefs.join()) wrong.push('wrong circuit');
    if (notice.impact !== 'OUTAGE') wrong.push('wrong impact');
    return {
      pass: wrong.length === 0,
      detail: wrong.length === 0
        ? `Rovo read the circuit, start, end and impact on ${issueKey} correctly.`
        : `Rovo read ${issueKey}, but: ${wrong.join('; ')}. This check expects the sample email.`,
    };
  });
}
