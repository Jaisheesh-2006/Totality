# Our own changes count, once a person picks the lines

**Decision:** A change in Jira counts like carrier maintenance as soon as a person has saved which lines it takes down. Jira stops it only when a site would be certainly dark.

**Why:** A change can name a line that it does not touch, and stopping a team's work on a guess costs trust. "Possibly dark" may well be fine, so it only warns.

**Means:**
- The panel suggests the lines that the text names. Until somebody saves, the change counts nowhere and the panel says "Not checked yet".
- Only the lines are saved. The times and the status are read from Jira each time, so they are never out of date.
- When Jira cannot be read, a screen shows an error, because a missing change would hide a risk. The rule in the workflow allows the change, because a broken app must not stop a team.
- Changes live in the project of the notices, like incidents. They move in Jira, not on our timeline.
- They are no evidence for hidden shared parts.

**Date:** 21 Dec 2026
