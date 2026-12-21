// Draws the result of buildTimeline(). Nothing is decided here.
import { maintenanceName } from '../../../src/core/outcome-text.js';
import { isHarmless } from '../../../src/core/redundancy.js';
import { periodLabel } from '../../../src/core/time.js';
import { LEVEL_WORDS } from '../../../src/core/timeline.js';
import { browserZone, count } from '../../../src/frontend/main-ui-kit/network-words.js';
import { button, make } from './dom.js';

const HOUR = 60 * 60 * 1000;
export const HOUR_WIDTH = 6; // pixels. Wide enough to grab a bar of a few hours.
export const toPixels = (ms) => (ms / HOUR) * HOUR_WIDTH;

export const levelLabel = (level) => {
  const [icon, word] = LEVEL_WORDS[level];
  return make('span', { class: `level ${level}` }, make('span', { 'aria-hidden': 'true' }, `${icon} `), word);
};

export const shortHours = (hours) => Math.round(hours * 10) / 10;

export const headline = ({ darkWindows, possibleWindows, lastPathHours }, days) =>
  `Next ${days} days: ${darkWindows} dark · ${possibleWindows} possibly dark · ${
    count(shortHours(lastPathHours), 'last-path hour')}`;

// "Dark for two hours, with one line left just before it" is one story, so risks that
// touch become one band.
export function joinRisks(risks) {
  const bands = [];
  for (const risk of risks) {
    const band = bands.at(-1);
    if (band?.end === risk.start) {
      band.risks.push(risk);
      band.end = risk.end;
    } else {
      bands.push({ start: risk.start, end: risk.end, risks: [risk] });
    }
  }
  const worst = (band) => ['dark', 'possible', 'last-path'].find((level) => band.risks.some((r) => r.severity === level));
  return bands.map((band) => ({ ...band, level: worst(band) }));
}

// Puts something on the time axis, cut at both edges.
const place = ({ start, end }, { from, to }) => ({
  left: `${toPixels(Math.max(start, from) - from)}px`,
  width: `${toPixels(Math.min(end, to) - Math.max(start, from))}px`,
});

function dayLines({ now, from, to }) {
  const lines = [];
  const day = new Date(from);
  while (day.getTime() < to) {
    lines.push(make('div', { class: 'day', style: { left: `${toPixels(day - from)}px` } },
      day.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })));
    day.setDate(day.getDate() + 1); // Not "+ 24 hours": a day can have 23 or 25.
  }
  lines.push(make('div', { class: 'now', style: { left: `${toPixels(now - from)}px` } }));
  return lines;
}

const shade = (row, range) => row.freezes.map((freeze) =>
  make('div', { class: 'freeze', title: `Change freeze: ${freeze.reason}`, style: place(freeze, range) }));

function drawBand(band, row, { range, selected, actions }) {
  const [icon, word] = LEVEL_WORDS[band.level];
  const isOpen = selected?.kind === 'band' && selected.siteId === row.site.id && selected.start === band.start;
  return button(`band|${row.site.id}|${band.start}`, [
    band.risks.map((risk) => make('span', {
      class: `part ${risk.severity}`,
      style: {
        left: `${toPixels(Math.max(risk.start, range.from) - Math.max(band.start, range.from))}px`,
        width: place(risk, range).width,
      },
    })),
    make('span', { class: 'caption' }, `${icon} ${word}`),
  ], () => actions.select({ kind: 'band', siteId: row.site.id, start: band.start }), {
    class: 'band',
    style: place(band, range),
    'aria-expanded': String(isOpen),
    'aria-label': `${word}, ${row.site.name}, ${periodLabel(band, row.site.timeZone)}. Show why.`,
  });
}


function drawBar({ window, direct, status, freezeIds }, circuit, row, { range, selected, moved, actions }) {
  const isMoved = moved.has(window.id);
  // A previewed bar can always move again: it was upcoming when it was moved.
  // Our own change moves in Jira, where its approvals are.
  const canMove = !window.isChange && (status === 'upcoming' || isMoved);
  const isOpen = selected?.kind === 'bar' && selected.windowId === window.id && selected.circuitId === circuit.id;
  const notes = [
    !direct && 'might be affected',
    window.status === 'TENTATIVE' && 'unconfirmed',
    status !== 'upcoming' && status,
    freezeIds.length > 0 && 'in a change freeze',
    isMoved && 'moved',
  ].filter(Boolean);
  const classes = [
    'bar',
    !direct && 'shared',
    window.isChange && 'change',
    window.status === 'TENTATIVE' && 'unconfirmed',
    (isHarmless(window) || status === 'finished') && 'harmless',
    isMoved && 'moved',
    canMove && 'movable',
  ].filter(Boolean);
  return button(`bar|${circuit.id}|${window.id}`,
    make('span', { class: 'caption' }, [window.maintenanceId, ...notes].join(' · ')),
    () => actions.select({ kind: 'bar', siteId: row.site.id, circuitId: circuit.id, windowId: window.id }), {
      class: classes.join(' '),
      style: place(window, range),
      'data-window': canMove && window.id,
      'data-circuit': circuit.id,
      'data-site': row.site.id,
      'aria-expanded': String(isOpen),
      'aria-label': [
        maintenanceName(window), circuit.ref, periodLabel(window, row.site.timeZone), ...notes,
        canMove && 'The left and right arrow keys move it',
      ].filter(Boolean).join('. '),
    });
}

// One site: its name and risk bands, a lane per circuit, and the details when something
// in it is selected.
function drawSite(row, view) {
  const { site, level, lanes, risks, reviews } = row;
  return make('section', { class: 'site', 'aria-label': site.name },
    make('div', { class: 'row' },
      make('div', { class: 'label' },
        make('strong', { title: site.name }, site.name),
        level ? levelLabel(level) : make('span', { class: 'level' }, 'No circuits yet'),
        reviews.length > 0 && level !== 'unknown' && make('span', { class: 'level unknown' }, '? Needs review')),
      make('div', { class: 'track' }, shade(row, view.range), joinRisks(risks).map((band) => drawBand(band, row, view)))),
    lanes.map(({ circuit, bars }) => make('div', { class: 'row lane' },
      make('div', { class: 'label', title: `${circuit.carrier} ${circuit.ref}` }, circuit.ref,
        make('span', { class: 'subtle' }, ` ${circuit.carrier}`)),
      make('div', { class: 'track' }, shade(row, view.range), bars.map((bar) => drawBar(bar, circuit, row, view))))),
    view.selected?.siteId === site.id && make('div', { class: 'details' }, view.details));
}

// `view`: { timeline, range, selected, moved, details, actions }
export const drawTimeline = (view) =>
  make('div', { class: 'canvas', style: { '--track': `${toPixels(view.range.to - view.range.from)}px` } },
    make('div', { class: 'lines' }, dayLines(view.range)),
    make('div', { class: 'row axis' }, make('div', { class: 'label subtle' }, `Days in ${browserZone()}`)),
    view.timeline.rows.map((row) => drawSite(row, view)));

export const drawLegend = () => make('p', { class: 'legend' },
  [['', 'Maintenance'], ['shared', 'Might be affected'], ['unconfirmed', 'Unconfirmed'],
    ['change', 'Our own change'],
    ['harmless', 'No outage, or finished'], ['freeze', 'Change freeze']]
    .map(([name, text]) => make('span', {}, make('span', { class: `swatch ${name}` }), text)));
