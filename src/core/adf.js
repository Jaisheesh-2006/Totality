// Jira sends a ticket's description as a tree of nodes (Atlassian Document
// Format), not as text. Turn that tree into plain text so quotes can be found in it.
export function adfToText(node) {
  if (!node) return '';
  if (node.type === 'text') return node.text;
  if (node.type === 'hardBreak') return '\n';
  // Only blocks (paragraphs, list items, table cells) have content: one line each.
  if (node.content) return `${node.content.map(adfToText).join('')}\n`;
  // Mentions and emoji carry their text in attrs, link cards carry a URL.
  return node.attrs?.text ?? node.attrs?.url ?? '';
}
