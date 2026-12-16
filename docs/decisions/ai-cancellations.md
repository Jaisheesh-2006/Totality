# A person confirms a cancellation read by AI

**Decision:** When the AI reads `CANCELLED` or `COMPLETED`, nothing changes until a person presses **Confirm** in the ticket panel.

**Why:** A quote proves the words are in the email, not what they mean ("will be cancelled if it rains"). A wrong cancellation hides a real outage.

**Means:**
- **It is not cancelled** throws the reading away. Correcting it is the third choice.
- The warning stays until then, and the site does not turn *Unknown*. The agent can never confirm.
- Standard notices cancel automatically.

**Date:** 15 Dec 2026
