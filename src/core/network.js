// The rules for describing a network: what counts as a valid site, shared part,
// circuit or freeze. The form and the CSV import both use these functions, so
// they can never disagree.
//
// Every check takes what a person typed and the saved portfolio, and returns
//   { value, errors }
// `errors` maps a field name to a sentence for the screen. `value` is the cleaned
// item, or null when there is any error. An item that has an `id` is an edit.
import { localToUtcCandidates } from './time.js';

export const PART_KINDS = ['last-mile', 'building-entry', 'hub', 'other'];

const MAX_LENGTH = 100;

// Input comes from a browser or a file, so it may not even be text.
export const clean = (input) => (typeof input === 'string' ? input.trim() : '');

// Carriers write "NW-PUN-001" and "nw-pun 001 " for the same circuit, so names
// and references are compared without capitals and spaces.
export const matchKey = (input) => clean(input).toLowerCase().replace(/\s+/g, '');

// A reference is only unique within one carrier, so the key has both.
export const circuitKey = ({ carrier, ref }) => `${matchKey(carrier)}|${matchKey(ref)}`;

// "Asia/Kolkata" and "Asia/Calcutta" are two names for one zone. Returns the
// standard name, or null when we cannot rely on it. Short names are refused: "IST"
// is India, Ireland and Israel, and "+05:30" ignores clock changes.
export function standardZone(timeZone) {
  const name = clean(timeZone);
  if (name.toUpperCase() !== 'UTC' && !/^[a-z]\w*\/.+/i.test(name)) return null;
  try {
    return new Intl.DateTimeFormat('en-US', { timeZone: name }).resolvedOptions().timeZone;
  } catch {
    return null; // Intl throws a RangeError for a name it does not know.
  }
}

// A whole hour from 0 to 23, or null.
export function readHour(input) {
  const digits = typeof input === 'number' ? String(input) : clean(input);
  return /^\d{1,2}$/.test(digits) && Number(digits) < 24 ? Number(digits) : null;
}

// Is there another item with this key? The key of the new item is worked out once,
// because an import compares every row with the whole network.
const isTaken = (items, id, key, keyOf) => items.some((item) => item.id !== id && keyOf(item) === key);
const nameKey = ({ name }) => matchKey(name);

// Puts a message in `errors` when a text is missing or too long for the database.
export function checkText(errors, field, value, label, required = true) {
  if (!value && required) errors[field] = `${label} is required.`;
  if (value.length > MAX_LENGTH) errors[field] = `${label} can have at most ${MAX_LENGTH} characters.`;
}

// Somebody else may have deleted the item while this person was editing it.
function checkStillThere(errors, input, saved) {
  if (input?.id && !saved.some((item) => item.id === input.id)) {
    errors.id = 'This was deleted in the meantime. Close this form and reload the page.';
  }
}

const result = (input, value, errors) => ({
  value: Object.keys(errors).length > 0 ? null : { ...(input.id && { id: input.id }), ...value },
  errors,
});

export function checkSite(input, { sites }) {
  const errors = {};
  const value = {
    name: clean(input?.name),
    timeZone: clean(input?.timeZone),
    allowedFrom: readHour(input?.allowedFrom),
    allowedTo: readHour(input?.allowedTo),
  };
  checkStillThere(errors, input, sites);
  checkText(errors, 'name', value.name, 'Name');
  if (isTaken(sites, input?.id, nameKey(value), nameKey)) {
    errors.name = `There is already a site called ${value.name}.`;
  }
  if (!standardZone(value.timeZone)) {
    errors.timeZone = 'Use a full time zone name such as Asia/Kolkata, or UTC. Short names such as IST can mean several places.';
  }
  for (const field of ['allowedFrom', 'allowedTo']) {
    if (value[field] === null) errors[field] = 'Use a whole hour from 0 to 23.';
  }
  return result(input, value, errors);
}

export function checkPart(input, { parts }) {
  const errors = {};
  const value = { name: clean(input?.name), ref: clean(input?.ref) || null, kind: input?.kind };
  checkStillThere(errors, input, parts);
  checkText(errors, 'name', value.name, 'Name');
  checkText(errors, 'ref', value.ref ?? '', 'Reference', false);
  if (isTaken(parts, input?.id, nameKey(value), nameKey)) {
    errors.name = `There is already a shared part called ${value.name}.`;
  }
  if (!PART_KINDS.includes(value.kind)) errors.kind = 'Choose what kind of part this is.';
  return result(input, value, errors);
}

export function checkCircuit(input, { sites, parts, circuits }) {
  const errors = {};
  const chosenParts = input?.dependsOn ?? [];
  const value = {
    siteId: input?.siteId,
    carrier: clean(input?.carrier),
    ref: clean(input?.ref),
    dependsOn: Array.isArray(chosenParts) ? [...new Set(chosenParts)] : [],
  };
  checkStillThere(errors, input, circuits);
  if (!sites.some((site) => site.id === value.siteId)) errors.siteId = 'Choose a site.';
  checkText(errors, 'carrier', value.carrier, 'Carrier');
  checkText(errors, 'ref', value.ref, 'Circuit reference');
  if (isTaken(circuits, input?.id, circuitKey(value), circuitKey)) {
    errors.ref = `${value.carrier} ${value.ref} is already saved.`;
  }
  // A shared part we do not know must never be dropped silently: that would hide a risk.
  if (!Array.isArray(chosenParts) || value.dependsOn.some((id) => !parts.some((part) => part.id === id))) {
    errors.dependsOn = 'One of these shared parts no longer exists. Reload the page and choose again.';
  }
  return result(input, value, errors);
}

// Turn "2026-12-24T18:00" in a time zone into UTC milliseconds. Adds an error and
// returns null when that is not exactly one moment.
export function readLocalTime(errors, field, input, timeZone) {
  const match = clean(input).match(/^(\d{4})-(\d\d)-(\d\d)T(\d\d):(\d\d)$/);
  if (!match) {
    errors[field] = 'Choose a date and a time.';
    return null;
  }
  const [year, month, day, hour, minute] = match.slice(1).map(Number);
  const moments = localToUtcCandidates({ year, month, day, hour, minute, second: 0 }, timeZone);
  if (moments.length === 1) return moments[0];
  errors[field] = moments.length === 0
    ? 'This time does not exist in that time zone. Choose another.'
    : 'Clocks go back then, so this time happens twice. Choose another.';
  return null;
}

// `start` and `end` are local times. A freeze for one site uses that site's time
// zone; a freeze for every site (siteId null) must say which zone it means.
export function checkFreeze(input, { sites, freezes }) {
  const errors = {};
  const siteId = input?.siteId ?? null;
  const site = sites.find((item) => item.id === siteId);
  const reason = clean(input?.reason);
  checkStillThere(errors, input, freezes);
  checkText(errors, 'reason', reason, 'Reason');
  if (siteId !== null && !site) errors.siteId = 'Choose a site, or every site.';

  const timeZone = site ? site.timeZone : clean(input?.timeZone);
  let start = null;
  let end = null;
  if (standardZone(timeZone)) {
    start = readLocalTime(errors, 'start', input?.start, timeZone);
    end = readLocalTime(errors, 'end', input?.end, timeZone);
    if (start !== null && end !== null && end <= start) errors.end = 'The end must be after the start.';
  } else if (!errors.siteId) {
    errors.timeZone = 'Choose the time zone these times are in.';
  }
  return result(input, { siteId, start, end, reason }, errors);
}
