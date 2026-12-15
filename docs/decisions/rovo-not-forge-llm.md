# Rovo reads emails, not Forge LLM

**Decision:** Free-text notices are read by our Rovo agent. We do not use Forge LLM (`@forge/llm`).

**Why:** Forge LLM bills us for every use, and an unpaid bill would block the app during judging. Rovo is paid from the site's own allowance.

**Means:**
- A person presses a button to read a free-text email.
- Standard `.ics` notices stay automatic and use no AI.

**Date:** 15 Dec 2026
