# Working together on Totality

Updated Mon 21 Dec 2026. Deadline: Tue 22 Dec, 12:00 PM PT (01:30 AM IST on Wed 23 Dec).
Update the status table whenever you finish something.

## Where things stand

| Part | Where | State |
|---|---|---|
| Read the standard notice format (MAINTNOTE) | `src/core/maintnote.js` | Done, tested |
| New / rescheduled / cancelled / duplicate | `src/core/lifecycle.js` | Done, tested. A cancellation without times keeps the saved ones; one for only some circuits goes to a person |
| Find dark, possibly dark, last-path and unknown sites, and freeze clashes | `src/core/redundancy.js` | Done, tested. Also compared with an hour-by-hour check on 600 random networks |
| Headline numbers | `src/core/summary.js` | Done, tested |
| Find safe times | `src/core/safe-window.js` | Done, tested. Always pass it all circuits ([why](decisions/safe-times.md)) |
| What the timeline shows, why a site is at risk, draft email | `src/core/timeline.js`, `explain-risk.js`, `draft-email.js` | Done, tested. The ticket panel and the agent should reuse them |
| Check the AI's reading against the email | `src/core/ai-notice.js` | Done, tested. A short time zone name such as IST goes to a person, and so does every change to a saved notice |
| Matching references, wording of results | `src/core/match-refs.js`, `src/core/outcome-text.js` | Done, tested |
| Emailed or pasted notice → saved, with a comment | `src/ingest/`, `src/db/notices.js` | Done, tested. Pasting and real emails tried on a real site on 16 Dec. |
| Rovo agent reads a free-text ticket and saves it | `src/rovo/notice-actions.js`, `manifest.yml` | Done. Read the 8 sample emails on a real site on 16 Dec: 6 right at first, the 2 misses fixed (PLAN.md, Phase 3) |
| "Notices" tab, and **Confirm** in the ticket panel | `src/frontend/main-ui-kit/`, `src/resolvers/` | Done, tried on a real site on 16 Dec. A non-admin cannot change the project, and a person who may not edit the ticket does not see the panel. Not seen live: the backend refusing either |
| Demo data: load and remove with one click | `src/demo/`, `src/resolvers/demo.js`, `src/frontend/main-ui-kit/demo-data.jsx` | Done, tried on a real site on 16 Dec (PLAN.md, Phase 6). Three sites, as PLAN.md says. Dark mode and an empty install are right too. Not seen live: a non-admin, and a failed load |
| 1 of the 13 platform checks, shown on the Totality page | `src/checks/` | All 13 passed on a real site on 15 Dec (PLAN.md, Phase 0). Twelve were removed when later phases replaced them |
| Timeline: dragging, reasons, safe times, draft email | `static/timeline/src/`, `src/resolvers/timeline.js` | Done, tried on a real site on 16 Dec, also in dark mode. A person who may not edit the ticket cannot save the draft (PLAN.md, Phase 4) |
| Rules for sites, circuits, shared parts, freezes and CSV import | `src/core/network.js`, `src/core/network-csv.js` | Done, tested |
| Database, saving and loading the network | `src/db/` | Done, tested on SQLite and on a real site on 15 Dec |
| "Your network" tab: forms, CSV import, admin check | `src/frontend/main-ui-kit/network-tab.jsx`, `src/resolvers/network.js` | Done, tried on a real site on 15 Dec. A non-admin sees no buttons. Still to check: the backend refusing a non-admin's save |
| Verdict per site, and the rules for a correction | `src/core/verdict.js`, `src/core/review.js` | Done, tested |
| Ticket panel: verdict, what we read, corrections, history, safe times, review label | `src/frontend/main-ui-kit/jira-issue-panel.jsx`, `notice-panel.jsx`, `src/resolvers/jira-issue-panel.js` | Done, tried on a real site on 16 Dec (PLAN.md, Phase 5). Dark mode seen on 16 Dec. Not seen live: a site without Rovo, and the backend refusing a person who may not edit |
| Agent: risk questions, carrier replies, draft | `src/core/offers.js`, `src/core/risk-report.js`, `src/rovo/`, `skills/carrier-reply/` | Done, tried on a real site on 17 Dec: 14 of 15 cases right at first, then 15 ([agent-test.md](agent-test.md)). The outside MCP tool, and an AI-read move waiting for Confirm, were seen live too |
| Incidents: likely cause, link, comment, hourly recheck, demo incident | `src/core/incidents.js`, `src/db/incidents.js`, `src/ingest/link-causes.js`, `process-incident.js`, `src/frontend/main-ui-kit/incident-panel.jsx` | Done, tried on a real site on 21 Dec, also in dark mode (PLAN.md, Phase 8). Not seen live: a person who may not edit the ticket |
| Hidden shared parts: evidence, effect, confirm or reject | `src/core/shared-parts.js`, `src/db/shared-parts.js`, `src/resolvers/shared-parts.js`, `static/timeline/src/suggestions.js` | Done, tried on a real site on 21 Dec, also in dark mode and with the keyboard (PLAN.md, Phase 9). Not seen live: a person who is no Jira admin |
| Site diagram with a time slider, in the "why" panel | `circuitLevelsAt()` in `src/core/redundancy.js`, `sitePeriods()` in `src/core/timeline.js`, `static/timeline/src/diagram.js` | Done, tried on a real site on 21 Dec, also in dark mode and with the keyboard (PLAN.md, Phase 10) |
| Our own changes: lines, verdict, outlined bars, and the rule that stops an unsafe one | `src/core/changes.js`, `src/db/changes.js`, `src/ingest/change-ticket.js`, `src/frontend/main-ui-kit/change-panel.jsx` | Done, tried on a real site on 21 Dec (PLAN.md, Phase 11). [How an admin adds the rule](change-gate.md). Not seen live: times edited in the same step, a person who may not edit the ticket, and the agent's answer |
| Runbook: a Confluence page, or an internal comment, with the plan for the night | `src/core/runbook.js`, `src/ingest/confluence.js`, `write-runbook.js`, `src/frontend/main-ui-kit/runbook.jsx`, `runbook-space.jsx` | Done, tried on a real site on 21 Dec, also in dark mode, with the keyboard and without Confluence (PLAN.md, Phase 12). Not seen live: a person without permission, and a cancelled maintenance that has a runbook |

