// Time-zone helpers. Everything inside Totality is stored as UTC milliseconds;
// local times only exist at the edges (reading notices, showing screens).

// Read the wall-clock parts that `utcMs` has in `timeZone`.
// Throws RangeError when the time zone name is unknown.
export function localParts(utcMs, timeZone) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    minute: 'numeric',
    second: 'numeric',
  }).formatToParts(new Date(utcMs));
  const get = (type) => Number(parts.find((part) => part.type === type).value);
  return {
    year: get('year'),
    month: get('month'),
    day: get('day'),
    hour: get('hour'),
    minute: get('minute'),
    second: get('second'),
  };
}

const asUtc = (p) => Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);

// Convert a wall-clock time in a zone to every UTC instant it could mean.
// Usually one. When clocks go forward the time may not exist (none), and when
// they go back it happens twice (two). Callers must not guess in those cases.
export function localToUtcCandidates(parts, timeZone) {
  const wall = asUtc(parts);
  // Date.UTC silently turns 31 Feb into 3 Mar. An impossible date has no instant.
  const real = new Date(wall);
  if (real.getUTCMonth() !== parts.month - 1 || real.getUTCDate() !== parts.day || real.getUTCHours() !== parts.hour) return [];
  const day = 24 * 60 * 60 * 1000;
  const candidates = new Set();
  for (const probe of [wall - day, wall, wall + day]) {
    const offset = asUtc(localParts(probe, timeZone)) - probe;
    const utc = wall - offset;
    if (asUtc(localParts(utc, timeZone)) === wall) candidates.add(utc);
  }
  return [...candidates].sort((a, b) => a - b);
}
