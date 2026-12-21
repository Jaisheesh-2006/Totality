// Loads and removes the demo data in the background. The notices become real tickets and
// go through the same code as a pasted one, so the demo proves that the app works.
//
// The saved status is { state, done, total, issueKeys, changeKey, kept, message, at }:
//   state      'loading', 'removing', 'loaded', 'removed' or 'failed'
//   issueKeys  the demo tickets, in the order they were created. The incident is the last one
//   changeKey  the ticket of our own change, or null when this project has no changes
//   kept       older demo tickets that Jira did not let us delete
import { randomUUID } from 'node:crypto';
import api from '@forge/api';
import { Queue } from '@forge/events';
import { noticeTitle } from '../core/notice-title.js';
import { deleteChange, putChange } from '../db/changes.js';
import { deleteIncident } from '../db/incidents.js';
import { addItems, deleteDemo } from '../db/network.js';
import { deleteByTicket, findByTicket } from '../db/notices.js';
import { loadPortfolio } from '../db/portfolio.js';
import { clearDemoStatus, forgetHandled, forgetRunbook, getDemoStatus, getNoticeProject, setDemoStatus } from '../db/settings.js';
import { addPublicComment, createTicket, deleteTicket, readDateFields } from '../ingest/jira.js';
import { processIncident } from '../ingest/process-incident.js';
import { processTicket } from '../ingest/process-ticket.js';
import { readNotice } from '../ingest/read-notice.js';
import { CHANGE_REF, DEMO_CHANGE, DEMO_INCIDENT, REPLY_TO, demoChangeTime, demoNotices, demoReply } from './notices.js';
import { demoConflicts, demoNetwork } from './portfolio.js';

// A job that died cannot say so. It may run for 5 minutes (manifest.yml), so after 6
// without news it is gone.
const SILENT_TOO_LONG = 6 * 60 * 1000;

const queue = new Queue({ key: 'demo-queue' });

export const isRunning = (status, now = Date.now()) =>
  ['loading', 'removing'].includes(status?.state) && now - status.at < SILENT_TOO_LONG;

async function save(status) {
  await setDemoStatus({ ...status, at: Date.now() });
  return status;
}

const fail = (status, error) => save({ ...status, state: 'failed', message: error?.message ?? String(error) });

// `state` is 'loading' or 'removing'. Shares its concurrency key with the ticket queue,
// so a demo notice and a real one are never saved at the same moment.
export async function queueDemo(state) {
  const { issueKeys = [], kept = [] } = (await getDemoStatus()) ?? {};
  const status = await save({ state, done: 0, total: 0, issueKeys, kept });
  try {
    await queue.push({ body: { state }, concurrency: { key: 'notices', limit: 1 } });
  } catch (error) {
    console.error('Could not start the demo job', error);
    await fail(status, error);
  }
}

// Deletes all demo data. Can be repeated: the list of tickets stays saved until the end.
// `report` saves what changed in the status and returns the whole status.
async function removeAll(status, report) {
  const issueKeys = [...status.kept, ...status.issueKeys];
  const kept = [];
  for (const [index, issueKey] of issueKeys.entries()) {
    await report({ done: index, total: issueKeys.length });
    for (const { id } of await findByTicket(issueKey)) await forgetRunbook(id);
    await deleteByTicket(issueKey);
    await deleteIncident(issueKey);
    await deleteChange(issueKey);
    if (!(await deleteTicket(issueKey))) kept.push(issueKey);
    await forgetHandled(issueKey);
  }
  await deleteDemo();
  return report({ done: 0, total: 0, issueKeys: [], changeKey: null, kept });
}

async function addNetwork(now) {
  const network = demoNetwork(now, randomUUID);
  const conflicts = demoConflicts(network, await loadPortfolio());
  if (conflicts.length > 0) throw new Error(`The demo data does not fit next to your network. ${conflicts.join(' ')}`);
  await addItems('site', network.sites);
  await addItems('part', network.parts);
  await addItems('circuit', network.circuits);
  await addItems('freeze', network.freezes);
}

// Jira wants "+0000" and not "Z".
const jiraTime = (time) => new Date(time).toISOString().replace('Z', '+0000');

// Our own change, with its line already picked. Returns its ticket key, or null: not every
// project has changes, or shows the planned times when a ticket is created. The rest of the
// demo works without it.
async function addChange(now, project) {
  const { startIds: [startId], endIds: [endId] } = await readDateFields();
  const [issueTypeId] = project.changeTypeIds ?? [];
  if (!issueTypeId || !startId || !endId) return null;
  const { start, end } = demoChangeTime(now);
  try {
    return await createTicket({
      projectId: project.id, issueTypeId, ...DEMO_CHANGE, fields: { [startId]: jiraTime(start), [endId]: jiraTime(end) },
    }, api.asApp());
  } catch (error) {
    console.error('The demo has no change, because Jira refused to create one', error);
    return null;
  }
}

async function addTickets(now, report) {
  const project = await getNoticeProject();
  if (!project) throw new Error('A Jira admin must choose a project for notices first.');
  const texts = demoNotices(now);
  const total = texts.length + 2;
  const issueKeys = [];
  // One after another: a reschedule that is read before its first notice loses its history.
  for (const text of texts) {
    await report({ done: issueKeys.length, total });
    const [notice] = await readNotice({ text, icsFiles: [] });
    // shortcut: if the job dies between these two lines, one "Demo:" ticket stays behind.
    // Search for leftovers by label if that ever happens.
    issueKeys.push(await createTicket({
      projectId: project.id, issueTypeId: project.issueTypeId, summary: `Demo: ${noticeTitle(text, notice)}`, text,
    }, api.asApp()));
    await report({ issueKeys: [...issueKeys] });
    await processTicket({ issueKey: issueKeys.at(-1), pasted: true });
  }
  // For "Check the carrier's reply" in the ticket panel.
  await addPublicComment(issueKeys[REPLY_TO], demoReply(now));

  await report({ done: issueKeys.length, total });
  const changeKey = await addChange(now, project);
  if (changeKey) {
    issueKeys.push(changeKey);
    await report({ issueKeys: [...issueKeys], changeKey });
    const { circuits } = await loadPortfolio();
    await putChange({ issueKey: changeKey, circuitIds: circuits.filter(({ ref }) => ref === CHANGE_REF).map(({ id }) => id) });
  }

  // Created after its maintenance has started, like a real one.
  await report({ done: total - 1, total });
  issueKeys.push(await createTicket({
    projectId: project.id, issueTypeId: project.incidentTypeIds?.[0] ?? project.issueTypeId, ...DEMO_INCIDENT,
  }, api.asApp()));
  await report({ issueKeys: [...issueKeys] });
  await processIncident({ issueKey: issueKeys.at(-1) });
}

export async function onDemoQueued(event) {
  let status = await getDemoStatus();
  // Forge can deliver an event twice. The second time, the work is already done.
  if (status?.state !== event.body.state) return;
  const report = async (changes) => {
    status = await save({ ...status, ...changes });
    return status;
  };
  try {
    // Loading removes the older demo data first, so nothing can ever be there twice.
    await removeAll(status, report);
    if (status.state === 'loading') {
      const now = Date.now();
      await addNetwork(now);
      await addTickets(now, report);
      await report({ state: 'loaded' });
    } else if (status.kept.length > 0) {
      await report({ state: 'removed' }); // So the screen can name the tickets that are left.
    } else {
      await clearDemoStatus();
    }
  } catch (error) {
    // Not repeated by itself: an admin is watching and can press "Try again".
    console.error('The demo job failed', error);
    await fail(status, error);
  }
}