The app in Jira shows the timeline, your network, the notices and the checks. Delete `src/checks/` before the production deploy (PLAN.md, Phase 13).
All permissions are in the manifest (15 Dec): deploying it needs `forge deploy --approve MAJOR_VERSION_RULE`, then
`forge install --upgrade` on your site.

## Decide together first

[PLAN.md](../PLAN.md) is the design. The code was started before both plans were compared, so these points differ.

| Question | PLAN.md | Code today | Suggestion |
|---|---|---|---|
| "Last path" level (one circuit left) | Yes, amber | Added 15 Dec | Done |
| `DEGRADED` circuits | Not down | Might be down | Keep "might be": a degraded line is not a safe only path |
| Order of safe times | Closest first, 7 to 28 days ahead | The same | Done |
| Where the timeline lives | Project page | Page under Apps | Keep Apps: it works with any project |
| Scope | 16 features | | 8 days left: finish the five below, then take the next from PLAN.md |

**PLAN.md also needs a correction:** it says no rival is in telecom. A Devpost search on 12 Dec found
*Outage RCA Investigator* (telecom: finds the change that caused an outage) and *RackTwin* (data centre
maintenance clashes). Neither compares carrier notices. Our pitch is preventing the outage, so incident
linking should not be the headline.

What is already decided, and why, is in [decisions](decisions/README.md).

## Suggested scope

1. Timeline with dragging
2. Paste a notice
3. Ticket panel: warning, source words, safe times
4. Rovo agent that tests the times a carrier offers
5. Load demo data

Plus the full "Your network" screen ([why](decisions/phase-2-scope.md)), so judges can use their own data. Incidents and hidden shared-cable
suggestions, the site diagram and our own changes came next, on 21 Dec, and then Confluence runbooks.

