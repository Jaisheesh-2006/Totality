// What the "Demo data" part of the Notices tab can ask the backend to do. The work itself
// takes too long for a page request, so it runs in src/demo/job.js.
import { listDemo } from '../db/network.js';
import { getDemoStatus, getNoticeProject } from '../db/settings.js';
import { isReady } from '../db/setup.js';
import { isRunning, queueDemo } from '../demo/job.js';
import { isJiraAdmin } from './permissions.js';

const refuse = (message) => ({ ok: false, message });

// `contents` is what "Remove" would delete, read from the database because a person may
// have renamed something.
async function getDemo() {
  const [saved, canChange] = await Promise.all([getDemoStatus(), isJiraAdmin()]);
  const running = isRunning(saved);
  const stopped = !running && ['loading', 'removing'].includes(saved?.state);
  const status = stopped ? { ...saved, state: 'failed', message: 'It stopped before it was finished.' } : saved;
  const contents = saved && !running && (await isReady()) ? await listDemo() : null;
  return { status, running, canChange, contents };
}

// The app creates and deletes the tickets itself, so check the person first.
const start = (state) => async () => {
  if (!(await isJiraAdmin())) return refuse('Only Jira admins can load or remove the demo data.');
  if (!(await isReady())) return refuse('Totality is still setting up. Try again in a minute.');
  if (state === 'loading' && !(await getNoticeProject())) return refuse('Choose a project for notices first.');
  if (isRunning(await getDemoStatus())) return refuse('Totality is still working on the demo data.');
  await queueDemo(state);
  return { ok: true };
};

export function defineDemo(resolver) {
  resolver.define('getDemo', getDemo);
  resolver.define('loadDemo', start('loading'));
  resolver.define('removeDemo', start('removing'));
}
