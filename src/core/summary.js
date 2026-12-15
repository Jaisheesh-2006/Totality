// Turns the risks from findRisks() into the numbers in the headline, e.g.
// "Next 14 days: 1 dark, 1 possibly dark, 5 last-path hours".
const HOUR = 60 * 60 * 1000;

// Counts only what falls between `from` and `to`, cutting periods at both edges.
export function summarise(risks, from, to) {
  const inRange = risks
    .map((risk) => ({ ...risk, start: Math.max(risk.start, from), end: Math.min(risk.end, to) }))
    .filter((risk) => risk.start < risk.end);

  // The engine splits one long period when its causes change. A part that begins
  // exactly where another ends continues the same period, so it is not counted.
  const key = (risk, time) => `${risk.severity}|${risk.siteId}|${time}`;
  const ends = new Set(inRange.map((risk) => key(risk, risk.end)));
  const count = (severity) =>
    inRange.filter((risk) => risk.severity === severity && !ends.has(key(risk, risk.start))).length;

  const lastPath = inRange.filter((risk) => risk.severity === 'last-path');
  return {
    darkWindows: count('dark'),
    possibleWindows: count('possible'),
    lastPathHours: lastPath.reduce((total, risk) => total + risk.end - risk.start, 0) / HOUR,
  };
}
