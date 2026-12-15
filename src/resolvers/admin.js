import api, { route } from '@forge/api';

// Asked as the person using the app, so Jira decides and the browser cannot lie.
// Any answer that is not a clear yes counts as no.
export async function isJiraAdmin() {
  const response = await api.asUser().requestJira(route`/rest/api/3/mypermissions?permissions=ADMINISTER`);
  if (!response.ok) {
    console.error(`Could not check the admin permission: Jira answered ${response.status}`);
    return false;
  }
  return (await response.json()).permissions?.ADMINISTER?.havePermission === true;
}
