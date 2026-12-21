# Totality — agent guide

## What this is
A Forge app for Jira Service Management that warns a network operations team before carrier maintenance takes a site fully offline.
Stack: Atlassian Forge (Node 24), vanilla JavaScript, UI Kit, one Custom UI frame. Built for Codegeist 2026 (deadline 22 Dec 2026, 12:00 PM PT).
Write production-quality code: the app is installed into customer sites. Prefer the simplest solution.

## Repo map
- src/core — the decisions (parsing, lifecycle, clash engine, safe times, time zones); plain functions with tests
- src/db — Forge SQL tables, saving and loading; the only code that talks to the database
- src/ingest — from a ticket to a saved notice: the queue job, the Jira calls, reading and saving
- src/rovo — what the Rovo agent can call
- src/demo — made-up sites and maintenance, and the job that loads and removes them
- src/frontend/main-ui-kit — UI Kit screens (global page, issue panel)
- src/resolvers, src/*.js — backend handlers named in `manifest.yml`
- static/timeline — Custom UI draggable timeline, built by `scripts/build.mjs`
- test/ — `node:test` tests and fixtures
- docs/TEAM.md — current state, file owners, shared data shapes
- docs/decisions — why things are the way they are, one small file per decision

## Commands
- Install: `npm install`
- Verify (run before finishing): `npm test`, plus `forge lint` (0 errors) after changing `manifest.yml`
- Test one file: `node --test test/redundancy.test.js`
- Deploy (only when asked): `npm run deploy` (builds the timeline, deploys to your development environment)
- Release (only when asked): `npm run build`, then `forge deploy -e production`
- Install on a site: `forge install --non-interactive --site <url> --product jira --environment development`
- Logs: `forge logs -e development --since 15m`
- Run every `forge` command and `npm run deploy` from PowerShell, not Git Bash (see Gotchas)

## Golden rules
- Read `docs/TEAM.md` before changing anything
- Decisions go in `src/core` with a test. AI only reads emails and writes wording; it never calculates or picks times
- Tests are black box, written by a separate subagent (never a fork). Give it only the expected behaviour, function signatures and data shapes, not the code or the reasoning behind it, and tell it not to open the source file it tests
- AI means our Rovo agent. Don't add Forge LLM (`@forge/llm`): it bills us for every use
- Unclear input goes to a person (`problems`), never a guess
- Screens use only components from `@forge/react`: no `<div>`, no other React component libraries, never `@forge/ui`. The only exception is the `static/timeline` frame
- Prefer `.asUser()` in resolvers; with `asApp()` for a user, check their permission first
- Add a scope only when an API strictly needs it
- Don't add dependencies without saying why
- Never run `forge create` or `forge register`; never deploy with `--no-verify` unless asked
- Work directly on `main`: no branches or pull requests. Pull first, pass `npm test`, then push. Never force-push
- Never put API tokens or passwords in the project folder, chat or a prompt, and never commit `.env*`; the person logs in with `forge login` themselves
- To open an Atlassian site (Jira, Confluence, the developer console), use Claude in Chrome, where the person is signed in, not the built-in browser pane
- Fictional carriers only, no real names or logos

## Design principles (SOLID, for plain functions)
We write small modules, not classes. Simplest solution first: never add a layer "for later".
- **Single responsibility:** one file, one reason to change. `src/core` decides, `src/db` stores, `src/resolvers` checks permission and input, screens display
- **Open/closed:** add a case as a new entry in a table or a new file, not another `if` in working code
- **Liskov:** things that share a shape are interchangeable. `demoPortfolio()` and `loadPortfolio()` return the same fields
- **Interface segregation:** pass a function only what it needs (`circuits, windows`), never a whole context object
- **Dependency inversion:** `src/core` imports nothing from Forge. Pass in the clock, new IDs and the query function, so tests need no mocks

## How the app is judged
First pass/fail: fits the theme and really uses Forge. Then five criteria with equal weight (ties go to the first):
1. **Technological Implementation:** works when a judge tests it with their own data; not a wrapper or a hardcoded demo
2. **Design:** a complete product: loading, empty, error and no-permission states, not only the happy path
3. **Potential Impact:** solves a real problem for network operations leads, and the demo proves it
4. **Innovation/Idea:** different from what exists (shared parts, safe times)
5. **Presentation:** the video shows it working end to end and is easy to follow

Before building something, name the criterion it improves. If there is none, do not build it.

## Decisions (docs/decisions is our second brain)
- Before changing behaviour, read `docs/decisions/README.md` and the files it lists for that topic
- When a choice is made that the code cannot explain, save it in the same commit: one decision per file, `docs/decisions/<topic>.md`, 15 lines at most, plus one line in the index
- Format: **Decision** (one sentence) · **Why** · **Means** (what to do or not do) · **Date**
- Decision changed? Edit its file. Never keep two that disagree
- Only decisions people made. Open questions stay in `docs/TEAM.md`

## Conventions (only non-obvious ones)
- Vanilla, idiomatic JavaScript
- Verbose comments that an intermediate JavaScript developer new to Forge can follow
- Times are stored as UTC milliseconds; local time only when reading notices or showing screens
- Storage (Forge SQL, KVS) is called only from backend functions
- Simple Jira reads can go straight from the frontend with `requestJira` from `@forge/bridge`
- Every `key` in `manifest.yml` is unique, even between an action and its function; name an action's function `on-<action key>`
- Ask when a requirement is unclear; if Forge can't do something natively, propose the closest alternative
- The user loves puns: share a clever Forge one when it fits

## Definition of done
- `npm test` passes · tests added or updated · `forge lint` clean · status table in `docs/TEAM.md` updated · decision saved, if one was made

## Gotchas
- Git Bash finds the wrong `whoami`, so the Forge CLI fails to secure the saved login and deletes it: use PowerShell
- Plain `forge deploy` ships a stale or missing timeline: use `npm run deploy`
- New permissions create a major version: the deploy stops until a person agrees to `--approve MAJOR_VERSION_RULE`, and each site then needs `forge install --upgrade`. Let the person run both, because it grants the permissions
- `forge tunnel` hot-reloads code, but a `manifest.yml` change needs a redeploy and tunnel restart
- In a service project, `mypermissions` says yes to people who cannot edit the ticket: use `canEditTicket()` in `src/resolvers/permissions.js`
- There is no UI Kit `Table`: use `DynamicTable`
- `--non-interactive` only on `deploy`, `environments` and `install`
- `PLAN.md` and the code differ in places: check "Decide together first" in `docs/TEAM.md`
- `manifest.yml` and `package.json` cause merge conflicts: pull first, keep changes small

## Read more
- Design: PLAN.md · State and ownership: docs/TEAM.md · Decisions: docs/decisions/README.md · Overview: README.md
