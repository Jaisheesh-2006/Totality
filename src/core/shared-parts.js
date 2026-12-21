// Finds lines that keep going down together although nobody saved a shared part for them.
// Two carriers can rent the same duct without knowing it. This is only a hint, so a person
// always decides (docs/decisions/hidden-shared-parts.md).
import { matchKey } from './network.js';
import { findReached } from './redundancy.js';

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
export const LOOK_BACK = 365 * DAY;
const ENOUGH_TIMES = 3;

// The same text for both orders of two circuit ids.
export const pairKey = (circuitIds) => [...circuitIds].sort().join('|');

// When each circuit was down: a map from its id to [{ start, end, issueKey }]. An incident
// has no known end, so it is one moment.
function findEvents({ circuits, windows }, incidents, now) {
  const events = new Map(circuits.map(({ id }) => [id, []]));
  // Our own work on two lines at once says nothing about what they share.
  const wasDown = ({ start, end, impact, status, needsReview, isChange }) =>
    !isChange && impact === 'OUTAGE' && !needsReview && status !== 'CANCELLED' && status !== 'TENTATIVE' &&
    start !== null && end !== null && end <= now && end > now - LOOK_BACK;
  for (const window of windows.filter(wasDown)) {
    for (const { circuit, direct } of findReached(window, circuits)) {
      if (direct) events.get(circuit.id).push(window);
    }
  }
  for (const { issueKey, createdAt, circuitIds, linked } of incidents) {
    if (createdAt > now || createdAt <= now - LOOK_BACK) continue;
    const hit = new Set([...circuitIds, ...linked.flatMap((cause) => cause.circuitIds)]);
    for (const id of hit) events.get(id)?.push({ start: createdAt, end: createdAt, issueKey });
  }
  return events;
}

const isDuring = (time, { start, end }) => time === start || (start < time && time < end);
const isIncident = ({ start, end }) => start === end;

// Were two lines down at the same moment? When a cable is cut, people often open one ticket
// per line, a few minutes apart. So two incidents within an hour count as one outage.
const areTogether = (a, b) => (isIncident(a) && isIncident(b)
  ? Math.abs(a.start - b.start) <= HOUR
  : isDuring(a.start, b) || isDuring(b.start, a));

// Several tickets about one bad night are one event, so times less than a day after the
// one before them do not count again. Returns the first time of each event.
function separateEvents(times) {
  const sorted = [...times].sort((a, b) => a - b);
  return sorted.filter((time, index) => index === 0 || time - sorted[index - 1] >= DAY);
}

// Returns [{ siteId, circuitIds, times, issueKeys }], the most evidence first:
//   times      - when the two lines were down together, oldest first
//   issueKeys  - the tickets that prove it
// `incidents` are saved ones (src/db/incidents.js), `dismissedPairs` is [[circuitId, circuitId]].
export function suggestSharedParts(portfolio, incidents, dismissedPairs, now) {
  const events = findEvents(portfolio, incidents, now);
  const dismissed = new Set(dismissedPairs.map(pairKey));
  const countEvents = (id) => separateEvents(events.get(id).map(({ start }) => start)).length;

  const check = (a, b) => {
    const isKnown = a.dependsOn.some((id) => b.dependsOn.includes(id));
    if (isKnown || matchKey(a.carrier) === matchKey(b.carrier) || dismissed.has(pairKey([a.id, b.id]))) return [];
    const together = events.get(a.id).flatMap((one) =>
      events.get(b.id).filter((other) => areTogether(one, other)).map((other) => [one, other]));
    // The earlier start, so one long outage on a line counts once whatever happens during it.
    const times = separateEvents(together.map(([one, other]) => Math.min(one.start, other.start)));
    const isOften = times.length * 2 >= Math.min(countEvents(a.id), countEvents(b.id));
    if (times.length < ENOUGH_TIMES || !isOften) return [];
    const issueKeys = [...new Set(together.flat().map(({ issueKey }) => issueKey).filter(Boolean))];
    return [{ siteId: a.siteId, circuitIds: [a.id, b.id], times, issueKeys }];
  };

  const bySite = Map.groupBy(portfolio.circuits, ({ siteId }) => siteId);
  return [...bySite.values()]
    .flatMap((lines) => lines.flatMap((a, index) => lines.slice(index + 1).flatMap((b) => check(a, b))))
    .sort((a, b) => b.times.length - a.times.length);
}

// What to save when a person confirms. Nobody knows yet what the part is, so its name says
// how it was found. A person can change it under "Your network".
export function newSharedPart(circuitIds, circuits) {
  const refs = circuitIds.map((id) => circuits.find((circuit) => circuit.id === id).ref);
  return { name: `Shared by ${refs.join(' and ')}`.slice(0, 100), ref: null, kind: 'other' };
}

// The network as it would be if these lines shared this part. Changes nothing.
export const withSharedPart = (portfolio, circuitIds, part) => ({
  ...portfolio,
  parts: [...portfolio.parts, part],
  circuits: portfolio.circuits.map((circuit) => (circuitIds.includes(circuit.id)
    ? { ...circuit, dependsOn: [...circuit.dependsOn, part.id] }
    : circuit)),
});
