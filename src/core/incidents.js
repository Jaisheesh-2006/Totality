// Finds the carrier maintenance that was going on when an incident started. It only
// compares names and times, so the answer is "likely", never "certain"
// (docs/decisions/incident-links.md).
//
// Shapes used here:
//   incident: { createdAt, siteIds, circuitIds }
//             `circuitIds` are the lines the ticket names. It can be empty: many tickets
//             only say which site is down.
//   cause:    { windowId, siteId, circuitIds, certain }
//             `certain` is false when the line may well have kept working.
import { hasWord, namesRef } from './match-refs.js';
import { maintenanceName } from './outcome-text.js';
import { findReached, isHarmless } from './redundancy.js';
import { periodLabel } from './time.js';

const oneLine = (text) => text.trim().replace(/\s+/g, ' ');

// Which saved sites and circuits does the text of a ticket name? Only exact names and
// references count. A named part stands for every circuit that uses it.
export function findNamed(text, { sites, circuits, parts }) {
  const words = oneLine(text);
  const partIds = parts.filter((part) => namesRef(words, part)).map(({ id }) => id);
  const named = circuits.filter((circuit) =>
    namesRef(words, circuit) || circuit.dependsOn.some((id) => partIds.includes(id)));

  // "Austin clinic" also contains the name of a site called "Austin". So the longest names
  // go first, and each one that is found is taken out of the text.
  let rest = words.toLowerCase();
  const siteIds = new Set(named.map(({ siteId }) => siteId));
  for (const site of sites.toSorted((a, b) => b.name.length - a.name.length)) {
    const name = oneLine(site.name).toLowerCase();
    if (!hasWord(rest, name)) continue;
    siteIds.add(site.id);
    rest = rest.replaceAll(name, ' | ');
  }
  return { siteIds: [...siteIds], circuitIds: named.map(({ id }) => id) };
}

// Every maintenance that was live at the incident's sites when it started, one entry per
// maintenance and site, the certain ones first. Completed work counts too: it was live.
export function likelyCauses({ createdAt, siteIds, circuitIds }, { circuits, windows }) {
  const live = windows.filter((window) =>
    !window.needsReview && window.status !== 'CANCELLED' && !isHarmless(window) &&
    window.start <= createdAt && createdAt < window.end);

  const causes = live.flatMap((window) => {
    const reached = findReached(window, circuits);
    return siteIds.flatMap((siteId) => {
      const atSite = reached.filter(({ circuit }) => circuit.siteId === siteId);
      // When the ticket names lines of this site, work on its other lines is no cause.
      const isNamed = ({ id }) => circuitIds.includes(id);
      const namesLines = circuits.some((circuit) => circuit.siteId === siteId && isNamed(circuit));
      const hit = namesLines ? atSite.filter(({ circuit }) => isNamed(circuit)) : atSite;
      if (hit.length === 0) return [];
      const down = window.impact === 'DEGRADED' ? [] : hit.filter(({ direct }) => direct);
      const certain = down.length > 0;
      return [{ windowId: window.id, siteId, circuitIds: (certain ? down : hit).map(({ circuit }) => circuit.id), certain }];
    });
  });
  return causes.sort((a, b) => Number(b.certain) - Number(a.certain));
}

const isOwnChange = (causes, windows) =>
  causes.some((cause) => windows.find(({ id }) => id === cause.windowId)?.isChange);

// What to call these causes, and who can confirm them: the carrier, or also our own team.
export const kindOfWork = (causes, { windows }) => (isOwnChange(causes, windows) ? 'planned work' : 'carrier maintenance');
export const whomToAsk = (causes, { windows }) =>
  `Timing is not proof: please check with ${isOwnChange(causes, windows) ? 'the people who did the work' : 'the carrier'}.`;

// One sentence for the ticket comment, the ticket panel and the agent.
export function describeCause({ windowId, siteId, circuitIds, certain }, { sites, circuits, windows }) {
  const window = windows.find(({ id }) => id === windowId);
  const site = sites.find(({ id }) => id === siteId);
  const refs = circuits.filter(({ id }) => circuitIds.includes(id)).map(({ ref }) => ref).join(', ');
  return `${maintenanceName(window)} ${certain ? 'planned to take down' : 'might have affected'} ${refs} at ${site.name}: `
    + `${periodLabel(window, site.timeZone)}. This incident started during that work.`;
}
