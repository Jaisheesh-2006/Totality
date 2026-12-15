// Creates the database tables. Forge does not do this for us, and a site can open
// the app before they exist, so the app must know whether they are ready.
import { Queue } from '@forge/events';
import { kvs } from '@forge/kvs';
import { migrationRunner } from '@forge/sql';
import { MIGRATIONS } from './schema.js';

const READY_KEY = 'schema-version';
const NEWEST = MIGRATIONS.at(-1)[0];

const queue = new Queue({ key: 'setup-queue' });

// The finished version is kept in key-value storage, because asking the database
// itself counts towards its limit of 25 table commands a minute.
export const isReady = async () => (await kvs.get(READY_KEY)) === NEWEST;

// Called on install, on a major upgrade, every hour, and when somebody opens the
// page too early. Most deploys send no upgrade event, hence the last two.
export async function queueSetup() {
  if (!(await isReady())) await queue.push({ body: {} });
}

// Runs from the queue, which allows more time than a page request. Every command
// is safe to repeat. An error is not caught, so that Forge tries again.
export async function runSetup() {
  if (await isReady()) return;
  for (const [name, statement] of MIGRATIONS) migrationRunner.enqueue(name, statement);
  const applied = await migrationRunner.run();
  await kvs.set(READY_KEY, NEWEST);
  console.log(`Database ready at ${NEWEST}. Applied now: ${applied.join(', ') || 'nothing'}`);
}
