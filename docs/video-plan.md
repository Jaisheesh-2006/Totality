# Phase 14: the video

**Length: 4:52.** The rules say less than five minutes, and judges may stop watching at five. No page of the contest mentions three minutes. Above 4:55, cut something.

## 1. What the rules ask (read again on 21 Dec 2026)

- Less than 5 minutes, public on YouTube, link on the Devpost form.
- Shows the real app working in the Atlassian product. What the video shows must also work when a judge tries it.
- Shows the parts that count for the bonus prizes, and says how we use Forge.
- No logos or names of other companies, and no copyrighted music.
- English.
- Nothing on the pages we read forbids an AI voice.

The five criteria count 20% each. A tie is decided by the first one, Technological Implementation.

| Criterion | What judges ask | Where the video answers |
|---|---|---|
| Technological Implementation | Real and not trivial, no hardcoded demo path | Scenes 2, 4, 8, 10 |
| Design | One complete product | Scenes 3, 5, 7 |
| Potential Impact | A real problem, for a named user | Scenes 1, 3, 6 |
| Innovation | Different from what exists | Scenes 4, 5 |
| Presentation | End to end, easy to follow: what, who, why | The whole order, and scenes 1 and 11 |

## 2. How projects win

Atlassian does not publish reasons, so these are our conclusions from the 2024 and 2025 winners and from two articles about judging.

- **One narrow job for one named user.** FleetOps (fleet incidents) won Specialized Industries in 2025, YardMaster (truck yards) came second. So we say "network operations teams", never "teams".
- **The main prize and the agent prize go together.** Five of the six Best Rovo Apps in 2025 also reached the top three of their category. So the agent gets the longest scene.
- **It lives inside the daily work.** Every scene is in Jira, on a ticket or next to it.
- **Say what it is and for whom at once**, and show it working in the first minute. No slides, no list of technologies.
- **One story from start to end.** Smaller features get one sentence.

## 3. Prizes we aim for

One entry can win at most one main prize and one bonus prize.

| Prize | Amount | Our plan |
|---|---|---|
| **Apps for Specialized Industries** | $15,000 / $8,000 / $5,000 | The main target |
| **Best Agents** | $1,500, six winners | Main bonus target. Scene 4 |
| **Best app with Atlassian MCP** | $1,500, six winners | Enter it too: a second chance at the one bonus. Scene 9 |
| Teamwork Graph | $1,500, six winners | No: we do not use it |
| Marketplace app | $1,500, six winners | No: submitting this app there turns off the judges' link |

## 4. All features, most important first

| # | Feature | Why judges care | Scene |
|---|---|---|---|
| 1 | **Finds when a site goes dark**: compares the maintenance of all carriers, and separates "dark" from "possibly dark" | The problem itself | 1, 2, 3 |
| 2 | **The agent tests the times a carrier offers**, and drafts the answer | Agent prize, innovation | 4 |
| 3 | **Shared cables**: knows which lines share a part, and finds hidden ones from past outages | Our most original idea | 5 |
| 4 | **Timeline**: every site and line, and dragging work to see what changes | Design | 3 |
| 5 | **Safe times**: checked against every site, change freeze and allowed hours, with a draft email | The solution, not only a warning | 3 |
| 6 | **The verdict on the ticket**: dark or safe, why, and which words it used | Trust, real use of JSM | 2 |
| 7 | **Reads carrier emails**: the standard format by itself, plain English with the agent, and every quote is checked | Technology | 2 |
| 8 | **Jira stops an unsafe change** of your own team | Prevention in the real workflow | 6 |
| 9 | **Your own network and notices**: forms, CSV import, pasting | Not a hardcoded demo | 8 |
| 10 | **Outside AI tools (MCP)** get the same answers | Second bonus prize | 9 |
| 11 | **Site diagram** with a time slider | Makes the reason easy to see | 5 |
| 12 | **Incidents** point to the maintenance that likely caused them | Complete product | 7 |
| 13 | **Runbook** in Confluence with one click | Complete product | 7 |
| 14 | **Questions in the Rovo chat**, such as "Which sites go dark?" | Agent prize | Devpost text |
| 15 | **Reschedules, cancellations and duplicates** update the same maintenance | Technology | Devpost text |
| 16 | **A person can correct or confirm**, and unclear notices wait in a review queue | Trust | Devpost text |
| 17 | **Demo data** with one click, removed with one click | Judges can start at once | Devpost text |
| 18 | **Dark mode, keyboard, and clear empty and error screens** | Design | Devpost text |

