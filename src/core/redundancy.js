// The heart of Totality: when does a site lose every path at the same moment?
//
// Shapes used here:
//   circuit: { id, siteId, ref, carrier, dependsOn: [partId] }
//            `dependsOn` lists shared physical parts: last mile, building entry, hub.
//   window:  { id, start, end, impact, status, circuitIds: [], partIds: [], needsReview }
//   freeze:  { id, siteId, start, end }  no siteId means every site
//
// Two levels of certainty, because a notice rarely says which part is touched:
//   dark      - every circuit is definitely down.
//   possible  - every circuit is down or might be, because it shares a physical
//               part with a circuit that is down ("false diversity").
//   last-path - exactly one circuit is definitely up, at a site that has more.
import { isClosed } from './lifecycle.js';

const DOWN = 2;
const MAYBE = 1;
const UP = 0;

const byStartThenSite = (a, b) => a.start - b.start || a.siteId.localeCompare(b.siteId);

// A finished or cancelled window, or one a person must still review, adds no risk.
const counts = (window) => !isClosed(window.status) && !window.needsReview;

// Work during which the circuit is expected to keep working.
export const isHarmless = ({ impact }) => impact === 'NO-IMPACT' || impact === 'REDUCED-REDUNDANCY';

// How a window reaches a circuit, whatever its impact, or null when it does not.
// `direct` is true when the notice names the circuit or a part it uses, and false
// when it only names another circuit that shares a part with this one.
function reach(window, circuit, circuitsById) {
  if (window.circuitIds?.includes(circuit.id)) return { direct: true, via: null };
  const part = window.partIds?.find((id) => circuit.dependsOn?.includes(id));
  if (part) return { direct: true, via: part };
  for (const id of window.circuitIds ?? []) {
    const shared = circuitsById
      .get(id)
      ?.dependsOn?.find((partId) => circuit.dependsOn?.includes(partId));
    if (shared) return { direct: false, via: shared };
  }
  return null;
}

// Every circuit a window can affect, as [{ circuit, direct, via }]. Screens use it to
// draw a window, and the safe-time search to know whose rules count.
export function findReached(window, circuits) {
  const circuitsById = indexById(circuits);
  return circuits.flatMap((circuit) => {
    const reached = reach(window, circuit, circuitsById);
    return reached ? [{ circuit, ...reached }] : [];
  });
}

// How hard one window hits one circuit, and why.
function hit(window, circuit, circuitsById) {
  if (isHarmless(window)) return null;
  const reached = reach(window, circuit, circuitsById);
  if (!reached) return null;
  // "Degraded" means still working, but not something to rely on as the only path.
  const level = reached.direct && window.impact !== 'DEGRADED' ? DOWN : MAYBE;
  return { level, via: reached.via };
}

const indexById = (circuits) => new Map(circuits.map((circuit) => [circuit.id, circuit]));

// The sites a window can affect, each once.
const sitesTouched = (window, circuits, circuitsById) => [
  ...new Set(
    circuits.filter((circuit) => reach(window, circuit, circuitsById)).map((c) => c.siteId),
  ),
];

// The worst level that is true for a whole site, or null when it is fine.
function siteSeverity(levels) {
  const up = levels.filter((level) => level === UP).length;
  if (up === 0) return levels.every((level) => level === DOWN) ? 'dark' : 'possible';
  return up === 1 && levels.length > 1 ? 'last-path' : null;
}

