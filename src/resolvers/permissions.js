// What the person using the app may do. Asked as that person, so Jira decides and the
// browser cannot lie. Any answer that is not a clear yes counts as no.
import api, { route } from '@forge/api';

// Jira's answer, or null when it refuses. A ticket this person cannot see gives 404.
async function ask(path, as) {
  const response = await as.requestJira(path);
  if (response.ok) return response.json();
  console.error(`Could not check a permission: Jira answered ${response.status}`);
  return null;
}

export async function isJiraAdmin(as = api.asUser()) {
  const answer = await ask(route`/rest/api/3/mypermissions?permissions=ADMINISTER`, as);
  return answer?.permissions?.ADMINISTER?.havePermission === true;
}

// Do not use `mypermissions` here. In a service project it answers as if the person were
// a customer in the help portal, so it says yes to people who cannot edit the ticket.
// The list of fields this person may edit is empty for them.
export async function canEditTicket(issueKey, as = api.asUser()) {
  const answer = await ask(route`/rest/api/3/issue/${issueKey}/editmeta`, as);
  return Object.keys(answer?.fields ?? {}).length > 0;
}
