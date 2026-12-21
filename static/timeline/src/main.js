// The timeline: loads the saved network once, then works everything out in the browser,
// with the same code as the backend. Moving a bar never saves anything.
import { invoke, router, view as jira } from '@forge/bridge';
import { maintenanceName } from '../../../src/core/outcome-text.js';
import { suggestTimes } from '../../../src/core/safe-window.js';
import { pairKey } from '../../../src/core/shared-parts.js';
import { periodLabel } from '../../../src/core/time.js';
import { buildTimeline } from '../../../src/core/timeline.js';
import { errorMessage } from '../../../src/frontend/main-ui-kit/network-words.js';
import { drawDetails, ticketLink } from './details.js';
import { button, make } from './dom.js';
import { drawLegend, drawTimeline, headline, toPixels } from './draw.js';
import { drawSuggestions } from './suggestions.js';

const MINUTE = 60 * 1000;
const STEP = 30 * MINUTE; // a bar moves in half hours
const DAY = 48 * STEP;

const [top, scroller, bottom, status] = ['top', 'scroller', 'bottom', 'status'].map((id) => document.getElementById(id));

let saved = null; // the portfolio as it is in the database
let order = []; // site ids, fixed after loading, so rows do not jump while you drag
let now = Date.now();
let days = 14;
let moved = new Map(); // window id → start in the preview
let selected = null; // { kind: 'bar', siteId, circuitId, windowId } or { kind: 'band', siteId, start }
let moment = null; // where the slider of the diagram stands, or null for the worst moment
let search = null; // safe times: { windowId, running } or { windowId, slots, unsureSiteIds }
let sending = null; // saving a draft: { windowId, start, state, message }
let canEdit = false; // may this person change the network?
let hints = { list: [], failed: false }; // lines that may share a part nobody saved
let deciding = null; // the answer to such a hint: { key, name, state, message }
let drag = null;
// A redraw replaces the bars and the slider, so it waits while somebody holds one.
const isHolding = () => drag !== null || scroller.querySelector('input:active') !== null;

const getRange = () => ({
  now,
  from: new Date(now).setHours(0, 0, 0, 0), // midnight today, where the viewer is
  to: now + days * DAY,
});

const plannedWindow = (windowId) => saved.windows.find(({ id }) => id === windowId);
const startOf = (windowId) => moved.get(windowId) ?? plannedWindow(windowId).start;

// The saved network with the moved bars in their new place.
const preview = () => ({
  ...saved,
  windows: saved.windows.map((window) => (moved.has(window.id)
    ? { ...window, start: moved.get(window.id), end: moved.get(window.id) + window.end - window.start }
    : window)),
});

const findByKey = (key) => document.querySelector(`[data-key="${CSS.escape(key)}"]`);
const say = (text) => { status.textContent = text; }; // read out by screen readers
const currentHeadline = () => headline(buildTimeline(preview(), getRange()).summary, days);

function sayMove(windowId) {
  const window = preview().windows.find(({ id }) => id === windowId);
  const { timeZone } = saved.sites.find(({ id }) => id === selected.siteId);
  say(`${maintenanceName(window)} is at ${periodLabel(window, timeZone)}. ${currentHeadline()}`);
}

function moveTo(windowId, start) {
  if (start === plannedWindow(windowId).start) moved.delete(windowId);
  else moved.set(windowId, start);
  draw();
}

// Moves a number of steps away from `origin`, but never into the past or off the screen.
function moveBy(windowId, origin, steps) {
  const { start, end } = plannedWindow(windowId);
  const first = Math.ceil((now - origin) / STEP);
  const last = Math.floor((getRange().to - (end - start) - origin) / STEP);
  const target = origin + Math.max(first, Math.min(last, steps)) * STEP;
  if (first <= last && target !== startOf(windowId)) moveTo(windowId, target);
}

// Scrolls sideways when the start of the bar is out of sight.
function showBar(windowId) {
  const x = toPixels(startOf(windowId) - getRange().from);
  const visible = scroller.clientWidth - scroller.querySelector('.label').offsetWidth;
  if (x < scroller.scrollLeft || x > scroller.scrollLeft + visible - 60) scroller.scrollLeft = x - visible / 3;
}

