// Writes the runbook for the night of a carrier maintenance. It is a fixed template: every
// time, line and risk comes from the engine, and what we do not know stays a blank.
//
// The text is a list of nodes in the Atlassian Document Format. A Confluence page and a Jira
// comment both take it, and text from an email always stays plain text in there.
import { isClosed } from './lifecycle.js';
import { IMPACT_LABELS, maintenanceName } from './outcome-text.js';
import { circuitLevelsAt, findReached, findRisks, isHarmless } from './redundancy.js';
import { reportWork } from './risk-report.js';
import { periodLabel } from './time.js';
import { ticketVerdict } from './verdict.js';

const BLANK = '________';
const MAX_TITLE = 255; // Confluence refuses a longer one.

const text = (value) => ({ type: 'text', text: value });
const link = (value, href) => ({ ...text(value), marks: [{ type: 'link', attrs: { href } }] });
const paragraph = (...content) => ({ type: 'paragraph', content });
const heading = (value) => ({ type: 'heading', attrs: { level: 2 }, content: [text(value)] });
const list = (type) => (lines) => ({
  type, content: lines.map((line) => ({ type: 'listItem', content: [paragraph(text(line))] })),
});
const bullets = list('bulletList');
const steps = list('orderedList');

const writtenAt = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'UTC',
});

// The lines that surely work during the whole window. Another carrier can take down a line
// that this work never touches, so the engine looks at every moment where something starts.
// A notice that waits for a review may have wrong times, so its lines are never sure.
function findSteady(circuits, windows, { start, end }) {
  const moments = [start, ...windows.map((other) => other.start).filter((time) => time > start && time < end)];
  const unsure = new Set([
    ...moments.flatMap((time) => circuitLevelsAt(circuits, windows, time)).filter(({ level }) => level !== 'up').map(({ circuitId }) => circuitId),
    ...windows.filter(({ needsReview }) => needsReview).flatMap((other) => findReached(other, circuits)).map(({ circuit }) => circuit.id),
  ]);
  return circuits.filter(({ id }) => !unsure.has(id));
}

// Returns { title, facts, content }, or null when there is nothing to plan: the maintenance is
// unknown, closed, waits for a review, or touches no line that we know.
//   facts - everything on the page except when it was written. While it stays equal, an older
//           runbook is still right. It looks from the start of the work, not from `now`, so
//           it does not change during the night.
export function buildRunbook(portfolio, windowId, { issueKey, ticketUrl, now }) {
  const { circuits, windows, parts } = portfolio;
  const window = windows.find(({ id }) => id === windowId);
  if (!window || window.needsReview || isClosed(window.status)) return null;
  const sites = ticketVerdict(portfolio, windowId, window.start).map(({ site }) => site);
  if (sites.length === 0) return null;

  const [report] = reportWork(portfolio, [windowId], window.start); // Its sites have the same order.
  const { unknownSiteIds } = findRisks(circuits, windows);
  const reached = new Map(findReached(window, circuits)
    .filter(({ direct }) => direct || !isHarmless(window)) // Work without impact cannot spread.
    .map((entry) => [entry.circuit.id, entry]));
  const atSites = (some) => some.filter(({ siteId }) => sites.some(({ id }) => id === siteId));
  const names = (some) => some.map(({ ref }) => ref).join(', ');
  const partName = (id) => parts.find((part) => part.id === id)?.name ?? 'a shared part';

  const describeLine = (circuit) => {
    const { direct, via } = reached.get(circuit.id) ?? {};
    const what = direct === undefined ? 'Not part of this work'
      : direct ? `${IMPACT_LABELS[window.impact]}${via ? `, because it uses ${partName(via)}` : ''}`
        : `Might stop too, because it shares ${partName(via)} with a line in the notice`;
    return `${circuit.ref} (${circuit.carrier}): ${what}.`;
  };

  const siteSections = sites.flatMap((site, index) => {
    const { level, risks } = report.sites[index];
    return [
      heading(`${site.name}: ${level}`),
      bullets([
        ...risks,
        ...(level === 'OK' ? ['This work does not put the site at risk.'] : []),
        ...(unknownSiteIds.includes(site.id) ? ['Another notice for this site still needs review, so the risk can be higher.'] : []),
        ...circuits.filter(({ siteId }) => siteId === site.id).map(describeLine),
      ]),
    ];
  });

  const steady = findSteady(circuits, windows, window);
  const lineChecks = sites.map((site) => {
    const up = steady.filter(({ siteId }) => siteId === site.id);
    return up.length > 0
      ? `${site.name}: check that these lines work now, because the site depends on them: ${names(up)}.`
      : `${site.name}: no line is sure to stay up. Plan for the site to be offline, or ask for another time.`;
  });

  const body = [
    heading('The work'),
    bullets([
      maintenanceName(window),
      `Impact: ${IMPACT_LABELS[window.impact]}.`,
      ...(window.status === 'TENTATIVE' ? ['The carrier has not confirmed it yet.'] : []),
      ...[...new Set([...sites.map(({ timeZone }) => timeZone), 'UTC'])].map((timeZone) => periodLabel(window, timeZone)),
    ]),
    ...siteSections,
    heading('Before'),
    steps([
      `Ask ${window.provider} whether the work still goes ahead at this time.`,
      ...lineChecks,
      `Tell the people at ${sites.map(({ name }) => name).join(', ')} when the work starts and ends.`,
      'Fill in the blanks on this page.',
    ]),
    heading('After'),
    steps([
      `Ask ${window.provider} to confirm that the work is finished.`,
      `Check that these lines work: ${names(atSites(circuits))}.`,
      `Write the result in ${issueKey}.`,
    ]),
    heading('If it goes wrong'),
    bullets([
      `Who decides to stop the work: ${BLANK}`,
      `Latest time to stop it: ${BLANK}`,
      `How the carrier goes back to the old state: ${BLANK}`,
      `What the site does while it is offline: ${BLANK}`,
    ]),
    heading('Who to call'),
    bullets([window.provider, 'Network lead on duty', ...sites.map(({ name }) => name)].map((name) => `${name}: ${BLANK}`)),
  ];

  const written = `${writtenAt.format(now).replace(',', '')} UTC`;
  return {
    // Two pages in one space cannot have the same title. The minute keeps a newer runbook
    // apart from the old one, and stops a double click from making two.
    title: `Runbook ${issueKey}, ${written}: ${maintenanceName(window)}`.slice(0, MAX_TITLE),
    facts: JSON.stringify(body),
    content: [
      paragraph(
        text(`Totality wrote this on ${written} from `),
        link(issueKey, ticketUrl),
        text('. Check the ticket for changes before you start.'),
      ),
      ...body,
    ],
  };
}
