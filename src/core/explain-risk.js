// Says in plain words why a site is at risk, from the causes the engine found.
// The timeline, the ticket panel and the agent use the same sentences.
import { maintenanceName } from './outcome-text.js';

// `risk` is one item of findRisks().risks. Returns a list of sentences.
export function explainRisk(risk, { circuits, windows, parts }) {
  const circuitOf = (id) => circuits.find((circuit) => circuit.id === id);
  const windowOf = (id) => windows.find((window) => window.id === id);
  const partName = (id) => parts.find((part) => part.id === id)?.name ?? 'a shared part';

  const sentence = ({ circuitId, windowId, certain, sharedPartId }) => {
    const { ref } = circuitOf(circuitId);
    const window = windowOf(windowId);
    const work = maintenanceName(window);
    const named = window.circuitIds.includes(circuitId);
    if (named) return certain ? `${work} stops ${ref}.` : `${work} may make ${ref} unreliable.`;
    if (window.partIds.includes(sharedPartId)) {
      return `${work} affects ${partName(sharedPartId)}, which ${ref} uses, so ${ref} ${certain ? 'stops' : 'may be unreliable'}.`;
    }
    // Only another circuit is named. The carrier did not say which part it touches.
    const other = window.circuitIds.map(circuitOf).find((circuit) => circuit?.dependsOn.includes(sharedPartId));
    return `${ref} shares ${partName(sharedPartId)} with ${other.ref}, so ${work} might stop it too.`;
  };

  // What is certain comes first. sort() keeps the order of equal items.
  const causes = [...risk.causes].sort((a, b) => Number(b.certain) - Number(a.certain));
  const sentences = causes.map(sentence);

  if (risk.severity === 'last-path') {
    const hit = new Set(risk.causes.map((cause) => cause.circuitId));
    const left = circuits.find((circuit) => circuit.siteId === risk.siteId && !hit.has(circuit.id));
    sentences.push(`Only ${left.ref} is left.`);
  }
  for (const id of new Set(causes.map((cause) => cause.windowId))) {
    const window = windowOf(id);
    if (window.status === 'TENTATIVE') sentences.push(`The carrier has not confirmed ${maintenanceName(window)} yet.`);
  }
  return sentences;
}
