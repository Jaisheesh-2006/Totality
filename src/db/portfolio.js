import { isClosed } from '../core/lifecycle.js';
import { matchRefs } from '../core/match-refs.js';
import { loadNotices } from './notices.js';
import { runQuery } from './query.js';

const KEEP_AFTER_END = 30 * 24 * 60 * 60 * 1000; // 30 days

// Everything the screens and the engine need, in the same shape as demoPortfolio().
// The JOINs skip what a half-finished delete can leave behind: a circuit without its
// site, or a link to a part that is gone. Windows that ended over 30 days ago are left
// out, unless `keepAfterEnd` asks for more. Risks are always computed from this and never
// stored.
export async function loadPortfolio(query = runQuery, now = Date.now(), keepAfterEnd = KEEP_AFTER_END) {
  const [sites, parts, circuits, links, freezes, notices] = await Promise.all([
    query('SELECT id, name, time_zone, allowed_from, allowed_to FROM sites ORDER BY name_key'),
    query('SELECT id, name, ref, kind FROM parts ORDER BY name_key'),
    query('SELECT c.id, c.site_id, c.carrier, c.ref FROM circuits c JOIN sites s ON s.id = c.site_id ORDER BY s.name_key, c.match_key'),
    query('SELECT cp.circuit_id, cp.part_id FROM circuit_parts cp JOIN parts p ON p.id = cp.part_id ORDER BY p.name_key'),
    query('SELECT id, site_id, start_utc, end_utc, reason FROM freezes ORDER BY start_utc, id'),
    loadNotices(now - keepAfterEnd, query),
  ]);

  const partsOf = new Map();
  for (const { circuit_id: circuitId, part_id: partId } of links) {
    if (!partsOf.has(circuitId)) partsOf.set(circuitId, []);
    partsOf.get(circuitId).push(partId);
  }

  return {
    sites: sites.map((row) => ({
      id: row.id, name: row.name, timeZone: row.time_zone, allowedFrom: row.allowed_from, allowedTo: row.allowed_to,
    })),
    parts: parts.map(({ id, name, ref, kind }) => ({ id, name, ref, kind })),
    circuits: circuits.map((row) => ({
      id: row.id, siteId: row.site_id, carrier: row.carrier, ref: row.ref, dependsOn: partsOf.get(row.id) ?? [],
    })),
    // A cancellation that waits for a person changes nothing yet, so it is left out.
    windows: notices.filter(({ needsReview, notice }) => !(needsReview && isClosed(notice.status))).map((row) => {
      const { provider, maintenanceId, circuitRefs, start, end, impact, status } = row.notice;
      // Matched now, not when it was saved: a circuit that was deleted and added again still counts.
      const { circuitIds, partIds } = matchRefs(circuitRefs, circuits, parts);
      return {
        id: row.id, provider, maintenanceId, circuitIds, partIds, start, end, impact, status,
        issueKey: row.issueKey, needsReview: row.needsReview,
      };
    }),
    freezes: freezes.map((row) => ({
      id: row.id, siteId: row.site_id, start: Number(row.start_utc), end: Number(row.end_utc), reason: row.reason,
    })),
  };
}
