// The ticket that the Rovo actions work on.
import { isReady, queueSetup } from '../db/setup.js';

export const NO_TICKET = 'No ticket is open. Open one and ask again.';

// Only trust the ticket Atlassian supplies, never one the AI typed.
export const openTicket = (payload) => payload.context?.jira?.issueKey ?? null;

// Why nothing can be answered yet, or null.
export async function whyNotReady() {
  if (await isReady()) return null;
  await queueSetup();
  return 'Totality is still setting up. Try again in a minute.';
}
