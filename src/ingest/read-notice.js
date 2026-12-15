import { parseMaintnote } from '../core/maintnote.js';

// Reads notices in the standard format, without AI. Returns a list, because one file
// can hold several. An empty list means: this is not a standard notice.
// Emails often repeat the attached file in their text, so the text is only a fallback.
export async function readNotice({ text, icsFiles }) {
  const fromFiles = icsFiles.flatMap(parseMaintnote);
  return fromFiles.length > 0 ? fromFiles : parseMaintnote(text);
}
