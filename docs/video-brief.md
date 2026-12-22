# Video brief for Sumit

What we learned from the PayPal AI Hackathon, and how to cut the Totality video so it stands out.
Read this first, then use [video-plan.md](video-plan.md) for the footage, the ElevenLabs script and the recording steps.
Where this brief and video-plan.md disagree on order or timing, follow this brief.

**Due today, 22 Dec 2026, 12:00 PM PT (our cut-off: 10:30 PM IST). Maximum length: 4:00.**

## 1. Why this matters

Thousands of projects are entered. Judges cannot install and test every one.
Most of them decide from **the video and the first screen of the Devpost page**, and only test the ones that stand out.
So the video decides whether anyone looks closer. But it can only show what really works: the rules say the app must work as the video shows it.

## 2. What we learned from Niryat

Niryat (our PayPal AI Hackathon entry) was well built and won nothing. 20 of about 4,787 entries won, most of them solo, so it was not effort or team size.

| Winners | Niryat |
|---|---|
| The platform was **how the idea worked**: most were built on a PayPal hold | PayPal was only where the data came from |
| **One person, one story** ("Rose, 78, and her daughter Maya") | 15 features in a list |
| **One proof number**: "caught 29 of 29 scams" | Proof about how it was built (tests, CI), which judges don't score |
| A pain anyone feels in **5 seconds** | Needed knowledge of Indian tax terms |
| **AI did the hard part**, with a clever safety rule | "Every feature still works without AI" |
| Judges saw it work in **one click** | Many pages and a separate login |

**The lesson:** one idea that needs the platform, told as one person's story, proved with one number.

## 3. How the winning video was built

First prize, Hold On (2:54). It protects an older person from scams by putting her payment on a PayPal hold until family agrees.

| Time | Part | What happens |
|---|---|---|
| 0:00–0:40 | **Hook** | A fake "grandson" voice asks for bail money. Twist: the voice was made by AI. One real statistic. Then the insight: fraud checks only stop payments you didn't make. **No product yet.** |
| 0:40–1:19 | **One story, start to end** | She taps send, the app places a PayPal hold, her daughter gets an AI summary, taps Block, PayPal cancels it |
| 1:19–1:47 | **Two quick extras** | Normal payments go straight through. AI shopping agents pay through it too |
| 1:47–1:58 | **Sponsor tool and design** | One sentence each |
| 1:58–2:33 | **Under the hood** | 3 slides: every step is a PayPal API · the key idea · the AI rule and the number (29 of 29) |
| 2:33–2:54 | **Close** | Why it matters, then "try it, no sign-up, 60 seconds" |

What to copy:
1. **The first 30–40 seconds are only the problem.** The product appears when the viewer already feels the pain.
2. **One person and one action carry the whole video.**
3. **Say the platform's name at the moment it does the work**, not in a list at the end.
4. **Technical part: about 30 seconds, 3 slides.** Their key-idea slide said: "Authorize now, capture later — for a person."
5. **Short spoken lines, one idea each, with captions.**
6. **End with something to do.**
7. **Music tells the story** (section 6).

## 4. The Totality cut: 9 parts, 5 feature scenes, 4:00

Our current plan has 11 scenes at 4:52. That is a feature tour. Most footage can be **re-used and re-cut**, not re-recorded.

| # | Time | Part | Feature scene? | Footage (scene numbers from video-plan.md) | Music |
|---|---|---|---|---|---|
| 1 | 0:00–0:35 | **Hook: the problem** | No | **New voice.** Two carrier emails arrive, then the red band on Pune | Tense |
| 2 | 0:35–1:05 | **See it**: the verdict on the ticket | Yes | Scene 2, first half: CHG-55120, **Dark**, "What we read" | Switch to calm |
| 3 | 1:05–1:35 | **Move it**: drag, then safe times | Yes | Scene 3 | Calm |
| 4 | 1:35–2:00 | **Jira stops it** | Yes | Scene 6. Moved up: this is our "ship with confidence" moment | Calm, one beat of silence when Jira refuses |
| 5 | 2:00–2:45 | **Rovo agent** (Best Agents prize) | Yes | Scene 4, plus the free-text "Read this notice" from scene 2 | Calm |
| 6 | 2:45–3:05 | **Outside AI tool / MCP** (MCP prize) | Yes | Scene 9 | Calm |
| 7 | 3:05–3:20 | **Montage: it's a full product** | No | 4 shots, about 3–4 s each, captions only (see below) | Calm, a little louder |
| 8 | 3:20–3:45 | **Under the hood** | No | 3 slides (see below) | Low |
| 9 | 3:45–4:00 | **Close** | No | Red band turns green, then the try-it line | Calm, rising to the end |

