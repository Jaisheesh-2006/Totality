// Tests the times that a carrier offers in a free-text reply ("we can do Friday 11 pm").
// The AI only finds the offers and quotes them. This file decides whether to believe a
// quote, whether a time keeps every site online, and which offer is the best one.
// Nothing here is saved: an offer is not a plan (docs/decisions/carrier-replies.md).
import { findQuote, namesZone, splitFact, toUtc } from './ai-notice.js';
import { explainRisk } from './explain-risk.js';
import { findReached } from './redundancy.js';
import { NOTICE_PERIOD, insideHours, suggestTimes, whyNotMovable } from './safe-window.js';
import { localParts, periodLabel } from './time.js';
import { LEVEL_WORDS } from './timeline.js';
import { ticketVerdict } from './verdict.js';

const HOUR = 60 * 60 * 1000;
const WEEKDAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const WEEKDAY = /\b(sun|mon|tue|wed|thu|fri|sat)(?:day|s|sday|nesday|r|rs|rsday|urday)?\b/g;
// Whole names only: the Spanish "martes 29" is a Tuesday, not 29 March.
const MONTH = '(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)(?:uary|ruary|ch|il|e|y|ust|t|tember|ober|ember)?\\b';
const DAY_THEN_MONTH = new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?(?: of)? ${MONTH}`, 'g');
const ONLY_DAY = /\b(\d{1,2})(?:st|nd|rd|th)\b/g;
const MONTH_THEN_DAY = new RegExp(`\\b${MONTH}\\.? (\\d{1,2})(?!\\d|:)`, 'g');

// One time as text, so that the AI can hand it back unchanged: "2026-12-25T17:30Z/2026-12-25T21:30Z"
const iso = (time) => new Date(time).toISOString().replace(/:00\.000Z$/, 'Z');
export const toOption = ({ start, end }) => `${iso(start)}/${iso(end)}`;

// The time of an option, or null when it is not one of ours.
export function fromOption(option) {
  const text = String(option ?? '').trim();
  const [start, end] = text.split('/').map(Date.parse);
  // Date.parse() turns 30 February into 2 March, so the same text must come back.
  return end > start && toOption({ start, end }) === text ? { start, end } : null;
}

// Are these words, such as "Fri, 25 Dec 2026, 23:00 to ... (Asia/Kolkata)", the same time as
// `slot`? A person agrees to the words, so they must not hide another time.
export function isSameTime(words, slot) {
  const [timeZone] = String(words ?? '').match(/[A-Za-z_]+\/[A-Za-z_/+-]+|UTC/) ?? [];
  if (!timeZone) return false;
  const plain = (text) => text.toLowerCase().replace(/[^a-z0-9]/g, '');
  try {
    return plain(words) === plain(periodLabel(slot, timeZone));
  } catch {
    return false; // Not a real time zone.
  }
}

// Does the date agree with the words? An AI easily takes the Friday of the wrong week.
// Words without a weekday or a date, such as "the same night", say nothing either way.
function dateProblem(slot, timeZone, words) {
  const text = words.toLowerCase();
  const days = [slot.start, slot.end].map((time) => localParts(time, timeZone));
  const weekdays = [...text.matchAll(WEEKDAY)].map(([, name]) => WEEKDAYS.indexOf(name));
  const dates = [
    ...[...text.matchAll(DAY_THEN_MONTH)].map(([, day, month]) => ({ day: Number(day), month: MONTHS.indexOf(month) + 1 })),
    ...[...text.matchAll(MONTH_THEN_DAY)].map(([, month, day]) => ({ day: Number(day), month: MONTHS.indexOf(month) + 1 })),
  ];
  const weekdayOf = ({ year, month, day }) => new Date(Date.UTC(year, month - 1, day)).getUTCDay();
  if (weekdays.length > 0 && !weekdays.includes(weekdayOf(days[0]))) return 'The weekday and the date do not match';
  const onlyDays = [...text.matchAll(ONLY_DAY)].map(([, day]) => Number(day));
  if (onlyDays.length > 0 && !onlyDays.includes(days[0].day)) return 'The date does not match the words';
  if (dates.length > 0 && !dates.some(({ day, month }) => day === days[0].day && month === days[0].month)) {
    return 'The date does not match the words';
  }
  return null;
}

// Turns "start | end | words" into { words, slot, hasEnd, problems }. `slot` is null when a
// person must ask the carrier first.
function readOffer(line, zone, length, reply) {
  const parts = String(line).split('|').map((part) => part.trim());
  const [from, to, words] = parts.length === 2
    ? [parts[0], '', parts[1]] // The AI left out the empty end.
    : [parts[0], parts[1] ?? '', parts.slice(2).join('|').trim()];
  const problems = [];
  if (!findQuote(reply, words)) problems.push('These words are not in the reply');
  if (zone.problem) return { words, slot: null, problems: [...problems, zone.problem] };

  const start = toUtc(from, zone.name, 'Start', problems);
  const end = to ? toUtc(to, zone.name, 'End', problems) : start !== null && start + length;
  if (problems.length === 0 && end <= start) problems.push('The end is not after the start');
  if (problems.length === 0) {
    const problem = dateProblem({ start, end }, zone.name, words);
    if (problem) problems.push(problem);
  }
  return { words, slot: problems.length === 0 ? { start, end } : null, hasEnd: Boolean(to), problems };
}

function readZone(value, reply) {
  const { fact, quote } = splitFact(value);
  const isQuoted = findQuote(reply, quote);
  // Before the check for a name: the AI sends "| IST" when it must not guess one.
  if (isQuoted && !namesZone(quote)) return { problem: `The time zone "${quote}" can mean several places` };
  if (!fact) return { problem: 'The reply does not say which time zone it means' };
  if (!isQuoted) return { problem: 'The time zone is not in the reply' };
  return { name: fact };
}

// What the whole network looks like when the work moves to `slot`.
function judge(portfolio, window, slot, now) {
  const windows = portfolio.windows.map((other) => (other.id === window.id ? { ...window, ...slot } : other));
  const moved = { ...portfolio, windows };
  const sites = [];
  const notes = [];
  let fits = slot.start > now;
  for (const { site, level, risks, freezes } of ticketVerdict(moved, window.id, now)) {
    if (level === 'dark' || level === 'possible' || freezes.length > 0) fits = false;
    if (level === 'last-path') notes.push(`${site.name} has only one line left while the work runs.`);
    if (level === 'unknown') notes.push(`${site.name} has another notice that a person must still check, so this may change.`);
    if (!insideHours(slot.start, slot.end, { timeZone: site.timeZone, from: site.allowedFrom, to: site.allowedTo })) {
      notes.push(`It is outside the maintenance hours of ${site.name}, ${site.allowedFrom}:00 to ${site.allowedTo}:00 (${site.timeZone}).`);
    }
    sites.push({
      site: site.name,
      level: LEVEL_WORDS[level][1],
      reasons: [
        ...risks.map((risk) => `${periodLabel(risk, site.timeZone)}: ${explainRisk(risk, moved).join(' ')}`),
        ...freezes.map(({ reason }) => `It is inside a change freeze: ${reason}.`),
      ],
    });
  }
  if (slot.start <= now) sites.length = notes.length = 0;
  else if (slot.start - now < NOTICE_PERIOD) notes.push('It starts in less than 7 days, so there is little time to plan.');
  return { fits, sites, notes };
}

// Why no time works at all. Often both lines share a part, so the work is never safe.
function whyNoSafeTime(portfolio, window, now) {
  const alone = { ...portfolio, windows: [window] };
  const risk = ticketVerdict(alone, window.id, now).flatMap(({ risks }) => risks).find(({ severity }) => severity !== 'last-path');
  return risk
    ? `No time can work, also when nothing else is planned. ${explainRisk(risk, alone).join(' ')}`
    : 'No time from 7 to 28 days ahead keeps every site online within its maintenance hours.';
}

// `reading` is what the AI sent: { offers: ['start | end | exact words'], timeZone: 'IANA name | exact words' }.
// `reply` is the real text of the carrier's reply. Returns { ok: false, message }, or { ok: true,
//   planned      the time that is saved now, in words
//   offers       [{ words, time, option, fits, sites: [{ site, level, reasons }], notes, problems }]
//   best         the option of the best offer, or null when none fits
//   suggestions  [{ time, option }], computed times, only when no offer fits
//   suggestionsNote  a warning about them, or null
//   noSafeTime   why there are no suggestions either, or null
//   questions    what to ask the carrier
// }
export function checkOffers(portfolio, windowId, reading, reply, now) {
  const window = portfolio.windows.find(({ id }) => id === windowId);
  const refusal = whyNotMovable(window, now);
  if (refusal) return { ok: false, message: refusal };

  const length = window.end - window.start;
  const [reached] = findReached(window, portfolio.circuits);
  const homeZone = portfolio.sites.find(({ id }) => id === reached?.circuit.siteId)?.timeZone ?? 'UTC';
  const zone = readZone(reading.timeZone, reply);

  const offers = reading.offers.map((line) => {
    const { words, slot, hasEnd, problems } = readOffer(line, zone, length, reply);
    if (!slot) return { words, time: null, option: null, fits: false, sites: [], notes: [], problems };
    const { fits, sites, notes } = judge(portfolio, window, slot, now);
    if (!hasEnd) notes.push(`The reply gives no end, so the planned length of ${length / HOUR} hours is used.`);
    return {
      words, time: periodLabel(slot, zone.name), option: toOption(slot), fits, sites, notes,
      problems: slot.start <= now ? ['This time is already over'] : [],
    };
  });

  const distance = ({ option }) => Math.abs(fromOption(option).start - window.start);
  const [best] = offers.filter(({ fits }) => fits)
    .sort((a, b) => a.notes.length - b.notes.length || distance(a) - distance(b));
  const { slots, unsureSiteIds } = best ? { slots: [], unsureSiteIds: [] } : suggestTimes(portfolio, windowId, now);
  const unsure = portfolio.sites.filter(({ id }) => unsureSiteIds.includes(id)).map(({ name }) => name);
  return {
    ok: true,
    planned: periodLabel(window, homeZone),
    offers,
    best: best?.option ?? null,
    suggestions: slots.map((slot) => ({ time: periodLabel(slot, homeZone), option: toOption(slot) })),
    suggestionsNote: slots.length > 0 && unsure.length > 0
      ? `${unsure.join(', ')}: a notice still needs review and is not counted here. Check it before you choose a time.` : null,
    noSafeTime: best || slots.length > 0 ? null : whyNoSafeTime(portfolio, window, now),
    questions: [...new Set(offers.filter(({ option }) => !option).flatMap(({ problems }) => problems))],
  };
}
