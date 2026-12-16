// Checks what a person typed about a notice: a correction, or a whole notice typed in by
// hand. Like the checks in network.js it returns { value, errors }: `errors` maps a field
// name to a sentence, and `value` is the notice to save, or null when there is any error.
import { IMPACTS, STATUSES } from './ai-notice.js';
import { isClosed } from './lifecycle.js';
import { matchRefs } from './match-refs.js';
import { checkText, clean, matchKey, readLocalTime, standardZone } from './network.js';

const MINUTE = 60 * 1000;

const TYPED_IN = {
  provider: '', maintenanceId: '', circuitRefs: [], start: null, end: null, impact: null, status: 'CONFIRMED',
  sequence: null, source: 'person', quotes: {}, problems: [],
};

// The form has no seconds. When the minute is still the same, nobody changed the time.
const keepSeconds = (time, before) =>
  (before !== null && Math.floor(before / MINUTE) === time / MINUTE ? before : time);

function readTimes(errors, input, original, closing) {
  const typed = [clean(input?.start), clean(input?.end)];
  // Cancelled work needs no times: keepKnownFacts() takes them from the saved notice.
  if (closing && typed.every((time) => time === '')) return { start: null, end: null };
  const timeZone = clean(input?.timeZone);
  const isZone = standardZone(timeZone) !== null;
  if (!isZone) errors.timeZone = 'Choose the time zone these times are in.';
  // Without a real zone nothing is saved. UTC is only used to report a missing time as well.
  const start = readLocalTime(errors, 'start', typed[0], isZone ? timeZone : 'UTC');
  const end = readLocalTime(errors, 'end', typed[1], isZone ? timeZone : 'UTC');
  if (start === null || end === null) return { start: null, end: null };
  if (end <= start) errors.end = 'The end must be after the start.';
  return { start: keepSeconds(start, original.start), end: keepSeconds(end, original.end) };
}

function readRefs(errors, input, original, closing, { circuits, parts }) {
  const typed = Array.isArray(input?.circuitRefs) ? input.circuitRefs.map(clean) : [];
  // The carrier's own spelling stays, because its next notice is compared with it.
  const refs = [...new Map(typed.filter(Boolean).map((ref) => [
    matchKey(ref), original.circuitRefs.find((saved) => matchKey(saved) === matchKey(ref)) ?? ref,
  ])).values()];
  const { problems } = matchRefs(refs, circuits, parts);
  if (problems.length > 0) errors.circuitRefs = `${problems.join('. ')}.`;
  else if (refs.length === 0 && !closing) errors.circuitRefs = 'Choose at least one circuit or shared part.';
  return refs;
}

// Facts are the same when only the order or the spelling of the circuits differs.
const comparable = (value) => (Array.isArray(value) ? value.map(matchKey).sort().join('|') : value);

// `original` is the notice as it was read, or null when a person types in a whole one.
// `isAccepted` means Totality already uses it. Then the carrier and the reference stay,
// so that a correction can never become a second maintenance, and closing it closes all
// of its circuits (docs/decisions/person-corrects-notices.md).
export function checkReview(input, original, { circuits, parts, isAccepted = false }) {
  const before = original ?? TYPED_IN;
  const errors = {};
  const status = STATUSES.includes(input?.status) ? input.status : null;
  if (!status) errors.status = 'Choose the status.';
  const closing = isClosed(status);
  const impact = IMPACTS.includes(input?.impact) ? input.impact : null;
  if (!impact && !closing) errors.impact = 'Choose what happens to the circuits.';

  const { provider, maintenanceId } = isAccepted
    ? before
    : { provider: clean(input?.provider), maintenanceId: clean(input?.maintenanceId) };
  if (!isAccepted) {
    checkText(errors, 'provider', provider, 'Carrier');
    checkText(errors, 'maintenanceId', maintenanceId, 'Maintenance reference');
  }
  const circuitRefs = isAccepted && closing
    ? before.circuitRefs
    : readRefs(errors, input, before, closing, { circuits, parts });
  const facts = { provider, maintenanceId, circuitRefs, ...readTimes(errors, input, before, closing), impact, status };
  if (Object.keys(errors).length > 0) return { value: null, errors };

  // What was left empty is not a correction: keepKnownFacts() fills it in later.
  const isChanged = ([name, value]) => value !== null && value.length !== 0 && comparable(value) !== comparable(before[name]);
  const changed = original ? Object.entries(facts).filter(isChanged).map(([name]) => name) : [];
  return {
    value: { ...before, ...facts, problems: [], corrected: [...new Set([...(before.corrected ?? []), ...changed])] },
    errors,
  };
}
