// Rules for reading a free-text carrier email with AI (the Rovo agent).
// The AI only copies facts out of the email and quotes the words it used.
// The facts it may send are the inputs of the read-notice action in manifest.yml.
// This file decides whether to believe it: a quote that is not really in the
// email, or a time we cannot pin down, becomes a problem for a person to review.
import { isClosed } from './lifecycle.js';
import { localToUtcCandidates } from './time.js';

export const IMPACTS = ['NO-IMPACT', 'REDUCED-REDUNDANCY', 'DEGRADED', 'OUTAGE'];
export const STATUSES = ['TENTATIVE', 'CONFIRMED', 'CANCELLED', 'IN-PROCESS', 'COMPLETED'];

// An action can have only 10 inputs, so a fact and the words that prove it arrive
// together as "fact | exact words from the email".
export const splitFact = (value) => {
  const [fact, ...quote] = String(value ?? '').split('|');
  return { fact: fact.trim(), quote: quote.join('|').trim() };
};

// Longer words that say nothing about which time zone is meant.
const FILLER = new Set(('given listed local shown stated these times until standard daylight summer january february march ' +
  'april august september october november december monday tuesday wednesday thursday friday saturday sunday').split(' '));
const CLEAR_SHORT_NAMES = new Set(['utc', 'gmt', 'uk', 'us', 'usa']);

// Do these words name a place or UTC? "IST" is India, Ireland and Israel, and "local
// time" is anywhere, so the AI can only have guessed the zone from them. Short words
// never count, so a rare "Cuba time" goes to a person.
export const namesZone = (quote) => (quote.toLowerCase().match(/\p{L}+/gu) ?? [])
  .some((word) => CLEAR_SHORT_NAMES.has(word) || (word.length > 4 && !FILLER.has(word)));

const squash = (value) => String(value ?? '').replace(/\s+/g, ' ').trim().toLowerCase();

// Are these words really in the text? Spaces and capitals do not matter.
export const findQuote = (text, quote) => squash(quote) !== '' && squash(text).includes(squash(quote));

export function toUtc(local, timeZone, label, problems) {
  const match = String(local ?? '').match(/^(\d{4})-(\d\d)-(\d\d)T(\d\d):(\d\d)(?::\d\d)?$/);
  if (!match) {
    problems.push(`${label} is not an exact date and time`);
    return null;
  }
  const [year, month, day, hour, minute] = match.slice(1).map(Number);
  let candidates;
  try {
    candidates = localToUtcCandidates({ year, month, day, hour, minute, second: 0 }, timeZone);
  } catch {
    problems.push(`${label} has an unknown time zone`);
    return null;
  }
  if (candidates.length !== 1) {
    problems.push(`${label} does not match exactly one moment in that time zone`);
    return null;
  }
  return candidates[0];
}

// Turn the AI's answer into a notice, listing everything a person must check.
export function checkReading(email, reading) {
  const problems = [];
  const inEmail = (value) => findQuote(email, value);
  const requireQuote = (value, label, list = problems) => {
    if (!inEmail(value)) list.push(`${label} could not be found in the email`);
  };

  const from = splitFact(reading?.start);
  const to = splitFact(reading?.end);
  const zone = splitFact(reading?.time_zone);
  const impact = splitFact(reading?.impact);
  const stated = splitFact(reading?.status);

  // Most emails never say "confirmed", so that is the default and needs no quote.
  // A status we cannot prove becomes TENTATIVE, which stays active: an invented
  // "cancelled" must never hide a clash.
  let status = stated.fact || 'CONFIRMED';
  if (!STATUSES.includes(status)) {
    problems.push('Status is unclear');
    status = 'TENTATIVE';
  } else if (status !== 'CONFIRMED' && !inEmail(stated.quote)) {
    problems.push('Status could not be found in the email');
    status = 'TENTATIVE';
  }
  const closed = isClosed(status);

  // Rovo actions cannot receive lists, so circuits arrive as "REF-1, REF-2".
  const circuitRefs = String(reading?.circuit_refs ?? '').split(',').map((ref) => ref.trim()).filter(Boolean);
  if (circuitRefs.length === 0 && !closed) problems.push('No circuit is named');
  for (const ref of circuitRefs) requireQuote(ref, `Circuit ${ref}`);
  requireQuote(reading?.provider, 'Carrier');
  requireQuote(reading?.maintenance_id, 'Maintenance reference');

  // Times and impact are checked into their own lists, because a cancelled or
  // completed notice does not need them.
  const timeProblems = [];
  let start = null;
  let end = null;
  requireQuote(from.quote, 'Start time', timeProblems);
  requireQuote(to.quote, 'End time', timeProblems);
  if (!zone.fact) {
    timeProblems.push('No time zone is stated');
  } else {
    requireQuote(zone.quote, 'Time zone', timeProblems);
    if (inEmail(zone.quote) && !namesZone(zone.quote)) {
      timeProblems.push(`The time zone "${zone.quote}" can mean several places`);
    } else {
      start = toUtc(from.fact, zone.fact, 'Start', timeProblems);
      end = toUtc(to.fact, zone.fact, 'End', timeProblems);
      if (start !== null && end !== null && end <= start) timeProblems.push('End is not after start');
    }
  }

  const impactProblems = [];
  const known = IMPACTS.includes(impact.fact);
  requireQuote(impact.quote, 'Impact', impactProblems);
  if (!known) impactProblems.push('Impact is unclear, so it is treated as an outage');
  let impactFact = known ? impact.fact : 'OUTAGE';

  if (closed) {
    // Leave out what is not proven: keepKnownFacts() then uses the saved notice.
    if (timeProblems.length > 0) start = end = null;
    if (impactProblems.length > 0) impactFact = null;
  } else {
    problems.push(...timeProblems, ...impactProblems);
  }

  // The exact words behind each fact, shown to people beside it. The carrier,
  // reference and circuits are copied word for word, so they need no quote.
  const quotes = Object.fromEntries(
    Object.entries({
      start: from.quote,
      end: to.quote,
      timeZone: zone.quote,
      impact: impact.quote,
      status: stated.quote,
    }).filter(([, quote]) => inEmail(quote)),
  );

  return {
    provider: reading?.provider ?? '',
    maintenanceId: reading?.maintenance_id ?? '',
    circuitRefs,
    start,
    end,
    impact: impactFact,
    status,
    sequence: null, // Free-text emails have no version number.
    source: 'ai',
    quotes,
    problems,
  };
}
