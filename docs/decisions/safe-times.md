# Safe times warn about unreviewed notices

**Decision:** When an affected site has a notice that still needs review, safe times are still shown, with a warning beside them.

**Why:** The engine cannot trust that notice, so a suggestion may clash with it. Hiding every suggestion would block people until somebody reviews it.

**Means:**
- Suggestions start 7 to 28 days ahead, closest to the planned time first.
- Always search with **all** circuits, never only those of the affected sites. A notice at another site can matter through a shared part.
- Only a person who may edit the ticket can save the draft email to it. The backend writes the text again and never takes it from the browser.

**Date:** 16 Dec 2026
