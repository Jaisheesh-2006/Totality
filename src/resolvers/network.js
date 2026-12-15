// What the "Your network" tab can ask the backend to do. Every change goes through
// `change()`, which checks the person and the database first.
import { randomUUID } from 'node:crypto';
import { checkCircuit, checkFreeze, checkPart, checkSite } from '../core/network.js';
import { readNetworkCsv } from '../core/network-csv.js';
import { addImport, addItems, deleteItem, updateItem } from '../db/network.js';
import { loadPortfolio } from '../db/portfolio.js';
import { isReady, queueSetup } from '../db/setup.js';
import { isJiraAdmin } from './permissions.js';

// To support another type of item, add its check here and its table in src/db/network.js.
const CHECKS = new Map([
  ['site', checkSite],
  ['part', checkPart],
  ['circuit', checkCircuit],
  ['freeze', checkFreeze],
]);

const refuse = (message, errors = {}) => ({ ok: false, message, errors });

// Runs `action` with the saved network, but only for a Jira admin. Hiding the
// buttons is not enough, because anyone can call a resolver from their browser.
const change = (action) => async ({ payload }) => {
  if (!(await isJiraAdmin())) return refuse('Only Jira admins can change the network.');
  if (!(await isReady())) return refuse('Totality is still setting up. Try again in a minute.');
  return action(payload ?? {}, await loadPortfolio());
};

const saveItem = change(async ({ type, item }, portfolio) => {
  const check = CHECKS.get(type);
  if (!check) return refuse('Unknown type of item.');
  const { value, errors } = check(item, portfolio);
  if (!value) return refuse('Some fields need another look.', errors);
  if (value.id) await updateItem(type, value);
  else await addItems(type, [{ ...value, id: randomUUID() }]);
  return { ok: true };
});

const removeItem = change(async ({ type, id }) => {
  if (!CHECKS.has(type) || typeof id !== 'string') return refuse('Unknown type of item.');
  await deleteItem(type, id);
  return { ok: true };
});

const summariseImport = ({ sites, parts, circuits, rejected }) => ({
  ok: true, sites: sites.length, parts: parts.length, circuits: circuits.length, rejected,
});

const previewImport = change(({ text }, portfolio) => summariseImport(readNetworkCsv(text, portfolio, randomUUID)));

// Reads the text again instead of trusting the preview: somebody may have changed
// the network since, and the browser could send anything.
const runImport = change(async ({ text }, portfolio) => {
  const items = readNetworkCsv(text, portfolio, randomUUID);
  await addImport(items);
  return summariseImport(items);
});

// Anyone who can open the page may look.
async function getNetwork() {
  if (!(await isReady())) {
    await queueSetup();
    return { ready: false };
  }
  const [portfolio, canEdit] = await Promise.all([loadPortfolio(), isJiraAdmin()]);
  return { ready: true, canEdit, portfolio };
}

export function defineNetwork(resolver) {
  resolver.define('getNetwork', getNetwork);
  resolver.define('saveNetworkItem', saveItem);
  resolver.define('deleteNetworkItem', removeItem);
  resolver.define('previewImport', previewImport);
  resolver.define('runImport', runImport);
}
