// Check 6: a draggable bar inside Jira. This frame becomes the real timeline.
import { events, invoke, view } from '@forge/bridge';

const START_HOUR = 18; // the lane shows 18:00 to 06:00
const HOURS = 12;
const LENGTH = 3;

const lane = document.getElementById('lane');
const bar = document.getElementById('bar');
const status = document.getElementById('status');

let position = 2; // hours from the left edge
let drag = null;

const clock = (offset) => `${String((START_HOUR + offset) % 24).padStart(2, '0')}:00`;
const label = () => `${clock(position)}–${clock(position + LENGTH)}`;

function draw() {
  bar.style.left = `${(position / HOURS) * 100}%`;
  bar.textContent = label();
  bar.setAttribute('aria-valuenow', String(position));
  bar.setAttribute('aria-valuetext', label());
}

const moveTo = (hours) => {
  position = Math.max(0, Math.min(HOURS - LENGTH, Math.round(hours)));
  draw();
};

async function save() {
  status.textContent = 'Saving…';
  try {
    await invoke('recordDrag', { label: label() });
    status.textContent = `Moved to ${label()} and saved.`;
    await events.emit('totality.dragged');
  } catch (error) {
    status.textContent = `Dragging works, but saving failed: ${error?.message ?? error}`;
  }
}

bar.addEventListener('pointerdown', (event) => {
  drag = { x: event.clientX, from: position };
  bar.setPointerCapture(event.pointerId);
});
bar.addEventListener('pointermove', (event) => {
  if (drag) moveTo(drag.from + ((event.clientX - drag.x) / lane.clientWidth) * HOURS);
});
bar.addEventListener('pointerup', () => {
  const moved = drag && drag.from !== position;
  drag = null;
  if (moved) save();
});
bar.addEventListener('pointercancel', () => {
  if (drag) moveTo(drag.from);
  drag = null;
});
bar.addEventListener('keydown', (event) => {
  const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
  if (!step) return;
  event.preventDefault();
  const before = position;
  moveTo(position + step);
  if (position !== before) save();
});

draw();
view.theme.enable().catch(() => {}); // follow Jira's light or dark mode