## 5. Minute by minute

Before each new feature, a slide fills the screen for **2 seconds**. The slide is silent and is part of the scene's time, so the video stays at 4:52. The voice starts when the slide goes.

| Time | Scene | Slide (first 2 seconds) | Then on screen |
|---|---|---|---|
| **Minute 1** | | | |
| 0:00–0:25 | 1. The problem | None: start with the red band at once | Timeline with the red band on Pune. Slow zoom. The name Totality appears on "This is Totality" |
| 0:25–0:55 | 2. On the ticket | **The warning, on the ticket** | Ticket CHG-55120: the panel with **Dark**, then "What we read". Cut to the free-text ticket: **Read this notice**, **Confirm selected** |
| **Minute 2** | | | |
| 0:55–1:27 | 3. Timeline | **See it. Move it.** | Headline, click the red band, drag CHG-55120, red goes, headline shows 0 dark. Then **Find safe times** |
| 1:27–2:22 | 4. The agent | **The role of the agent** | The carrier's comment, **Check the carrier's reply**, the three results, the save card, the internal comment. Last 10 s: a new reply with "IST", and the question the agent writes |
| **Minute 3** | | | |
| 2:22–3:02 | 5. Hidden cables | **The cable nobody knew about** | Leeds diagram and its slider. Then the Austin card, **They share a part**, and 5 becomes 7 |
| **Minute 4** | | | |
| 3:02–3:27 | 6. Jira says no | **Jira stops the unsafe change** | The change ticket, the step fails with Totality's message. The time is moved back, the step works |
| 3:27–3:47 | 7. Incident and runbook | **Ready for the night** | Incident panel with its likely cause. **Approve and create runbook**, then the Confluence page |
| 3:47–4:12 | 8. Your own data | **Now with your own data** | CSV import of Bergen, paste two notices, Bergen turns red |
| **Minute 5** | | | |
| 4:12–4:27 | 9. Outside AI tool | **The same answer, outside Jira** | A plain window with the question and the answer, next to the timeline with the same headline |
| 4:27–4:42 | 10. Why trust it | None: the captions do this job | Four short captions over the timeline: Built on Forge · No data sent to outside servers · Code decides, not AI · 600 networks, 0 differences |
| 4:42–4:52 | 11. Close | None | Red band, then green. "Totality. See totality coming before your site goes dark." |

**The slides:** one dark background, the title in large white letters, the Totality icon small in a corner. Nothing else: two seconds is enough for about six words. All eight look the same, and they appear and go without animation.

## 6. The script for ElevenLabs

Make one audio clip per scene, so one scene can be changed without the others. Paste only the text inside each box. Numbers and short names are written the way they must sound.

### Scene 1 · 0:00–0:25
```voice 25
This store in Pune pays two internet carriers, so that it never goes offline. This week, it will. Both carriers planned work for the same night, in two separate emails, and nobody compared them. This is Totality, for network operations teams in Jira Service Management. It warns you before carrier maintenance takes a site dark.
```

### Scene 2 · 0:25–0:55
```voice 30
A carrier notice arrives as a ticket. Totality reads the standard format by itself, and answers right there. Pune store goes dark. It shows when, why, and which words it used. This other email is plain English. Press Read this notice, and our Rovo agent copies the facts and quotes its source. Code checks every quote against the email, and a person confirms.
```

### Scene 3 · 0:55–1:27
```voice 32
Here is every site, for the next fourteen days. One dark. One possibly dark. Click the red, and you see why. For two hours in the night, both lines are down. Now drag one job to another night. The red is gone, and the count drops to zero. Or let Totality find safe times, checked against every site, every change freeze, and the hours each site allows.
```

### Scene 4 · 1:27–2:22
```voice 55
But a carrier does not always accept the time you want. Here, the carrier replies with three other times, in an ordinary comment. One click. Check the carrier's reply. The agent finds the three offers in the text. Then our code tests each one against the whole network. The first one still takes Pune dark. The second one falls inside the store's sales freeze. The third one fits. Rovo asks before it saves anything, and the answer becomes a private draft. A person sends it. And if a time zone can mean two different things, the agent does not guess. It writes the question to send back. The A.I. reads and writes. It never decides what is safe.
```

