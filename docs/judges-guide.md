# Try Totality

Totality warns a network team before carrier maintenance takes a site fully offline, and finds a safer time.

**You need:** a site where you are an admin, with Jira Service Management. Use a service project for testing: the demo creates 14 tickets there, and Jira may notify the people it assigns them to. Rovo and Confluence are optional.

All carriers, sites and tickets in the demo are made up.

## 1. Install and set up (2 minutes)

1. Open the [installation link](https://developer.atlassian.com/console/install/e4a80814-2ede-457b-9fa8-e996815fb464?signature=AYABePpzE89hkobQRNPU%2FJ2LgIwAAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucBA6hTAYU5coIP0SeZtBdmtgAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDE9by7QFoYYCUwFL2AIBEIA78AmzTKrT6SIrPOFASwI3YGIl2HRF7tHUb%2BpoVWLOJXDAhw%2FjSpaiBn%2F5TttzNbo%2BknyKm1EH6D%2BJYnAAB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgF%2FzNh4l902j9EvVU%2FHSt%2BtAAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQMjgB3HJ5iwC4g9IO6AgEQgDv9YC7VnQpjzj9z9EojMxVWbIRGG0rcw1w4rLbikICsmYIxz56CkLuQkNQeETFC1eHMEcVPK3me8wP9ZwAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEAZwyCrO%2FnTRVesS9GOKne20AAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAzY7qn%2FlzDIwuC%2FGH8CARCAO66LhDYNcbbBLkTr6XrRjI47t4zfrhYC9J6pNswoG4a7iOi7rGTawU9T%2BkoXZacst2j2xBguymil%2FLjVAgAAAAAMAAAQAAAAAAAAAAAAAAAAAF5TGdfz3B5uRU06cwxDLYH%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADIeCJ6wxLAFFYrIYxSeOVFUeeLzJ4cvV4WYaUCWtmgK2WX3I5XTnJHSQTrG9LhgmOddHuDF6FXxN%2BWiCKL1cc%2F8qzY%3D&product=jira&product=confluence) and press **Get app**. Choose your site, leave **Confluence** unticked for now (section 5 says when to add it), and press **Install**.
2. In Jira, open **Apps → Totality** in the sidebar. If it says "Setting up", wait a minute and press **Try again**.
3. Open the **Notices** tab and choose:
   - **Service project:** your test project.
   - **Work type for pasted notices:** one that needs only a title and a description, such as a service request.
   - **Work types that are incidents** and **Work types that are changes:** Totality fills these in when it recognises the names. Leave them empty if your project has none.
4. Press **Save**. Then scroll down and press **Load demo data**. It takes about a minute.

## 2. The story (3 minutes)

1. Press **Open the timeline**. It says: **Next 14 days: 1 dark · 1 possibly dark · 5 last-path hours**.
2. **Pune store goes dark.** Press the red band. Two carriers planned work at the same time, and nobody had compared their emails.
3. **Move the work.** Drag the bar CHG-55120 to the right until the red is gone. The headline drops to 0 dark. This is only a preview: press **Reset** to go back. With the keyboard, select the bar and press an arrow key: each press moves it half an hour.
4. **Get a safe time.** Press the bar CHG-55120, then **Find safe times**, and choose one. Totality writes the email to the carrier. A person sends it. Then press **Reset**.
5. **Leeds depot might go dark.** Press the red striped band; scroll right if you do not see it. Only one carrier planned work, but both lines run through the same duct. Move the slider under the diagram to see when.

## 3. In the ticket (3 minutes)

At the bottom of the **Notices** tab are links to four demo tickets. Open one and press the **Totality** button under its title. The panel opens further down the ticket, below the description.

- **The ticket where the carrier offers three other times:** the panel says **Dark**, why, and which words of the notice it used. With Rovo, press **Check the carrier's reply**: the first time is still dark, the second is inside a change freeze, the third fits.
- **The ticket that is not in the standard format:** press **Read this notice**. Rovo copies the facts and quotes the words. Press **Confirm selected** in the Rovo chat, then **Reload** at the bottom of the panel. Our code has checked every quote. Without Rovo, press **Type it in**.
- **Your own change at Austin clinic:** it is planned for a safe time, and the panel says so. Section 5 shows how Jira stops it at an unsafe one.
- **The incident at Austin clinic:** Totality has already linked it to the maintenance that likely caused it.
- **Any notice ticket:** press **Approve and create runbook** for a page with the plan for the night. Until Confluence is set up, the panel says so and offers **Save as an internal comment**.

**The hidden cable:** back on the timeline, a card says that two lines at Austin clinic went down together three times. Press **They share a part**, and the last-path hours go from 5 to 7.

## 4. Use your own data (3 minutes)

1. Open **Your network** and press **Import from CSV**. Paste this, press **Preview**, then import it:

```
site,time zone,allowed from,allowed to,carrier,reference,shared parts
Oslo office,Europe/Oslo,22,6,Northwind Fiber,NW-OSL-100,
Oslo office,Europe/Oslo,22,6,Harbor Networks,HN-OSL-200,
```

2. Open **Notices → Paste a notice**. Paste the first notice below and press **Create ticket**. Then do the same with the second one. **First replace both DATE words in each notice with tomorrow's date**, written like 20270112.

```
BEGIN:VCALENDAR
BEGIN:VEVENT
SUMMARY:Planned maintenance MX-7001
DTSTART:DATET100000Z
DTEND:DATET120000Z
SEQUENCE:0
X-MAINTNOTE-PROVIDER:Northwind Fiber
X-MAINTNOTE-MAINTENANCE-ID:MX-7001
X-MAINTNOTE-OBJECT-ID:NW-OSL-100
X-MAINTNOTE-IMPACT:OUTAGE
X-MAINTNOTE-STATUS:CONFIRMED
END:VEVENT
END:VCALENDAR
```

```
BEGIN:VCALENDAR
BEGIN:VEVENT
SUMMARY:Planned maintenance HBR-7002
DTSTART:DATET110000Z
DTEND:DATET130000Z
SEQUENCE:0
X-MAINTNOTE-PROVIDER:Harbor Networks
X-MAINTNOTE-MAINTENANCE-ID:HBR-7002
X-MAINTNOTE-OBJECT-ID:HN-OSL-200
X-MAINTNOTE-IMPACT:OUTAGE
X-MAINTNOTE-STATUS:CONFIRMED
END:VEVENT
END:VCALENDAR
```

3. Within a minute, the timeline shows Oslo office as **Dark** for one hour.
4. The second carrier cancels. Paste this in the same way, with the same date. The red is gone, and one last-path period is left.

```
BEGIN:VCALENDAR
BEGIN:VEVENT
SUMMARY:Cancelled maintenance HBR-7002
DTSTART:DATET110000Z
DTEND:DATET130000Z
SEQUENCE:1
X-MAINTNOTE-PROVIDER:Harbor Networks
X-MAINTNOTE-MAINTENANCE-ID:HBR-7002
X-MAINTNOTE-OBJECT-ID:HN-OSL-200
X-MAINTNOTE-IMPACT:OUTAGE
X-MAINTNOTE-STATUS:CANCELLED
END:VEVENT
END:VCALENDAR
```

You can also type sites and circuits by hand, and write your own notice as a normal email.

## 5. Optional parts

| Part | How to turn it on | Without it |
|---|---|---|
| **Rovo agent** | Rovo must be on for your site. Open the Rovo chat, choose the agent **Totality**, and ask "Which sites go dark in the next 14 days?" | Everything else works. Emails in free text are typed in by hand |
| **Confluence runbooks** | Connect Confluence to the app in admin.atlassian.com, under **Apps → Sites → your site → Connected apps → totality**. Then choose a space in Totality, under **Notices → Runbooks** | The runbook is saved as an internal comment |
| **Outside AI tools (MCP)** | admin.atlassian.com → **Apps → Sites → your site → Connected apps → totality**, then press **Enable tools** at the bottom of that page. Do this before you connect Confluence | Use the agent in Rovo |
| **Real emails** | Give the service project an email channel and send a notice to its address. Totality answers with an internal comment | Paste the notice |

**Let Jira stop an unsafe change.** Needs a plan of Jira Service Management with change management.

1. Edit the workflow of your change work type: **Project settings → Workflows**.
2. On a step that leads to doing the work, such as **Approve**, press **Add rule**. Under **Marketplace rules** choose **totality**, then **Totality blackout check**. Press **Update workflow**.
3. Open the demo change ticket and move its planned start and end five hours earlier.
4. Move the ticket through that step. Jira stops it and says which site would go dark, and when.

## 6. Clean up

**Notices → Remove demo data** deletes the demo sites and tickets. What you added yourself stays. Runbook pages stay in Confluence.

## How it decides

AI only reads free-text emails and words the answers. Every time, risk and suggestion is calculated by code, and anything unclear goes to a person. No data leaves Atlassian.
