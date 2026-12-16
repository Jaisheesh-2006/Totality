// Puts what happened to a notice into words. The ticket comment, the agent and the
// ticket panel all use these sentences, so they can never disagree.
//
// An outcome is what saveNotice() returns: { change, needsReview, problems, notice, previous }
import { isClosed } from './lifecycle.js';

// One ticket can affect sites in several time zones, so the text uses UTC and says so.
const format = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' });
const period = ({ start, end }) => `${format.format(start)} to ${format.format(end)} UTC`;

const IMPACT_WORDS = {
  OUTAGE: 'will be down',
  DEGRADED: 'may not work well',
  'REDUCED-REDUNDANCY': 'will work with less backup',
  'NO-IMPACT': 'should not be affected',
};

// The same facts as a label, for the timeline and the ticket panel.
export const IMPACT_LABELS = {
  OUTAGE: 'The circuit is down',
  DEGRADED: 'The circuit may be unreliable',
  'REDUCED-REDUNDANCY': 'The circuit works, with less backup',
  'NO-IMPACT': 'No impact expected',
};

// "Northwind Fiber MX-1234"
export const maintenanceName = ({ provider, maintenanceId }) => [provider, maintenanceId].filter(Boolean).join(' ') || 'This notice';
const facts = (notice) =>
  `${notice.circuitRefs.join(', ')} ${IMPACT_WORDS[notice.impact]} from ${period(notice)}.${
    notice.status === 'TENTATIVE' ? ' The carrier has not confirmed it yet.' : ''}`;

// One entry per result of classifyUpdate(). "conflict" is missing on purpose: a
// person must always review that one.
const SENTENCES = {
  new: (notice) => (isClosed(notice.status)
    ? `${maintenanceName(notice)} is ${notice.status.toLowerCase()}. Totality had no earlier notice about it.`
    : `Saved ${maintenanceName(notice)}. ${facts(notice)}`),
  updated: (notice) => `Updated ${maintenanceName(notice)}. ${facts(notice)}`,
  corrected: (notice) => `Corrected ${maintenanceName(notice)}. ${facts(notice)}`,
  started: (notice) => `${maintenanceName(notice)} has started. ${facts(notice)}`,
  rescheduled: (notice, previous) => `${maintenanceName(notice)} was moved${previous ? `. It was ${period(previous)}` : ''}. Now ${facts(notice)}`,
  cancelled: (notice) => `${maintenanceName(notice)} is cancelled. Totality no longer warns about ${notice.circuitRefs.join(', ')} for it.`,
  completed: (notice) => `${maintenanceName(notice)} is completed. Totality no longer warns about ${notice.circuitRefs.join(', ')} for it.`,
  duplicate: (notice) => `Totality already has ${maintenanceName(notice)}. Nothing changed.`,
  'out-of-date': (notice) => `Totality already has newer information about ${maintenanceName(notice)}. Nothing changed.`,
};

// A change that the AI read, with nothing in doubt except whether the email means it.
export const canConfirm = ({ needsReview, problems }) => needsReview && problems.length === 0;

// What such a change would do, e.g. "is cancelled". The panel and the comment both use it.
export const claimedChange = (notice) => (isClosed(notice.status)
  ? `is ${notice.status.toLowerCase()}`
  : `has ${notice.status === 'IN-PROCESS' ? 'started' : 'changed'}: ${facts(notice).replace(/\.$/, '')}`);

export function describeOutcome(outcome) {
  const { change, needsReview, problems, notice, previous } = outcome;
  if (canConfirm(outcome)) {
    return `The email seems to say that ${maintenanceName(notice)} ${claimedChange(notice)}. ` +
      'Nothing has changed yet: check the email, reload this ticket, then press Confirm in the Totality panel.';
  }
  if (needsReview) return `A person must check ${maintenanceName(notice)} before Totality can use it: ${problems.join('; ')}.`;
  return SENTENCES[change](notice, previous);
}
