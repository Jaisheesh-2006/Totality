# Totality

**See totality coming before your site goes dark.**

*In a total eclipse, "totality" is the moment everything goes dark because two things line up. Here, two carriers' maintenance windows line up, and a site goes totally dark.*

A Forge app for Jira Service Management (JSM). Codegeist 2026, Specialized Industries track (telecom / network operations).

- **What:** reads carrier maintenance notices in JSM. Knows each site's circuits and the hidden parts they share. Shows every moment a site loses its last working path, and suggests safe times to move the work to.
- **Why:** carriers send notices separately and nobody cross-checks them. Two "redundant" circuits can be down together, or can secretly share one last mile, and the site goes offline.
- **How:**
  - Standard iCal notices are parsed exactly and automatically. Free-text ones are read by our Rovo agent with one click, and it shows its source words.
  - A deterministic engine with notice lifecycle tracking.
  - A redundancy timeline, a site diagram and what-if dragging.
  - JSM change and incident links.
  - A Rovo agent, MCP, and Confluence runbooks.

The full build plan (rules, Atlassian mapping, feature priority, tests, design and presentation) is in [PLAN.md](PLAN.md).

## Getting started

[docs/TEAM.md](docs/TEAM.md) says what is built, who does what, and which decisions are still open.

You need Node 24 (not 26) and the Forge CLI (`npm install -g @forge/cli`).

```
npm install
npm test
forge login
npm run deploy
forge install
```

`npm run deploy` builds the timeline first, then deploys to your own development environment.
