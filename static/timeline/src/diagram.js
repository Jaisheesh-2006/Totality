// The site diagram in the "why" panel: site → circuits → shared parts → carriers, at one
// moment. It only draws. Which lines are down comes from the same engine as the timeline.
import { explainRisk } from '../../../src/core/explain-risk.js';
import { matchKey } from '../../../src/core/network.js';
import { circuitLevelsAt } from '../../../src/core/redundancy.js';
import { periodLabel } from '../../../src/core/time.js';
import { LEVEL_WORDS, sitePeriods } from '../../../src/core/timeline.js';
import { make, svg } from './dom.js';
import { levelLabel } from './draw.js';

// Best first, so that the worst line is drawn last, on top of the others.
const CIRCUIT_WORDS = { up: ['✓', 'Up'], possible: ['▲', 'Might be down'], down: ['✕', 'Down'] };
const LEVEL_ORDER = Object.keys(CIRCUIT_WORDS);

// Sizes in pixels.
const BOX = { width: 190, height: 44 };
const COLUMN = 246; // from the left side of one column to the next
const ROW = 60;
const HEADING = 24;
const WIDTH = 3 * COLUMN + BOX.width + 2; // 2: room for the outer borders

// `words` is an icon and a word, or nothing for a part or a carrier: a notice rarely says
// which part it touches, so a level there would be a guess.
// The box is HTML inside the drawing, because only HTML can cut off a long name with "…".
const drawBox = ({ column, y, name, level, words }) =>
  svg('foreignObject', { x: column * COLUMN + 1, y: y - BOX.height / 2, width: BOX.width, height: BOX.height },
    make('div', { class: `box ${level ?? ''}`, title: name },
      make('strong', {}, name), words && make('span', {}, words.join(' '))));

function drawPicture({ site, siteLevel, circuits, levels, parts }) {
  const partsOf = (circuit) => circuit.dependsOn ?? [];
  // A circuit without a shared part gets an empty place in the third column. Its line goes
  // through there, so it never runs behind the box of a part that it does not use.
  const middle = [...new Set(circuits.flatMap((circuit) => (partsOf(circuit).length > 0 ? partsOf(circuit) : [circuit.id])))];
  const carriers = [...new Map(circuits.map(({ carrier }) => [matchKey(carrier), carrier]))];
  const usedParts = middle.filter((id) => !circuits.some((circuit) => circuit.id === id));

  const rows = Math.max(circuits.length, middle.length, carriers.length);
  const spread = (index, count) => HEADING + (rows * ROW * (index + 0.5)) / count;
  const middleY = (id) => spread(middle.indexOf(id), middle.length);
  const carrierY = (circuit) => spread(carriers.findIndex(([key]) => key === matchKey(circuit.carrier)), carriers.length);

  const left = (column) => column * COLUMN + 1;
  const right = (column) => left(column) + BOX.width;
  const lines = circuits.flatMap((circuit, index) => {
    const y = spread(index, circuits.length);
    const isDirect = partsOf(circuit).length === 0;
    return [
      [[right(0), spread(0, 1)], [left(1), y]],
      ...(isDirect ? [circuit.id] : partsOf(circuit)).flatMap((id) => {
        const toMiddle = [[right(1), y], [left(2), middleY(id)]];
        const toCarrier = [[right(2), middleY(id)], [left(3), carrierY(circuit)]];
        return isDirect ? [[...toMiddle, ...toCarrier]] : [toMiddle, toCarrier];
      }),
    ].map((points) => ({ points, level: levels.get(circuit.id).level }));
  }).sort((a, b) => LEVEL_ORDER.indexOf(a.level) - LEVEL_ORDER.indexOf(b.level));

  const height = HEADING + rows * ROW;
  const headings = ['Site', 'Circuits', usedParts.length > 0 ? 'Shared parts' : 'No shared part saved', 'Carriers'];
  return svg('svg', { width: WIDTH, height, viewBox: `0 0 ${WIDTH} ${height}`, 'aria-hidden': 'true' },
    headings.map((text, column) =>
      svg('text', { x: left(column) + BOX.width / 2, y: 14, 'text-anchor': 'middle', class: 'heading' }, text)),
    lines.map(({ points, level }) => svg('polyline', { points: points.join(' '), class: `line ${level}` })),
    drawBox({ column: 0, y: spread(0, 1), name: site.name, level: siteLevel, words: LEVEL_WORDS[siteLevel] }),
    circuits.map((circuit, index) => {
      const { level } = levels.get(circuit.id);
      return drawBox({ column: 1, y: spread(index, circuits.length), name: circuit.ref, level, words: CIRCUIT_WORDS[level] });
    }),
    usedParts.map((id) => drawBox({ column: 2, y: middleY(id), name: parts.get(id) })),
    carriers.map(([, name], index) => drawBox({ column: 3, y: spread(index, carriers.length), name })));
}

