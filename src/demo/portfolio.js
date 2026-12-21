// Made-up sites and maintenance in the exact shape `loadPortfolio()` will return
// from the database. Screens and the agent can be built against this today.
// All carriers are fictional. Times are relative to `now`, so it never goes stale.
// "Load demo data" (src/demo/job.js) saves the same story in the database.
// Its names and references must not be in our CSV examples, or people could not load both.
import { checkCircuit, checkPart, checkSite } from '../core/network.js';

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

export function demoPortfolio(now) {
  const midnight = Math.floor(now / DAY) * DAY; // UTC
  const at = (days, hour) => midnight + days * DAY + hour * HOUR;
  const thisHour = Math.floor(now / HOUR) * HOUR;
  const circuit = (id, siteId, carrier, ref, dependsOn = []) => ({ id, siteId, carrier, ref, dependsOn });
  const window = (id, provider, maintenanceId, circuitIds, start, end) => ({
    id, provider, maintenanceId, circuitIds, start, end,
    partIds: [], impact: 'OUTAGE', status: 'CONFIRMED', issueKey: null, needsReview: false,
  });

  return {
    // Maintenance is allowed between these local hours.
    sites: [
      { id: 'pune', name: 'Pune store', timeZone: 'Asia/Kolkata', allowedFrom: 22, allowedTo: 6 },
      { id: 'leeds', name: 'Leeds depot', timeZone: 'Europe/London', allowedFrom: 22, allowedTo: 6 },
      { id: 'austin', name: 'Austin clinic', timeZone: 'America/Chicago', allowedFrom: 22, allowedTo: 6 },
    ],
    parts: [{ id: 'leeds-duct', name: 'Mill Lane duct', ref: 'MLD-09', kind: 'last-mile' }],
    circuits: [
      circuit('pun-1', 'pune', 'Northwind Fiber', 'NW-PUN-105'),
      circuit('pun-2', 'pune', 'Bluepeak Telecom', 'BP-PUN-8810'),
      circuit('lee-1', 'leeds', 'Northwind Fiber', 'NW-LEE-140', ['leeds-duct']),
      circuit('lee-2', 'leeds', 'Harbor Networks', 'HN-LEE-240', ['leeds-duct']),
      circuit('aus-1', 'austin', 'Northwind Fiber', 'NW-AUS-031'),
      circuit('aus-2', 'austin', 'Bluepeak Telecom', 'BP-AUS-118'),
      circuit('aus-3', 'austin', 'Harbor Networks', 'HN-AUS-402'),
    ],
    windows: [
      // Pune: both carriers overlap for two hours, so it goes dark.
      window('w1', 'Northwind Fiber', 'MX-1234', ['pun-1'], at(2, 18), at(2, 21)),
      window('w2', 'Bluepeak Telecom', 'CHG-55120', ['pun-2'], at(2, 19), at(2, 23)),
      // Leeds: one notice, but both circuits share a duct, so possibly dark.
      window('w3', 'Northwind Fiber', 'MX-1301', ['lee-1'], at(4, 23), at(5, 2)),
      // Austin: two of three circuits are down, so it stays online.
      window('w4', 'Northwind Fiber', 'MX-1340', ['aus-1'], at(6, 6), at(6, 9)),
      window('w5', 'Bluepeak Telecom', 'CHG-55203', ['aus-2'], at(6, 7), at(6, 10)),
      // Going on right now, for the demo incident. Austin has two other lines, so it is fine.
      window('w6', 'Harbor Networks', 'HBR-2231', ['aus-3'], thisHour - HOUR, thisHour + 3 * HOUR),
    ],
    // Only for Pune: a freeze for every site would also mark the sites people typed in.
    freezes: [{ id: 'f1', siteId: 'pune', start: at(3, 0), end: at(4, 0), reason: 'Quarter-end sales' }],
  };
}

// The demo network, ready for addItems(). Every load gets new ids, because a delete that
// stopped halfway can leave a link to an old one behind. `demo` marks it for removal.
export function demoNetwork(now, newId) {
  const { sites, parts, circuits, freezes } = demoPortfolio(now);
  const ids = new Map([...sites, ...parts, ...circuits, ...freezes].map(({ id }) => [id, newId()]));
  const mark = (item) => ({ ...item, id: ids.get(item.id), demo: true });
  return {
    sites: sites.map(mark),
    parts: parts.map(mark),
    circuits: circuits.map((circuit) => ({
      ...mark(circuit), siteId: ids.get(circuit.siteId), dependsOn: circuit.dependsOn.map((id) => ids.get(id)),
    })),
    freezes: freezes.map((freeze) => ({ ...mark(freeze), siteId: ids.get(freeze.siteId) })),
  };
}

// Sentences about saved items with the same name or reference, which the database would
// refuse. An empty list means that the demo network can be added.
export function demoConflicts(network, saved) {
  // Without an id, the checks treat each item as a new one that a person typed in.
  const errorsOf = (check, items, portfolio) =>
    items.flatMap(({ id, ...item }) => Object.values(check(item, portfolio).errors));
  const known = { circuits: saved.circuits, sites: network.sites, parts: network.parts };
  return [
    ...errorsOf(checkSite, network.sites, saved),
    ...errorsOf(checkPart, network.parts, saved),
    ...errorsOf(checkCircuit, network.circuits, known),
  ];
}
