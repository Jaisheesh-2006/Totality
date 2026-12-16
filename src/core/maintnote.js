// Reads carrier maintenance notices in the NANOG "MAINTNOTE" iCalendar format.
// This is exact parsing: no AI. Anything missing or unclear is listed in
// `problems`, so a person reviews it instead of the app guessing.
// Format: https://github.com/jda/maintnote-std/blob/master/standard.md
import { localToUtcCandidates } from './time.js';

const KNOWN_IMPACTS = ['NO-IMPACT', 'REDUCED-REDUNDANCY', 'DEGRADED', 'OUTAGE'];
const KNOWN_STATUSES = ['TENTATIVE', 'CONFIRMED', 'CANCELLED', 'IN-PROCESS', 'COMPLETED'];

// iCalendar folds long lines: a line starting with a space or tab continues
// the previous one.
const unfold = (text) => text.replace(/\r\n?/g, '\n').replace(/\n[ \t]/g, '').split('\n');

const unescapeText = (value) =>
  value.replace(/\\([\;,nN])/g, (_, c) => (c === 'n' || c === 'N' ? '\n' : c)).trim();

// Split "NAME;PARAM=x;OTHER="a:b":value" while respecting quoted parameters.
function parseLine(line) {
  let quoted = false;
  let colon = -1;
  for (let i = 0; i < line.length; i += 1) {
    if (line[i] === '"') quoted = !quoted;
    else if (line[i] === ':' && !quoted) {
      colon = i;
      break;
    }
  }
  if (colon < 0) return null;
  const [name, ...rawParams] = line.slice(0, colon).match(/(?:[^;"]|"[^"]*")+/g) ?? [''];
  const params = {};
  for (const raw of rawParams) {
    const eq = raw.indexOf('=');
    if (eq > 0) params[raw.slice(0, eq).toUpperCase()] = raw.slice(eq + 1).replace(/^"|"$/g, '');
  }
  return { name: name.toUpperCase(), params, value: line.slice(colon + 1), line };
}

function parseTime(property, label, problems) {
  const match = property?.value.trim().match(/^(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)(Z?)$/);
  if (!match) {
    problems.push(property ? `${label} is not an exact date and time` : `${label} is missing`);
    return null;
  }
  const [year, month, day, hour, minute, second] = match.slice(1, 7).map(Number);
  const utc = Date.UTC(year, month - 1, day, hour, minute, second);
  // Date.UTC silently rolls over impossible dates (31 Feb → 3 Mar). Reject them.
  const check = new Date(utc);
  if (check.getUTCMonth() !== month - 1 || check.getUTCDate() !== day || hour > 23 || minute > 59) {
    problems.push(`${label} is not a real date`);
    return null;
  }
  if (match[7]) return utc;

  const timeZone = property.params.TZID;
  if (!timeZone) {
    problems.push(`${label} has no time zone`);
    return null;
  }
  let candidates;
  try {
    candidates = localToUtcCandidates({ year, month, day, hour, minute, second }, timeZone);
  } catch {
    problems.push(`${label} uses an unknown time zone: ${timeZone}`);
    return null;
  }
  if (candidates.length !== 1) {
    problems.push(`${label} falls in a clock change in ${timeZone}`);
    return null;
  }
  return candidates[0];
}

function toNotice(properties) {
  const problems = [];
  const all = (name) => properties.filter((property) => property.name === name);
  const text = (name) => {
    const property = all(name)[0];
    return property ? unescapeText(property.value) : null;
  };

  const start = parseTime(all('DTSTART')[0], 'Start', problems);
  const end = parseTime(all('DTEND')[0], 'End', problems);
  if (start !== null && end !== null && end <= start) problems.push('End is not after start');

  const ids = all('X-MAINTNOTE-MAINTENANCE-ID');
  const primary = ids.find((id) => id.params['X-MAINTNOTE-PRECEDENCE'] === 'PRIMARY') ?? ids[0];
  const maintenanceId = primary ? unescapeText(primary.value) : null;
  if (!maintenanceId) problems.push('Maintenance ID is missing');

  const provider = text('X-MAINTNOTE-PROVIDER');
  if (!provider) problems.push('Provider is missing');

  const circuitRefs = [
    ...new Set(all('X-MAINTNOTE-OBJECT-ID').map((p) => unescapeText(p.value)).filter(Boolean)),
  ];
  if (circuitRefs.length === 0) problems.push('No affected circuit is listed');

  const rawSequence = text('SEQUENCE');
  const sequence = /^\d+$/.test(rawSequence ?? '') ? Number(rawSequence) : null;
  if (sequence === null) problems.push('Sequence number is missing');

  // The standard says: treat an impact you don't recognise as an outage.
  const rawImpact = text('X-MAINTNOTE-IMPACT')?.toUpperCase();
  const impact = KNOWN_IMPACTS.includes(rawImpact) ? rawImpact : 'OUTAGE';

  // Status is optional. Unknown wording stays active, so it can never hide a clash.
  const rawStatus = text('X-MAINTNOTE-STATUS')?.toUpperCase() ?? 'CONFIRMED';
  const status = KNOWN_STATUSES.includes(rawStatus) ? rawStatus : 'TENTATIVE';

  // The exact lines behind each fact, shown to people beside it.
  const quotes = Object.fromEntries(
    Object.entries({ start: 'DTSTART', end: 'DTEND', impact: 'X-MAINTNOTE-IMPACT', status: 'X-MAINTNOTE-STATUS' })
      .map(([fact, name]) => [fact, all(name)[0]?.line])
      .filter(([, line]) => line),
  );

  return {
    uid: text('UID'),
    provider,
    account: text('X-MAINTNOTE-ACCOUNT'),
    maintenanceId,
    circuitRefs,
    start,
    end,
    impact,
    status,
    sequence,
    summary: text('SUMMARY'),
    source: 'maintnote',
    quotes,
    problems,
  };
}

// Returns one notice per event. An empty list means "not in this format",
// which is the signal to fall back to AI extraction.
export function parseMaintnote(icsText) {
  const notices = [];
  let event = null;
  let nested = 0; // Depth inside e.g. a VALARM, whose fields are not the event's.
  for (const line of unfold(icsText)) {
    const property = parseLine(line);
    if (!property) continue;
    const component = property.value.trim().toUpperCase();
    if (property.name === 'BEGIN' && component === 'VEVENT') {
      event = [];
      nested = 0;
    } else if (event && property.name === 'BEGIN') {
      nested += 1;
    } else if (event && property.name === 'END' && component === 'VEVENT') {
      if (event.some((p) => p.name.startsWith('X-MAINTNOTE-'))) notices.push(toNotice(event));
      event = null;
    } else if (event && property.name === 'END') {
      nested -= 1;
    } else if (event && nested === 0) {
      event.push(property);
    }
  }
  return notices;
}
