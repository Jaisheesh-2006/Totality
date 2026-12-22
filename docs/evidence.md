# Evidence for the Devpost page and video

Real numbers we can cite, gathered 22 Dec 2026. **Use only what is here, with its caveat.** Anything in "Do not use" stays out.
✔ = checked by us on the source page. Everything else was read on the source by a research agent.

## 1. It really happens

| Fact | Source | Caveat |
|---|---|---|
| ✔ An operator asked the NANOG mailing list for help: one carrier's maintenance was on the same night as their other carrier's, "we'll be left without connectivity", and the carrier only opened a ticket | NANOG list, 18 Mar 2020, seclists.org/nanog/2020/Mar/356 | One post. Don't name the person or the carrier |
| Two of an operator's upstream providers ran through the same conduit, and both were down for 6 hours | NANOG list, "Re: Bell outage", 4 Aug 2017, seclists.org/nanog/2017/Aug/27 | One operator's account |
| A fibre cut took down Breezeline's primary path; about 3 hours later a second cut took the backup, and customers in three states lost service | Light Reading, 31 Aug 2022 | Two cuts, not two maintenance windows. Use it as "same pattern" |

## 2. Regulators warn about it

| Fact | Source | Caveat |
|---|---|---|
| In the 2012 derecho, 911 failed partly because 911 circuits lacked the physical diversity they were supposed to have. In Fairfax County, 1.1 million residents had no 911 for 7 hours | FCC 13-158, "Improving 911 Reliability", Dec 2013 | 911 networks. Backup power was a second cause |
| Two circuits on different equipment can still share the same fibre or conduit | FCC 13-158, para 83 | — |
| UK guidance: resilient links through one duct share fate. "If the site or duct fails, they all fail." | Ofcom, Network and Service Resilience Guidance (2024, revised 2026) | Guidance for UK providers |
| AWS promises not to take down both of a customer's AWS connections at once, but says it has no visibility into a partner's maintenance | AWS Direct Connect maintenance docs | Shows the gap: each provider checks only its own work |

## 3. Notices are messy, and there are many of them

| Fact | Source | Caveat |
|---|---|---|
| The main open-source parser supports 34 providers, and only 7 use the standard (BCOP) format; its README says almost every provider has its own format | networktocode/circuit-maintenance-parser README, Dec 2026 | The list changes over time |
| One practitioner estimates about 3 maintenances per circuit per year, about 1 engineer-hour each, and saw one customer get up to 15 a day | Network to Code blog and RIPE 82 talk (2021) | One expert's estimate. He sells automation |
| The standard format is still a draft, and the IETF version expired in 2019 | jda/maintnote-std on GitHub; IETF datatracker | — |

## 4. What it costs

| Fact | Source | Caveat |
|---|---|---|
| ✔ US small retailers, holiday season: 41% estimate they would lose $500+ for every hour they can't take payments on their busiest days; 1 in 4 say $1,000+. 51% could last no more than 2 hours without internet. Only 20% have backup internet that switches on by itself. 61% earn at least 20% of their year in Nov–Dec. 44% had a technology or fraud disruption last holiday season | Comcast Business and Ascend2, Small Business Readiness Report, Holiday Retail Edition, Dec 2026 (via Retail TouchPoints) | 508 US owners; their own estimates. Comcast sells backup internet |
| US retail and hospitality: internet and network outages put $9.2B of sales at risk a year. A typical payment outage lasts almost 2 hours, and 63% happen in busy periods | FreedomPay and Retail Economics, Payment Resilience: USA | Modelled "at risk", vendor-sponsored |
| Networking is the most common cause of IT service outages (23%). Among major network outages, 41% involved change or configuration, and 34% a third-party network provider. 87% said better process could have prevented their outage | Uptime Institute, Annual Outage Analysis 2026 | Data-centre and IT operators; multiple answers allowed |

## 5. India (the Pune story)

| Fact | Source | Caveat |
|---|---|---|
| UPI was 86.7% of all payment transactions in India in Jan–Jun 2026 | RBI Payment Systems Report, via All India Radio, 30 Nov 2026 | By count, not value |
| December 2025 was UPI's record month at the time: 21.63 billion transactions, up 29% | NPCI data, via Entrackr and Business Standard | Beaten later in 2026 |
| Offline digital payments are capped at ₹500 each and ₹2,000 in total | RBI offline payments framework, 2022, amended 2024 | — |

**Important:** a printed UPI QR uses the customer's own phone, not the shop's internet. What stops with the shop's broadband is its **card machine, its billing system and the QR codes it generates**, plus customers with weak signal who relied on the shop's Wi-Fi.

## 6. Atlassian

| Fact | Source | Caveat |
|---|---|---|
| ✔ Atlassian has more than 350,000 customers, and Rovo has more than 5 million monthly active users | Atlassian Q2 FY26 results, 5 Feb 2026 | All products |
| Rovo Agent users doubled in 6 months; the Atlassian MCP Server has over 2 million monthly active users | Atlassian shareholder letter Q1 FY27, 5 Nov 2026 | Growth rate only for agents |
| JSM change windows are visual indicators of when to schedule | Atlassian Support, "What are change windows?" | Don't claim JSM can't block changes in any way |

## 7. Similar tools (be honest)

- **Nautobot Circuit Maintenance** (open source) has a job that finds locations whose maintenances overlap. It runs in Nautobot and logs warnings.
- **AotoNet Maintenance Calendar** (commercial) parses carrier emails, flags both paths down, and suggests the next free slot. It mentions no Jira integration.
- **Network to Code's parser** already falls back to an LLM to read notices.

**So never say "first" or "only".** What we found nowhere else, in our search: doing it **inside JSM**, with **Rovo reading the email and every quote checked**, **Jira blocking the unsafe change**, and **inferring shared parts from outage history**.

## Do not use

- "$5,600 per minute" (Gartner 2014, really a 2010 data-centre study), and any "$X per minute" figure
- Any "X% of outages are caused by carrier maintenance": no source exists
- "UPI stops when the store's internet is down"
- "70,000 JSM customers" (that is the Service Collection) and "65,000 JSM organisations" (we couldn't confirm it on the release)
- Any share of sites or businesses with two carriers
- Uptime's 2025 figures mixed with 2026
