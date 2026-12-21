// Answers "is this safe?" and "which sites go dark?" for the Rovo agent and, through MCP,
// for outside AI tools. On an incident it says what likely caused it. It only reads.
import api from '@forge/api';
import { changeWindowId } from '../core/changes.js';
import { reportIncident, reportNetwork, reportWork } from '../core/risk-report.js';
import { findChange } from '../db/changes.js';
import { findIncident } from '../db/incidents.js';
import { findByTicket } from '../db/notices.js';
import { loadPortfolio } from '../db/portfolio.js';
import { readLatestReply, readTicket } from '../ingest/jira.js';
import { openTicket, whyNotReady } from './open-ticket.js';

const MAX_DAYS = 28; // As far as the timeline looks.

export async function checkRisk(payload) {
  const note = await whyNotReady();
  if (note) return { note };
  const now = Date.now();
  const issueKey = openTicket(payload);
  const siteName = String(payload.site ?? '');
  const days = Math.min(Math.max(Math.round(Number(payload.days)) || 14, 1), MAX_DAYS);

  const isAboutTicket = issueKey && !siteName && payload.whole_network !== true;

  // On an incident the likely cause always comes first, whatever the agent asked for: it
  // often asks about the whole network, which says nothing about one line that is down.
  const incident = issueKey ? await findIncident(issueKey) : null;
  if (incident) {
    await readTicket(issueKey, api.asUser()); // Fails when this person may not see the ticket.
    const portfolio = await loadPortfolio();
    return {
      ticket: issueKey,
      thisIncident: reportIncident(portfolio, incident),
      ...(!isAboutTicket && { network: reportNetwork(portfolio, { now, days, siteName }) }),
    };
  }

  if (isAboutTicket) {
    await readTicket(issueKey, api.asUser());
    const change = await findChange(issueKey);
    if (change) {
      return change.circuitIds.length > 0
        ? { ticket: issueKey, thisChange: reportWork(await loadPortfolio(), [changeWindowId(issueKey)], now) }
        : { ticket: issueKey, note: 'A person said that this change takes no line down.' };
    }
    const items = await findByTicket(issueKey);
    const accepted = items.filter(({ needsReview }) => !needsReview).map(({ id }) => id);
    const waiting = items.length - accepted.length;
    const reply = accepted.length > 0 ? await readLatestReply(issueKey, api.asUser()) : null;
    return {
      ticket: issueKey,
      maintenance: reportWork(await loadPortfolio(), accepted, now),
      ...(waiting > 0 && { review: 'A person must still check a notice on this ticket, in the Totality panel.' }),
      // Without this, the agent stops here when it is started on a ticket without a question.
      ...(reply && { nextStep: 'This ticket has a public reply. Use the carrier-reply skill to check the times it offers, if the user has not asked about something else.' }),
      ...(items.length === 0 && { note: 'Totality has no maintenance from this ticket.' }),
    };
  }
  return reportNetwork(await loadPortfolio(), { now, days, siteName });
}