**Why only 5 feature scenes?** Judges watch many videos in a row and remember one story and about three moments. Each extra narrated feature makes the first three easier to forget. Scenes 5 and 6 are there because the rules say the video must show **any bonus prize specifics**.

**Why a montage, then?** It asks the judge to remember one thing: "there's more". Two criteria reward that: Design ("a complete, coherent product") and Technical ("not a single hardcoded demo path"). No narration per shot, one spoken line over all of it: *"And it's a full product, not a demo."*
Montage shots, in this order:
1. **Hidden shared cable** (Austin, 5 becomes 7 hours). Caption: *Finds cables nobody told you about*. This is our most original idea, so it goes first
2. **Incident points to its likely cause**
3. **One-click runbook in Confluence**
4. **CSV import of your own sites** (only show Bergen turning red if it has been done on production; it hasn't yet)

**If the cut runs over 4:00:** shorten the montage first, then the slides. Never cut the hook or scenes 2–4.

### The 3 slides (part 8)
1. **Flow:** carrier email → JSM ticket → Totality's engine → Jira workflow gate
2. **Key idea:** *Jira's workflow check, turned into an outage gate.* (Or: *The carrier becomes a JSM customer, so its reply is tested before anyone answers.*)
3. **The number:** *15 of 15 agent tests. 0 unsafe times called safe, even when told to ignore its rules.* Small text under it: *our own test set* and *600 random networks, 0 differences*

## 5. Voice: new and changed lines

Keep the ElevenLabs settings in video-plan.md. Short sentences, one idea each.

**Hook (new, about 35 s):**
> Two in the morning. The Pune store goes offline.
> But it pays two internet carriers. That was the whole point.
> Both carriers planned maintenance for the same night. In two separate emails. Nobody compared them.
> Monitoring tells you after a site goes dark. *(pause)* Totality tells you before.

Switch the music exactly on "Totality tells you before."

**Start of part 2:** keep scene 2's voice, but start from "A carrier notice arrives as a ticket."

**Start of part 4 (Jira):** keep scene 6's voice. It now follows the drag, so it reads naturally: "Your own team can cause the outage, too."

**Part 9, close (new, about 15 s):**
> Two emails. Two carriers. One dark store, caught in time.
> Totality, for Jira Service Management. Install it, load the demo, and see it in one minute.

**Rules for every line:**
- Say "Jira" or "Rovo" at the moment it does something ("Jira says no", "Rovo reads the email"), not in a list.
- Never say "first", "only", "predicts" or "AI decides".
- No statistic we can't source. Don't make one up.
- **Remove "sends no data to outside servers"** (scene 10 voice and caption). It stops being true once an admin turns on MCP, which part 6 shows a minute earlier.

## 6. Music

The music should follow the story: **the problem feels tense, the solution feels calm.**

| Part | Music | Volume |
|---|---|---|
| Hook (0:00–0:35) | Tense, suspenseful: low pulse or strings | Clear but under the voice |
| The switch | Change exactly on "Totality tells you before." A short silence before the new track works well | — |
| Scenes 2–6 | Calm, steady, positive. Nothing with lyrics | Low, about −20 dB under the voice |
| Jira refusing (part 4) | Drop the music for one beat as the error appears | Silent for about 1 s |
| Montage | Same calm track, slightly louder | A little up |
| Slides | Same track | Lowest, so the number is heard |
| Close | Calm, rising to the end | Up at the last line |

- **Only royalty-free or licensed music**, for example the YouTube Audio Library (free to use). No third-party copyrighted music: the rules ban it, and YouTube may mute the track.
- Keep captions on the whole video: many judges watch without sound.

## 7. Checklist before upload

- [ ] Under 4:00 (aim for 3:50: voice always runs longer than planned)
- [ ] The first 35 seconds show only the problem
- [ ] Jira refusing the change appears before 2:00
- [ ] Rovo and MCP each have their own clear scene
- [ ] The "15 of 15" slide is on screen long enough to read (3 s or more)
- [ ] No "no data sent to outside servers"; "600 networks" everywhere, never "2,000"
- [ ] No real carrier names or logos (our carriers are fictional)
- [ ] Royalty-free music, captions on
- [ ] YouTube **Public**, checked while signed out, uploaded early so it has time to process
