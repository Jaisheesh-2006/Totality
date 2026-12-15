// Small helpers that turn saved values into words for the network screens.
import { localParts } from '../../core/time.js';

export const PART_KIND_LABELS = {
  'last-mile': 'Last mile',
  'building-entry': 'Building entry',
  hub: 'Carrier hub',
  other: 'Other',
};

const two = (number) => String(number).padStart(2, '0');

export const hourLabel = (hour) => `${two(hour)}:00`;

// "1 circuit", "2 circuits"
export const count = (number, word) => `${number} ${word}${number === 1 ? '' : 's'}`;

// The time zone of the person's browser, for a freeze that covers every site.
export const browserZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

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
