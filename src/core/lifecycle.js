// Decides what a newly received notice means for a maintenance we may already
// know: carriers reschedule and cancel under the same ID, and emails arrive
// twice or out of order.
import { matchKey } from './network.js';

const sameContent = (a, b) =>
  a.start === b.start &&
  a.end === b.end &&
  a.status === b.status &&
  a.impact === b.impact &&
  [...a.circuitRefs].sort().join('\n') === [...b.circuitRefs].sort().join('\n');

// Statuses that end a maintenance: the engine ignores these notices.
export const isClosed = (status) => status === 'CANCELLED' || status === 'COMPLETED';

// The carrier's own ID for the work, ready to compare. Null when there is none.
export const referenceKey = (notice) => notice.maintenanceId?.trim().toLowerCase() || null;

// A maintenance ID is only unique within one carrier, so the key has both.
// Returns null when either is missing: that notice cannot be matched to a saved
// one, so a person must review it.
export function maintenanceKey(notice) {
  const provider = notice.provider?.trim().toLowerCase();
  const reference = referenceKey(notice);
  return provider && reference ? `${provider}|${reference}` : null;
}

// Which saved notice is this about? `saved` is a list of { id, key, notice }, where
// `key` is the maintenanceKey() it was first saved under. Carriers do
// not always write their own name the same way, so a notice with the same ID that
// names the same circuit is also the same maintenance.
// Returns { current, unsure }: `unsure` means that several fit and a person must decide.
export function findSaved(saved, incoming) {
  const reference = referenceKey(incoming);
  const sameReference = saved.filter(({ notice }) => reference && referenceKey(notice) === reference);
  const wanted = maintenanceKey(incoming);
  // The carrier's name may have changed since the first save, so try both.
  const exact = sameReference.find(({ key }) => key === wanted) ??
    sameReference.find(({ notice }) => maintenanceKey(notice) === wanted);
  if (exact) return { current: exact, unsure: false };
  const refs = new Set(incoming.circuitRefs.map(matchKey));
  const sharing = sameReference.filter(({ notice }) => notice.circuitRefs.some((ref) => refs.has(matchKey(ref))));
  return { current: sharing.length === 1 ? sharing[0] : null, unsure: sharing.length > 1 };
}

// "MX-1234 is cancelled" often leaves out the rest. Fill those gaps from the saved
// notice, so the history still shows what was cancelled. Call this before
// classifyUpdate(), and save what it returns.
export function keepKnownFacts(current, incoming) {
  if (!current || !isClosed(incoming.status)) return incoming;
  // Start and end stay together: one old and one new time could be nonsense.
  const { start, end } = incoming.start === null || incoming.end === null ? current : incoming;
  return {
    ...incoming,
    start,
    end,
    circuitRefs: incoming.circuitRefs.length > 0 ? incoming.circuitRefs : current.circuitRefs,
    impact: incoming.impact ?? current.impact,
  };
}

// `current` is the stored notice, or null. Returns { change, apply }:
// store the incoming notice only when `apply` is true. `confirmed` means that a person
// checked the incoming notice. Their version wins over one that is exactly as old, but
// still not over newer news.
export function classifyUpdate(current, incoming, { confirmed = false } = {}) {
  if (!current) return { change: 'new', apply: true };
  if (incoming.sequence !== null && current.sequence !== null) {
    if (incoming.sequence < current.sequence) return { change: 'out-of-date', apply: false };
    if (incoming.sequence === current.sequence) {
      if (sameContent(current, incoming)) return { change: 'duplicate', apply: false };
      if (!confirmed) return { change: 'conflict', apply: false }; // Same version, different facts: a person decides.
    }
  } else if (sameContent(current, incoming)) {
    return { change: 'duplicate', apply: false };
  } else if (!(incoming.receivedAt > current.receivedAt || (confirmed && incoming.receivedAt === current.receivedAt))) {
    // Free-text emails have no sequence number, so the arrival time orders them.
    return { change: 'out-of-date', apply: false };
  }

  if (incoming.status !== current.status) {
    // Closing only some of the circuits must not hide the outage on the others.
    if (
      isClosed(incoming.status) &&
      !current.circuitRefs.every((ref) => incoming.circuitRefs.includes(ref))
    ) {
      return { change: 'conflict', apply: false };
    }
    const named = { CANCELLED: 'cancelled', COMPLETED: 'completed', 'IN-PROCESS': 'started' };
    if (named[incoming.status]) return { change: named[incoming.status], apply: true };
  }
  if (incoming.start !== current.start || incoming.end !== current.end) {
    return { change: 'rescheduled', apply: true };
  }
  return { change: 'updated', apply: true };
}
