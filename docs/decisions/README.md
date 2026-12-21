# Decisions

Why things are the way they are. One small file each. The rules for adding one are in [AGENTS.md](../../AGENTS.md).

| Read this before touching | Decision |
|---|---|
| AI, reading emails | [Rovo reads emails, not Forge LLM](rovo-not-forge-llm.md) |
| Risk levels, shared parts | [A shared last mile is "possibly dark"](shared-last-mile.md) |
| Saving notices, ticket panel, agent | [A person confirms every change read by AI](ai-cancellations.md) |
| Agent, carrier replies, draft email | [A carrier's offer is tested, never saved](carrier-replies.md) |
| Correcting a notice, ticket panel | [A person can correct any notice](person-corrects-notices.md) |
| Matching, reschedules | [Notices are matched by reference, not by carrier name](match-by-reference.md) |
| Ticket trigger, paste box, comments | [One project holds all notices](one-notice-project.md) |
| Suggested shared parts | [Hidden shared parts are worked out live, and a person decides](hidden-shared-parts.md) |
| Site diagram | [It explains a risk, inside the "why" panel](site-diagram.md) |
| Changes, workflow rule | [Our own changes count, once a person picks the lines](own-changes.md) |
| Incidents, issue links | [An incident is linked only to maintenance that was live](incident-links.md) |
| Runbook, Confluence | [A runbook is written once, and the panel says when it is out of date](runbook.md) |
| Release, installation link, other copies | [Judges install from a link, on Jira first](release.md) |
| "Your network" screen, CSV import, permissions | [Phase 2 is built in full](phase-2-scope.md) |
| `src/db/schema.js` | [Each phase creates its own tables](tables-per-phase.md) |
| Safe times, draft email | [Safe times warn about unreviewed notices](safe-times.md) |
| Demo data | [Demo data is loaded by one job and removed by ticket](demo-data.md) |
| Anything that saves or deletes | [A half-finished write may warn too much, never too little](safe-write-order.md) |
