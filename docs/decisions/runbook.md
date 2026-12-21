# A runbook is written once, and the panel says when it is out of date

**Decision:** One click approves the plan and creates one Confluence page per maintenance, as the person who clicked. Totality never changes that page afterwards.

**Why:** People fill in contacts and notes on the page, and an update would destroy them. But a page with old times is dangerous at night, so the panel must say when the facts have changed.

**Means:**
- The facts of the page are saved with its address and compared each time the panel loads. If they differ, the panel warns and offers a new page, which replaces the link on the ticket.
- The page belongs to the maintenance, not to the ticket, because a reschedule arrives in a new ticket.
- What we do not know stays a blank. Never invent a contact.
- Without Confluence, without a chosen space or without permission, the same text can be saved as an internal comment.
- We cannot see that somebody deleted the page: that needs one more permission. "Remove demo data" leaves the pages for the same reason, and says so.

**Date:** 21 Dec 2026
