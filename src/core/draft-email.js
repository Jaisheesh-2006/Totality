// Writes the email that asks a carrier to move its work. It is a fixed template, so the
// times and references are always the computed ones. A person sends it.
import { isClosed } from './lifecycle.js';
import { findReached } from './redundancy.js';
import { causesBlackout, freezesFor, hitsFreeze } from './safe-window.js';
import { periodLabel } from './time.js';

const refuse = (message) => ({ ok: false, message });

// Returns { ok: true, text }, or { ok: false, message } when this time makes no sense.
export function draftReschedule({ sites, parts, circuits, windows, freezes }, windowId, start, now) {
  const window = windows.find(({ id }) => id === windowId);
  if (!window || window.needsReview || isClosed(window.status)) return refuse('This maintenance is no longer planned.');
  if (window.start <= now) return refuse('This maintenance has already started.');
  if (!Number.isFinite(start) || start <= now) return refuse('Choose a time in the future.');
  if (start === window.start) return refuse('Choose another time first.');

  const slot = { start, end: start + window.end - window.start };
  const reached = findReached(window, circuits);
  const siteIds = new Set(reached.map(({ circuit }) => circuit.siteId));
  if (causesBlackout(circuits, windows, windowId, slot)) return refuse('A site could still go dark at this time.');
  if (hitsFreeze(slot, freezesFor(siteIds, freezes))) return refuse('This time is inside a change freeze.');

  // The carrier only sees what it wrote itself: no names of our sites or of other carriers.
  const refs = [
    ...circuits.filter(({ id }) => window.circuitIds.includes(id)),
    ...parts.filter(({ id }) => window.partIds.includes(id)),
  ].map(({ ref }) => ref);
  const named = new Set(reached.filter(({ direct }) => direct).map(({ circuit }) => circuit.siteId));
  const zones = new Set(['UTC', ...sites.filter(({ id }) => named.has(id)).map(({ timeZone }) => timeZone)]);
  const times = (period) => [...zones].map((timeZone) => `- ${periodLabel(period, timeZone)}`);

  return {
    ok: true,
    text: [
      `Subject: Request to move maintenance ${window.maintenanceId}`,
      '',
      `Hello ${window.provider} team,`,
      '',
      `Please move your maintenance ${window.maintenanceId}, which affects ${refs.join(', ')}.`,
      '',
      'Planned now:',
      ...times(window),
      '',
      'Requested instead:',
      ...times(slot),
      '',
      'Please confirm the new time, or suggest another one.',
      '',
      'Thank you',
    ].join('\n'),
  };
}
