# A carrier's offer is tested, never saved

**Decision:** The agent finds the times a carrier offers in its reply. Code tests them and picks the best one. Nothing about the maintenance changes.

**Why:** An offer is not a plan. Saving it would hide the outage that is still planned. And an AI that picks a time can pick one that takes a site offline.

**Means:**
- An offer needs words that are really in the newest public comment, a time zone that names a place or UTC, and a weekday and date that match. Anything else becomes a question to the carrier.
- Internal comments are never read as a reply: our own drafts contain times too.
- A carrier may offer less than 7 days ahead. That is a note, not a refusal.
- `save-draft` takes a time in the form that `check-times` returned and tests it again. The draft never names our sites or other carriers.

**Date:** 16 Dec 2026
