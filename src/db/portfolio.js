import { runQuery } from './query.js';

// Everything the screens and the engine need, in the same shape as demoPortfolio().
// The JOINs skip what a half-finished delete can leave behind: a circuit without its
// site, or a link to a part that is gone. `windows` stays empty until notices are
// saved (phase 3). Risks are always computed from this and never stored.
export async function loadPortfolio(query = runQuery) {
  const [sites, parts, circuits, links, freezes] = await Promise.all([
    query('SELECT id, name, time_zone, allowed_from, allowed_to FROM sites ORDER BY name_key'),
    query('SELECT id, name, ref, kind FROM parts ORDER BY name_key'),
    query('SELECT c.id, c.site_id, c.carrier, c.ref FROM circuits c JOIN sites s ON s.id = c.site_id ORDER BY s.name_key, c.match_key'),
    query('SELECT cp.circuit_id, cp.part_id FROM circuit_parts cp JOIN parts p ON p.id = cp.part_id ORDER BY p.name_key'),
    query('SELECT id, site_id, start_utc, end_utc, reason FROM freezes ORDER BY start_utc, id'),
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
    windows: [],
    freezes: freezes.map((row) => ({
      id: row.id, siteId: row.site_id, start: Number(row.start_utc), end: Number(row.end_utc), reason: row.reason,
    })),
  };
}
