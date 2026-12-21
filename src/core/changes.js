// The team's own work: a Jira change that takes lines down counts like carrier maintenance.
// These functions only decide. src/ingest/jira.js reads the tickets, src/db/changes.js
// remembers which lines a person picked.
import { maintenanceName } from './outcome-text.js';
import { findRisks } from './redundancy.js';
import { periodLabel } from './time.js';

export const changeWindowId = (issueKey) => `change:${issueKey}`;

// Sites name these two fields differently, and only the name tells them apart.
const isNamed = (field, wanted) => field.schema?.type === 'datetime' && wanted.test((field.name ?? '').trim());

// `fields` is every field of the Jira site. There can be several with the same name.
export const findDateFields = (fields) => ({
  startIds: fields.filter((field) => isNamed(field, /^planned start( date)?$/i)).map(({ id }) => id),
  endIds: fields.filter((field) => isNamed(field, /^planned end( date)?$/i)).map(({ id }) => id),
});

// The first of these fields that is filled in, as UTC milliseconds, or null.
function readTime(fields, ids) {
  const time = Date.parse(ids.map((id) => fields[id]).find(Boolean));
  return Number.isNaN(time) ? null : time;
}

// { start, end } of a change, each null when it is empty or unreadable.
export const readPlannedTime = (fields, { startIds, endIds }) => ({
  start: readTime(fields, startIds), end: readTime(fields, endIds),
});

export const isDone = (fields) => fields.status?.statusCategory?.key === 'done';

// The change as a window for the engine, in the same shape as a carrier's. Null when it is
// done or has no usable time yet: then there is nothing to warn about.
export function toChangeWindow({ issueKey, fields, circuitIds }, dateFields) {
  const { start, end } = readPlannedTime(fields, dateFields);
  if (isDone(fields) || start === null || end === null || end <= start) return null;
  return {
    id: changeWindowId(issueKey), provider: 'Change', maintenanceId: issueKey, circuitIds, partIds: [], start, end,
    impact: 'OUTAGE', status: 'CONFIRMED', issueKey, needsReview: false, isChange: true,
  };
}

const joinWords = (words) => [words.slice(0, -1).join(', '), words.at(-1)].filter(Boolean).join(' and ');

// Why this change may not go ahead, or null. Only a site that is certainly dark stops it:
// "possibly dark" is a warning in the ticket panel, because it may well be fine.
export function whyBlocked({ sites, circuits, windows }, windowId, now) {
  const dark = findRisks(circuits, windows).risks.filter((risk) =>
    risk.severity === 'dark' && risk.end > now && risk.causes.some((cause) => cause.windowId === windowId));
  if (dark.length === 0) return null;

  const reasons = dark.map((risk) => {
    const site = sites.find(({ id }) => id === risk.siteId);
    // One maintenance can be saved as several windows, so the names are compared.
    const others = [...new Set(risk.causes.filter((cause) => cause.windowId !== windowId)
      .map((cause) => maintenanceName(windows.find(({ id }) => id === cause.windowId))))];
    return `${site.name} dark: ${periodLabel(risk, site.timeZone)}${others.length > 0 ? `, together with ${joinWords(others)}` : ''}`;
  });
  return `This change takes ${reasons.join('. It also takes ')}. Choose another time, or correct the lines in the Totality panel.`;
}
