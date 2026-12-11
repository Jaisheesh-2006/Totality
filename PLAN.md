# Totality: build plan

**See totality coming before your site goes dark.**

*In a total eclipse, "totality" is the moment everything goes dark because two things line up. Here, two carriers' maintenance windows line up, and a site goes totally dark.*

A Forge app for Jira Service Management (JSM).

- **Codegeist 2026 track:** Apps for Specialized Industries (telecom / network operations). The rules let Atlassian move an entry to another track, so every text and the video frame Totality as **network-operations expertise** ("turn insider knowledge into solutions"), not generic IT support.
- **Theme fit ("Build with context. Ship with confidence."):** the context is carrier notices + circuit inventory + JSM changes and incidents. The confidence is approving maintenance knowing no site goes dark.
- **Main bonus target:** Best Agents (Rovo). Also entering MCP, and Marketplace if submitted.
- **Deadline:** 22 Dec 2026, 12:00 PM PT. Submit by 09:00 PT to keep a buffer.
- **Status:** this file is the source of truth for the build. Former working names: "Both Legs", "Last Path".

---

## 1. Pitch

> "Your site has two internet circuits from two carriers, so it can never go down. Then carrier A and carrier B both schedule maintenance for Tuesday 2 AM, and it does."

Totality:

1. Reads every carrier maintenance notice that lands in JSM (standard format first, AI only as a fallback).
2. Knows every site's circuits **and the hidden parts they share** (last mile, building entry, carrier hub).
3. Shows, for the next 14 days, **every moment a site loses its last working path**. It also suggests the nearest safe times to move the work to.

**Headline metric, at the top of every screen and the video:** `Dark windows, next 14 days: 2 · Last-path hours: 9`

---

## 2. What (in plain words)

- **Site:** a place that needs to stay online, such as an office, store, data centre or cell site.
- **Circuit:** one internet connection into a site, from one carrier. Important sites have two or more circuits, so one can fail safely.
- **Path element:** a physical part a circuit depends on, such as the last-mile provider, building entry, carrier hub (POP) or upstream provider. **Two circuits from different carriers can secretly share one.** Networkers call this *false diversity*.
- **Maintenance notice:** a carrier's email saying "circuit X will be down from time A to time B". Carriers later send updates, reschedules, cancellations and completions for the same maintenance.
- **Dark window:** a time when **every** circuit of a site is down at once. The site goes completely offline.
- **Last-path window:** a time when only **one** circuit is left. That's a single point of failure.

Totality turns notices into windows, checks them against the site's circuits and shared parts, and warns before a dark window happens.

---

## 3. Why

### The pain

- Each carrier sends its notices separately, in its own format. Nobody cross-checks carrier A's notices against carrier B's.
- Redundancy is bought exactly so the site never goes down. A dark window means the money spent on the second circuit protected nothing.
- False diversity makes it worse. A notice from carrier A can take down carrier B's circuit, because both run over the same last mile. The notice never mentions carrier B.
- Today's tools: someone reads emails by hand and checks a spreadsheet or calendar.

### Evidence that network teams care