// The picture and its words for one period of sitePeriods(), as things are at `time`.
function drawPeriod({ period, time }, { row, portfolio }) {
  const { site, lanes, risks, reviews } = row;
  const circuits = lanes.map(({ circuit }) => circuit);
  // All circuits go in: work at another site can reach this one through a shared part.
  const levels = new Map(circuitLevelsAt(portfolio.circuits, portfolio.windows, time)
    .map((entry) => [entry.circuitId, entry]));
  const parts = new Map(portfolio.parts.map(({ id, name }) => [id, name]));
  const risk = risks.find(({ start, end }) => start <= time && time < end);
  const siteLevel = risk?.severity ?? (reviews.length > 0 ? 'unknown' : 'ok');
  // One line down out of three is no risk, but it still needs a reason.
  const reasons = explainRisk(
    risk ?? { severity: null, siteId: site.id, causes: circuits.flatMap(({ id }) => levels.get(id).causes) }, portfolio);
  const when = periodLabel(period, site.timeZone);

  return {
    summary: `${when}. ${LEVEL_WORDS[siteLevel][1]}`, // what a screen reader says when the slider moves
    picture: drawPicture({ site, siteLevel, circuits, levels, parts }),
    words: [
      make('ul', { class: 'unseen' }, circuits.map(({ id, ref, carrier, dependsOn = [] }) => make('li', {},
        `${ref}, ${carrier}${dependsOn.length > 0 ? `, uses ${dependsOn.map((part) => parts.get(part)).join(' and ')}` : ''}: ${
          CIRCUIT_WORDS[levels.get(id).level][1]}`))),
      make('p', {}, levelLabel(siteLevel), make('strong', {}, when)),
      make('p', {}, reasons.length > 0 ? reasons.join(' ') : 'Every line is up.'),
      reviews.length > 0 && make('p', { class: 'message warning' },
        'A notice for this site still needs review and is not counted here.'),
    ].filter(Boolean),
  };
}

// `moment` is where the slider was left, or null to start at `worst`.
export function drawDiagram({ row, portfolio, range, moment, worst, actions }) {
  // The row only knows the maintenance inside the drawing. Work that ended before it is not a
  // step, so a period that began earlier is judged from the edge on, not from its own start.
  const periods = sitePeriods(row)
    .filter(({ start, end }) => start < range.to && end > range.from)
    .map((period) => ({ period, time: Math.max(period.start, range.from) }));
  const indexOf = (time) => periods.findIndex(({ period }) => period.start <= time && time < period.end);
  const index = moment === null || indexOf(moment) < 0 ? indexOf(Math.max(worst, range.from)) : indexOf(moment);

  const first = drawPeriod(periods[index], { row, portfolio });
  const picture = make('div', { class: 'picture' }, first.picture);
  const words = make('div', { class: 'moment' }, first.words);
  // Only these two change when the slider moves. Drawing the page again would replace the
  // slider itself, and the mouse would lose it.
  const move = ({ target }) => {
    const step = periods[Number(target.value)];
    const { summary, ...next } = drawPeriod(step, { row, portfolio });
    actions.setMoment(step.time);
    target.setAttribute('aria-valuetext', summary);
    picture.replaceChildren(next.picture);
    words.replaceChildren(...next.words);
  };
  // The words come last: their height changes, and that would push the slider away.
  return make('div', { class: 'diagram' }, picture,
    make('label', { class: 'time' }, 'Move through time',
      make('input', {
        type: 'range', min: 0, max: periods.length - 1, step: 1, value: index,
        'data-key': 'moment', 'aria-valuetext': first.summary, oninput: move,
      })),
    words);
}
