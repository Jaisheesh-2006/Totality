# Judges install from a link, on Jira first

**Decision:** Production is shared with an installation link from the developer console. It installs on Jira, and Confluence is an extra the admin can tick. This app never gets a licence and is never submitted to the Marketplace.

**Why:** A licence or a Marketplace listing turns the link off, and the rules ask for a link. The manifest makes only Jira required, so a site without Confluence can install the app too.

**Means:**
- Never press **Generate new link**: it turns the old link off for good. The link is in the judges' guide.
- The form needs a privacy policy that anyone can open: docs/privacy.md, published as an unlisted gist. Change both together.
- Confluence is connected afterwards, by the site's admin. Without it, a runbook becomes an internal comment.
- Turn on the outside AI tools (MCP) before connecting Confluence. The other way round, they can stay blocked.
- Keep only one copy of the app per site. Two copies both comment on every new ticket.
- Before uninstalling a copy, remove its demo data and its workflow rule. Afterwards nothing can clean them up.

**Date:** 21 Dec 2026
