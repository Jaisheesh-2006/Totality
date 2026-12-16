// What one maintenance window means for each site it can affect. The ticket panel shows
// this at the top.
import { isClosed } from './lifecycle.js';
import { findFreezeClashes, findReached, findRisks } from './redundancy.js';
import { LEVELS } from './timeline.js';

// Returns one entry per site, the worst first: { site, level, risks, freezes }
//   risks   - the periods of that level that this window helps to cause
//   freezes - the change freezes this window overlaps at that site
// The list is empty when the window is unknown, cancelled, completed or over.
export function ticketVerdict({ sites, circuits, windows, freezes }, windowId, now) {
  const window = windows.find(({ id }) => id === windowId);
  if (!window || isClosed(window.status) || (window.end !== null && window.end <= now)) return [];

  const { risks, unknownSiteIds } = findRisks(circuits, windows);
  const caused = risks.filter((risk) => risk.end > now && risk.causes.some((cause) => cause.windowId === windowId));
  const clashes = findFreezeClashes(circuits, [window], freezes);
  const reachedIds = new Set(findReached(window, circuits).map(({ circuit }) => circuit.siteId));

  return sites.filter(({ id }) => reachedIds.has(id)).map((site) => {
    const atSite = caused.filter(({ siteId }) => siteId === site.id);
    const found = new Set(atSite.map(({ severity }) => severity));
    if (unknownSiteIds.includes(site.id)) found.add('unknown');
    const level = LEVELS.find((name) => found.has(name)) ?? 'ok';
    const freezeIds = new Set(clashes.filter(({ siteId }) => siteId === site.id).map(({ freezeId }) => freezeId));
    return {
      site,
      level,
      risks: atSite.filter(({ severity }) => severity === level),
      freezes: freezes.filter(({ id }) => freezeIds.has(id)),
    };
  }).sort((a, b) => LEVELS.indexOf(a.level) - LEVELS.indexOf(b.level) || a.site.name.localeCompare(b.site.name));
}
