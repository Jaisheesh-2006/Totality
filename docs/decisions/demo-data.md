# Demo data is loaded by one job and removed by ticket

**Decision:** One background job creates the demo tickets one after another, as the app. Removing starts from the list of those tickets.

**Why:** Forge does not promise the order of a queue, and a reschedule that is read before its first notice loses its history. A background job has no logged-in person. A notice that Rovo read later has no `demo` mark, but its ticket is on the list.

**Means:**
- Only a Jira admin can load or remove. The resolver checks, because the app does the work.
- Loading always removes older demo data first, so it can be repeated after a failure.
- `demo` marks sites, parts, circuits and freezes. In `notices` it is not used.
- Every load gets new ids, and the demo freeze covers only Pune, so nothing touches what people typed in. Its names and references are not in our CSV examples, so both fit side by side.
- A demo ticket that Jira will not let the app delete is shown by name. Never hide it.

**Date:** 16 Dec 2026
