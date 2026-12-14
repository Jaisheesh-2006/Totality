// Decides what a newly received notice means for a maintenance we may already
// know: carriers reschedule and cancel under the same ID, and emails arrive
// twice or out of order.

const sameContent = (a, b) =>
  a.start === b.start &&
  a.end === b.end &&
  a.status === b.status &&
  a.impact === b.impact &&
  [...a.circuitRefs].sort().join('\n') === [...b.circuitRefs].sort().join('\n');

// A maintenance ID is only unique within one carrier, so the key has both.
export const maintenanceKey = (notice) =>
  `${notice.provider.trim().toLowerCase()}|${notice.maintenanceId.trim().toLowerCase()}`;

// `current` is the stored notice, or null. Returns { change, apply }:
// store the incoming notice only when `apply` is true.
export function classifyUpdate(current, incoming) {
  if (!current) return { change: 'new', apply: true };
  if (incoming.sequence !== null && current.sequence !== null) {
    if (incoming.sequence < current.sequence) return { change: 'out-of-date', apply: false };
    if (incoming.sequence === current.sequence) {
      return sameContent(current, incoming)
        ? { change: 'duplicate', apply: false }
        : { change: 'conflict', apply: false }; // Same version, different facts: a person decides.
    }
  } else if (sameContent(current, incoming)) {
    return { change: 'duplicate', apply: false };
  } else if (!(incoming.receivedAt > current.receivedAt)) {
    // Free-text emails have no sequence number, so the arrival time orders them.
    return { change: 'out-of-date', apply: false };
  }

  if (incoming.status !== current.status) {
    const named = { CANCELLED: 'cancelled', COMPLETED: 'completed', 'IN-PROCESS': 'started' };
    if (named[incoming.status]) return { change: named[incoming.status], apply: true };
  }
  if (incoming.start !== current.start || incoming.end !== current.end) {
    return { change: 'rescheduled', apply: true };
  }
  return { change: 'updated', apply: true };
}
