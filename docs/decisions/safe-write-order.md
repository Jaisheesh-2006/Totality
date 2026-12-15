# A half-finished write may warn too much, never too little

**Decision:** Writes are ordered so that stopping halfway never hides a risk.

**Why:** Forge SQL has no transactions and no foreign keys, so any write can stop between two statements.

**Means:**
- Save the links to shared parts before the circuit. Remove old links last.
- Delete a site after everything that belongs to it, so a retry always works.
- A link that leads to a deleted circuit or part is harmless: it is never read.

**Date:** 15 Dec 2026
