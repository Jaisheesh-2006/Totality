// What the timeline can ask about hidden shared parts. They are worked out every time, so
// nothing is out of date and only a person's "no" has to be saved.
import { randomUUID } from 'node:crypto';
import { checkPart } from '../core/network.js';
import { LOOK_BACK, newSharedPart, pairKey, suggestSharedParts } from '../core/shared-parts.js';
import { loadIncidentsSince } from '../db/incidents.js';
import { loadPortfolio } from '../db/portfolio.js';
import { isReady } from '../db/setup.js';
import { addInferredPart, dismissPair, loadDismissedPairs } from '../db/shared-parts.js';
import { isJiraAdmin } from './permissions.js';

const refuse = (message) => ({ ok: false, message });

// shortcut: a year of notices must fit in one database answer of 4 MiB, about 4,000 of
// them. Above that only the suggestions fail. Then load the notices in pages.
async function findSuggestions() {
  const now = Date.now();
  const [portfolio, incidents, dismissed] = await Promise.all([
    loadPortfolio(undefined, now, LOOK_BACK), loadIncidentsSince(now - LOOK_BACK), loadDismissedPairs(),
  ]);
  return { portfolio, suggestions: suggestSharedParts(portfolio, incidents, dismissed, now) };
}

// Runs `action` for a pair that is suggested right now, so a browser cannot make up one.
const decide = (action) => async ({ payload }) => {
  if (!(await isJiraAdmin())) return refuse('Only Jira admins can change the network.');
  if (!(await isReady())) return refuse('Totality is still setting up. Try again in a minute.');
  const { portfolio, suggestions } = await findSuggestions();
  const ids = Array.isArray(payload?.circuitIds) ? payload.circuitIds : [];
  const found = suggestions.find(({ circuitIds }) => pairKey(circuitIds) === pairKey(ids));
  if (!found) return refuse('This suggestion is gone. Somebody may have answered it already.');
  return action(found.circuitIds, portfolio);
};

const confirm = decide(async (circuitIds, portfolio) => {
  const { value, errors } = checkPart(newSharedPart(circuitIds, portfolio.circuits), portfolio);
  if (!value) return refuse(`${Object.values(errors).join(' ')} Choose it for both lines, under Your network.`);
  await addInferredPart({ ...value, id: randomUUID() }, circuitIds);
  return { ok: true, message: `Saved as the shared part "${value.name}". You can rename it under Your network.` };
});

const dismiss = decide(async (circuitIds) => {
  await dismissPair(circuitIds);
  return { ok: true, message: 'Saved. Totality will not suggest these two lines again.' };
});

export function defineSharedParts(resolver) {
  resolver.define('getSuggestions', async () => ((await isReady()) ? (await findSuggestions()).suggestions : []));
  resolver.define('confirmSuggestion', confirm);
  resolver.define('dismissSuggestion', dismiss);
}
