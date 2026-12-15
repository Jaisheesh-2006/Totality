// Rules for reading a free-text carrier email with AI (the Rovo agent).
// The AI only copies facts out of the email and quotes the words it used.
// The facts it may send are the inputs of the read-notice action in manifest.yml.
// This file decides whether to believe it: a quote that is not really in the
// email, or a time we cannot pin down, becomes a problem for a person to review.
import { localToUtcCandidates } from './time.js';

const IMPACTS = ['NO-IMPACT', 'REDUCED-REDUNDANCY', 'DEGRADED', 'OUTAGE'];

// An action can have only 10 inputs, so a fact and the words that prove it arrive
// together as "fact | exact words from the email".
const splitFact = (value) => {
  const [fact, ...quote] = String(value ?? '').split('|');
  return { fact: fact.trim(), quote: quote.join('|').trim() };
};

const squash = (value) => String(value ?? '').replace(/\s+/g, ' ').trim().toLowerCase();

function toUtc(local, timeZone, label, problems) {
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
  const source = squash(email);
  const inEmail = (value) => squash(value) !== '' && source.includes(squash(value));
  const requireQuote = (value, label) => {
    if (!inEmail(value)) problems.push(`${label} could not be found in the email`);
  };

  const from = splitFact(reading?.start);
  const to = splitFact(reading?.end);
  const zone = splitFact(reading?.time_zone);
  const impact = splitFact(reading?.impact);

  // Rovo actions cannot receive lists, so circuits arrive as "REF-1, REF-2".
  const circuitRefs = String(reading?.circuit_refs ?? '').split(',').map((ref) => ref.trim()).filter(Boolean);
  if (circuitRefs.length === 0) problems.push('No circuit is named');
  for (const ref of circuitRefs) requireQuote(ref, `Circuit ${ref}`);
  requireQuote(reading?.provider, 'Carrier');
  requireQuote(reading?.maintenance_id, 'Maintenance reference');
  requireQuote(from.quote, 'Start time');
  requireQuote(to.quote, 'End time');
  requireQuote(impact.quote, 'Impact');

  let start = null;
  let end = null;
  if (!zone.fact) {
    problems.push('No time zone is stated');
  } else {
    requireQuote(zone.quote, 'Time zone');
    start = toUtc(from.fact, zone.fact, 'Start', problems);
    end = toUtc(to.fact, zone.fact, 'End', problems);
    if (start !== null && end !== null && end <= start) problems.push('End is not after start');
  }

  const known = IMPACTS.includes(impact.fact);
  if (!known) problems.push('Impact is unclear, so it is treated as an outage');

  return {
    provider: reading?.provider ?? '',
    maintenanceId: reading?.maintenance_id ?? '',
    circuitRefs,
    start,
    end,
    impact: known ? impact.fact : 'OUTAGE',
    source: 'ai',
    problems,
  };
}
