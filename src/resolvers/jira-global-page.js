import Resolver from '@forge/resolver';
import { checkPage } from '../checks/small-checks.js';
import { checkSql } from '../checks/sql-check.js';
import { getResult, runCheck, saveResult } from '../checks/store.js';
import { defineNetwork } from './network.js';
import { defineNotices } from './notices.js';

const resolver = new Resolver();

defineNetwork(resolver);
defineNotices(resolver);

const NAMES = ['sql', 'rovo', 'drag', 'create', 'comment', 'dates', 'gate', 'link', 'page', 'mcp'];

resolver.define('getChecks', async () => {
  const results = await Promise.all(NAMES.map(getResult));
  return Object.fromEntries(NAMES.map((name, index) => [name, results[index]]));
});

resolver.define('runSqlCheck', () => runCheck('sql', checkSql));
resolver.define('runPageCheck', ({ context }) => checkPage(context.accountId));

// Called by the timeline frame itself, which proves the frame can reach the app.
resolver.define('recordDrag', ({ payload }) =>
  saveResult('drag', { pass: true, detail: `Bar dragged to ${String(payload.label).slice(0, 40)} and saved.` }),
);

export const handler = resolver.getDefinitions();