### Scene 5 · 2:22–3:02
```voice 40
Two carriers do not always mean two separate paths. In Leeds, only one carrier planned work. But both lines run through the same duct, so the site is possibly dark. Move the slider, and watch it happen. In Austin, nobody had told us about a shared cable. Totality noticed that two lines, from two carriers, went down together three times. It does not decide. It asks. One click, and the next two weeks are calculated again. Seven hours on the last line, instead of five.
```

### Scene 6 · 3:02–3:27
```voice 25
Your own team can cause the outage, too. This router change in Austin was moved to an hour when the other two lines are down. Try to move it forward, and Jira says no. It names the site, the time, and both carriers. At a safe time, the same step goes through.
```

### Scene 7 · 3:27–3:47
```voice 20
When a line does go down, the new incident already points to the maintenance that likely caused it. And for the planned night, one click writes the runbook in Confluence, with the times, the lines, and the checks.
```

### Scene 8 · 3:47–4:12
```voice 25
This is not only a prepared demo. Here is a new office in Bergen, imported with its two lines. Now I paste two new notices, from two carriers. The same code reads them. And Bergen turns red, for exactly the hour when both jobs overlap. You can try this with your own sites.
```

### Scene 9 · 4:12–4:27
```voice 15
The same answers work outside Jira. If an admin allows it, another A.I. tool can ask through the Atlassian M.C.P. server, and it gets the same numbers.
```

### Scene 10 · 4:27–4:42
```voice 15
Totality runs on Atlassian Forge, and sends no data to outside servers. We compared its risk engine with a second calculation, on six hundred random networks. Not one difference.
```

### Scene 11 · 4:42–4:52
```voice 10
Two emails. Two carriers. One dark store. See totality coming, before your site goes dark.
```

### ElevenLabs settings

- **Use a paid plan.** The free plan forbids commercial use and wants "elevenlabs.io" in the title. An entry for prize money is a risk on it.
- **Model:** Multilingual v2. It has a speed setting and exact pauses. Version 3 and 4 have neither.
- **Voice:** one calm, clear voice for everything. Speed 1.0, stability about 50 to 60%.
- **Pauses:** add `<break time="0.7s" />` where the screen needs a moment, two or three per scene at most.
- **Listen to scene 1 first.** If "Pune" sounds wrong, type "Poo-nay" in the voice text. Keep "Pune" in the captions.
- **Too long?** Raise the speed to 1.05 before you cut words.

## 7. Recording

**Who records needs**

- [ ] This file. Send it directly: the repository is private.
- [ ] A sign-in to the Jira site, as a Jira admin, with access to the service project and to Confluence. Owning the app in the developer console is not needed for the video.
- [ ] A screen recorder. Claude can click through the scenes in Chrome, make the slides and captions, and put the clips together, but a person records the screen and checks the result.
- [ ] A paid ElevenLabs account.

