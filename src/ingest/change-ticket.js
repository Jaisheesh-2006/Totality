// What Totality does on the ticket of a change: the facts for its panel, and the answer when
// Jira asks whether the change may move on. src/core/changes.js decides.
import { isDone, readPlannedTime, toChangeWindow, whyBlocked } from '../core/changes.js';
import { findNamed } from '../core/incidents.js';
import { findChange } from '../db/changes.js';
import { loadPortfolio } from '../db/portfolio.js';
import { readChanges, readTicket } from './jira.js';

// What the ticket itself says now, whether or not somebody picked its lines.
async function readChange(issueKey) {
  const { dateFields, tickets } = await readChanges([issueKey]);
  if (!tickets.has(issueKey)) throw new Error(`The app cannot read ${issueKey}`);
  return { dateFields, fields: tickets.get(issueKey) };
}

// `circuitIds` is null until a person has picked the lines. Until then `suggestedIds` holds
// the ones that the text names, and they count for nothing.
export async function loadChangeTicket(issueKey, portfolio) {
  const [saved, { dateFields, fields }, { summary, text }] = await Promise.all([
    findChange(issueKey), readChange(issueKey), readTicket(issueKey),
  ]);
  return {
    circuitIds: saved?.circuitIds ?? null,
    suggestedIds: findNamed(`${summary}\n${text}`, portfolio).circuitIds,
    isDone: isDone(fields),
    ...readPlannedTime(fields, dateFields),
  };
}

const ALLOW = { result: true };

// Runs on every workflow step where an admin added the Totality rule. A broken app must not
// stop the work of a team, so whatever goes wrong here allows the change.
export async function changeGate({ issue, modifiedFields }) {
  try {
    const change = await findChange(issue.key);
    if (!change || change.circuitIds.length === 0) return ALLOW;
    const [{ dateFields, fields }, portfolio] = await Promise.all([readChange(issue.key), loadPortfolio()]);
    // A person can change the times in the same step. Those are not saved yet.
    const window = toChangeWindow({ ...change, fields: { ...fields, ...modifiedFields } }, dateFields);
    if (!window) return ALLOW;
    const windows = [...portfolio.windows.filter(({ id }) => id !== window.id), window];
    const errorMessage = whyBlocked({ ...portfolio, windows }, window.id, Date.now());
    return errorMessage ? { result: false, errorMessage } : ALLOW;
  } catch (error) {
    console.error(`Could not check the change ${issue?.key}, so it was allowed`, error);
    return ALLOW;
  }
}