const actions = {
  select(next) {
    if (selected?.windowId !== next.windowId) search = null;
    selected = next;
    moment = null;
    draw();
  },
  setMoment(time) {
    moment = time;
  },
  close() {
    const { kind, siteId, circuitId, windowId, start } = selected;
    selected = null;
    draw(kind === 'bar' ? `bar|${circuitId}|${windowId}` : `band|${siteId}|${start}`);
  },
  reset() {
    moved = new Map();
    draw();
    scroller.scrollLeft = 0; // Choosing a safe time scrolled away from the first days.
    say(`Every bar is back at its planned time. ${currentHeadline()}`);
  },
  show(number) {
    days = number;
    draw();
  },
  findTimes(windowId) {
    search = { windowId, running: true };
    draw();
    // The search blocks the page for a moment, so let the browser show "Searching…" first.
    setTimeout(() => {
      if (search?.windowId !== windowId) return;
      search = { windowId, ...suggestTimes(saved, windowId, now) };
      draw();
      say(search.slots.length === 0 ? 'No safe time in the next 28 days.' : `Safe times found: ${search.slots.length}.`);
    }, 30);
  },
  choose(windowId, start) {
    const { start: from, end } = plannedWindow(windowId);
    if (start + end - from > getRange().to) days = 28;
    moveTo(windowId, start);
    showBar(windowId);
    sayMove(windowId);
  },
  async copy(text) {
    let answer = 'Copied';
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      answer = 'Could not copy. Select the text instead.';
    }
    findByKey('copy')?.replaceChildren(answer);
    say(answer);
  },
  async saveDraft(windowId, start) {
    if (sending?.windowId === windowId && sending.start === start && sending.state !== 'failed') return;
    sending = { windowId, start, state: 'running' };
    draw();
    let answer;
    try {
      answer = await invoke('saveDraft', { windowId, start });
    } catch (error) {
      answer = { ok: false, message: `Could not save: ${errorMessage(error)}` };
    }
    sending = { windowId, start, state: answer.ok ? 'saved' : 'failed', message: answer.message };
    draw();
    say(answer.message);
  },
  // `name` is the resolver: confirmSuggestion or dismissSuggestion.
  async decide(name, circuitIds) {
    if (deciding?.state === 'running') return;
    const key = pairKey(circuitIds);
    deciding = { key, name, state: 'running' };
    draw();
    try {
      const answer = await invoke(name, { circuitIds });
      if (answer.ok) hints = { ...hints, list: hints.list.filter((hint) => pairKey(hint.circuitIds) !== key) };
      deciding = { key, name, state: answer.ok ? 'saved' : 'failed', message: answer.message };
      if (answer.ok && name === 'confirmSuggestion') await reload();
    } catch (error) {
      deciding = { key, name, state: 'failed', message: `Could not finish: ${errorMessage(error)}. Reload the page to see what is saved.` };
    }
    draw();
    say(`${deciding.message} ${currentHeadline()}`);
  },
  // The frame may not open pop-ups itself, so Jira does it.
  openTicket: (issueKey) => router.open(`/browse/${issueKey}`),
};

function drawTop({ summary, reviews, rows }, portfolio) {
  const isEmpty = rows.every(({ lanes }) => lanes.every(({ bars }) => bars.length === 0));
  return [
    make('div', { class: 'title' },
      make('h2', { id: 'headline', tabindex: '-1' }, headline(summary, days)),
      make('div', { class: 'buttons', role: 'group', 'aria-label': 'Days to show' }, [14, 28].map((number) =>
        button(`days|${number}`, `${number} days`, () => actions.show(number), { 'aria-pressed': String(days === number) })))),
    reviews.length > 0 && make('p', { class: 'message warning' },
      reviews.length === 1 ? '1 notice needs review and is not counted yet: ' : `${reviews.length} notices need review and are not counted yet: `,
      reviews.map((window, index) => [
        index > 0 && ', ', [window.provider, window.maintenanceId].filter(Boolean).map((word) => `${word} `), window.issueKey && ticketLink(window.issueKey, actions, window.id)])),
    moved.size > 0 && make('p', { class: 'message info' },
      'Preview only, nothing is saved. ', button('reset', 'Reset', actions.reset)),
    isEmpty && make('p', { class: 'message info' },
      `No maintenance in the next ${days} days. It appears here as soon as Totality has read a notice.`),
    ...drawSuggestions({ hints, deciding, portfolio, summary, range: getRange(), days, canEdit, actions }),
  ].filter(Boolean);
}

