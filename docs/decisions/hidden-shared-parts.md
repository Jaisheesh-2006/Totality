# Hidden shared parts are worked out live, and a person decides

**Decision:** When the timeline opens, code looks for two lines of different carriers at one site that were down together at least 3 times in a year. A Jira admin confirms or rejects each one. Nothing changes before that.

**Why:** Being down together is a hint, not proof: a power cut does it too. A daily job, as first planned, would show a new hint a day late, and an old one after it stopped being true.

**Means:**
- "Together" means that the two outages overlap. An incident on one line while the other carrier was working counts too, and is the clearest sign.
- Two incidents within an hour count as together: when a cable is cut, people often open one ticket per line. An incident near maintenance gets no such allowance ([why](incident-links.md)).
- Times less than a day apart are one event. Five tickets about one bad night are not five proofs.
- It must also be at least half of the outages of the line that fails less often.
- A confirmed part has the source `inferred`. If it is deleted, the hint comes back.
- Only a rejected pair is saved. There is no undo: a person can still add the shared part by hand.

**Date:** 21 Dec 2026
