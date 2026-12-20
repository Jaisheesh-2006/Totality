# Submission pack

Everything needed for Phase 14 in one place. Written 20 Dec 2026.
**Deadline:** Tue 22 Dec, 12:00 PM PT (01:30 AM IST, Wed 23 Dec). **We submit by 10:30 PM IST on 22 Dec.**

Scope at submission: phases 0 to 7. Phases 8 to 12 (incidents, hidden shared parts, site diagram, JSM changes,
Confluence runbook) are not built, so nothing below shows or promises them. They go under "What's next".

## 0. What the official rules require (read 21 Dec)

From https://codegeist2026.devpost.com/rules:

| Required | Rule |
|---|---|
| **Demo video** | Yes. Shows the app's features working, "through a comprehensive demonstration". Under 5 minutes (judges may stop at 5:00). **Public** on YouTube (not unlisted), link on the form |
| Video content | No third-party trademarks, logos or copyrighted music without permission. In English, or with an English translation |
| Installation link | Judges must be able to install it on their own test site, and it must work as the video and text say |
| Form | Every required field on Devpost's "Enter a Submission" page, the category, and the bonus prize with its write-up |
| Deadline | Tue 22 Dec 2026, 12:00 PM Pacific = **Wed 23 Dec, 01:30 AM IST**. No changes after it |
| Prizes | At most one main prize and one bonus prize per entry |

Judging runs 5 Jan to 3 Feb 2027, so **keep the production app and the link working until at least 3 Feb**.
A Devpost draft can be saved and edited any time before the deadline: start the form early.

## Recording the video

- **Tool:** Clipchamp, built into Windows 11 (Start → Clipchamp → Record → Screen and microphone). It records, trims and exports to YouTube. Windows' own Snipping Tool can also record the screen.
- **Before recording:** production install, demo data loaded, browser zoom 110 to 125 %, notifications off, close other tabs, no email addresses or names of real people visible.
- **Record in short takes**, one per row of the script, then join them. Rehearse each take once.
- **Voice:** read the "Say" column slowly. A clear voice matters more than a fancy edit. Add subtitles (YouTube can generate them; check them).
- **Music:** none, or a track from the YouTube Audio Library that allows use.
- **Upload:** YouTube → Visibility **Public**. Title "Totality: see carrier maintenance take a site dark, before it happens". Check it plays while logged out.

## 1. Release checklist

| # | Step | Who | Done |
|---|---|---|---|
| 1 | `npm test` passes, `npm run build`, then `forge lint` shows 0 errors | either | |
| 2 | `npm run deploy` to development, then `forge install --upgrade` on your own site | A | |
| 3 | Smoke test below passes on development | A | |
| 4 | `npm run build`, then `forge deploy -e production --approve MAJOR_VERSION_RULE` | A (owner) | |
| 5 | Developer console → the app → **Distribution** → turn sharing on → copy the installation link | A (owner) | |
| 6 | A stranger installs from the link on a clean site and follows the judges' guide without help | B | |
| 7 | Record the video from the production install | A | |
| 8 | Devpost page, bonus write-ups, link check while logged out, submit | B, then A checks | |

Do **not** add a licence to the manifest or submit this app to the Marketplace: either one turns the installation link off.

### Smoke test (development, then production)

1. Install on a site with no Totality data. The empty screen says what to do.
2. **Load demo data.** On an empty site the headline reads **1 dark, 1 possibly dark, 5 last-path hours** (it adds to any data already there).
3. Open the Pune ticket. Verdict, reason and source words are right.
4. Drag CHG-55120 off Pune's dark band. The red clears and the headline says 0 dark. Reset.
5. Pick a safe time. Re-check it on the timeline: it really is safe.
6. Paste a reschedule, then a cancellation. The window moves, then clears.
7. Paste an unclear notice. It asks for review, and correcting it works. On the free-text demo ticket, press **Read this notice**.
8. **Your own data:** add a site with two circuits and paste two overlapping notices. The site turns dark.
9. On the CHG-55120 ticket, press **Check the carrier's reply**. Only the third time fits. Save the draft. Ask Rovo "Which sites go dark next week?" It matches the timeline.
10. Steps 2 to 4 again in dark mode, and with the keyboard only.
11. **Remove demo data.** Your own site from step 8 is still there.

## 2. Judges' guide (paste into Devpost)

**You need:** a Jira site with Jira Service Management, where you are a site admin. Rovo is on for Codegeist judging sites.

1. Install Totality from the installation link and approve its permissions.
2. Open **Apps → Totality**. On the **Notices** tab, choose a service project for notices (a test project is best: demo tickets are real tickets).
3. Press **Load demo data**. In under a minute the headline reads **1 dark, 1 possibly dark, 5 last-path hours**.
4. On the **Timeline** tab, click the red band on **Pune**. Both carriers work on the same night, so the store has no internet for 2 hours.
5. **Drag** the Bluepeak window (CHG-55120) away from the band. The red disappears and the headline drops to 0 dark. Nothing is saved until you choose to.
6. Look at **Leeds**: only one carrier sent a notice, but both lines run through the same duct, so the site is *possibly dark*.
7. Open the demo ticket for **CHG-55120** and press **Check the carrier's reply**. The carrier offered three times: the agent shows the first is dark, the second falls in the sales freeze and the third fits. Save the draft (an internal comment). Add your own public reply with other times and press it again.
8. Open the free-text demo ticket and press **Read this notice**. Rovo reads it and shows the exact words each fact came from.
9. **Try your own data:** on **Your network**, add a site with two circuits from different carriers. On **Notices**, paste one notice per circuit with overlapping times. Your site turns dark.
10. Press **Remove demo data** when finished. Your own site stays.

