# Each phase creates its own tables

**Decision:** A database table is created in the phase that first uses it.

**Why:** Columns are certain only when the feature is built. Changing a table that customers already have is harder than adding one.

**Means:**
- Add new tables to the end of the list in `src/db/schema.js`. Never edit or reorder an entry that was deployed.
- The setup job notices new entries by itself.

**Date:** 15 Dec 2026
