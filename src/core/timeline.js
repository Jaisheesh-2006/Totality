// Everything the timeline draws, worked out from the saved network. The frame only puts
// it on the screen, so what people see always matches the engine.
import { isClosed } from './lifecycle.js';
import { findFreezeClashes, findReached, findRisks, isHarmless } from './redundancy.js';
import { summarise } from './summary.js';

// Worst first. A site without circuits has no level (null) and comes last.
export const LEVELS = ['dark', 'possible', 'unknown', 'last-path', 'ok'];

// A level always has an icon and a word as well as a colour.
export const LEVEL_WORDS = {
  dark: ['✕', 'Dark'],
  possible: ['▲', 'Possibly dark'],
  unknown: ['?', 'Unknown'],
  'last-path': ['!', 'Last path'],
  ok: ['✓', 'OK'],
};

const rank = (level) => (level ? LEVELS.indexOf(level) : LEVELS.length);

// Where a window stands right now. No background job is needed: the clock decides.
export function liveStatus({ start, end }, now) {
  if (end <= now) return 'finished';
  return start <= now ? 'in progress' : 'upcoming';
}

const overlaps = (item, from, to) => item.start < to && item.end > from;

// `from` and `to` are the edges of the drawing. The headline and the levels only look at
// what is still ahead, so they start at `now`.
// Returns { summary, rows, reviews }:
//   rows    - one per site: { site, level, risks, freezes, lanes, reviews }
//             lanes: [{ circuit, bars: [{ window, direct, via, status, freezeIds }] }]
//   reviews - every notice a person must still review, also when it fits no site
export function buildTimeline({ sites, circuits, windows, freezes }, { now, from, to }) {
  const { risks, unknownSiteIds } = findRisks(circuits, windows);
  const clashes = findFreezeClashes(circuits, windows, freezes);
  const reviews = windows.filter((window) => window.needsReview);
  const reviewsBySite = new Map(sites.map((site) => [site.id, []]));
  for (const window of reviews) {
    const siteIds = new Set(findReached(window, circuits).map(({ circuit }) => circuit.siteId));
    for (const id of siteIds) reviewsBySite.get(id)?.push(window);
  }

  const bars = new Map(circuits.map((circuit) => [circuit.id, []]));
  for (const window of windows) {
    if (window.needsReview || isClosed(window.status) || !overlaps(window, from, to)) continue;
    for (const { circuit, direct, via } of findReached(window, circuits)) {
      // Work without impact cannot spread through a shared part.
      if (!direct && isHarmless(window)) continue;
      const freezeIds = clashes
        .filter((clash) => clash.windowId === window.id && clash.siteId === circuit.siteId)
        .map((clash) => clash.freezeId);
      bars.get(circuit.id).push({ window, direct, via, status: liveStatus(window, now), freezeIds });
    }
  }

  const rows = sites.map((site) => {
    const lanes = circuits
      .filter((circuit) => circuit.siteId === site.id)
      .map((circuit) => ({ circuit, bars: bars.get(circuit.id) }));
    const siteRisks = risks.filter((risk) => risk.siteId === site.id && overlaps(risk, from, to));
    const ahead = siteRisks.filter((risk) => risk.end > now);
    const found = new Set(ahead.map((risk) => risk.severity));
    if (unknownSiteIds.includes(site.id)) found.add('unknown');
    return {
      site,
      level: lanes.length === 0 ? null : LEVELS.find((level) => found.has(level)) ?? 'ok',
      risks: siteRisks,
      freezes: freezes.filter((freeze) => (!freeze.siteId || freeze.siteId === site.id) && overlaps(freeze, from, to)),
      lanes,
      reviews: reviewsBySite.get(site.id),
    };
  });
  const firstRisk = (row) => row.risks.find((risk) => risk.end > now && risk.severity === row.level)?.start ?? Infinity;
  rows.sort((a, b) =>
    rank(a.level) - rank(b.level) ||
    (firstRisk(a) === firstRisk(b) ? 0 : firstRisk(a) - firstRisk(b)) ||
    a.site.name.localeCompare(b.site.name));

  return { summary: summarise(risks, now, to), rows, reviews };
}

const HOUR = 60 * 60 * 1000;

// The steps of the slider under the site diagram: periods in which nothing changes, from an
// hour before the first maintenance of a site to an hour after the last. `row` is one of
// buildTimeline().rows. Work without impact changes nothing, so it adds no step.
export function sitePeriods({ lanes }) {
  const windows = lanes.flatMap(({ bars }) => bars.map(({ window }) => window)).filter((window) => !isHarmless(window));
  if (windows.length === 0) return [];
  const edges = [...new Set(windows.flatMap(({ start, end }) => [start, end]))].sort((a, b) => a - b);
  const moments = [edges[0] - HOUR, ...edges, edges.at(-1) + HOUR];
  return moments.slice(1).map((end, index) => ({ start: moments[index], end }));
}