// Returns { risks, unknownSiteIds }:
//   risks          - every dark, possible and last-path period, in time order.
//                    `unconfirmed` is true when a cause is only tentative.
//   unknownSiteIds - sites with a notice a person must still review. Such a notice
//                    may have wrong or missing times, so it never adds a risk.
export function findRisks(circuits, windows) {
  const circuitsById = indexById(circuits);
  const bySite = new Map();
  for (const circuit of circuits) {
    if (!bySite.has(circuit.siteId)) bySite.set(circuit.siteId, []);
    bySite.get(circuit.siteId).push(circuit);
  }
  const active = windows.filter(counts);
  const risks = [];

  for (const [siteId, siteCircuits] of bySite) {
    const hits = [];
    for (const circuit of siteCircuits) {
      for (const window of active) {
        const result = hit(window, circuit, circuitsById);
        if (result) hits.push({ ...result, circuit, window });
      }
    }
    // State can only change where a window starts or ends, so checking each
    // slice between those moments covers every instant exactly.
    const edges = [...new Set(hits.flatMap((h) => [h.window.start, h.window.end]))].sort(
      (a, b) => a - b,
    );
    let open = null;
    for (let i = 0; i < edges.length - 1; i += 1) {
      const start = edges[i];
      const end = edges[i + 1];
      const live = hits.filter((h) => h.window.start <= start && h.window.end >= end);
      const levels = siteCircuits.map((circuit) =>
        Math.max(UP, ...live.filter((h) => h.circuit === circuit).map((h) => h.level)),
      );
      const severity = siteSeverity(levels);
      if (!severity) {
        open = null;
        continue;
      }
      const causes = live.map((h) => ({
        circuitId: h.circuit.id,
        windowId: h.window.id,
        certain: h.level === DOWN,
        sharedPartId: h.via,
      }));
      const signature = JSON.stringify([severity, causes]);
      if (open && open.signature === signature && open.risk.end === start) {
        open.risk.end = end;
      } else {
        const unconfirmed = live.some((h) => h.window.status === 'TENTATIVE');
        open = { signature, risk: { siteId, start, end, severity, causes, unconfirmed } };
        risks.push(open.risk);
      }
    }
  }
  const unclear = windows.filter((window) => window.needsReview);
  return {
    risks: risks.sort(byStartThenSite),
    unknownSiteIds: [
      ...new Set(unclear.flatMap((window) => sitesTouched(window, circuits, circuitsById))),
    ].sort(),
  };
}

const LEVEL_NAMES = { [DOWN]: 'down', [MAYBE]: 'possible', [UP]: 'up' };

// How every circuit is doing at one moment, for the site diagram.
// Returns [{ circuitId, level: 'up' | 'possible' | 'down', causes }], with causes as in findRisks.
export function circuitLevelsAt(circuits, windows, time) {
  const circuitsById = indexById(circuits);
  // A window is over at its exact end.
  const live = windows.filter((window) => counts(window) && window.start <= time && time < window.end);
  return circuits.map((circuit) => {
    const hits = live
      .map((window) => ({ ...hit(window, circuit, circuitsById), window }))
      .filter(({ level }) => level);
    return {
      circuitId: circuit.id,
      level: LEVEL_NAMES[Math.max(UP, ...hits.map(({ level }) => level))],
      causes: hits.map(({ level, via, window }) => ({
        circuitId: circuit.id, windowId: window.id, certain: level === DOWN, sharedPartId: via,
      })),
    };
  });
}

// Every period in which a site has no path it can rely on, in time order.
export const findBlackouts = (circuits, windows) =>
  findRisks(circuits, windows).risks.filter((risk) => risk.severity !== 'last-path');

// Where maintenance falls inside a change freeze, whatever its impact: one entry
// per freeze, window and site, holding only the part that overlaps.
export function findFreezeClashes(circuits, windows, freezes) {
  const circuitsById = indexById(circuits);
  const clashes = [];
  for (const window of windows) {
    if (!counts(window)) continue;
    for (const siteId of sitesTouched(window, circuits, circuitsById)) {
      for (const freeze of freezes) {
        if (freeze.siteId && freeze.siteId !== siteId) continue;
        const start = Math.max(window.start, freeze.start);
        const end = Math.min(window.end, freeze.end);
        if (start < end) clashes.push({ freezeId: freeze.id, windowId: window.id, siteId, start, end });
      }
    }
  }
  return clashes.sort(byStartThenSite);
}
