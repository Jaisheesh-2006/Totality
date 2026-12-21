// The cards above the timeline: two lines that keep going down together, and what it would
// mean if they shared a part. Only a person can decide that.
import { newSharedPart, pairKey, withSharedPart } from '../../../src/core/shared-parts.js';
import { buildTimeline } from '../../../src/core/timeline.js';
import { ticketLink } from './details.js';
import { button, make } from './dom.js';
import { shortHours } from './draw.js';

const SHOWN_TIMES = 5;
const SHOWN_CARDS = 3; // Every card works out the whole timeline again, also while you drag.

// Only the numbers that a "yes" would change: "7 last-path hours instead of 5".
const NUMBERS = [['darkWindows', 'dark'], ['possibleWindows', 'possibly dark'], ['lastPathHours', 'last-path hours']];
const describeChange = (before, after) => NUMBERS
  .map(([name, words]) => [shortHours(before[name]), shortHours(after[name]), words])
  .filter(([old, next]) => old !== next)
  .map(([old, next, words]) => `${next} ${words} instead of ${old}`)
  .join(', ');

function drawCard({ siteId, circuitIds, times, issueKeys }, { portfolio, summary, range, days, canEdit, deciding, actions }) {
  const site = portfolio.sites.find(({ id }) => id === siteId);
  const refs = circuitIds.map((id) => portfolio.circuits.find((circuit) => circuit.id === id)?.ref);
  if (!site || refs.includes(undefined)) return null; // Deleted since the timeline was loaded.

  const key = pairKey(circuitIds);
  const day = (time) => new Date(time).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: site.timeZone });
  const shared = withSharedPart(portfolio, circuitIds, { ...newSharedPart(circuitIds, portfolio.circuits), id: 'suggested' });
  const change = describeChange(summary, buildTimeline(shared, range).summary);
  const isBusy = deciding?.state === 'running';
  const choice = (name, label) => button(`${name}|${key}`,
    isBusy && deciding.key === key && deciding.name === name ? 'Saving…' : label,
    () => actions.decide(name, circuitIds), { 'aria-disabled': String(isBusy) });

  return make('section', { class: 'message warning suggestion', 'aria-label': `Possible hidden shared part at ${site.name}` },
    make('h3', {}, `${refs.join(' and ')} at ${site.name} may share a cable or duct`),
    make('p', {},
      `Down together ${times.length} times${times.length > SHOWN_TIMES ? ', most recently' : ''}: ${times.slice(-SHOWN_TIMES).map(day).join(', ')}.`,
      issueKeys.length > 0 && [' Tickets: ', issueKeys.slice(0, SHOWN_TIMES).map((issueKey) => [ticketLink(issueKey, actions, key), ' '])]),
    make('p', {}, change
      ? [`If they do, the next ${days} days have `, make('strong', {}, change), '.']
      : `If they do, the next ${days} days stay the same.`),
    make('p', { class: 'subtle' }, 'First rule out a power cut or your own equipment: those stop both lines too.'),
    canEdit
      ? make('p', { class: 'buttons' }, choice('confirmSuggestion', 'They share a part'), choice('dismissSuggestion', 'They do not'))
      : make('p', { class: 'subtle' }, 'A Jira admin can confirm this.'));
}

// `hints` is { list, failed }, and `deciding` { key, name, state, message } or null.
// `view` also has { portfolio, summary, range, days, canEdit, actions }.
export const drawSuggestions = ({ hints, deciding, ...view }) => [
  ...hints.list.slice(0, SHOWN_CARDS).map((suggestion) => drawCard(suggestion, { ...view, deciding })),
  hints.list.length > SHOWN_CARDS && make('p', { class: 'subtle' }, `${hints.list.length - SHOWN_CARDS} more like this. They appear when you have answered these.`),
  deciding?.message && make('p', { class: `message ${deciding.state === 'failed' ? 'error' : 'success'}` }, deciding.message),
  hints.failed && make('p', { class: 'subtle' }, 'Could not look for hidden shared parts. The timeline itself is complete.'),
].filter(Boolean);
