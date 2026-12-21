// Takes an incident from "just created" to "linked to its likely cause", without a person.
import { findNamed } from '../core/incidents.js';
import { findIncident, loadIncidentsSince, putIncident } from '../db/incidents.js';
import { loadPortfolio } from '../db/portfolio.js';
import { isReady, queueSetup } from '../db/setup.js';
import { addInternalComment, linkTickets, readTicket } from './jira.js';
import { linkCauses } from './link-causes.js';

const CHECK_AGAIN_FOR = 7 * 24 * 60 * 60 * 1000; // 7 days

const link = (incident, portfolio) => linkCauses(incident, { portfolio, linkTickets, addComment: addInternalComment });

// A saved incident is not read again, so a site that a person picked stays.
export async function processIncident({ issueKey }) {
  if (!(await isReady())) {
    await queueSetup();
    throw new Error('The database is not ready yet');
  }
  const [saved, portfolio] = await Promise.all([findIncident(issueKey), loadPortfolio()]);
  let incident = saved;
  if (!incident) {
    const { createdAt, summary, text } = await readTicket(issueKey);
    incident = { issueKey, createdAt, ...findNamed(`${summary}\n${text}`, portfolio), linked: [] };
    await putIncident(incident); // Before linking, so the hourly check can finish a job that failed.
  }
  await link(incident, portfolio);
}

// Finds what was not known when the incident came in: a notice that was read late, or a
// circuit that was added since.
export async function recheckIncidents() {
  if (!(await isReady())) return;
  const [incidents, portfolio] = await Promise.all([loadIncidentsSince(Date.now() - CHECK_AGAIN_FOR), loadPortfolio()]);
  for (const incident of incidents) {
    try {
      await link(incident, portfolio);
    } catch (error) {
      // For example, the ticket was deleted. The other incidents still get their turn.
      console.error(`Could not check ${incident.issueKey} again`, error);
    }
  }
}