**Marketplace:** an app submitted there cannot be shared by installation link, so it needs the separate judge copy
PLAN.md describes. Skip it unless everything else is finished.

## Who builds what

| | Person A (app owner) | Person B |
|---|---|---|
| Owns | `src/db/`, `src/ingest/` (except `read-notice.js`), `static/timeline/`, `manifest.yml`, `src/core/` | `src/ingest/read-notice.js`, `test/notices/`, `src/demo/`, ticket panel, `src/rovo/` |
| Mon 14 | Run platform checks; database tables | Set up; start the 30 sample notices |
| Tue 15 | Trigger and paste box → saved notice | `readNotice()`; accuracy test |
| Wed 16 | Timeline on real data | Load / remove demo data, remaining demo sites |
| Thu 17 | Dragging and safe times; "add a circuit" form | Ticket panel |
| Fri 18 | Connect everything | Rovo agent |
| Sat 19 | Bugs, loading and error states, dark mode | Ten-question agent test; judges' guide |
| Sun 20 | Production deploy | A stranger tests it on a clean site; search rivals again |
| Mon 21 | Record the video | Devpost page |
| Tue 22 | Submit by 10:30 PM IST | Check every link while logged out |

Person B also asks a network engineer for **one real quote** about carrier notices. Impact is our weakest score.

## The shapes we share

These let both of us work at once. Agree together before changing them.

**`readNotice({ text, icsFiles })`** in `src/ingest/read-notice.js`, by B.
`text` is the email, `icsFiles` is a list of file contents. Runs `parseMaintnote` only, no AI. Resolves to a list of
notices, or an empty list when it is not a standard notice. Free text comes in through the Rovo `read-notice` action
and `checkReading()`, in the same shape:

```
{ provider, maintenanceId, circuitRefs: [], start, end, impact, status, sequence, source, quotes: {}, problems: [] }
```

- `source` is `'maintnote'`, `'ai'`, or `'person'` when somebody typed it in. After a correction, `corrected` lists the
  names of the changed facts.
- Times are UTC milliseconds, or `null` when unclear.
- `sequence` is `null` for AI readings. `status` is `'CONFIRMED'` unless the email says otherwise.
  `checkReading()` returns both. In a cancelled or completed AI reading, `circuitRefs` can be empty, and `start`,
  `end` and `impact` can be `null`: run `keepKnownFacts()` before `classifyUpdate()`, and save its result.
- `quotes` holds the exact words, or the exact lines of the file, for `start`, `end`, `timeZone`, `impact` and `status`, when found.
- Anything in `problems` means a person must review it. Never guess.

**`loadPortfolio()`** in `src/db/portfolio.js`, by A. Resolves to everything the screens need:

```
{ sites, parts, circuits, windows, freezes }
```

It works today. `demoPortfolio(Date.now())` in `src/demo/portfolio.js`
returns the same shape with made-up maintenance, so screens can be built against it.

Every screen and the agent pass that to `findRisks`, `summarise` and `findSafeWindows`, so the numbers always match.

## Rules

1. **Decisions go in `src/core` with a test.** AI only reads emails and writes wording. It never calculates.
2. **Push straight to `main`.** No branches or pull requests. Pull first, and never force-push.
   Run `npm test` before every push. `main` must always deploy.
3. `manifest.yml` and `package.json` are the files we will collide on. Pull first, keep the change small, push soon.
4. **No passwords or API tokens** in the repo, in chat or in a prompt.
5. Fictional carriers only. No real company names or logos.

## GitHub and Forge are separate

- **GitHub** holds the code. It is the only place we share it.
- **Forge** runs the app. Deploying sends your copy to Atlassian, but you cannot download the code from there.

Both of us use the same app, through the `id` in `manifest.yml`. **Do not run `forge create` or `forge register`.**
Each person deploys to their own development environment and installs on a site where they are an admin.
That way nobody overwrites the other's version.

Adding someone: developer console → My apps → the app → **Contributors** → **Add contributors** → role **Developer**.
A Developer can deploy to development and staging. Only A deploys to production.

Daily routine:

```
git checkout main
git pull
npm install
npm test
npm run deploy
git push
```
