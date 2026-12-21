// Loads and removes the demo data in the background. The notices become real tickets and
// go through the same code as a pasted one, so the demo proves that the app works.
//
// The saved status is { state, done, total, issueKeys, kept, message, at }:
//   state      'loading', 'removing', 'loaded', 'removed' or 'failed'
//   issueKeys  the demo tickets, in the order they were created. The incident is the last one
//   kept       older demo tickets that Jira did not let us delete
import { randomUUID } from 'node:crypto';
import api from '@forge/api';
import { Queue } from '@forge/events';
import { noticeTitle } from '../core/notice-title.js';
import { deleteIncident } from '../db/incidents.js';
import { addItems, deleteDemo } from '../db/network.js';
import { deleteByTicket } from '../db/notices.js';
import { loadPortfolio } from '../db/portfolio.js';
import { clearDemoStatus, forgetHandled, getDemoStatus, getNoticeProject, setDemoStatus } from '../db/settings.js';
import { addPublicComment, createTicket, deleteTicket } from '../ingest/jira.js';
import { processIncident } from '../ingest/process-incident.js';
import { processTicket } from '../ingest/process-ticket.js';
import { readNotice } from '../ingest/read-notice.js';
import { DEMO_INCIDENT, REPLY_TO, demoNotices, demoReply } from './notices.js';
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
    await deleteByTicket(issueKey);
    await deleteIncident(issueKey);
    if (!(await deleteTicket(issueKey))) kept.push(issueKey);
    await forgetHandled(issueKey);
  }
  await deleteDemo();
  return report({ done: 0, total: 0, issueKeys: [], kept });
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

async function addTickets(now, report) {
  const project = await getNoticeProject();
  if (!project) throw new Error('A Jira admin must choose a project for notices first.');
  const texts = demoNotices(now);
  const issueKeys = [];
  // One after another: a reschedule that is read before its first notice loses its history.
  for (const text of texts) {
    await report({ done: issueKeys.length, total: texts.length + 1 });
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

  // Created after its maintenance has started, like a real one.
  await report({ done: issueKeys.length, total: texts.length + 1 });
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
