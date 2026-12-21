// Links an incident to the maintenance that likely caused it, and remembers that. The
// Jira calls are arguments, so tests need no Jira.
import { describeCause, likelyCauses } from '../core/incidents.js';
import { putIncident } from '../db/incidents.js';
import { runQuery } from '../db/query.js';

// `incident` is a saved one (src/db/incidents.js). Only maintenance that was never linked
// before is linked, so a link that a person deleted does not come back. The list is saved
// last: stopping halfway repeats the work, which Jira accepts.
export async function linkCauses(incident, { portfolio, linkTickets, addComment, query = runQuery }) {
  const known = new Set(incident.linked.map(({ windowId }) => windowId));
  const causes = likelyCauses(incident, portfolio).filter(({ windowId }) => !known.has(windowId));
  if (causes.length === 0) return;

  const linked = new Map(); // One entry per maintenance, also when it reaches several sites.
  const lines = [];
  for (const cause of causes) {
    const { issueKey } = portfolio.windows.find(({ id }) => id === cause.windowId);
    if (!linked.has(cause.windowId)) {
      linked.set(cause.windowId, []);
      if (issueKey !== incident.issueKey) await linkTickets(incident.issueKey, issueKey);
    }
    linked.get(cause.windowId).push(...cause.circuitIds);
    lines.push(`Likely cause: ${describeCause(cause, portfolio)} See ${issueKey}.`);
  }
  await addComment(incident.issueKey, [...lines, 'Timing is not proof: please check with the carrier.']);
  await putIncident({
    ...incident,
    linked: [...incident.linked, ...[...linked].map(([windowId, circuitIds]) => ({ windowId, circuitIds }))],
  }, query);
}
