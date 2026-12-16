// Answers "is this safe?" and "which sites go dark?" for the Rovo agent and, through MCP,
// for outside AI tools. It only reads.
import api from '@forge/api';
import { reportNetwork, reportWork } from '../core/risk-report.js';
import { findByTicket } from '../db/notices.js';
import { loadPortfolio } from '../db/portfolio.js';
import { readTicket } from '../ingest/jira.js';
import { openTicket, whyNotReady } from './open-ticket.js';

const MAX_DAYS = 28; // As far as the timeline looks.

export async function checkRisk(payload) {
  const note = await whyNotReady();
  if (note) return { note };
  const now = Date.now();
  const issueKey = openTicket(payload);
  const siteName = String(payload.site ?? '');
  const days = Math.min(Math.max(Math.round(Number(payload.days)) || 14, 1), MAX_DAYS);

  if (issueKey && !siteName && payload.whole_network !== true) {
    await readTicket(issueKey, api.asUser()); // Fails when this person may not see the ticket.
    const items = await findByTicket(issueKey);
    const accepted = items.filter(({ needsReview }) => !needsReview).map(({ id }) => id);
    const waiting = items.length - accepted.length;
    return {
      ticket: issueKey,
      maintenance: reportWork(await loadPortfolio(), accepted, now),
      ...(waiting > 0 && { review: 'A person must still check a notice on this ticket, in the Totality panel.' }),
      ...(items.length === 0 && { note: 'Totality has no maintenance from this ticket.' }),
    };
  }
  return reportNetwork(await loadPortfolio(), { now, days, siteName });
}
