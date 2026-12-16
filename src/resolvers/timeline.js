// What the timeline frame can ask the backend to save. It loads its data with
// `getNetwork`, and a moved bar is never saved.
import { saveDraft } from '../ingest/save-draft.js';

export function defineTimeline(resolver) {
  resolver.define('saveDraft', ({ payload }) => saveDraft({ windowId: payload?.windowId, start: payload?.start }));
}
