// Computes other times for one maintenance window that keep every site online.
// The times come from the same engine that finds clashes; AI only writes the email.
import { isClosed } from './lifecycle.js';
import { localParts } from './time.js';
import { findBlackouts, findReached, findRisks } from './redundancy.js';

const MINUTE = 60 * 1000;
const DAY = 24 * 60 * MINUTE;
export const NOTICE_PERIOD = 7 * DAY; // A carrier needs time to plan the move.
const SEARCH_PERIOD = 28 * DAY;

const overlaps = (a, b) => a.start < b.end && b.start < a.end;

// Is the whole period inside the allowed local hours, e.g. 22 → 6?
export function insideHours(start, end, hours) {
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

// Why this maintenance cannot be moved any more, or null. Also for a window that is gone.
export function whyNotMovable(window, now) {
  if (!window || window.needsReview || isClosed(window.status)) return 'This maintenance is no longer planned.';
  if (window.isChange) return 'This is your own change. Move it in Jira.';
  return window.start <= now ? 'This maintenance has already started.' : null;
}

// Would this window take a site down, or maybe down, if it moved to `slot`?
// `circuits` must be all of them: a window at another site can matter through a shared part.
export function causesBlackout(circuits, windows, windowId, slot) {
  const moved = windows.map((window) => (window.id === windowId ? { ...window, ...slot } : window));
  return findBlackouts(circuits, moved).some((blackout) =>
    blackout.causes.some((cause) => cause.windowId === windowId));
}

// The freezes that count for these sites. A freeze without a site counts for every site.
export const freezesFor = (siteIds, freezes) =>
  freezes.filter(({ siteId }) => !siteId || siteIds.has(siteId));

export const hitsFreeze = (slot, freezes) => freezes.some((freeze) => overlaps(slot, freeze));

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
  const duration = target.end - target.start;
  const step = stepMinutes * MINUTE;

  const safe = [];
  for (let start = Math.ceil(earliest / step) * step; start + duration <= latest; start += step) {
    const slot = { start, end: start + duration };
    if (hitsFreeze(slot, freezes)) continue;
    if (!allowedHours.every((hours) => insideHours(slot.start, slot.end, hours))) continue;
    if (!causesBlackout(circuits, windows, windowId, slot)) safe.push(slot);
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

// Safe times for one window of a saved network, with the rules of every site it affects.
// `unsureSiteIds` lists those sites that have a notice a person must still review: it
// may clash with a suggestion, so screens must say so (docs/decisions/safe-times.md).
export function suggestTimes({ sites, circuits, windows, freezes }, windowId, now) {
  const target = windows.find((window) => window.id === windowId);
  if (!target) throw new Error(`Unknown window: ${windowId}`);
  const siteIds = new Set(findReached(target, circuits).map(({ circuit }) => circuit.siteId));
  return {
    slots: findSafeWindows({
      circuits,
      windows,
      windowId,
      earliest: now + NOTICE_PERIOD,
      latest: now + SEARCH_PERIOD,
      freezes: freezesFor(siteIds, freezes),
      allowedHours: sites
        .filter((site) => siteIds.has(site.id))
        .map(({ timeZone, allowedFrom, allowedTo }) => ({ timeZone, from: allowedFrom, to: allowedTo })),
    }),
    unsureSiteIds: findRisks(circuits, windows).unknownSiteIds.filter((id) => siteIds.has(id)),
  };
}
