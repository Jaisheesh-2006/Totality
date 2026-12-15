// Finds the circuits and shared parts that a notice talks about.
//
// Only the reference is compared, not the carrier: a standard notice calls its
// carrier "northwind.example" while a person types "Northwind Fiber"
// (docs/decisions/match-by-reference.md).
import { matchKey } from './network.js';

// Returns { circuitIds, partIds, problems }. A reference that several items have is
// a problem, but all of them are returned: a doubt may warn too much, never too little.
export function matchRefs(refs, circuits, parts) {
  const circuitIds = new Set();
  const partIds = new Set();
  const problems = [];
  for (const ref of refs) {
    const key = matchKey(ref);
    const isMatch = (item) => key !== '' && matchKey(item.ref) === key;
    const foundCircuits = circuits.filter(isMatch);
    const foundParts = parts.filter(isMatch);
    const found = foundCircuits.length + foundParts.length;
    if (found === 0) problems.push(`${ref} is not in your network`);
    if (found > 1) problems.push(`${ref} belongs to more than one circuit or shared part`);
    for (const { id } of foundCircuits) circuitIds.add(id);
    for (const { id } of foundParts) partIds.add(id);
  }
  return { circuitIds: [...circuitIds], partIds: [...partIds], problems };
}

// shortcut: references shorter than this are skipped, because "12" is in almost every
// text. If customers really use such short ones, look for the carrier's name as well.
const SHORTEST = 5;

// Does this text contain the reference of a saved circuit or part, as a whole word?
export function namesKnownRef(text, circuits, parts) {
  const words = text.toLowerCase();
  return [...circuits, ...parts].some(({ ref }) => {
    const wanted = ref?.trim().toLowerCase() ?? '';
    if (wanted.length < SHORTEST) return false;
    const escaped = wanted.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(`(?<![\\p{L}\\p{N}])${escaped}(?![\\p{L}\\p{N}])`, 'u').test(words);
  });
}
