// The carrier notices behind the demo story, as the text of real tickets. The standard
// ones are built from demoPortfolio(), so reading all of them in this order always ends
// with the same maintenance, plus one cancelled notice and one email nobody has read.
import { demoPortfolio } from './portfolio.js';

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

// 2026-12-18T19:00:00.000Z → 20261218T190000Z
const stamp = (time) => new Date(time).toISOString().replace(/[-:]|\.\d+/g, '');

// The standard format that src/core/maintnote.js reads.
const standard = ({ provider, maintenanceId, refs, start, end, status = 'CONFIRMED' }, sequence = 0) => [
  'BEGIN:VCALENDAR',
  'VERSION:2.0',
  'PRODID:-//Totality demo//Maintenance//EN',
  'BEGIN:VEVENT',
  `SUMMARY:Planned maintenance ${maintenanceId}`,
  `DTSTART:${stamp(start)}`,
  `DTEND:${stamp(end)}`,
  `UID:${maintenanceId}@totality.example`,
  `SEQUENCE:${sequence}`,
  `X-MAINTNOTE-PROVIDER:${provider}`,
  `X-MAINTNOTE-MAINTENANCE-ID:${maintenanceId}`,
  ...refs.map((ref) => `X-MAINTNOTE-OBJECT-ID:${ref}`),
  'X-MAINTNOTE-IMPACT:OUTAGE',
  `X-MAINTNOTE-STATUS:${status}`,
  'END:VEVENT',
  'END:VCALENDAR',
].join('\n');

// Times are in UTC, so that a clock change can never make them unclear.
const longTime = (time) => `${new Date(time).toLocaleString('en-GB', {
  timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit',
})} UTC`;

const freeText = ({ provider, maintenanceId, refs, start, end }) => `Subject: Planned maintenance ${maintenanceId}

Dear customer,

${provider} will replace a power supply in our Austin exchange.

  Reference:         ${maintenanceId}
  Circuit affected:  ${refs.join(', ')}
  Start:             ${longTime(start)}
  End:               ${longTime(end)}

Your service will be fully down for the whole of the window.

${provider}, Operations Centre`;

// "Thursday 24 December at 1:30 am", in India, where the clocks never change.
const puneNight = (time) => {
  const local = (options) => new Date(time).toLocaleString('en-GB', { timeZone: 'Asia/Kolkata', ...options });
  const clock = local({ hour: 'numeric', minute: '2-digit', hour12: true });
  return `${local({ weekday: 'long', day: 'numeric', month: 'long' }).replace(',', '')} at ${clock}`;
};

// The ticket in demoNotices() that the carrier replies to: the one that takes Pune offline.
export const REPLY_TO = 2;
// The one that no code can read: it waits for "Read this notice".
export const FREE_TEXT = 8;

// What the carrier offers instead, as lines of a comment. The first time still clashes with
// the other carrier, the second is inside the sales freeze, and the third one works.
export function demoReply(now) {
  const { windows: [first, second], freezes: [freeze] } = demoPortfolio(now);
  const offers = [first.end - HOUR, freeze.start + 17.5 * HOUR, freeze.end + 17.5 * HOUR];
  return [
    'Hello,',
    `We cannot do ${second.maintenanceId} at the time you asked for. Our crew could start at one of these times instead:`,
    ...offers.map(puneNight),
    'All times are India time. The work still takes 4 hours. Which one suits you?',
    `${second.provider}, Operations Centre`,
  ];
}

// The ticket of our own team, about the line that HBR-2231 takes down right now.
export const DEMO_INCIDENT = {
  summary: 'Demo: Austin clinic has lost one internet line',
  text: 'The monitoring system reports that HN-AUS-402 is down. The clinic still works, on its other lines.',
};

// Our own change on the last Austin line, a few hours after both other lines were down. That
// is harmless. Moving it five hours earlier takes the site offline, so Jira stops it.
export const DEMO_CHANGE = {
  summary: 'Demo: Replace the router on the HN-AUS-402 line in Austin clinic',
  text: 'HN-AUS-402 is offline while we replace the router. The clinic keeps working on its other two lines.',
};
export const CHANGE_REF = 'HN-AUS-402';
export function demoChangeTime(now) {
  const lastOutage = demoPortfolio(now).windows[4];
  return { start: lastOutage.end + 2 * HOUR, end: lastOutage.end + 3 * HOUR };
}

// Three nights on which two carriers worked at the same time in Austin, long enough ago to
// be off the timeline. Together they hint at a shared part that nobody saved.
const PAST_NIGHTS = [96, 68, 40]; // days ago

// One carrier's report of finished work: a file with several notices, one after another.
const report = (now, { provider, prefix, ref, hour }) => PAST_NIGHTS.map((days, index) => {
  const start = Math.floor(now / DAY) * DAY - days * DAY + hour * HOUR;
  return standard({ provider, maintenanceId: `${prefix}${index + 1}`, refs: [ref], start, end: start + 3 * HOUR, status: 'COMPLETED' });
}).join('\n');

// Returns the texts in the order in which they must be read.
export function demoNotices(now) {
  const { circuits, windows } = demoPortfolio(now);
  const [puneFirst, puneSecond, leeds, austinFirst, austinSecond, austinLive] = windows.map((window) => ({
    ...window, refs: window.circuitIds.map((id) => circuits.find((circuit) => circuit.id === id).ref),
  }));
  const harbor = { provider: 'Harbor Networks', refs: ['HN-AUS-402'] };
  // At the same time as the other two Austin lines: only the cancellation keeps it online.
  const cancelled = { ...harbor, maintenanceId: 'HBR-2207', start: austinSecond.start, end: austinFirst.end };
  return [
    standard(puneFirst),
    // First planned on a harmless night. The new date is what takes Pune offline.
    standard({ ...puneSecond, start: puneSecond.start + 6 * DAY, end: puneSecond.end + 6 * DAY }),
    standard(puneSecond, 1),
    standard(leeds),
    standard(austinFirst),
    standard(austinSecond),
    standard(cancelled),
    standard({ ...cancelled, status: 'CANCELLED' }, 1),
    // Waits for a person to press "Read this notice". It clashes with nothing.
    freeText({ ...harbor, maintenanceId: 'HBR-2288', start: austinSecond.start + 3 * DAY, end: austinSecond.end + 3 * DAY }),
    standard(austinLive),
    report(now, { provider: 'Northwind Fiber', prefix: 'MX-090', ref: 'NW-AUS-031', hour: 6 }),
    report(now, { provider: 'Bluepeak Telecom', prefix: 'CHG-5400', ref: 'BP-AUS-118', hour: 7 }),
  ];
}