// Draws everything again from the variables above, then puts the focus back.
function draw(focusKey = document.activeElement?.dataset?.key) {
  const range = getRange();
  const portfolio = preview();
  const timeline = buildTimeline(portfolio, range);
  timeline.rows.sort((a, b) => order.indexOf(a.site.id) - order.indexOf(b.site.id));

  const row = timeline.rows.find(({ site }) => site.id === selected?.siteId);
  const details = row && drawDetails({ row, selected, portfolio, saved, moved, search, sending, moment, range, now, actions });
  if (!details) selected = null;

  top.replaceChildren(...drawTop(timeline, portfolio));
  scroller.replaceChildren(drawTimeline({ timeline, range, selected, moved, details, actions }));
  bottom.replaceChildren(drawLegend());
  if (focusKey) (findByKey(focusKey) ?? document.getElementById('headline')).focus({ preventScroll: true });
}

// --- Moving a bar. The scroller listens, because every redraw replaces the bars.

const barOf = ({ dataset }) => ({ kind: 'bar', siteId: dataset.site, circuitId: dataset.circuit, windowId: dataset.window });

scroller.addEventListener('pointerdown', (event) => {
  const bar = event.target.closest('[data-window]');
  if (!bar || event.button !== 0) return;
  const choice = barOf(bar);
  drag = { choice, x: event.clientX + scroller.scrollLeft, origin: startOf(choice.windowId), active: false };
});
scroller.addEventListener('pointermove', (event) => {
  if (!drag) return;
  if (event.buttons === 0) { // released outside this frame
    drag = null;
    return;
  }
  const distance = event.clientX + scroller.scrollLeft - drag.x;
  if (!drag.active) {
    if (Math.abs(distance) < 4) return; // still a click
    drag.active = true;
    scroller.setPointerCapture(event.pointerId);
    actions.select(drag.choice);
  }
  moveBy(drag.choice.windowId, drag.origin, Math.round(distance / toPixels(STEP)));
});
scroller.addEventListener('pointerup', () => {
  if (drag?.active) sayMove(drag.choice.windowId);
  drag = null;
});
scroller.addEventListener('pointercancel', () => {
  if (drag?.active) moveTo(drag.choice.windowId, drag.origin);
  drag = null;
});

document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && selected && !drag) {
    actions.close();
    return;
  }
  const bar = event.target.closest('[data-window]');
  const direction = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
  if (!bar || !direction) return;
  event.preventDefault(); // do not scroll the page
  const choice = barOf(bar);
  actions.select(choice);
  moveBy(choice.windowId, startOf(choice.windowId), direction * (event.shiftKey ? DAY / STEP : 1));
  showBar(choice.windowId);
  sayMove(choice.windowId);
});

// --- Loading

function showMessage(heading, text, retry) {
  top.replaceChildren(make('h2', {}, heading), make('p', {}, text));
  if (retry) top.append(button('retry', 'Try again', load));
}

// The network changed. Keeps the moved bars, unless their maintenance is gone.
async function reload() {
  ({ portfolio: saved } = await invoke('getNetwork'));
  moved = new Map([...moved].filter(([windowId]) => plannedWindow(windowId)));
}

// Looks back a whole year, so the timeline does not wait for it.
async function loadHints() {
  try {
    hints = { list: await invoke('getSuggestions'), failed: false };
  } catch {
    hints = { list: [], failed: true };
  }
  if (!isHolding()) draw();
}

async function load() {
  showMessage('Loading the timeline…', '');
  try {
    const { ready, portfolio, ...answer } = await invoke('getNetwork');
    canEdit = answer.canEdit;
    if (!ready) {
      showMessage('Setting up', 'Totality is preparing its database. Try again in a minute.', true);
      return;
    }
    if (portfolio.circuits.length === 0) {
      showMessage('Add your network first', `Totality needs your sites and circuits to find risks. ${
        canEdit
          ? 'Add them in the "Your network" tab, or load the demo data in the "Notices" tab'
          : 'Ask a Jira admin to add them in the "Your network" tab'}.`);
      return;
    }
    saved = portfolio;
    now = Date.now();
    order = buildTimeline(saved, getRange()).rows.map(({ site }) => site.id);
    draw();
    loadHints();
    // Keeps "now" and "in progress" right on a screen that stays open.
    setInterval(() => {
      if (isHolding()) return;
      now = Date.now();
      draw();
    }, MINUTE);
  } catch (error) {
    showMessage('Could not load the timeline', errorMessage(error), true);
  }
}

jira.theme.enable().catch(() => {}); // follow Jira's light or dark mode
load();
