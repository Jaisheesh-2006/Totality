// Puts the risks into sentences for the Rovo agent and outside AI tools. The numbers come
// from the same functions as the timeline and the ticket panel, so they always match.
import { explainRisk } from './explain-risk.js';
import { describeCause, likelyCauses } from './incidents.js';
import { maintenanceName } from './outcome-text.js';
import { periodLabel } from './time.js';
import { LEVEL_WORDS, buildTimeline } from './timeline.js';
import { ticketVerdict } from './verdict.js';

const DAY = 24 * 60 * 60 * 1000;
const MAX_NAMES = 20; // Enough to recognise the right site in a chat.

const words = (level) => (level ? LEVEL_WORDS[level][1] : 'No lines saved');
const describe = (risks, site, portfolio) => risks.map((risk) =>
  `${words(risk.severity)}, ${periodLabel(risk, site.timeZone)}: ${explainRisk(risk, portfolio).join(' ')}`);
const freezeNote = ({ reason }) => `It overlaps a change freeze: ${reason}.`;

// The site a person means: its exact name, or the only one that contains what they typed.
function findSites(sites, name) {
  const wanted = name.trim().toLowerCase();
  const exact = sites.filter((site) => site.name.trim().toLowerCase() === wanted);
  return exact.length > 0 ? exact : sites.filter((site) => site.name.toLowerCase().includes(wanted));
}

// Every site, or only `siteName`, for the next `days` days. Returns { headline, sites, safeSites, reviews },
// or { note, knownSites } when no single site has that name.
export function reportNetwork(portfolio, { now, days = 14, siteName = '' }) {
  if (portfolio.sites.length === 0) return { note: 'No sites are saved yet. A Jira admin adds them on the Totality page, under Your network.' };
  const { summary, rows, reviews } = buildTimeline(portfolio, { now, from: now, to: now + days * DAY });
  let shown = rows;
  if (siteName.trim()) {
    const found = findSites(portfolio.sites, siteName);
    if (found.length !== 1) {
      const names = (found.length > 0 ? found : portfolio.sites).map(({ name }) => name);
      return {
        note: found.length > 0 ? `Several sites match "${siteName}".` : `No site is called "${siteName}".`,
        knownSites: names.slice(0, MAX_NAMES),
      };
    }
    shown = rows.filter(({ site }) => site.id === found[0].id);
  }
  const { darkWindows, possibleWindows, lastPathHours } = summary;
  const isQuiet = ({ level, risks }) => level === 'ok' && risks.length === 0;
  return {
    headline: `All sites, next ${days} days: ${darkWindows} dark, ${possibleWindows} possibly dark, ${lastPathHours} last-path hours`,
    sites: shown.filter((row) => !isQuiet(row) || siteName).map(({ site, level, risks }) => ({
      site: site.name, level: words(level), risks: describe(risks, site, portfolio),
    })),
    safeSites: shown.filter(isQuiet).length,
    reviews: reviews.map((window) => `${maintenanceName(window)} in ${window.issueKey} must be checked by a person first. It is not counted.`),
  };
}

// What the maintenance of one ticket means. `windowIds` are its accepted notices.
export function reportWork(portfolio, windowIds, now) {
  return windowIds.map((id) => {
    const window = portfolio.windows.find((other) => other.id === id);
    const verdict = ticketVerdict(portfolio, id, now);
    return {
      maintenance: window ? maintenanceName(window) : 'An older maintenance',
      ...(verdict.length === 0 && { note: 'It is over, cancelled or completed, or its lines are not in the network any more. Totality does not warn about it.' }),
      sites: verdict.map(({ site, level, risks, freezes }) => ({
        site: site.name,
        level: words(level),
        workRuns: periodLabel(window, site.timeZone), // Longer than the risk, which has its own time.
        risks: [...describe(risks, site, portfolio), ...freezes.map(freezeNote)],
      })),
    };
  });
}

// What likely caused an incident. `incident` is a saved one (src/db/incidents.js).
export function reportIncident(portfolio, incident) {
  const sites = portfolio.sites.filter(({ id }) => incident.siteIds.includes(id)).map(({ name }) => name);
  if (sites.length === 0) return { note: 'This incident does not name a saved site. A person can choose it in the Totality panel of this ticket.' };
  const causes = likelyCauses(incident, portfolio);
  return {
    sites,
    likelyCauses: causes.map((cause) => ({
      reason: describeCause(cause, portfolio),
      ticket: portfolio.windows.find(({ id }) => id === cause.windowId).issueKey,
    })),
    note: causes.length > 0
      ? 'Likely, not certain: only the time and the place match. A person must check with the carrier.'
      : 'No known carrier maintenance was live there when the incident started. Something else caused it, or Totality has not received the notice.',
  };
}
