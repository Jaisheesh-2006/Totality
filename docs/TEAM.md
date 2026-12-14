# Working together on Totality

Updated Mon 14 Dec 2026. Deadline: Tue 22 Dec, 12:00 PM PT (01:30 AM IST on Wed 23 Dec).
Update the status table whenever you finish something.

## Where things stand

| Part | Where | State |
|---|---|---|
| Read the standard notice format (MAINTNOTE) | `src/core/maintnote.js` | Done, tested |
| New / rescheduled / cancelled / duplicate | `src/core/lifecycle.js` | Done, tested |
| Find when a site is dark | `src/core/redundancy.js` | Done, tested |
| Find safe times | `src/core/safe-window.js` | Done, tested |
| Check the AI's reading against the email | `src/core/ai-notice.js` | Done, tested with made-up answers. Not yet run on real Forge AI |
| Demo sites and maintenance | `src/demo/portfolio.js` | Three of five sites |
| Six platform checks, shown on the Totality page | `src/checks/` | Written. **Not yet run on a real Jira site** |
| Draggable bar | `static/timeline/src/` | Works in a browser. Not yet tried inside Jira |
| Database, saving notices, real timeline, ticket panel, agent | | Not started |

The app in Jira only shows the checks so far. Delete `src/checks/` before the production deploy.

## Decide together first

[PLAN.md](../PLAN.md) is the design. The code was started before both plans were compared, so these points differ.

| Question | PLAN.md | Code today | Suggestion |
|---|---|---|---|
| Carrier A's notice names only A's circuit, and B shares A's last mile. Is the site dark? | Dark | `possible`. Dark only if the notice names the shared part | Keep `possible`: A's work may be on a stretch B does not use, and a network engineer would notice |
| "Last path" level (one circuit left) | Yes, amber | Missing | Add it. The "last-path hours" headline is good |
| `DEGRADED` circuits | Not down | Might be down | Keep "might be": a degraded line is not a safe only path |
| Order of safe times | Earliest first, at least 7 days ahead | Closest to the original time | Closest, plus the notice period from PLAN.md |
| Where the timeline lives | Project page | Page under Apps | Keep Apps: it works with any project |
| Scope | 16 features | | 8 days left: finish the five below, then take the next from PLAN.md |

**PLAN.md also needs a correction:** it says no rival is in telecom. A Devpost search on 12 Dec found
*Outage RCA Investigator* (telecom: finds the change that caused an outage) and *RackTwin* (data centre
maintenance clashes). Neither compares carrier notices. Our pitch is preventing the outage, so incident
linking should not be the headline.

## Suggested scope

1. Timeline with dragging
2. Paste a notice
3. Ticket panel: warning, source words, safe times
4. Rovo agent with three questions
5. Load demo data

Plus a small "add a circuit" form, so judges can use their own data. Next if we are ahead: hidden shared-cable
suggestions. Later: site diagram, JSM changes, incident linking, Confluence runbooks, MCP.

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
| Fri 18 | Connect everything. **No new features after tonight** | Rovo agent |
| Sat 19 | Bugs, loading and error states, dark mode | Ten-question agent test; judges' guide |
| Sun 20 | Production deploy | A stranger tests it on a clean site; search rivals again |
| Mon 21 | Record the video | Devpost page |
| Tue 22 | Submit by 10:30 PM IST | Check every link while logged out |

Person B also asks a network engineer for **one real quote** about carrier notices. Impact is our weakest score.

## The shapes we share

These let both of us work at once. Agree together before changing them.

**`readNotice({ text, icsFiles })`** in `src/ingest/read-notice.js`, by B.
`text` is the email, `icsFiles` is a list of file contents. Tries `parseMaintnote` first and uses AI only
when that finds nothing. Resolves to a list of notices:

```
{ provider, maintenanceId, circuitRefs: [], start, end, impact, status, sequence, source, problems: [] }
```

- Times are UTC milliseconds, or `null` when unclear.
- `sequence` is `null` for AI readings. `status` is `'CONFIRMED'` unless the email says otherwise.
  `checkReading()` does not return these two yet, so B adds them.
- Anything in `problems` means a person must review it. Never guess.

**`loadPortfolio()`** in `src/db/portfolio.js`, by A. Resolves to everything the screens need:

```
{ sites, parts, circuits, windows, freezes }
```

`demoPortfolio(Date.now())` in `src/demo/portfolio.js` returns exactly this shape **today**, so build against
it and swap in `loadPortfolio()` when it is ready.

Every screen and the agent pass that to `findBlackouts` and `findSafeWindows`, so the numbers always match.

## Rules

1. **Decisions go in `src/core` with a test.** AI only reads emails and writes wording. It never calculates.
2. **Never commit straight to `main`.** Make a branch, open a pull request, and let the other person look.
   Run `npm test` first. `main` must always deploy.
3. `manifest.yml` and `package.json` are the files we will collide on. Pull first, keep the change small, merge fast.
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
git checkout -b short-name-of-the-work
npm test
npm run deploy
git push -u origin short-name-of-the-work
```
