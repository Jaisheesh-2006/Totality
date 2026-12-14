// Check 5: does the Rovo agent call the app, and does it pass the open ticket?
import { saveResult } from './store.js';

export async function checkTicketLink(payload) {
  // Only trust the ticket Atlassian supplies, never one the AI typed.
  const issueKey = payload.context?.jira?.issueKey ?? null;
  await saveResult('rovo', {
    pass: Boolean(issueKey),
    detail: issueKey
      ? `The agent called the app and passed ticket ${issueKey}.`
      : 'The agent called the app, but without a ticket. Ask again from inside a ticket.',
  });
  return issueKey
    ? { connected: true, ticket: issueKey }
    : { connected: true, ticket: null, note: 'No ticket is open. Open one and ask again.' };
}
