# Totality: build plan

**See totality coming before your site goes dark.**

A Forge app for Jira Service Management (JSM). It warns a network team before carrier maintenance takes a site fully offline, and suggests a safer time.

- **Hackathon:** Codegeist 2026, category *Apps for Specialized Industries* (network operations). Main bonus target: *Best Agents*. Also entering MCP.
- **Deadline:** Tue 22 Dec 2026, 12:00 PM PT (01:30 AM IST, Wed 23 Dec). We submit by 10:30 PM IST on 22 Dec.
- **This file** is the order of work. Do the phases top to bottom and tick tasks as they land. All 16 original features are in it.

## The phases

| Phase | Result |
|---|---|
| [0. Prove the platform](#phase-0-prove-the-platform) | We know every Atlassian feature we rely on works on a real site |
| [1. Finish the engine](#phase-1-finish-the-engine) | Every risk level is right and tested |
| [2. Save the network](#phase-2-save-the-network) | Sites and circuits typed in or imported are stored |
| [3. Take in notices](#phase-3-take-in-notices) | An emailed or pasted notice is read and saved |
| [4. Timeline](#phase-4-timeline) | The main screen works on real data, with dragging and safe times |
| [5. Ticket panel](#phase-5-ticket-panel) | The warning shows on the ticket, and people can fix a bad reading |
| [6. Demo data](#phase-6-demo-data) | One click loads the story, one click removes it |
| [7. The agent that answers the carrier](#phase-7-the-agent-that-answers-the-carrier) | The agent tests every time a carrier offers, and drafts the answer |
| [8. Incidents](#phase-8-incidents) | A new incident points to the maintenance that likely caused it |
| [9. Hidden shared parts](#phase-9-hidden-shared-parts) | The app finds shared cables nobody told it about |
| [10. Site diagram](#phase-10-site-diagram) | A picture that shows why a site goes dark |
| [11. JSM changes](#phase-11-jsm-changes) | Jira blocks an internal change that would take a site dark |
| [12. Confluence runbook](#phase-12-confluence-runbook) | One click writes the plan for the night |
| [13. Harden and release](#phase-13-harden-and-release) | Production build tested by a stranger on a clean site |
| [14. Submit](#phase-14-submit) | Video, page and link sent |

After phase 6 the app can be submitted at any point. Each later phase adds one complete feature and its own demo data.

---

## What we are building

### The problem

A site buys internet from two carriers so that one can fail. It still goes offline when:

1. both carriers schedule maintenance at the same time, and nobody compared the two emails; or
2. both lines secretly share one physical part, such as a duct (*false diversity*).

**User:** the network operations lead at a company with many sites that already works in JSM.
**Question we answer:** "Will any site go dark because of carrier maintenance, and when is it safe instead?"

### Words

| Word | Meaning |
|---|---|
| Site | A place that must stay online |
| Circuit | One internet line into a site, from one carrier |
| Part | Something physical that circuits depend on: last mile, building entry, carrier hub |
| Notice | A carrier's message: "circuit X will be down from A to B" |
| Window | The time range in a notice |

### What makes it different

- It knows which circuits **share a part**, so one carrier's notice can warn about another carrier's line.
- It **finds shared parts nobody told it about**, from past events, and asks a person to confirm.
- It **computes safe times** to move the work to, and tests the times a carrier offers instead.
- It lives **in the ticket**, where the notice already arrives.

Do not claim "first" or "only". Nautobot already ships a job that finds overlapping maintenance at a location, and open-source tools already read carrier notices. On Devpost (searched 15 Dec), the closest entries are:

| Entry | What it does | How we differ |
|---|---|---|
| Change Guard | Clashes, freezes and blocking for internal JSM changes | We cover carrier maintenance and shared parts |
| Upstream | Matches vendors' status-page incidents to Jira requests | We warn before the outage |
| Outage RCA Investigator | Finds the change that caused a telecom outage | We prevent it |
| RackTwin | Deployment gate for data-centre cooling and power | Different problem, very polished |

---

## Rules that never change

### Risk levels

For each site, at each moment, take the first row that matches:

| Level | When | Shown as |
|---|---|---|
| **Dark** | Every circuit is down | Red |
| **Possibly dark** | No circuit is surely up, but at least one only *might* be down | Striped red |
| **Unknown** | A notice for this site still needs review | Grey |
| **Last path** | Exactly one circuit is surely up, and the site has two or more | Amber |
| **OK** | Anything else | Green |

A level always has an icon and a word as well as a colour.

| A circuit is | When |
|---|---|
| **Down** | An `OUTAGE` notice names the circuit, or names a part it uses |
| **Might be down** | A `DEGRADED` notice does the same, or an `OUTAGE`/`DEGRADED` notice names *another* circuit that shares a part with it |
| **Up** | Otherwise, including `NO-IMPACT` and `REDUCED-REDUNDANCY` |

- `CANCELLED` and `COMPLETED` notices are ignored. `TENTATIVE` ones count, and are labelled "unconfirmed".
- Windows that only touch do not overlap.
- A window that overlaps a change freeze is flagged, whatever the level.

### Reading notices

- Try the standard format first. That is automatic and uses no AI.
- Free text is read by our Rovo agent, when a person presses **Read this notice**. Rovo is paid from the site's own allowance. We do not use Forge LLM: it has no free amount, and an unpaid bill would block the app during judging.
- **AI copies facts and quotes the words it used. Code decides.** AI never works out a risk or picks a time.
- Anything unclear goes into `problems`, and a person reviews it.
- A change that the AI reads to a saved maintenance waits for a person's **Confirm**. An offer is not a plan.
- A notice with problems never changes a colour and never overwrites a saved notice. It marks its sites *Unknown*.

### Working rules

- Decisions live in `src/core`, each with a test.
- All screens and the agent call the same engine, so the numbers always match.
- No code may check for demo data or demo IDs. Judges will test with their own.
- Commit and push straight to `main`, in small commits. Pull first, and never force-push.
- **Before every push:** `npm test` passes, and `npm run build` then `forge lint` is clean. **Before starting the next phase:** the "Done when" works on the development site.
- Run `forge` commands in PowerShell, never Git Bash.
- Made-up carriers only.

### Shared shapes

Times are UTC milliseconds. Change these only after agreeing.

```
notice     { provider, maintenanceId, circuitRefs: [], start, end, impact, status, sequence,
             source: 'maintnote' | 'ai' | 'person', quotes: {}, problems: [], receivedAt, corrected? }
portfolio  { sites, parts, circuits, windows, freezes }
site       { id, name, timeZone, allowedFrom, allowedTo }
part       { id, name, ref, kind }
circuit    { id, siteId, carrier, ref, dependsOn: [partId] }
window     { id, provider, maintenanceId, circuitIds: [], partIds: [], start, end, impact, status,
             issueKey, needsReview }
freeze     { id, siteId | null, start, end, reason }        null = every site
```

`demoPortfolio(Date.now())` already returns the portfolio shape, so screens can be built against it before the database exists.

---

## Technical depth

What is genuinely hard here, and how we prove it:

| Hard part | Why it is not trivial | Proof |
|---|---|---|
| **Two levels of certainty** | A carrier rarely says which part it touches. The engine separates "down" from "might be down" and follows shared parts across carriers and sites | On 15 Dec we compared it with a separate hour-by-hour check on 2,000 random networks: 243,408 site-hours, 0 differences |
| **Safe times** | Every suggestion is tested against all sites, freezes and each site's local night hours | 600 suggestions re-checked the same way, 0 unsafe |
| **AI that cannot invent** | Every fact needs a quote that is really in the email. An unclear time zone or a clock change goes to a person | Unit tests now. 6 of 8 free-text samples on the first try, both misses then fixed (phase 3) |
| **Notices out of order** | Carriers resend, reschedule and cancel under one reference, and emails arrive late or twice | Lifecycle tests |
| **Hidden shared parts** | Finds missing network data from past events | Phase 9 |
| **Speed** | Dragging recalculates in the browser | 500 sites and 500 windows in 31 ms. Safe times for 50 sites in 0.5 s |

Be honest about it: the core sum is interval arithmetic, not new science. The depth is in certainty, trust and one engine behind every screen. Never describe it as AI prediction.

## How we use Atlassian

Each part does the job it was made for.

| Atlassian part | What we use it for | Phase |
|---|---|---|
| JSM email channel and requests | Carrier email becomes a ticket with no new inbox | 3 |
| Jira trigger `avi:jira:created:issue` | Reads the notice or incident when it arrives | 3, 8 |
| Async queue and consumer | Reading, migrations and demo loading, away from the screen | 2, 3, 6 |
| Forge SQL | Network, notices and history | 2 |
| Forge KVS | Settings | 3 |
| `jira:globalPage` with a Custom UI frame | Timeline and site diagram | 4, 10 |
| `jira:issuePanel` | Verdict on notices, changes and incidents | 5, 8, 11 |
| Ticket labels and JSM queues | "Needs review" work shows up in the team's own queue | 5 |
| JSM internal comments | Draft emails stay private to the team | 4 |
| Issue links | Incident to its likely cause | 8 |
| JSM change management | Planned start and end of internal work | 11 |
| `jira:workflowValidator` (preview) | Stops an unsafe change | 11 |
| `scheduledTrigger` | Hourly jobs (we use 2 of the 5 allowed) | 2, 8 |
| `rovo:agent`, `action`, `rovo:skill` (preview) | Reads free-text notices, tests the times a carrier offers, and answers questions about risk | 3, 7 |
| `rovo:mcp` (preview) | The same answers in outside AI tools | 7 |
| Confluence (optional) | Runbook page | 12 |

**Strong:** remove JSM and the app makes no sense, which is the test of a real integration. Nothing leaves Atlassian.
**Weak:** we do not use Teamwork Graph. Several rivals do, and it has its own bonus prize, but it does not help answer our question. The validator, skill and MCP modules are previews, so each has a fallback.

---

## Where the code stands (16 Dec)

| Done and tested (620 tests) | Works as a check, not yet a feature | Not started |
|---|---|---|
| Standard notice reader `src/core/maintnote.js` | | |
| Reschedule / cancel / duplicate `src/core/lifecycle.js` | | |
| Every risk level and freeze clashes `src/core/redundancy.js` | | |
| Safe times `src/core/safe-window.js` | | |
| Checking AI answers `src/core/ai-notice.js` | | |
| Headline numbers `src/core/summary.js` | | |
| Network rules, CSV import and database `src/core/network*.js`, `src/db/` | | |
| Taking in notices `src/ingest/`, `src/rovo/`, Notices tab, Confirm | | |
| Timeline `static/timeline/`, `src/core/timeline.js` | | |
| Ticket panel `src/frontend/main-ui-kit/notice-panel.jsx`, `src/core/verdict.js`, `review.js` | | |
| Incidents `src/core/incidents.js`, `src/ingest/link-causes.js` | | |
| Hidden shared parts `src/core/shared-parts.js`, `static/timeline/src/suggestions.js` | | |
| Site diagram `static/timeline/src/diagram.js` | | |
| Our own changes `src/core/changes.js`, `src/ingest/change-ticket.js` | | |
| Runbook `src/core/runbook.js`, `src/ingest/confluence.js`, `write-runbook.js` | | |
| Agent: offers, risk answers, drafts `src/core/offers.js`, `risk-report.js`, `src/rovo/` | | |

---

## Phase 0: Prove the platform

**Goal:** find out before building if something we rely on does not work.

- [x] Give each developer their own environment, so deploys do not overwrite each other: `forge environments create`, then `forge settings set default-environment <name>`.
- [x] Add every permission and module we need **now**, in one go. Each new permission creates a major version that a site admin must approve again.
  - `write:jira-work`: create tickets from the paste box and demo loader, and add comments.
  - `write:servicedesk-request`: internal comments on a request.
  - `write:page:confluence` and `read:space:confluence`: the runbook.
  - Keep `read:jira-work` and `storage:app`.
  - `app.compatibility`: Jira required, Confluence optional.
  - `app.rovo` (tag, description, keywords): needed for `rovo:skill`, and for `rovo:mcp` from 5 Jan 2027, which is the day judging starts.
- [x] `npm run deploy`, then install: `forge install`, or `forge install --upgrade` where an older version is installed. `one-atlas-wznm` is on version 3; `one-atlas-pbts` is still on version 2.
- [x] Run the six checks on the Totality page: database, Rovo reading an email, emailed ticket, attached file, Rovo, dragging.
- [x] Use a site whose JSM plan includes change management (Premium or Enterprise), with Confluence and Rovo on.
- [x] Run checks 7 to 13 on the Totality page. "Run ticket checks" in the ticket panel does four of them at once. Each check says how to run it.
- [x] Write the result of each check in the table below.

| Check | If it fails | Result |
|---|---|---|
| Database | Stop and fix. Everything needs it | **Pass**, 15 Dec (759 ms) |
| Rovo reads an email and passes us the facts | A person types the fields of every free-text notice | **Pass**, 15 Dec, on one sample email |
| The panel button opens our agent on the open ticket | The user opens Rovo and picks Totality | **Pass**, 15 Dec |
| Email creates a ticket the app sees | The paste box is the main way in | **Pass**, 15 Dec. The demo site's own `ito@` address never received mail; a new one from **Create Atlassian email** worked |
| `.ics` attachment is readable | Paste the file's text | **Pass**, 15 Dec. The file was there immediately |
| Rovo passes the open ticket | The user types the ticket key | **Pass**, 15 Dec |
| Dragging inside Jira | Keep the arrow keys and the safe-times list | **Pass** |
| Panel in the agent view | Use `jira:issueContext` instead | **Pass**, 15 Dec. It opens from the Totality button under the ticket title |
| App can create a ticket | Save the pasted notice without a ticket | **Pass**, 15 Dec |
| Internal comment stays hidden from the customer | Copy button only | **Pass**, 15 Dec. Posted as the app, and not shown in the customer portal |
| Planned start and end can be read from a change | Type the dates in the panel | **Pass**, 15 Dec |
| Validator can be added to the JSM change workflow (new workflow editor) | Show the warning in the panel, without blocking | **Pass**, 15 Dec. Jira showed our message and the change stayed in Review |
| Incident can be linked to a notice ticket | Show the link in the panel only | **Pass**, 15 Dec. Linked two service requests as the app |
| Confluence page can be created, and a missing Confluence is noticed | Post the runbook as an internal comment | **Pass**, 15 Dec. Without Confluence, Atlassian answers 403 "The app is not installed on this instance", so we can tell |
| `rovo:mcp` deploys and an outside tool can connect | Keep the agent only | **Pass**, 15 Dec, from Claude Code. An admin must first turn it on: admin.atlassian.com → Connected apps → totality → Enable tools |

**Done when:** every row has a result, and any failure has its fallback written into the phase it affects.

---

## Phase 1: Finish the engine

**Goal:** the rules above are fully true in code. Only `src/core` and `test/`, plus the `status` input in `manifest.yml`.

- [x] **Last path.** In `redundancy.js`, add `findRisks()`, which also returns `last-path` periods. Keep `findBlackouts()` as `findRisks()` without them, so `findSafeWindows` does not change.
- [x] **Unknown.** `findRisks()` ignores windows with `needsReview` and returns the sites they touch. Today, a window without times makes the dark warning silently disappear.
- [x] **Unconfirmed.** Mark a risk when any of its causes is `TENTATIVE`.
- [x] **Freezes.** Add `findFreezeClashes(circuits, windows, freezes)`. A freeze without `siteId` covers every site.
- [x] **Headline.** Add `summarise(risks, from, to)` → dark windows, possibly dark windows, last-path hours. Cut periods at the edges of the range.
- [x] **Crash.** `maintenanceKey()` throws when a notice has no carrier or ID. Return `null`, and send that notice to review.
- [x] **Cancellations by AI.** Add `status`, as "fact | exact words" like the others, to the inputs of the `read-notice` action (it has 7, and 10 is the limit) and to `checkReading()`. A cancelled or completed email needs only the carrier and reference, not times.
- [x] **Keep the old times** when a cancellation has none: change the status only. One that names only some of the saved circuits goes to a person.
- [x] **Random test.** Add the comparison from "Technical depth" to `test/`: a simple hour-by-hour check, written separately, must agree with the engine on random networks for every level.
- [x] **Quotes.** `checkReading()` returns the checked quotes, because the ticket panel shows them.

**Done when:** each line above has a test, and the demo portfolio gives exactly **1 dark window, 1 possibly dark window, 5 last-path hours** over 14 days. Put those numbers in `test/demo.test.js`.

---

## Phase 2: Save the network

**Goal:** a person can describe their own sites and circuits.

- [x] **Tables** in `src/db/schema.js`, with Forge SQL's `migrationRunner` and `CREATE TABLE IF NOT EXISTS`. Each phase adds only the tables it uses ([why](docs/decisions/tables-per-phase.md)):

| Table | Phase | Columns |
|---|---|---|
| `sites` | 2 | id, name, name_key, time_zone, allowed_from, allowed_to, demo |
| `parts` | 2 | id, name, name_key, ref, kind, demo |
| `circuits` | 2 | id, site_id, carrier, ref, match_key, demo |
| `circuit_parts` | 2 | circuit_id, part_id, source (`manual` or `inferred`) |
| `freezes` | 2 | id, site_id, start_utc, end_utc, reason, demo |
| `notices` | 3 | id, maintenance_key, reference_key, issue_key, needs_review, end_utc, the whole notice as JSON, demo |
| `notice_history` | 3 | notice_id, issue_key, change_type, old start/end/status, at |
| `incident_circuits` | 8 | issue_key, circuit_id, started_utc, demo |
| `suggestions` | 9 | circuit_a, circuit_b, joint_events, state (`open`, `confirmed`, `dismissed`), demo |
| `change_circuits` | 11 | issue_key, circuit_id, demo |

The `_key` columns hold the text without capitals and spaces, and are unique. Forge SQL has no foreign keys and no transactions, so code deletes what belongs to a site, in a [safe order](docs/decisions/safe-write-order.md).

- [x] **Run migrations** through a queue, started by `avi:forge:installed:app`, `avi:forge:upgraded:app`, an hourly `scheduledTrigger`, and opening the page. The upgrade event only fires for major versions, so the last two cover the rest.
- [x] Until the tables exist, screens say "Setting up, try again in a minute".
- [x] **`loadPortfolio()`** in `src/db/portfolio.js` returns the portfolio shape. Risks are computed when needed and never stored.
- [x] **"Your network" form** on the Totality page (UI Kit): add, edit and delete sites, circuits, shared parts and freezes. The backend checks input with `src/core/network.js`: real time zone, unique carrier + circuit reference.
- [x] **CSV import:** one row per circuit (site, time zone, allowed hours, carrier, reference, shared parts). Shows a preview first, and a reason for each rejected row. Good rows are still saved.
- [x] **Only Jira admins may change the network.** Every resolver that writes checks the permission, not just the screen.

`demo` only tells the remover what to delete. Nothing else may read it.

**Done when:** on a fresh install, you can add a site with two circuits that share a part, reload, and still see it. A CSV with three sites and one bad row imports the good rows and explains the bad one. A non-admin gets a clear refusal.

---

## Phase 3: Take in notices

**Goal:** email or paste → read → match → save.

- [x] **Sample notices** in `test/notices/`: start with 10 standard and 8 free-text, each with its expected answer. Include reschedules, cancellations, missing time zones, several circuits, one email that tries to give the AI instructions, and one that only might be cancelled ("will be cancelled if it rains").
- [x] **`readNotice({ text, icsFiles })`** in `src/ingest/read-notice.js`: `parseMaintnote` on files and text. Returns a list in the notice shape. An empty list means it is not a standard notice.
- [x] **`matchRefs()`** in `src/core`: reference only, ignoring case and spaces, against circuits **and parts** ([why](docs/decisions/match-by-reference.md)). Unmatched, or matched more than once, becomes a problem, never a guess.
- [x] **`saveNotice()`** in `src/ingest/save-notice.js`: find by maintenance key (`null` means a person must review it) → `keepKnownFacts` → `classifyUpdate` → save, and add a history row. Set `receivedAt` from the ticket's creation time. Without it, AI-read reschedules are dropped as out of date.
- [x] **One queue job for both ways in:** ticket key → read description and `.ics` files → `readNotice` → `saveNotice` → comment on the ticket with the result.
  - *Email:* the existing `avi:jira:created:issue` trigger. Keep the 20-second wait for attachments.
  - *Paste box* on the Totality page: creates a ticket as the user in the project the admin chose ([why](docs/decisions/one-notice-project.md)), then queues the job itself, because `ignoreSelf` hides our own tickets from the trigger.
- [x] **Free text, one click:** the agent calls `get-notice-text`, then `read-notice`. `read-notice` reads the ticket again itself, then runs `checkReading` → `matchRefs` → `saveNotice` and comments like the queue job. Check that the user can edit the ticket first. It cannot run from an automation rule: Atlassian blocks actions that save data there.
- [x] **A person confirms a cancellation read by AI.** A quote proves the words are in the email, not what they mean. When the AI reads `CANCELLED` or `COMPLETED`, do not apply it yet: the warning stays, and the ticket panel shows the quote with a **Confirm** button. Only that button applies it, never the agent. Standard notices stay automatic.
- [x] **Never miss one silently:** when a new ticket has no standard notice but names a circuit we know (exact match, in code), comment "This looks like a notice. Press Read this notice."
- [x] Ignore other tickets quietly, with no comment. Only read tickets in the project the admin has chosen (one setting on the Totality page).
- [x] Skip a ticket that was already processed, so a retry does nothing.
- [x] **Accuracy test:** `npm test` checks the standard samples. Rovo needs a real site, so read the free-text samples by hand with the button, and write down the score.

Version 1 reads new tickets only, not later comments on the same ticket.

**Checked on a real site, 16 Dec**, with the samples in `test/notices/`:

| Check | Result |
|---|---|
| Standard samples, automatic test | 10 of 10 |
| Pasted standard notice, its reschedule, its cancellation, one without a time zone | All right, each with an internal comment within seconds |
| Free-text samples read by Rovo, first try | 6 of 8, no invented circuit. "IST" was guessed as India, and one quote was not word for word, so it went to a person |
| Those two, after a stricter check and prompt ("IST" with a new reference) | Both right. The other six were not read again |
| Confirm | The cancellation changed nothing until it was pressed |
| Real email with an `.ics` file | Read after 28 seconds. It was older than the saved cancellation, so it changed nothing and said so |
| Real email about a broken printer | No comment |
| A ticket in another project that names our circuit | No comment |
| A non-admin | Sees the project, but no **Change project** button |
| A person who can view the ticket but not edit it | Does not see the Totality panel, so cannot confirm. Jira itself shows the panel button only to people who [may edit the ticket](https://developer.atlassian.com/platform/forge/manifest-reference/modules/jira-issue-panel/) |
| **Not seen live** | The backend refusing a **Confirm** or a project change. Both are checked in code, but the screen never offered the button |

Rovo shows the facts and asks "Confirm selected" before our action saves, so reading takes two clicks, not one.
A short time zone name (IST, CST, EST) is never enough: the email must name a place or UTC, or a person decides.

**Done when:** standard samples are 100% right, at least 7 of the 8 free-text samples are right with no invented circuit, and a pasted standard notice is saved with a comment on its ticket within a minute. A free-text one is saved after one click. A reschedule moves the saved window, and a cancellation clears it: at once for a standard notice, after **Confirm** for a free-text one. The "if it rains" email clears nothing by itself.

---

## Phase 4: Timeline

**Goal:** the one screen people remember. It replaces the test bar in `static/timeline`, in plain JavaScript like today.

- [x] **Show it.** Load `getNetwork`, and bundle `src/core` into the frame so every recalculation is instant.
  - Headline: `Next 14 days: 1 dark · 1 possibly dark · 5 last-path hours`, with a 14/28-day switch.
  - One row per site, worst first, with a lane per circuit. Bars are carrier windows; freezes are shaded; unconfirmed bars have a dashed outline, because stripes mean "possibly dark".
  - The risk band sits on the site row. Written times are in the site's time zone, and say so. The days at the top are the viewer's.
- [x] **Explain it.** Click a band to see why, for example: "Northwind MX-1301 stops NW-LEE-140. HN-LEE-240 shares Mill Lane duct, so it might stop too." Link to each ticket.
- [x] **What-if.** Drag a bar, or move it with the arrow keys. Colours and the headline change at once, with the banner "Preview only, nothing is saved" and a Reset button.
- [x] **Safe times.** Click a bar, then **Find safe times**. It lists up to three, closest to the original time first. Start at least 7 days ahead, look 28 days ahead, stay inside every affected site's allowed hours, and avoid freezes. Clicking one moves the bar there.
- [x] **Draft email.** A fixed template filled with the computed times, reference and circuits. No AI needed. Buttons: Copy, and "Save to ticket" as an internal comment. A person sends it.
- [x] **Live status.** Label a window "in progress" or "finished" from the clock. No background job is needed.
- [x] **Every state:** loading, empty ("Add your network"; "Load demo data" comes in phase 6), error with retry, no safe time found, needs review.
- [x] Follow Jira's light and dark mode.

Pass the safe-time search **all** circuits. With only the affected sites it misses a notice at another site that shares a part ([why](docs/decisions/safe-times.md)). Keeping one formatter per time zone cut the search on the demo data from about 570 ms to under 100 ms.

**Checked on 16 Dec** in a local browser, with the demo data and a stand-in for Jira: the headline, dragging, the keyboard alone, every safe time, the draft, every state, and Jira's real dark colours. **Checked on a real site the same day:** two pasted Pune notices turned the site dark within 30 seconds. The reasons, dragging, safe times, the ticket link, Copy and the height of the frame work, and the saved draft is an internal comment. Dark mode follows Jira at once. A person who may view the ticket but not edit it could still save a draft: Jira's `mypermissions` answers as if they were a help portal customer. The check now asks which fields the person may edit. After the fix, that person is refused and an admin can still save, both seen live.

**Done when:** dragging Bluepeak CHG-55120 off the Pune clash turns the red band amber (one line is still down at a time) and the headline drops to 0 dark. The draft email contains exactly the chosen times. Every suggested time, when chosen, shows no dark or possibly dark period caused by that window. All of it works with the keyboard alone.

---

## Phase 5: Ticket panel

**Goal:** the person holding the ticket sees the danger without leaving it. Replaces the text in `jira-issue-panel.jsx`.

- [x] **Verdict** at the top: level, site, local time, and the reason in one sentence.
- [x] **Read this notice** button (in the panel since phase 0): show it only when the ticket has no saved notice. **Type it in** is always there, also without Rovo.
- [x] **What we read:** each field beside the exact words it came from, and whether it was read by format or by AI.
- [x] **Changes so far:** received → rescheduled → cancelled, from `notice_history`, each with a link to its ticket.
- [x] **Safe times** and the draft email, using the same functions as the timeline.
- [x] **Needs review:** list the problems, let the person correct circuits, times, impact and status, then mark it reviewed. Saving goes through the same checks as a new notice. Without this, an unclear notice would leave a site *Unknown* for ever.
- [x] **Review queue:** add the label `totality-needs-review` to the ticket, also when a free-text notice has not been read yet, and remove it when done, so the team can show these in a normal JSM queue.
- [x] Take the ticket from Atlassian's context. Check that the user can edit the ticket before saving a correction.

A person can correct an accepted notice too, and **Not a notice** clears a wrong reading ([why](docs/decisions/person-corrects-notices.md)).

**Checked on a real site, 16 Dec**, with made-up notices:

| Check | Result |
|---|---|
| Two overlapping Pune notices | Both tickets say Dark, with the same time and reasons |
| Impact of an accepted notice corrected | Dark became Possibly dark on both tickets and on the timeline. Corrected back afterwards |
| Standard notice without a time zone | Label on, site Unknown. After typing the times: label off, notice used |
| Notice with an unknown circuit | Named as the problem. Saved without it: Last path |
| Free text, typed in with the keyboard alone | Saved. Last path, because two Leeds lines share a duct |
| Cancellation read by Rovo | Changed nothing until **Confirm**. The older ticket links to the newer one |
| "NW-LEE-014 is slow", **Not a notice** | Label off. Also works on a notice that was already read |
| Safe times and draft | Three times. The saved comment is internal and has the chosen time |
| Found and fixed | The time picker turned a typed 1:00 AM into 11:00 AM; a double click threw a notice away; long button rows were cut off next to Rovo |
| **Not seen live** | The panel without Rovo, and the backend refusing a person who may not edit the ticket. That check is the one tested in phase 4 |

**Done when:** every sample ticket shows the right verdict in the JSM agent view, and correcting one field updates both the panel and the timeline.

---

## Phase 6: Demo data

**Goal:** a judge sees the full story in one click.

- [x] **Load demo data:** add the `demoPortfolio` sites, circuits, parts and freeze, then create real tickets and send them through the normal phase 3 code, one after another ([why](docs/decisions/demo-data.md)). Run it in the queue, with progress on screen.
- [x] Write the notices as a mix: standard files, one reschedule, one cancellation. Add one free-text email that waits unread, for the judge to read with one click. It is about an Austin line at a time that clashes with nothing, so reading it does not change the headline. All dates are relative to today. After the reschedule and the cancellation, the windows must match `demoPortfolio`, so the headline stays the same.
- [x] **Remove demo data:** delete rows marked `demo`, the tickets we created and their notices. Ask first, and list what will go.
- [x] Loading twice must not create duplicates.
- [ ] Still to see live: a non-admin, and a failed load.

| Site | Story | Shows |
|---|---|---|
| Pune store | Two carriers overlap for 2 hours | **Dark** |
| Leeds depot | One notice, but both lines share the Mill Lane duct | **Possibly dark** |
| Austin clinic | Two of three lines overlap for 2 hours | **Last path** |

Later phases add to this data without changing the headline:

| Phase | Adds |
|---|---|
| 8 | One notice live right now on Austin's Harbor line (one of three, so the headline stays the same), and one incident at Austin |
| 9 | Three past events that hit both Northwind and Bluepeak at Austin |
| 11 | One change on Austin's Harbor line, planned for a safe night |

**Done when:** on a clean site, load gives the headline from phase 1. Remove leaves nothing behind, and a site you typed in yourself is untouched. Loading again gives the same result.

**Checked on a real site on 16 Dec**, next to a network that was already there (1 dark, 2 last-path hours). Loading took under a minute and gave 2 dark, 1 possibly dark and 7 last-path hours: exactly the demo's numbers on top. The Pune ticket shows the verdict and the move. Rovo read the free-text email correctly, and the headline stayed the same. The app may delete its own tickets: Remove took all nine, and the old network was unchanged. A second load gave the same numbers. Dark mode is right on the screen, the dialog and the timeline. The first try showed that the demo used names from our CSV examples, so it got its own.

**Checked on an empty install the same day:** the staging copy on the same site, with its own empty database. The headline was exactly 1 dark, 1 possibly dark and 5 last-path hours, and Remove brought the empty screens back. It also showed that the Notices tab offered demo data before a project was chosen, when there was no button yet. The text now says to choose a project first.

Jira assigned the demo tickets to a person on that site, so loading can notify people. Use a test project for the demo.

---

## Phase 7: The agent that answers the carrier

**Goal:** the carrier replies in messy English, and Totality answers with proof. This is our main bonus entry.

A chat that only repeats the timeline adds nothing, so the agent has one job that needs language. **The AI finds the offers and words the answer. Code checks every quote, tests every time and picks the best one.**

What the [official rules](https://codegeist2026.devpost.com/rules) say (read 16 Dec):

- *Best Agents* has no criteria of its own. It goes to the 6 eligible entries with the highest overall scores on the five normal criteria. So the agent must lift the whole product.
- It accepts `rovo:agent`, or "reusable `rovo:skill` and `rovo:action` modules that other agents can invoke". We ship both.
- Judges' sites have Rovo turned on.

Five actions, the most that Atlassian advises for one agent:

| Action | Question |
|---|---|
| `get-notice-text` | What does the ticket say, and what is the newest public reply? |
| `read-notice` | "Read this notice." The only action that saves a notice |
| `check-risk` | "Which sites go dark next week?" "Is this safe?" |
| `check-times` | "Check the carrier's reply." Tests each offered time. Without one that fits, it returns computed times |
| `save-draft` | "Save the reply." One tested time becomes a draft, as an internal comment. Rovo asks the person first |

- [x] **A person confirms every change the AI reads** to a saved maintenance, not only cancellations ([why](docs/decisions/ai-cancellations.md)). Before, "we can offer Friday" could move the saved window and hide the real outage.
- [x] **`checkOffers()`** in `src/core/offers.js`. An unclear offer becomes a question to the carrier, never a guess ([why](docs/decisions/carrier-replies.md)).
- [x] **`check-risk`** uses the timeline's own function, so its numbers match. An unknown site gets the list of real names.
- [x] The ticket comes from Atlassian's context and is read as the user. The reply is read again in code, so quotes are checked against what the carrier really wrote.
- [x] **`skills/carrier-reply/SKILL.md`** holds the steps for a reply, as a `rovo:skill`. The agent prompt keeps only the rules for every chat.
- [x] **Check the carrier's reply** button in the ticket panel, when there is a public reply.
- [x] **Demo data:** the carrier replies on the CHG-55120 ticket with three times: one dark, one in the sales freeze, one that fits.
- [x] **MCP:** `rovo:mcp` offers `check-risk`, the only action that needs no open ticket. Outside access is off by default. If the tools stay blocked, the admin turns them on while the app is connected to Jira only, and connects Confluence afterwards ([known bug](https://community.developer.atlassian.com/t/103670)).
- [x] **Try it live** on a real site, 16 and 17 Dec. One click reads the reply and tests every time. Rovo asks before `save-draft`, and the draft is an internal comment.
- [x] **The agent runs on the ticket itself:** choose Totality in the **Agents** menu. Jira shows it as an agent session, although the docs promise this only for agents on an outside server. Show it in the video, but do not depend on it.
- [x] **Score it:** 14 of 15 on the first try, 15 of 15 after one fix, and no unsafe time called safe ([agent-test.md](docs/agent-test.md)).
- [x] **The rest, seen live on 17 Dec:** an outside AI tool gives the timeline's headline through MCP. A move read by AI changes nothing until **Confirm**, and then clears the red on Pune. Our own draft, newer than the reply, is not read as an offer. Reading a notice also says what it means for each site.

Version 1 does not read the carrier's final "confirmed" from a comment. A person uses **Correct this notice**.

**Done when:** no unsafe time is ever called safe, at least 13 of the 15 cases are right, the numbers match the timeline, and an outside MCP tool gives the same answer to "Which sites go dark next week?"

---

## Phase 8: Incidents

**Goal:** when something breaks, the cause is already on the ticket.

- [x] Reuse the phase 3 trigger. For an incident, look for site names, circuit references and parts in its text, by exact match in code. The admin picks which work types of the notice project count as incidents ([why](docs/decisions/incident-links.md)).
- [x] If a notice window at that site is live when the incident starts, link the two tickets and say "Likely cause" in the panel, with the reason. Say *likely*: timing is not proof.
- [x] No match: no link and no comment. Let a person pick the site in the panel.
- [x] Save which circuits the incident hit. Phase 9 needs it.
- [x] An hourly job repeats the check, for 7 days, for incidents created before their notice was read.
- [x] The agent answers "What caused this incident?" with the same sentence, through `check-risk`.

**Done when:** an incident at Austin during the live window is linked to its notice within a minute. One outside any window is not linked. Running the job again adds no second link.

**Checked on a real site on 21 Dec.** An incident that names Austin clinic was linked in about 20 seconds, with one internal comment. One at Pune store, with nothing live, got no link and no comment. One without a site name got both after a person picked the site. A notice pasted after its incident was linked by the hourly job, and that run added nothing to the incidents that were already linked. The demo loaded with 11 tickets and the headline did not change. The first try of the agent went wrong: it asked about the whole network and then said that nothing was going on. The likely cause now comes with every answer on an incident ticket.

---

## Phase 9: Hidden shared parts

**Goal:** find the shared cable nobody told us about. This is our most original idea.

- [x] `suggestSharedParts()` in `src/core`, with tests. Look at pairs of circuits from **different carriers** at one site that have no known shared part.
  - An *event* is a past `OUTAGE` window or an incident that hit the circuit.
  - A *joint event* is when their events overlap: two outage windows, one incident that hit both, an incident on one line while the other carrier was working, or two incidents within an hour. Times less than a day apart are one event.
  - Suggest when there are at least 3 joint events, and they make up at least half of either circuit's events.
- [x] It runs when the timeline opens, not in a daily job ([why](docs/decisions/hidden-shared-parts.md)).
- [x] Show each suggestion on the timeline with its evidence, "Down together 3 times: 4 Oct, 2 Nov, 30 Nov", and with what a "yes" would change.
- [x] **Confirm** adds a part with source `inferred`. **Dismiss** never suggests that pair again. Nothing is applied without a person.

**Done when:** the demo gives exactly one suggestion, at Austin. Confirming it raises the headline from 5 to 7 last-path hours. Dismissing it survives a reload.

**Checked on a real site on 21 Dec**, next to a network that was already there. The demo loaded with 13 tickets and gave one suggestion, at Austin, with three dates and two ticket links. Confirming it raised the headline from 5 to 7 last-path hours and added the part to both lines. Deleting that part brought the suggestion back. Rejecting it, with the keyboard only, survived a reload. Removing the older demo with its incident left the network as it was before. The first card repeated the whole headline, so people had to look for the difference. It now says only what changes: "7 last-path hours instead of 5".

---

## Phase 10: Site diagram

**Goal:** see false diversity at a glance.

- [x] In the "why" panel of a risk band, drawn as SVG ([why there](docs/decisions/site-diagram.md)): site → circuits → shared parts → carriers. A shared part is drawn once, with two lines into it.
- [x] A time slider from the first to the last window, with one step per change. Down is red, might be down is striped, and each has a word as well.
- [x] Levels come from the engine, using `circuitLevelsAt(circuits, windows, time)` in `src/core`. The diagram decides nothing.
- [x] It opens at the worst moment of the band. It works with the keyboard, and has a text version for screen readers.

**Done when:** Leeds during its window shows the Mill Lane duct with one line down and the other "might be down". An hour after, everything is up.

**Checked in a local browser on 21 Dec**, with the demo data and a stand-in for Jira: Leeds as described above, Pune, Austin with a shared part, a site with one line and one with six, very long names, a moved bar, the mouse, the keyboard alone, Jira's real dark colours and a narrow screen. The levels also match the hour-by-hour check on 600 random networks. **Checked on a real site the same day:** Leeds and Pune show the right levels, the slider works with the mouse and the keyboard, Escape closes the panel, and the frame grows with it. Dark mode is right there too.

---

## Phase 11: JSM changes

**Goal:** our own team cannot cause the blackout either.

- [x] Read open change requests with a planned start and end. Find the two fields by name, because sites name them differently ("Planned start" or "Planned start date").
- [x] In the panel on a change, a person picks which lines it takes down ([why](docs/decisions/own-changes.md)). The lines named in its text are suggested. The admin chooses which work types are changes, next to the incident types.
- [x] Turn each change into a window with impact `OUTAGE` in `loadPortfolio()`. Read dates live and never copy them. Draw changes as outlined bars on the timeline.
- [x] **Gate:** a `jira:workflowValidator` function. Block when the change would take a site **dark**, and say when, and together with which maintenance. *Possibly dark* only warns in the panel.
- [x] Use dates from `modifiedFields` when the person edits them in the same step.
- [x] If our code fails, allow the change and log it. A broken app must not stop a team's work.
- [x] An admin adds the rule to the change workflow: [the steps](docs/change-gate.md).
- [x] A live change can be the likely cause of an incident, and the agent answers for a change ticket.
- [x] **Demo data:** one change on the third Austin line, at a harmless time five hours after the overlap.

**Done when:** moving the demo change into the Austin overlap and scheduling it is blocked with that message. Moving it back is allowed. On a site without change management, nothing breaks.

**Checked on a real site on 21 Dec.** The demo loaded with 14 tickets and the headline did not change. Moved to 01:00 to 02:00 in Austin, the panel of the change turned to **Dark**, and Jira answered: "This change takes Austin clinic dark: Sun, 27 Dec 2026, 01:00 to 02:00 (America/Chicago), together with Bluepeak Telecom CHG-55203 and Northwind Fiber MX-1340. Choose another time, or correct the lines in the Totality panel." Moved back, the same step was allowed. A change that nobody had checked moved freely. A new change that names two lines got no comment about a notice, and its panel suggested both, also the one that its text says stays up. Not seen live: times edited in the same step, because no step of this workflow has a form with them, and a site without changes. A test proves that such a site never asks Jira.

---

## Phase 12: Confluence runbook

**Goal:** the night team gets one page.

- [x] An "Approve and create runbook" button on the ticket panel.
- [x] Create the page as the user through the Confluence v2 API, in a space the admin picks on the Notices tab. Contents: window in local time, sites and circuits, risk and why, what to check before and after, who to call, how to roll back, link to the ticket.
- [x] Facts come from the engine. Leave contacts as blanks to fill in, never invented.
- [x] Link the page from the ticket. After that, the panel shows a link to the page instead of the button.
- [x] When the facts change later, the panel says so and offers a new page ([why](docs/decisions/runbook.md)).
- [x] Without Confluence, say "Confluence is not connected" and offer the same text as an internal comment.

**Done when:** approving a demo notice makes one linked page. On a site without Confluence, the rest of the app works.

**Checked on a real site on 21 Dec**, with the demo ticket of CHG-55120. One click made a page with the same times, lines and risk as the panel, written by the person who clicked. The ticket shows it under Web links, and after a reload the panel has the link and no button. Correcting the impact brought the warning, and the new page took the place of the old one in the link. Without a chosen space, the same text was saved as an internal comment. A copy of the app that is connected to Jira only says "Confluence is not connected" on the Notices tab, and the rest works. Dark mode is right. The first try with the keyboard alone lost its place, because the button that was working was disabled; fixed and seen live. Not seen live: a person who may not create pages in the space or edit the ticket.

---

## Phase 13: Harden and release

- [x] **Fix only.** Work through the smoke test below and fix what breaks. Each bug gets a test first.
- [x] **Remove the checks.** `src/checks/` and its tab are gone.
- [x] Remove debug logs, and any log that contains the text of an email. There were none.
- [x] **Release:** `npm run build`, then `forge deploy -e production`. `npm run deploy` only updates development.
- [x] Developer console → the app → **Distribution** → **Sharing** → copy the installation link. On since 21 Dec, and it is in the judges' guide. The install screen was opened, but nobody has installed from the link yet.
- [x] Do not add a licence or submit **this** app to the Marketplace: either one disables the link.
- [ ] *Marketplace bonus (optional):* register a separate copy of the app and submit that one. Atlassian only lists apps that support several products as paid, so leave Confluence out of the copy. One entry can win only one bonus prize.
- [ ] **A stranger** installs from the link on a clean site and follows the judges' guide without help.

### Smoke test

1. Install on a clean site. The empty screen explains what to do.
2. Load demo data. The headline is right.
3. Open the Pune ticket. The verdict, reason and source words are right.
4. Drag CHG-55120 away. The red clears and the headline says 0 dark. Reset.
5. Choose a safe time. It really is safe.
6. Paste a reschedule, then a cancellation. The window moves, then clears.
7. Paste an unclear notice. It asks for review, and correcting it works. Then press **Read this notice** on the free-text demo ticket. It is saved, with the words it came from.
8. **Your own data:** add a site and two circuits, and paste two overlapping notices. The site turns dark.
9. On the demo ticket for CHG-55120, press **Check the carrier's reply**. Only the third time fits. Save the draft. Then ask "Which sites go dark next week?" It matches the timeline.
10. Repeat steps 2–4 in dark mode, and with the keyboard only.
11. Open the Austin incident. It links to the notice.
12. Confirm the Austin suggestion. The headline goes from 5 to 7 last-path hours.
13. Press the red band on Leeds and move the slider under the diagram.
14. Schedule the demo change into the Austin overlap. Jira blocks it.
15. Create a runbook. Then try it on a site without Confluence.
16. Ask the same question through an outside MCP tool.
17. Remove demo data. Your own site is still there.

**Done when:** all of them pass on the production build.

**Checked on production on 21 Dec**, on a site where the app was empty. A fresh AI agent that knew only the [judges' guide](docs/judges-guide.md) did steps 2 to 8 and 11 to 13, because no outside person was available. The rest was done by hand.

| Steps | Result |
|---|---|
| 1 to 5 | Pass. The headline is exactly 1 dark, 1 possibly dark, 5 last-path hours |
| 6 | Pass. A reschedule moves the bar, a cancellation clears it |
| 7, 8 | Pass, after two fixes: see below |
| 9 | Pass. Only the third time fits, the draft is internal, and the agent's answer matches the timeline |
| 10 | Pass for the timeline |
| 11 to 13 | Pass |
| 14 | Pass. Jira names the site, the time and both carriers. At the safe time the same step is allowed |
| 15 | Pass, with and without Confluence. A cancelled maintenance says "The runbook no longer applies" |
| 16 | Pass, from a separate Claude Code process. Same headline as the timeline |
| 17 | Pass. All 14 demo tickets and the demo network are gone, the own site and its maintenance are untouched |

Found and fixed: the boxes for a notice and for CSV lost letters when somebody typed fast; a typed 2:00 AM was taken as midnight; a CSV with only commas crashed; Reset did not scroll the timeline back. Left as they are: a label that is cut off at the edge of the timeline, no risk colours in the legend, two date styles in one panel, and the clumsy sentence for a confirmed hidden part ("shares Shared by A and B with B").

---

## Phase 14: Submit

The five criteria count equally: technology, design, impact, idea, presentation.

- [ ] **One real quote** from a network engineer about carrier notices. Ask early: impact is our weakest score.
- [ ] **Video**, under 5 minutes, public on YouTube, recorded from the production build. No real company names, logos or copyrighted music. The minute-by-minute plan and the script are in [docs/video-plan.md](docs/video-plan.md).

- [ ] **Team:** Jaisheesh and Sumit enter together (decided 21 Dec). Jaisheesh is the representative and submits. Both join the hackathon on Devpost, and Sumit accepts the invitation to the project before the deadline. Sumit stays the owner of the app and keeps it online, with sharing on, until judging ends on 3 Feb 2027.
- [ ] **AI tools:** the form asks "Which AI tools have you leveraged while working on this project?" Name them all: Claude Code for the code, tests and docs, and ElevenLabs for the voice of the video. The organizer [confirmed](https://codegeist2026.devpost.com/forum_topics/46113-use-of-ai-coding-assistants-in-codegeist-2026) that AI-assisted work is allowed.
- [ ] **Devpost page:** the problem, the user, what it does, how it uses Forge and JSM, how it differs, how it was built, accuracy score, what's next. Select the category and the bonus prizes we enter, each with its write-up.
- [ ] **Judges' guide:**
  1. Install from the link on a site with Jira Service Management.
  2. Apps → Totality → **Load demo data**.
  3. Read the headline, and click the red band on Pune.
  4. Drag CHG-55120 until the red on Pune clears.
  5. Open the free-text demo ticket and press **Read this notice**.
  6. Open the demo ticket for CHG-55120, press **Check the carrier's reply**, and save the draft. Then add your own public reply with other times and press it again.
  7. Add your own site and paste two notices.
- [ ] **Setup steps** for everything optional: the email channel, choosing the project the app reads, turning on Rovo, adding the change rule, connecting Confluence, allowing outside MCP tools.
- [ ] Search Devpost for rivals once more, and correct our claims if needed.
- [ ] Open every link while logged out, then submit by 10:30 PM IST on 22 Dec.

**Done when:** Devpost shows the entry as submitted.

---

## Where the original 16 features are

| # | Feature | Phase |
|---|---|---|
| 1 | Inventory, editing and CSV import | 2 |
| 2 | Engine | 1 |
| 3 | Demo data, with sample change and incident | 6, 8, 9, 11 |
| 4 | Standard notices and paste box | 3 |
| 5 | AI reading with source words | 1, 3, 5 |
| 6 | Reschedule, cancel, complete, duplicate | 1, 3, 5 |
| 7 | Ticket panel | 5 |
| 8 | Timeline | 4 |
| 9 | What-if, safe times, draft email | 4 |
| 10 | Rovo agent with five actions and a skill | 7 |
| 11 | Site diagram with time slider | 10 |
| 12 | Hidden shared parts | 9 |
| 13 | JSM changes and blocking | 11 |
| 14 | Live status and incident links | 4, 8 |
| 15 | Confluence runbook | 12 |
| 16 | MCP and `SKILL.md` | 7 |

**Not doing:** Assets/CMDB, Teamwork Graph, PDF notices, sending email to carriers, portal banners.

---

## Risks

| Risk | What we do |
|---|---|
| A platform check fails | Use the fallback in phase 0 |
| AI misreads a notice | Quotes are checked against the email, unknown circuits are refused, a person reviews |
| People doubt the shared-part data | They type in what they know. Phase 9 suggests the rest |
| A judge has no Rovo or email channel | The paste box, timeline and panel work without them. Free-text fields are typed by hand |
| Nobody presses the button on a free-text notice | A comment and the review queue point to it |
| A judge's site has no change management or Confluence | Phases 11 and 12 switch themselves off with a clear message |
| A preview module changes or fails | Fallbacks in phase 0 |

## Sources

- Notice format: [NANOG draft](https://www.euro-ix.net/media/filer_public/d7/c0/d7c05b2f-886e-4c89-bd31-98a84bcb4303/draft_nanog_bcop_1.pdf), [IETF draft](https://datatracker.ietf.org/doc/draft-gunter-calext-maintenance-notifications)
- Existing tools: [circuit-maintenance-parser](https://github.com/networktocode/circuit-maintenance-parser), [Nautobot overlap job](https://docs.nautobot.com/projects/circuit-maintenance/en/latest/user/app_use_cases)
- Forge: [database migrations](https://developer.atlassian.com/platform/forge/storage-reference/sql-api-schema/), [sharing an app](https://developer.atlassian.com/platform/forge/distribute-your-apps/), [MCP module](https://developer.atlassian.com/platform/forge/manifest-reference/modules/rovo-mcp/), [skill module](https://developer.atlassian.com/platform/forge/manifest-reference/modules/rovo-skill/), [workflow validator](https://developer.atlassian.com/platform/forge/manifest-reference/modules/jira-workflow-validator/), [several products in one app](https://developer.atlassian.com/platform/forge/app-compatibility/), [SQL limits](https://developer.atlassian.com/platform/forge/storage-reference/sql/)
- JSM: [change request dates](https://support.atlassian.com/jira-service-management-cloud/docs/show-change-requests-on-the-change-calendar/)
- [Codegeist 2026 rules](https://codegeist2026.devpost.com/rules) (read 15 Dec)