- The network industry wrote a **standard format for maintenance notices**: an iCalendar file with `X-MAINTNOTE-*` fields, from the NANOG BCOP and an IETF draft. Nobody writes a standard for a problem that doesn't exist.
- Open-source tools exist to parse these notices (Network to Code's `circuit-maintenance-parser`, and the Nautobot circuit-maintenance plugin). There was also a RIPE 82 talk on handling circuit maintenance proactively.
- None of these live in the ticketing tool where the team already works, and none detect dark windows or false diversity.
- **To do (for Impact):** get 2 or 3 one-line quotes from network engineers for the video and Devpost.

### Who it's for

- **One user:** the network operations (NOC) lead at a regional internet provider, managed service provider, or multi-site company that already runs incidents and changes in JSM.
- **One pain:** "Will any site go dark because of carrier maintenance, and when?"

### Competition check (done 10–11 Dec 2026)

- Our census of 434 visible 2026 entries found **0 telecom entries**, and 0 with "carrier" or "circuit" in the name. The 2023–2025 galleries had none either.
- The closest 2026 neighbours are change-control and "blast radius" apps for software deployments. None of them model carriers, circuits or shared infrastructure.

---

## 4. The rules (exact, so the engine is plain arithmetic judges can inspect)

### Notice fields

These follow the BCOP and IETF draft. Confirm the exact values on day 1.

| Field | Meaning |
|---|---|
| `PROVIDER` | Carrier name |
| `ACCOUNT` | Our account with the carrier |
| `MAINTENANCE-ID` | Carrier's ID for this maintenance. All updates share it. |
| `OBJECT-ID` | Affected circuit(s). There can be several, each with its own impact. |
| `IMPACT` | `NO-IMPACT`, `REDUCED-REDUNDANCY`, `DEGRADED` or `OUTAGE` |
| `STATUS` | `TENTATIVE`, `CONFIRMED`, `CANCELLED`, `IN-PROCESS` or `COMPLETED` |
| `DTSTART` / `DTEND` | Window start and end |
| `SEQUENCE` | Version number. A higher number replaces a lower one. |

AI-extracted notices are converted into the same structure, so everything downstream is identical.

### When is a circuit down?

A circuit is **down** at time *t* if any one of these is true:

1. A notice with impact `OUTAGE` names the circuit, and its window covers *t*.
2. A notice with impact `OUTAGE` names a **path element** the circuit uses, and its window covers *t*.
3. An internal JSM change request on that circuit, or on its site's router, covers *t*.

Notices that are `CANCELLED` or `COMPLETED` are ignored. A `TENTATIVE` notice counts, but it's shown hatched as "unconfirmed".

`DEGRADED` and `REDUCED-REDUNDANCY` don't count as down, but they're shown on the timeline and in the detail view.

### Site level at time t

| Level | Rule | Colour |
|---|---|---|
| **Dark** | All circuits down | Red, with an icon and the label "Dark" |
| **Last path** | Exactly one circuit up, and the site has 2 or more circuits | Amber |
| **OK** | 2 or more circuits up | Green |
| **Unknown** | A notice for this site still "Needs review", or a circuit has no carrier set | Grey. Never red, so there are no false alarms. |

- **Freeze clash:** any carrier window that overlaps a change freeze (company-wide or per site) is flagged, whatever the level.
- **Time rules:** everything is stored in UTC and shown in the site's local time, with the viewer's time on hover. Windows that only touch (one ends at 03:00, the next starts at 03:00) do **not** overlap. Daylight-saving changes are handled through time-zone IDs, never fixed offsets.

### The engine (sweep line)

For each site:

1. Turn every "circuit down" interval into a start event and an end event.
2. Sort the events and walk through them, keeping a count of circuits down. If a shared element is hit, every circuit using it goes down together.
3. Record the stretches where `down == total` (dark) and `down == total − 1` (last path).
4. Merge neighbouring stretches, and keep the **causes**: which notices and changes made each circuit go down.

This takes n log n time per site and needs no AI. Every red cell can explain itself: "Carrier A MX-1182 (last mile Fiberlink-7) + Carrier B CHG-55 = both circuits down, Tue 02:00–03:30 CT."

### Safe-window finder

Inputs: the maintenance to move, its length, the notice period (for example at least 7 days ahead) and preferred hours (for example 00:00–06:00 site time).

1. Build the timeline **without** this maintenance.
2. List the candidate start times that respect the notice period and preferred hours.
3. Keep the ones where the site stays at "OK" or "Last path" (never "Dark") and no freeze is hit.
4. Return the best 3, earliest first, with the reason each one is safe.

The AI only writes the reschedule email around these computed times. It never picks the times.

### Shared-risk inference (finding hidden false diversity)

- Look at pairs of circuits from **different carriers** at the same site.
- Count how often both appear in the same event: an `OUTAGE` notice, or an incident linked to both circuits.
- If they appear together at least 3 times, and at least half of either circuit's events are shared, suggest: "These two circuits may share infrastructure."
- A human confirms or dismisses each suggestion. A confirmed one becomes a path element (`source = inferred`). It's never applied silently.

---

## 5. Atlassian usage: every feature mapped to its service

The rule: each Atlassian part does a job it is really meant for. Nothing is bolted on.

| Feature | Atlassian service / Forge module | Why this is the native choice |
|---|---|---|
| Notices arrive | **JSM email channel** (built-in) + JSM request type "Carrier maintenance" | NOC teams already route carrier email into their service desk |
| Process each notice | **Forge triggers** `avi:jira:created:issue`, `avi:jira:updated:issue`, `avi:jira:created:attachment` | React the moment the request or its `.ics` attachment arrives |
| Heavy work off the request path | **Forge async events**: queue + `consumer` (`@forge/events`) | Parsing and recomputing never time out the trigger |
| Standard notice parsing | Forge function (iCal parser) | Exact, explainable, no AI cost |
| Free-text notice parsing | **Forge LLM** (`llm` module, Claude via `@forge/llm`) | AI stays inside Atlassian, and the app keeps "Runs on Atlassian" eligibility |
| Inventory, notices, windows, verdicts, suggestions | **Forge SQL** (`@forge/sql`) | Relational data with joins (sites ↔ circuits ↔ path elements) |
| Settings | **Forge KVS** | Simple key-value settings |
| Verdict, source view and lifecycle on each request | **`jira:issuePanel`** (UI Kit) on maintenance requests, change requests and incidents | The agent sees the risk exactly where they work |
| Redundancy timeline, site diagram, what-if | **`jira:projectPage`** (Custom UI, React + Atlaskit, design tokens) | One signature screen inside the service project |
| Inventory, freezes, demo data | **`jira:adminPage`** (UI Kit) | Admin-only setup |
| Internal change collisions | **JSM change management**: change requests with *Planned start* / *Planned end* | Uses JSM's own change data (Premium/Enterprise) |
| Block unsafe changes | **`jira:workflowValidator`** on the change "Schedule"/"Implement" transition | Jira's own gate: "This change takes Chicago dark with carrier A MX-1182" |
| Incident ↔ maintenance correlation | **Jira issue links** + issue panel on incidents | An incident at a site during a live window gets "Likely cause" with a link |
| Live status (in progress → completed), daily inference | **`scheduledTrigger`** (hourly and daily) | Statuses move on their own |
| Mark a notice "Needs review" or reviewed | **JSM request statuses / workflow** + comments | The team's normal workflow, no new place to look |
| Ask questions, find safe windows, draft emails | **`rovo:agent`** "Totality agent" + 4 **`action`** modules | Rovo answers with engine numbers, from the request being viewed |
| The same tools for outside AI clients | **`rovo:mcp`** (Preview) | Exposes the same actions to tools like Claude or Cursor |
| Runbook per approved maintenance | **Confluence** page via `app.compatibility` (Jira required, Confluence optional), Confluence REST **v2** | The team's runbooks already live in Confluence |
| Distribution | **Atlassian Marketplace** listing + an unlicensed judge copy | Marketplace bonus |

A note on Confluence: a 2026 rival entry reports that Confluence **v1** REST calls fail from a Jira module, so use **v2** only.

---

## 6. Architecture

```
Carrier email ─► JSM email channel ─► "Carrier maintenance" request (+ .ics attachment)
                                             │ trigger
                                             ▼
                                   queue: parse-notice job
                       ┌─────────────────────┴─────────────────────┐
              iCal (BCOP) parser                         Forge LLM extraction
              (exact)                                    (free text, with source spans)
                       └─────────────────────┬─────────────────────┘
                                validate → notice lifecycle
                                (same MAINTENANCE-ID? higher SEQUENCE?)
                                             │
                                  Forge SQL ◄─┴─► queue: recompute-site job
                                             │        (sweep-line engine)
          ┌──────────────┬───────────────────┼──────────────────┬──────────────────┐
     Issue panel    Project page        Workflow          Rovo agent +      Confluence
     (verdict,      (timeline, site     validator         actions / MCP     runbook
     source view)   diagram, what-if)   (change gate)     (read-only)       (on approve)

scheduledTrigger (hourly): flip statuses, correlate incidents, refresh 14-day verdicts
scheduledTrigger (daily):  shared-risk inference
```

**One engine, every surface.** The panel, page, validator, agent and MCP all call the same engine functions, so every surface gives the same answer.

### Forge SQL tables

| Table | Key columns |
|---|---|
| `sites` | id, name, timezone, criticality |
| `circuits` | id, site_id, carrier, circuit_ref, account_ref, role |
| `path_elements` | id, kind (`last_mile` / `building_entry` / `pop` / `upstream` / `conduit`), name, provider |
| `circuit_elements` | circuit_id, element_id, source (`manual` / `inferred`) |
| `notices` | id, issue_key, provider, maintenance_id, sequence, status, impact, parse_method (`ical` / `ai` / `manual`), confidence, received_at |
| `notice_targets` | notice_id, target_kind (`circuit` / `element`), target_id, raw_ref, impact |
| `windows` | id, notice_id, start_utc, end_utc |
| `provenance` | notice_id, field, value, src_start, src_end, src_text |
| `notice_history` | notice_id, sequence, status, start_utc, end_utc, issue_comment_id, at |
| `freezes` | id, scope (`global` / site_id), start_utc, end_utc, reason |
| `verdicts` | site_id, start_utc, end_utc, level, causes_json, computed_at |
| `suggestions` | circuit_a, circuit_b, joint_events, score, state (`open` / `confirmed` / `dismissed`) |
| `demo_objects` | kind, ref |

Internal change windows are read live from JSM change requests (and cached in `verdicts`). They are never copied as the source of truth.

### Permissions and trust

- The app stores inventory and parsed facts. Panels and pages fetch issue details **as the viewing user**, so a user only sees what they can already see.
- Rovo and MCP actions are **read-only**. Creating or changing anything (confirming a suggestion, creating a runbook) happens only in the reviewed UI.
- Nothing leaves Atlassian: Forge SQL, Forge LLM, and no external servers.
- Scopes are listed as the code needs them, then checked with `forge lint`.

---

## 7. Features in priority order (build in this order, test each one every time)

### The testing rule (applies to every feature)

Every change must pass the **regression gate** before moving to the next feature:

1. `npm test`: engine unit tests, lifecycle tests, and the parser corpus.
2. **Parser accuracy gate:** at least 95% of fields correct on the iCal corpus, and at least 90% on the free-text corpus. The corpus starts at 30 notices and grows with every bug found.
3. `forge lint`, then deploy to the dev site.
4. **Smoke checklist** on the dev site (section 7.4). Every step must pass, including the steps for **earlier** features.

A bug found in testing becomes a new test case before it's fixed.

**No hardcoded demo path.** The rules judge Tech on "not just a shallow wrapper or a single hardcoded demo path". So the engine, parser and UI never branch on demo data or demo IDs. The demo loader only creates ordinary data through the same APIs a user would use. Smoke step 6 proves it with data typed in by hand.

### 7.1 P0: the core story (without these there is no app)

| # | Feature | Atlassian | Done when (the test) |
|---|---|---|---|
| 1 | **Inventory and data model.** Sites, circuits and path elements, with CSV import and edit on the admin page. | Forge SQL, `jira:adminPage` | Importing a 3-site CSV creates rows. Editing a circuit is saved. Bad rows are rejected with a reason. |
| 2 | **Dark-site engine.** Sweep line, levels, shared elements, freezes, causes. | Pure function, used by everything | Table-driven unit tests pass for: 2 overlapping outages → Dark; touching windows → not Dark; shared last mile with one notice → Dark; `CANCELLED` ignored; `TENTATIVE` flagged; `DEGRADED` not down; a daylight-saving night; a 3-circuit site with 2 down → Last path; freeze clash. |
| 3 | **Demo data loader and remover.** Creates 3 sites, 7 circuits, shared elements, and ~12 real "Carrier maintenance" requests (with `.ics` attachments and free-text emails), 2 change requests, 1 incident and 1 freeze, all dated relative to today. "Remove demo data" deletes everything it created. | JSM REST, Forge SQL (`demo_objects`) | On a fresh project, load → the timeline shows exactly the designed story (section 9). Remove → nothing is left. Load again → the same result. |
| 4 | **Standard notice intake.** A request is created → the `.ics` is parsed → notice, targets and windows are saved → the site is recomputed. A **"Paste a notice"** box on the project page creates the same request for anyone without the email channel set up (judges included). | JSM email channel, triggers, queue + consumer, Forge SQL | Every iCal notice in the corpus parses with 100% of fields correct. Forwarding a sample email to the project address, or pasting it in the box, produces a verdict on the request within 1 minute. |
| 5 | **AI fallback extraction with source spans.** Free-text emails → Forge LLM → JSON with a source span for every field → code validation (known circuit, end after start, valid time zone, span text really contains the value) → otherwise "Needs review". | Forge LLM, JSM status + comment | At least 90% of fields correct on the free-text corpus. No invented circuit is ever accepted. A low-confidence notice lands in "Needs review" with the reason. |
| 6 | **Notice lifecycle.** Matches on provider + `MAINTENANCE-ID`. A higher `SEQUENCE` replaces a lower one. Handles reschedule, cancel and complete. Processing the same email twice changes nothing. Every change re-checks the site and adds a comment. | Forge SQL, issue links between the related requests, comments | Tests: new → reschedule moves the window and clears the old clash; cancel removes the red; the same email twice gives one notice; an out-of-order older `SEQUENCE` is ignored. |
| 7 | **Request panel.** Shows the verdict banner (Dark / Last path / OK / Unknown) with causes, the **source view** (email with highlighted spans beside the parsed fields and confidence), the lifecycle strip, and inline fixes. | `jira:issuePanel` (UI Kit) | Opening each demo request shows the right level and causes. Editing a wrong field fixes the verdict everywhere within 1 minute. Shows correctly in the JSM agent view. |
| 8 | **Redundancy timeline (the signature screen).** Rows are sites, with a lane per circuit. Bars show carrier windows, changes and freezes. A red or amber band shows Dark and Last path. The headline metric sits on top, with a 14/28-day toggle. Click any band for its causes. Has empty, loading, error and "needs review" states. | `jira:projectPage` (Custom UI, Atlaskit) | The demo story shows exactly: 2 dark windows and 9 last-path hours. Clicking a red band lists the right notices. With no inventory, the empty state links to setup and "Load demo data". |

### 7.2 P1: depth and wow (this is where Tech, Design and Innovation are won)

| # | Feature | Atlassian | Done when (the test) |
|---|---|---|---|
| 9 | **What-if drag and safe-window finder.** Drag a carrier bar to a new time to recompute instantly (a preview, nothing is saved). "Find safe times" shows the best 3 computed slots. "Draft reschedule request" has the AI write the email around those times. The draft is posted as an internal comment for a human to send. | Project page, engine, Forge LLM, JSM internal comment | Dragging carrier B's Tuesday window to Thursday turns Chicago from red to green. Every suggested slot, when re-checked by the engine, is never Dark. The email contains exactly the computed times. |
| 10 | **Rovo agent with 4 read-only actions:** `check-site-risk` (site, dates), `find-safe-window` (maintenance or request key), `explain-clash` (request key or site + time), `draft-reschedule-request` (request key, returns text only). From a request, the issue key comes from context, so "Is this safe?" works without naming a site. | `rovo:agent`, `action` | A fixed **10-question test** on the demo data passes. For example, "Which sites go dark next week?" gives numbers matching the timeline, and "Is this safe?" opened on MX-1182 explains the Chicago clash. The agent never states a number an action didn't return. |
| 11 | **Site diagram with time scrubber.** Site → circuits → path elements → carriers. Drag the time slider and the down parts light up red. Shared elements are drawn once, with two lines into them, so false diversity is visible at a glance. | Project page (Custom UI) | On the demo Chicago site, the scrubber at Tue 02:30 shows the shared last mile red and both circuits red. At 04:00, everything is green. |
| 12 | **Shared-risk inference (the most novel feature).** A daily job finds circuit pairs from different carriers that keep being hit together and suggests a shared element. The user confirms or dismisses on the timeline or panel. | `scheduledTrigger`, Forge SQL | Demo history (planted joint events) produces exactly 1 suggestion. Confirming it adds the element and re-colours the timeline. Dismissing it never suggests the same pair again. |
| 13 | **JSM change collision and workflow gate.** Internal change requests (Planned start/end, with a site or circuit field) feed the engine. The validator blocks "Schedule"/"Implement" when the change would take a site dark, and explains why. | JSM change management, `jira:workflowValidator` | Scheduling demo change CHG-55 into the carrier A window is blocked with the clash message. Moving it to a safe time is allowed. If the validator can't run on the JSM workflow, the panel still shows the clash (fallback). |
| 14 | **Incident correlation and live status.** An hourly job sets notices to in progress or completed by time. A new incident at a site during a live window gets a "Likely cause" link and a panel note. | `scheduledTrigger`, issue links, `jira:issuePanel` on incidents | Creating an incident for Chicago during a live demo window links it to the notice within an hour (or on the "Recompute now" button). Statuses flip at window start and end. |

### 7.3 P2: extras

| # | Feature | Atlassian | Done when (the test) |
|---|---|---|---|
| 15 | **Confluence runbook.** When a maintenance is approved, create a page: window, affected sites, last-path risk, who to call, rollback, links to the request. | Confluence REST v2, `app.compatibility` (Confluence optional) | Approving a demo maintenance creates one page linked from the request. If Confluence isn't installed, the panel shows "Runbook not created (Confluence not installed)" and nothing breaks. |
| 16 | **MCP.** `rovo:mcp` exposes the 4 actions as tools. Ship a short `skill.md`. | `rovo:mcp` (Preview) | An outside MCP client lists the tools and gets the same answer as the agent for "Which sites go dark next week?". |

Marketplace listing and the judge copy are submission work, covered in section 10.

### 7.4 Smoke checklist (run on the dev site after every deploy)

1. Admin page opens. "Load demo data" finishes.
2. The timeline header reads `Dark windows: 2 · Last-path hours: 9`.
3. MX-1182 panel: Dark, with causes and source highlights.
4. Forward one free-text sample email. A verdict appears within 1 minute.
5. Reschedule sample: the window moves and the red clears.
6. **Your own data:** add a new site with 2 circuits by hand. Paste a notice written by hand for each circuit with overlapping times. The site shows Dark. Move one notice's time and it turns OK.
7. *(P1 onward)* What-if drag turns Chicago green. Find safe times returns 3 safe slots.
8. *(P1 onward)* Rovo: "Which sites go dark next week?" matches the timeline.
9. *(P1 onward)* Scheduling CHG-55 into the clash is blocked.
10. *(P1 onward)* Seattle shows exactly 1 shared-risk suggestion. Confirming it re-colours the timeline.
11. "Remove demo data" leaves nothing behind, and the hand-made site from step 6 is untouched.

### 7.5 Cut line (only if needed)

Drop in this order: MCP → Confluence runbook → incident correlation → workflow gate (keep the clash in the panel) → site diagram.

**Never cut:** engine, intake, AI fallback with source spans, lifecycle, panel, timeline, what-if and safe-window finder, shared-risk inference, demo loader, Rovo agent.

---

## 8. Design

### Principles

- **One signature screen** (the timeline), and everything else supports it.
- **Explain every colour.** Any red or amber can be clicked to show its exact causes.
- **Native look.** Atlaskit components and Atlassian design tokens, light and dark mode, and Atlassian spacing and type.
- **Accessible.** Levels always pair colour with an icon and a text label. Everything works by keyboard. Contrast meets WCAG AA.
- **Honest states.** Grey "Unknown" instead of guessing, and "Needs review" instead of silent AI output.

### Screens

| Screen | Content |
|---|---|
| **A. Redundancy timeline** (project page) | Headline metric. Range toggle. "Last computed 4 min ago · Recompute". Rows are sites (worst first), with circuit lanes underneath. Bars: carrier windows (solid = confirmed, hatched = tentative), changes (outlined), freezes (shaded). Red and amber bands across the site row. Today is marked. Clicking a band opens the detail drawer. |
| **B. Detail drawer** | "Chicago office · Tue 16 Dec 02:00–03:30 CT · Dark". Causes as chips (MX-1182, CHG-55, shared last mile Fiberlink-7). "Find safe times" and "Open request" buttons. |
| **C. What-if mode** | Bars become draggable. A live re-colour, plus a banner: "Preview only: nothing saved. Dark windows 2 → 1." Buttons: "Draft reschedule request" and "Reset". |
| **D. Site diagram** | Node diagram with a time scrubber. Shared elements are drawn as one node with several lines. Down parts are red, with a legend. |
| **E. Request panel** | Verdict banner. Source view (email text with highlighted spans ↔ parsed fields, confidence badge, edit). Lifecycle strip (Received → Rescheduled → Cancelled). Related requests. |
| **F. Admin page** | Inventory tables with CSV import and row-level errors. Freezes. Settings (preferred hours, notice period). Load/Remove demo data. |
| **States** | Empty ("Add your sites" + "Try demo data"). Loading (skeleton timeline, plus "Parsing 3 notices…"). Error (per-site row error with retry; the rest still renders). Needs review (grey row with a link to the queue). |

---

## 9. Demo story (built by the loader, used in the video and the judges' guide)

| Site | Setup | What the timeline shows |
|---|---|---|
| **Chicago office** | Carrier A + Carrier B, but **both use last mile "Fiberlink-7"** (false diversity) | Carrier A MX-1182 notice (iCal) hits Fiberlink-7 Tue 02:00–04:00 → **Dark**. Carrier B's own notice (free text) on Thu → Last path. |
| **Dallas data center** | 3 circuits (A, B, C) | Two overlapping notices → Last path. Internal change CHG-55 overlaps them → **Dark** (and the validator blocks CHG-55). |
| **Seattle store** | A + B, truly diverse | Notices on different days → OK. A cancelled notice shows the lifecycle. |

- **Headline:** `Dark windows, next 14 days: 2 · Last-path hours: 9`. Set the exact numbers once the loader is built, and keep the video, guide and tests in sync.
- **Planted history:** 3 past joint events on Seattle's A + B circuits lead to the shared-risk suggestion (feature 12).
- **Judge hands-on moment:** "Drag carrier A's Tuesday window to Thursday 03:00. Chicago turns green, and the headline drops to 1."

---

## 10. Submission and presentation

### Video (under 5 minutes)

**Rules for the video:** under 5 minutes (judges may stop at 5:00), public on YouTube, and it shows the real app working end to end. No third-party trademarks or logos: carriers are only "Carrier A/B/C", and the standard is named in words only. No copyrighted music: use none, or royalty-free music with a licence.

| Time | Shot |
|---|---|
| 0:00–0:20 | "Chicago has two carriers so it never goes down. Tuesday at 2 AM, it went down." Problem sentence on screen. |
| 0:20–0:45 | A carrier email arrives in JSM. The panel shows **Dark** within seconds, with highlighted source words. |
| 0:45–1:30 | Timeline: headline metric, the Chicago red band. Click it: "Carrier A MX-1182 hits Fiberlink-7, which carrier B also uses." The site diagram with the scrubber shows false diversity. |
| 1:30–2:15 | What-if drag → green. "Find safe times" → 3 computed slots. Draft reschedule request. |
| 2:15–2:50 | Carrier sends a reschedule email → the lifecycle updates, and the red clears on its own. |
| 2:50–3:20 | Internal change CHG-55 blocked by the workflow rule. An incident gets "Likely cause". |
| 3:20–4:05 | Rovo: "Which sites go dark next week?" (numbers match). From a request: "Is this safe?" Then 5 seconds of the same tool via MCP. |
| 4:05–4:35 | Trust and build: standard-first parsing, AI with source spans, a deterministic engine, nothing leaves Atlassian. Architecture slide. Parser accuracy score. |
| 4:35–4:55 | "See totality coming. Totality." |

### Devpost description outline

1. The problem sentence.
2. Who it's for, and why it's a Specialized Industries app (network-operations insider knowledge: carrier notices, false diversity).
3. What it does (3 pitch bullets).
4. **How it meets the technology requirement** (required by the rules): a Forge app with a manifest. It integrates JSM (email channel, requests, change management, incidents, workflow rule), Jira (issue panel, project page, issue links), Confluence (runbooks) and Rovo (agent, actions, MCP). It runs on Forge SQL, Forge LLM, triggers, queues and scheduled jobs.
5. **Theme fit:** one sentence (see the header of this file).
6. The rules table (section 4).
7. **How it differs from existing tools:** open-source notice parsers (for example Network to Code's) only turn notices into data, outside the ticketing tool. Totality lives in JSM, finds dark windows across carriers, detects false diversity (declared and inferred from history), blocks unsafe changes, and computes safe windows.
8. Why it can be trusted (standard first, source spans, Needs review, read-only agent, works on any data).
9. How it's built (the module map).
10. Parser accuracy results.
11. Challenges.
12. Judges' guide.
13. What's next.

### Judges' guide (6 steps)

1. Install from the link.
2. On the admin page, click **Load demo data**.
3. Open the **Totality** project page and read the headline.
4. Drag carrier A's Tuesday bar to Thursday and watch Chicago turn green.
5. Ask the Rovo agent "Which sites go dark next week?"
6. **Try your own data:** add a site with two circuits on the admin page, then use **Paste a notice** for each circuit with overlapping times. Your site turns Dark.

Optional extras:
- Forward a sample email to the project address.
- Try scheduling CHG-55.

### Setup instructions to include (the rules require every configuration step)

- **Required:** install from the link, open a JSM service project, then click Load demo data.
- **Optional, email intake:** connect the project's email channel and add the "Carrier maintenance" request type (or use Paste a notice instead).
- **Optional, change gate:** add the Totality validator to the change workflow's "Schedule"/"Implement" transition in the workflow editor. This needs JSM Premium or Enterprise change management. Without it, clashes still show in the panel and timeline.
- **Optional, Rovo:** open Rovo chat and pick the Totality agent. Rovo must be on (it is on the Codegeist dev sites).
- **Optional, MCP:** a site admin enables external MCP access for the app, then connects an MCP client. Steps are in `skill.md`.
- **Optional, Confluence:** install Confluence on the same site for runbook pages. Without it, runbooks are attached to the request.

### Bonus write-ups

- **Best Agents (main target):** 4 read-only actions over a deterministic engine, context-aware from the open request, 10-question test.
- **MCP:** the same actions, plus an open-source `skill.md` published in a public GitHub repo, as the rules suggest, so users can add it to their own agents.
- **Marketplace:** the listing or review-ticket link. The judge copy is a separate app ID with an installation link.

One submission can win one track prize plus at most one bonus.

### Rules checklist (from the official Rules, read 11 Dec 2026)

| Rule | How we meet it |
|---|---|
| Forge app integrating at least one Atlassian product | JSM, Jira, Confluence, Rovo |
| Installs from an installation link on a judge's site | Judge copy with sharing on. Tested on a fresh site before submitting. |
| Runs consistently and works as shown in the video | The video is recorded from the same build as the judge copy. The smoke checklist passes on that build. |
| Not a single hardcoded demo path | The "no hardcoded demo path" rule (section 7) plus smoke step 6 and judges' guide step 6 |
| Video under 5 min, public YouTube, no third-party trademarks or copyrighted music | Video rules above |
| Instructions for every configuration step | Setup instructions above |
| Text description, technology requirement, bonus write-ups | Devpost outline items 4 and 9, plus bonus write-ups |
| English | Everything is written in English |
| Original work; open source allowed if licences are followed and built upon | Any iCal library is used under its licence. The engine and app are our own. |
| Third-party data | Demo data is made up (Carrier A/B/C, made-up circuits) |

---

## 11. Judging criteria: how each is covered

| Criterion (20% each) | How Totality scores |
|---|---|
| **Technical implementation** | Works on any data, not a hardcoded demo path (judges can type in their own site and notices). Standards-first parser plus AI fallback with validated source spans. Notice lifecycle. Multi-path sweep-line engine with shared elements. Computed safe-window finder. Shared-risk inference. Async queue. Forge SQL. Accuracy corpus and unit tests. |
| **Design** | Signature timeline, site diagram with scrubber, what-if drag, source view. Atlaskit and tokens, dark mode, accessible levels, every state designed. |
| **Potential impact** | Every multi-site network team gets carrier notices. Uses the team's existing JSM incidents and changes. Industry-standard format. Quotes from engineers (to do). |
| **Innovation** | First app to detect dark windows across carriers **and** false diversity inside the ticketing tool. Computed safe windows. Clearly differs from existing open-source parsers, which only turn notices into data (Devpost outline item 7). No telecom entry in the 2023–2026 galleries. |
| **Presentation** | One story (Chicago), a hands-on judge moment, numbers matching across every surface, under 5 minutes. |

## 12. "How they won" principles

| Principle | How Totality meets it |
|---|---|
| 1. One clear user, one pain | NOC lead: "Will a site go dark from carrier maintenance?" |
| 2. Validated real pain | Industry standard (BCOP / IETF draft), open-source parsers, RIPE talk, plus engineer quotes (to do) |
| 3. Feels native | Email channel, requests, change management, incidents, workflow gate, Rovo, Confluence: JSM's own IT service management flow |
| 4. Visible technical depth | Source spans, lifecycle strip, site diagram, safe-window finder, accuracy score: all on screen |
| 5. Small scope | One user, one question. Extras are on the cut line. |
| 6. Easy for judges to try | One-click demo data, a 6-step guide, the drag-to-green moment, and "try your own data" |
| 7. AI on real structure | AI only extracts and words emails. The engine decides. |
| 8. Differentiated | No rival in telecom, and false-diversity detection is unique |

---

## 13. Day-1 checks (each one with a fallback)

| # | Check | Fallback |
|---|---|---|
| 1 | Demo site via `forge site provision` has JSM (with change management), Confluence and Rovo | Find a Premium or Enterprise site. Without change management, drop feature 13 and keep the panel clash. |
| 2 | The trigger can read the request description and the `.ics` attachment content via REST | Paste-in box on the panel |
| 3 | An iCal parser library runs in the Forge runtime | Small hand-written parser for the BCOP fields |
| 4 | `@forge/llm` list + one call returns JSON | Regex templates per demo carrier, with every result in Needs review |
| 5 | `jira:issuePanel` shows in the JSM agent view | `jira:issueContext` |
| 6 | `rovo:agent` with one action appears in Rovo chat and gets the issue key from context | Agent works from Rovo chat with the key typed in |
| 7 | `jira:workflowValidator` runs on a JSM change workflow | Panel and timeline show the clash, with no block |
| 8 | Planned start/end on change requests can be read via REST | Custom date fields on the change request type |
| 9 | `app.compatibility` with Confluence optional, and a Confluence v2 page created from a Jira function | Runbook attached to the request as a comment |
| 10 | `rovo:mcp` deploys | Drop MCP |

## 14. Risks and fallbacks

| Risk | Fallback |
|---|---|
| AI misreads a notice | Validation plus "Needs review", and a never-accept rule for unknown circuits |
| Judges' site lacks change management | The change feature is optional. The core works on any JSM. |
| Rovo missing on a judge's site | Core works without it, and the video shows the agent |
| Agent numbers don't match the timeline | Numbers only come from actions, plus the 10-question test |
| AI cost from judges | One call per free-text notice, cached, cheapest model, short input |
| Preview features change | Validator and MCP are on the cut line |
| Too many features to polish | Follow the priority order strictly, and polish P0 before P1 |
| Judges test beyond the demo story | No demo-specific code, Paste a notice, and smoke step 6 on hand-made data |
| Atlassian moves the entry to another track | Frame everything as network-operations expertise. The app still scores on the same 5 criteria in any track. |
| Video breaks the trademark or music rules | Carrier A/B/C only, no logos, no copyrighted music |

## 15. Not doing (and why)

- **Assets / CMDB:** unreliable from Forge and absent on lower plans. Inventory lives in Forge SQL.
- **Teamwork Graph:** adds nothing to this user's question.
- **PDF notice parsing:** low value, high risk.
- **Sending emails to carriers automatically:** a human always sends. The app only drafts.
- **Customer-portal banners:** a possible "what's next" item.

## Sources

- NANOG BCOP draft (maintenance notification format): https://www.euro-ix.net/media/filer_public/d7/c0/d7c05b2f-886e-4c89-bd31-98a84bcb4303/draft_nanog_bcop_1.pdf
- IETF draft, maintenance notifications using iCalendar: https://datatracker.ietf.org/doc/draft-gunter-calext-maintenance-notifications
- Network to Code, circuit-maintenance-parser: https://networktocode.com/blog/one-parser-to-rule-all-your-circuit-maintenance-notifications/
- RIPE 82, handling circuit maintenances proactively: https://ripe82.ripe.net/presentations/6-RIPE82-How-to-handle-your-Circuit-Maintenances-proactively-.pdf
- JSM change calendar and planned dates: https://support.atlassian.com/jira-service-management-cloud/docs/show-change-requests-on-the-change-calendar/
- Codegeist 2026 rules: https://codegeist2026.devpost.com/rules
