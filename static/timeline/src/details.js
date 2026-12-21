// The panel that opens under a site when you press a band or a bar.
import { draftReschedule } from '../../../src/core/draft-email.js';
import { explainRisk } from '../../../src/core/explain-risk.js';
import { IMPACT_LABELS, maintenanceName } from '../../../src/core/outcome-text.js';
import { periodLabel } from '../../../src/core/time.js';
import { liveStatus } from '../../../src/core/timeline.js';
import { drawDiagram } from './diagram.js';
import { button, make } from './dom.js';
import { joinRisks, levelLabel } from './draw.js';

// `place` keeps two links to the same ticket apart.
export const ticketLink = (issueKey, actions, place = 'details') =>
  button(`ticket|${place}|${issueKey}`, issueKey, () => actions.openTicket(issueKey), { class: 'link' });

const title = (text, actions) => make('div', { class: 'title' },
  make('h3', {}, text), button('close', 'Close', actions.close, { class: 'quiet' }));

function bandDetails({ row, selected, portfolio, range, moment, actions }) {
  const band = joinRisks(row.risks).find(({ start }) => start === selected.start);
  if (!band) return null;
  const windowIds = new Set(band.risks.flatMap((risk) => risk.causes.map((cause) => cause.windowId)));
  const tickets = new Set(
    portfolio.windows.filter(({ id }) => windowIds.has(id)).map(({ issueKey }) => issueKey).filter(Boolean));
  // Pune first has one line left, and then none. The diagram opens at the worst moment.
  const worst = band.risks.find((risk) => risk.severity === band.level).start;
  return [
    title(`Why ${row.site.name} is at risk`, actions),
    drawDiagram({ row, portfolio, range, moment, worst, actions }),
    make('h4', {}, 'When it is at risk'),
    make('ul', { class: 'reasons' }, band.risks.map((risk) => make('li', {},
      levelLabel(risk.severity), periodLabel(risk, row.site.timeZone),
      make('p', {}, explainRisk(risk, portfolio).join(' '))))),
    tickets.size > 0 && make('p', {}, 'Tickets: ', [...tickets].map((key) => [ticketLink(key, actions), ' '])),
  ];
}

function safeTimes({ window, row, search, portfolio, actions }) {
  const found = search?.windowId === window.id ? search : null;
  const nameOf = (id) => portfolio.sites.find((site) => site.id === id).name;
  return [
    make('p', {}, button('find', 'Find safe times', () => actions.findTimes(window.id))),
    found?.running && make('p', {}, 'Searching…'),
    found?.slots?.length === 0 && make('p', {}, 'No safe time in the next 28 days.'),
    found?.slots?.length > 0 && [
      found.unsureSiteIds.length > 0 && make('p', { class: 'message warning' },
        `${found.unsureSiteIds.map(nameOf).join(', ')}: a notice still needs review and is not counted here. Check it before you choose a time.`),
      make('p', { class: 'buttons' }, found.slots.map((slot) => button(`slot|${slot.start}`,
        periodLabel(slot, row.site.timeZone), () => actions.choose(window.id, slot.start),
        { 'aria-pressed': String(slot.start === window.start) }))),
      make('p', { class: 'subtle' }, 'From 7 to 28 days ahead, because carriers need time to plan.'),
    ],
  ];
}

// Carriers have not agreed to your other moved bars, so the draft is checked against what
// is saved. The backend does the same before it adds the comment.
function draftEmail({ window, saved, moved, sending, now, actions }) {
  if (!moved.has(window.id)) {
    return make('p', { class: 'subtle' }, 'Choose a safe time or move the bar to get a draft email.');
  }
  const draft = draftReschedule(saved, window.id, window.start, now);
  if (!draft.ok) {
    return make('p', { class: 'message warning' }, `No draft email for this time. ${draft.message}`,
      moved.size > 1 && ' Your other moved bars do not count, because their carriers have not agreed.');
  }
  const sent = sending?.windowId === window.id && sending.start === window.start ? sending : null;
  const isLocked = sent !== null && sent.state !== 'failed';
  return [
    make('h4', {}, 'Draft email'),
    make('pre', { tabindex: '0', 'aria-label': 'Draft email' }, draft.text),
    make('p', { class: 'buttons' },
      button('copy', 'Copy', () => actions.copy(draft.text)),
      window.issueKey && button('save', sent?.state === 'running' ? 'Saving…' : `Save to ${window.issueKey}`,
        () => actions.saveDraft(window.id, window.start), { 'aria-disabled': String(isLocked) })),
    sent?.message && make('p', { class: `message ${sent.state === 'failed' ? 'error' : 'success'}` }, sent.message),
    make('p', { class: 'subtle' }, 'Totality never sends this email. You do.'),
  ];
}

const facts = (pairs) => make('dl', {}, pairs.filter(([, value]) => value)
  .map(([name, value]) => [make('dt', {}, name), make('dd', {}, value)]));

function barDetails(view) {
  const { row, selected, portfolio, saved, moved, now, actions } = view;
  const window = portfolio.windows.find(({ id }) => id === selected.windowId);
  const planned = saved.windows.find(({ id }) => id === selected.windowId);
  const status = liveStatus(planned, now);
  const refs = [
    ...portfolio.circuits.filter(({ id }) => window.circuitIds.includes(id)),
    ...portfolio.parts.filter(({ id }) => window.partIds.includes(id)),
  ].map(({ ref }) => ref);
  const freezeIds = row.lanes.flatMap(({ bars }) => bars).find((bar) => bar.window.id === window.id)?.freezeIds ?? [];
  const freezes = portfolio.freezes.filter(({ id }) => freezeIds.includes(id)).map(({ reason }) => reason);
  const zone = row.site.timeZone;
  return [
    title(maintenanceName(window), actions),
    facts([
      [window.isChange ? 'Lines' : 'Named in the notice', refs.join(', ')],
      ['Impact', IMPACT_LABELS[window.impact]],
      ['Planned', periodLabel(planned, zone)],
      ['Moved to', moved.has(window.id) && `${periodLabel(window, zone)}, preview only`],
      ['Status', `${status}${window.status === 'TENTATIVE' ? ', not confirmed by the carrier' : ''}`],
      ['Inside a change freeze', freezes.join(', ')],
      ['Ticket', window.issueKey && ticketLink(window.issueKey, actions)],
    ]),
    window.isChange && make('p', { class: 'subtle' }, 'This is your own change. To move it, change its planned time in Jira.'),
    !window.isChange && (status === 'upcoming'
      ? [safeTimes({ ...view, window }), draftEmail({ ...view, window })]
      : make('p', { class: 'subtle' }, 'This maintenance has already started, so it cannot move.')),
  ];
}

// `view`: { row, selected, portfolio (with moved bars), saved, moved, search, sending, moment, range, now, actions }
// Returns null when the selected band is gone, for example after a bar moved.
export const drawDetails = (view) => (view.selected.kind === 'band' ? bandDetails(view) : barDetails(view));