**Another site instead?** Install from the link, then set up Rovo, Confluence and the change rule first ([judges' guide](judges-guide.md), sections 1 and 5). That takes longer, but it also tests the link.

**Before you start**

- [ ] Delete the Oslo test site, so the headline is exactly **1 dark · 1 possibly dark · 5 last-path hours**.
- [ ] Load fresh demo data on the day of recording. Record everything within two and a half hours: the maintenance behind the incident ends three hours after loading.
- [ ] Hide the Jira sidebar, because it shows the logos of other companies. Hide bookmarks, the email address and notifications. Light theme, 1920 × 1080, browser zoom 110 to 125%.
- [ ] No name or logo of another AI tool in scene 9: show only the question and the answer.

**Record in this order.** It is not the order of the video: some scenes change the numbers.

1. Scenes 1 and 3. Press **Reset** after dragging.
2. Scene 2, scene 4, then the "IST" reply for the end of scene 4: a public reply with "How about Tuesday 29 December, 11 pm IST?"
3. Scene 5: Leeds first, then Austin. Now it says 7 hours.
4. Scene 7, scene 6.
5. Scene 9, with the timeline as it is now.
6. Scene 8 last: Bergen adds a second red site.

**Waiting time** (Rovo, new tickets) may be cut or played faster. Show "sped up" on the screen when you do that.

### Text to paste in scene 8

Do not use the Oslo example of the judges' guide: its notices were already cancelled on this site. This text is for a recording on 22 December. On another day, change both dates to the day after.

```
site,time zone,allowed from,allowed to,carrier,reference,shared parts
Bergen office,Europe/Oslo,22,6,Northwind Fiber,NW-BER-100,
Bergen office,Europe/Oslo,22,6,Harbor Networks,HN-BER-200,
```

```
BEGIN:VCALENDAR
BEGIN:VEVENT
SUMMARY:Planned maintenance MX-7101
DTSTART:20261223T100000Z
DTEND:20261223T120000Z
SEQUENCE:0
X-MAINTNOTE-PROVIDER:Northwind Fiber
X-MAINTNOTE-MAINTENANCE-ID:MX-7101
X-MAINTNOTE-OBJECT-ID:NW-BER-100
X-MAINTNOTE-IMPACT:OUTAGE
X-MAINTNOTE-STATUS:CONFIRMED
END:VEVENT
END:VCALENDAR
```

```
BEGIN:VCALENDAR
BEGIN:VEVENT
SUMMARY:Planned maintenance HBR-7102
DTSTART:20261223T110000Z
DTEND:20261223T130000Z
SEQUENCE:0
X-MAINTNOTE-PROVIDER:Harbor Networks
X-MAINTNOTE-MAINTENANCE-ID:HBR-7102
X-MAINTNOTE-OBJECT-ID:HN-BER-200
X-MAINTNOTE-IMPACT:OUTAGE
X-MAINTNOTE-STATUS:CONFIRMED
END:VEVENT
END:VCALENDAR
```

## 8. Editing and upload

- [ ] Captions on the whole video: many people watch without sound.
- [ ] No music, or a quiet track from the YouTube Audio Library that is free to use.
- [ ] If it is too long, cut in this order: the "IST" end of scene 4, scene 10, the slider in scene 5. Keep the slides at 2 seconds: eight slides of 3 seconds would add 8 seconds.
- [ ] YouTube: **Public**, title "Totality: see your site go dark before it does". Open the link while signed out.
- [ ] Upload early: YouTube needs time to process a video.

**Impact is our weakest score.** One real sentence from a network engineer, with permission, is worth more than scene 10: put it there as a caption and read it out. Never make one up.

## 9. Claims, and what proves them

| Claim | Proof |
|---|---|
| 1 dark, 1 possibly dark, 5 last-path hours; 0 dark after the drag; 5 becomes 7 | Replayed through the app's code for a recording on 22 Dec, and seen on production on 21 Dec |
| First offer dark, second in the freeze, third fits | Seen on production on 21 Dec |
| The agent asks when a time zone is unclear | Case 3 in [agent-test.md](agent-test.md), 17 Dec |
| Jira stops the unsafe change and allows the safe one | Both seen on production on 21 Dec |
| Bergen turns red for one hour | Replayed through the app's code. Not yet done on production |
| MCP gives the same numbers | Compared on production on 21 Dec |
| 600 random networks, no difference | `test/random.test.js`, part of `npm test` |

Never say "first", "only", "predicts" or "AI decides".

## Sources

[Rules](https://codegeist2026.devpost.com/rules) · [Overview](https://codegeist2026.devpost.com/) · [Updates with video tips](https://codegeist2026.devpost.com/updates) · [2025 winners](https://www.atlassian.com/blog/developer/meet-the-winners-of-codegeist-2025-atlassian-williams-racing-edition) · [2024 winners](https://www.atlassian.com/blog/developer/codegeist-2024-winners) · [Notes from a judge](https://dev.to/kurbaitaev/what-judges-actually-score-notes-from-a-year-of-hackathon-judging-3p4l) · [Pitching your app](https://www.revenuecat.com/blog/engineering/how-to-win-shipaton-part-4-pitching-your-app) · [ElevenLabs licence](https://elevenlabs.io/docs/help-center/legal/can-i-publish-the-content-i-generate-on-the-platform) · [ElevenLabs pauses](https://elevenlabs.io/docs/eleven-creative/playground/text-to-speech)
