import api, { route } from '@forge/api';

// Asked as the person using the app, so Jira decides and the browser cannot lie.
// Any answer that is not a clear yes counts as no.
async function hasPermission(name, path) {
  const response = await api.asUser().requestJira(path);
  if (!response.ok) {
    console.error(`Could not check the permission ${name}: Jira answered ${response.status}`);
    return false;
  }
  return (await response.json()).permissions?.[name]?.havePermission === true;
}

export const isJiraAdmin = () =>
  hasPermission('ADMINISTER', route`/rest/api/3/mypermissions?permissions=ADMINISTER`);

export const canEditTicket = (issueKey) =>
  hasPermission('EDIT_ISSUES', route`/rest/api/3/mypermissions?issueKey=${issueKey}&permissions=EDIT_ISSUES`);
