// Computes other times for one maintenance window that keep every site online.
// The times come from the same engine that finds clashes; AI only writes the email.
import { localParts } from './time.js';
import { findBlackouts } from './redundancy.js';

const MINUTE = 60 * 1000;

const overlaps = (a, b) => a.start < b.end && b.start < a.end;

// Is the whole period inside the allowed local hours, e.g. 22 → 6?
function insideHours(start, end, hours) {
  for (let t = start; t < end; t += 15 * MINUTE) {
    const { hour } = localParts(t, hours.timeZone);
    const ok =
      hours.from < hours.to
        ? hour >= hours.from && hour < hours.to
        : hour >= hours.from || hour < hours.to;
    if (!ok) return false;
  }
  return true;
}

// `freezes`: [{ start, end }]. `allowedHours`: [{ timeZone, from, to }], one per
// affected site; the window must fit all of them. Returns the closest options first.
export function findSafeWindows({
  circuits,
  windows,
  windowId,
  earliest,
  latest,
  freezes = [],
  allowedHours = [],
  stepMinutes = 30,
  limit = 3,
}) {
  const target = windows.find((window) => window.id === windowId);
  if (!target) throw new Error(`Unknown window: ${windowId}`);
  // The engine ignores unreviewed windows, so every time would wrongly look safe.
  if (target.needsReview) return [];
  const others = windows.filter((window) => window.id !== windowId);
  const duration = target.end - target.start;
  const step = stepMinutes * MINUTE;

  const safe = [];
  for (let start = Math.ceil(earliest / step) * step; start + duration <= latest; start += step) {
    const slot = { start, end: start + duration };
    if (freezes.some((freeze) => overlaps(slot, freeze))) continue;
    if (!allowedHours.every((hours) => insideHours(slot.start, slot.end, hours))) continue;
    const causesBlackout = findBlackouts(circuits, [...others, { ...target, ...slot }]).some(
      (blackout) => blackout.causes.some((cause) => cause.windowId === windowId),
    );
    if (!causesBlackout) safe.push(slot);
  }
  const distance = (slot) => Math.abs(slot.start - target.start);
  safe.sort((a, b) => distance(a) - distance(b) || a.start - b.start);

  // Offer real alternatives, not three versions of the same night.
  const picked = [];
  for (const slot of safe) {
    if (picked.length === limit) break;
    if (!picked.some((other) => overlaps(slot, other))) picked.push(slot);
  }
  return picked;
}
