const MAX_LENGTH = 200; // Jira refuses titles over 255 characters.

// The title of the ticket for a pasted notice. `notice` is what the standard format
// gave, or undefined for free text: then the email's subject, or else its first line.
export function noticeTitle(text, notice) {
  const name = [notice?.provider, notice?.maintenanceId].filter(Boolean).join(' ');
  const subject = text.match(/^\s*subject:\s*(\S.*)$/im)?.[1];
  const title = notice
    ? `Maintenance notice${name && `: ${name}`}`
    : subject ?? text.trim().split('\n')[0];
  return title.replace(/\s+/g, ' ').slice(0, MAX_LENGTH).trim();
}
