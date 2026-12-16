// Small helpers that turn saved values into words for the network screens.
import { localParts } from '../../core/time.js';

export const PART_KIND_LABELS = {
  'last-mile': 'Last mile',
  'building-entry': 'Building entry',
  hub: 'Carrier hub',
  other: 'Other',
};

export const STATUS_LABELS = {
  TENTATIVE: 'Not confirmed by the carrier yet',
  CONFIRMED: 'Planned',
  'IN-PROCESS': 'Started',
  COMPLETED: 'Completed',
  CANCELLED: 'Cancelled',
};

const two = (number) => String(number).padStart(2, '0');

export const hourLabel = (hour) => `${two(hour)}:00`;

// "1 circuit", "2 circuits"
export const count = (number, word) => `${number} ${word}${number === 1 ? '' : 's'}`;

// Browsers still use the old names of some cities. Both names mean the same zone.
const RENAMED = {
  'Asia/Calcutta': 'Asia/Kolkata',
  'Asia/Katmandu': 'Asia/Kathmandu',
  'Asia/Saigon': 'Asia/Ho_Chi_Minh',
  'Asia/Rangoon': 'Asia/Yangon',
  'Europe/Kiev': 'Europe/Kyiv',
};
const currentName = (timeZone) => RENAMED[timeZone] ?? timeZone;

// The time zone of the person's browser, for a freeze that covers every site.
export const browserZone = () => currentName(Intl.DateTimeFormat().resolvedOptions().timeZone);

// Every zone to choose from. Browsers leave out UTC, and `saved` keeps the zone of
// an existing item selectable whatever its name.
export const allZones = (saved) =>
  [...new Set([...Intl.supportedValuesOf('timeZone').map(currentName), 'UTC', saved])].sort();

export const zoneOfFreeze = (freeze, sites) =>
  sites.find((site) => site.id === freeze.siteId)?.timeZone ?? browserZone();

// Split a saved UTC time into the two values that the date and time fields use.
export function toLocalFields(utcMs, timeZone) {
  const { year, month, day, hour, minute } = localParts(utcMs, timeZone);
  return { date: `${year}-${two(month)}-${two(day)}`, time: `${two(hour)}:${two(minute)}` };
}

export function localLabel(utcMs, timeZone) {
  const { date, time } = toLocalFields(utcMs, timeZone);
  return `${date} ${time}`;
}

export const errorMessage = (error) => error?.message ?? String(error);
