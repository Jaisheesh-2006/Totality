// The heart of Totality: when does a site lose every path at the same moment?
//
// Shapes used here:
//   circuit: { id, siteId, ref, carrier, dependsOn: [partId] }
//            `dependsOn` lists shared physical parts: last mile, building entry, hub.
//   window:  { id, start, end, impact, status, circuitIds: [], partIds: [] }
//
// Two levels of certainty, because a notice rarely says which part is touched:
//   dark     - every circuit is definitely down.
//   possible - every circuit is down or might be, because it shares a physical
//              part with a circuit that is down ("false diversity").

const DOWN = 2;
const MAYBE = 1;
const UP = 0;

const isActive = (window) => window.status !== 'CANCELLED' && window.status !== 'COMPLETED';

// How hard one window hits one circuit, and why.
function hit(window, circuit, circuitsById) {
  if (window.impact === 'NO-IMPACT' || window.impact === 'REDUCED-REDUNDANCY') return null;
  // "Degraded" means still working, but not something to rely on as the only path.
  const direct = window.impact === 'DEGRADED' ? MAYBE : DOWN;
  if (window.circuitIds?.includes(circuit.id)) return { level: direct, via: null };
  const part = window.partIds?.find((id) => circuit.dependsOn?.includes(id));
  if (part) return { level: direct, via: part };
  for (const id of window.circuitIds ?? []) {
    const shared = circuitsById
      .get(id)
      ?.dependsOn?.find((partId) => circuit.dependsOn?.includes(partId));
    if (shared) return { level: MAYBE, via: shared };
  }
  return null;
}

// Every period in which a site has no path it can rely on, in time order.
export function findBlackouts(circuits, windows) {
  const circuitsById = new Map(circuits.map((circuit) => [circuit.id, circuit]));
  const bySite = new Map();
  for (const circuit of circuits) {
    if (!bySite.has(circuit.siteId)) bySite.set(circuit.siteId, []);
    bySite.get(circuit.siteId).push(circuit);
  }
  const active = windows.filter(isActive);
  const blackouts = [];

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
      const worst = Math.min(...levels);
      if (worst === UP) {
        open = null;
        continue;
      }
      const severity = worst === DOWN ? 'dark' : 'possible';
      const causes = live.map((h) => ({
        circuitId: h.circuit.id,
        windowId: h.window.id,
        certain: h.level === DOWN,
        sharedPartId: h.via,
      }));
      const signature = JSON.stringify([severity, causes]);
      if (open && open.signature === signature && open.blackout.end === start) {
        open.blackout.end = end;
      } else {
        open = { signature, blackout: { siteId, start, end, severity, causes } };
        blackouts.push(open.blackout);
      }
    }
  }
  return blackouts.sort((a, b) => a.start - b.start || a.siteId.localeCompare(b.siteId));
}
