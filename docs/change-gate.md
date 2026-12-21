# Let Jira stop an unsafe change

Totality can stop a change that would take a site fully offline. A Jira admin adds the rule once. It needs a plan of Jira Service Management with changes (Premium or Enterprise).

## 1. Tell Totality which work types are changes

**Apps → Totality → Notices → Change project.** Check **Work types that are changes**, then press **Save**.

## 2. Add the rule to the workflow

1. Open the project that holds your changes, then **Project settings → Workflows**, and edit the workflow of the change work type.
2. Choose a step on the way to doing the work, such as **Normal change** or **Approve**. Every step that leads there without passing it needs the rule too, for example **Standard change**.
3. Press **Add Rule**. Under **Marketplace rules**, choose **totality**, then **Totality blackout check**.
4. Press **Update workflow**.

![The rule under Marketplace rules](images/change-gate-add-rule.png)

The rule is listed once for each version of the app on your site. This picture shows a test site with two.

Never add it to **Mark as canceled** or **Decline**: an unsafe change must always be easy to call off.

If other projects use the same workflow, the rule runs there as well. It lets every change through whose lines nobody saved in Totality.

## 3. Pick the lines of a change

Open the Totality panel on the change. It suggests the lines that the text names. Correct them, then press **Save lines**. Fill in **Planned start** and **Planned end** on the ticket.

## What Jira then says

> This change takes Austin clinic dark: Sun, 27 Dec 2026, 01:00 to 02:00 (America/Chicago), together with Bluepeak Telecom CHG-55203 and Northwind Fiber MX-1340. Choose another time, or correct the lines in the Totality panel.

Totality only stops a change when a site would be certainly dark. "Possibly dark" and "last path" are warnings in the panel.

![Jira refuses the step](images/change-gate-stopped.png)

## Good to know

- The rule runs when the change moves to another status. If somebody changes the times afterwards, the panel and the timeline turn red, but Jira does not stop it.
- A change without planned times is not stopped. To make them required, add Jira's own rule for required fields to the same step.
- If Totality cannot answer, the change is allowed. A broken app must not stop your work.
- The change must be in the project that Totality reads notices from.