**Optional setup**
- *Email:* connect the service project's email channel; carrier emails then become tickets and are read automatically. The paste box does the same without email.
- *Rovo:* open Rovo chat and pick the **Totality** agent, or choose it from a ticket's **Agents** menu.
- *MCP (preview):* a site admin allows outside MCP access for the app, then any MCP client can ask `check-risk`.

## 3. Devpost text

**Name:** Totality
**Tagline:** See totality coming before your site goes dark.
**Category:** Apps for Specialized Industries. **Bonus:** Best Agents (Rovo). One entry wins at most one bonus, so this is the only one we write up.

### Inspiration
Companies buy internet from two carriers so a store, clinic or branch never goes offline. Each carrier emails its own
maintenance notice and nobody compares them. Some nights both lines are switched off together. Sometimes the two
"different" lines run through the same duct, so one carrier's work takes down both.

### What it does
- Reads every carrier maintenance notice that reaches Jira Service Management: the industry's standard calendar format exactly in code, and free-text emails with Rovo, which must quote the words it used.
- Knows each site's circuits and the physical parts they share, and shows on one timeline every moment a site is **dark**, **possibly dark** or down to its **last path**.
- Lets you drag a window to see the red disappear, computes safe times that respect every site's night hours and freezes, and drafts the reply to the carrier.
- A Rovo agent tests the times a carrier offers in a messy reply, one by one, and never calls an unsafe time safe.

### How we built it
A Forge app on Forge SQL, triggers, an async queue, scheduled jobs, a UI Kit global page and issue panel, one Custom UI frame for the draggable timeline, and a Rovo agent with five actions, a skill and an MCP tool. Notices arrive through the JSM email channel or a paste box. Every screen and the agent call the same tested engine, so the numbers always match. Nothing leaves Atlassian, and we use Rovo instead of Forge LLM so judges' usage is never billed to a third party.

### Why you can trust it
AI copies facts and quotes them; code decides. A fact whose quote is not in the email, an unclear time zone such as "IST", or a clock change goes to a person instead of being guessed. A change read by AI waits for a person's **Confirm**.

### Numbers
- 403 automated tests. The engine was compared with a separate hour-by-hour check on 2,000 random networks: 243,408 site-hours, 0 differences.
- 600 suggested safe times re-checked independently: 0 unsafe.
- The agent: 15 hand-run cases on a real site, 14 right on the first try, 15 after one fix, and no unsafe time ever called safe. We wrote these cases ourselves, so they show that it works, not a measured accuracy.

### Challenges
Carriers rarely say which part they touch, so we built two levels of certainty instead of pretending to know. Time zones and clock changes in free-text emails. Notices that arrive twice, late or out of order under one reference.

### What's next
Linking incidents to the maintenance that likely caused them, suggesting shared parts nobody recorded from past events, a site diagram, blocking internal JSM changes that would take a site dark, and a runbook page per night.

### Best Agents write-up
The Totality agent has one job that needs language: reading a carrier's reply. The AI finds each offered time and quotes it; code checks every quote against the real reply, tests each time against every site, freeze and night window, and picks the best. Unclear offers become a question to the carrier, never a guess. Five actions (`get-notice-text`, `read-notice`, `check-risk`, `check-times`, `save-draft`), a reusable `rovo:skill` for carrier replies, and the same `check-risk` answer through MCP. It works from Rovo chat or from a ticket's Agents menu.

## 4. Video script (under 5 minutes, public on YouTube)

Record on the production install. Made-up carriers only, no logos, no copyrighted music.

| Time | Shot | Say |
|---|---|---|
| 0:00 | Two carrier emails side by side | "Pune has two carriers so it never goes down. This week, it will. Nobody compared these two emails." |
| 0:20 | A standard notice email arrives as a JSM ticket; the panel says **Dark** | "Totality reads the notice the moment it lands. Standard notices are read exactly, with no AI." |
| 0:45 | Free-text ticket → **Read this notice** → source words | "A messy email is read by Rovo, which must quote every fact. Anything unclear goes to a person." |
| 1:10 | Timeline: headline, click Pune's red band | "Across every site, one night goes fully dark. Here's why Pune goes dark, and for how long." |
| 1:35 | Leeds, possibly dark | "Leeds got one notice. But both lines share a duct, so it might go dark too." |
| 2:00 | CHG-55120 ticket → **Check the carrier's reply** | "The carrier offers three other times. The agent tests each one: dark, in the sales freeze, fits." |
| 2:40 | Save the draft; drag the bar to that time; red disappears | "The reply is drafted for us to send. Drag the window, and the red is gone." |
| 3:05 | Reply with "IST" → agent asks which zone | "IST could mean three zones. It asks instead of guessing." |
| 3:25 | Rovo chat: "Which sites go dark next week?" | "Same answer in Rovo, and through MCP, because it's the same engine." |
| 3:45 | Your network: add a site, paste two notices, dark | "Not a demo trick: your own site, your own notices." |
| 4:10 | Architecture slide, test numbers | "AI copies and quotes; code decides. 403 tests, zero unsafe times. Nothing leaves Atlassian." |
| 4:35 | Logo | "See totality coming. Totality." |

## 5. Still open

- **A real quote** from a network engineer (Person B). Impact is our weakest score. If none arrives, leave it out rather than invent one.
- **Search Devpost for rivals** once more on 21 Dec and correct any claim above.
- **Install link test** by someone who has not seen the app.
