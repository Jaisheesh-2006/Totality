import Resolver from '@forge/resolver';
import { SAMPLE_EMAIL } from '../checks/sample-email.js';
import { checkPage } from '../checks/small-checks.js';
import { checkSql } from '../checks/sql-check.js';
import { getResult, recentTickets, runCheck, saveResult } from '../checks/store.js';
import { defineNetwork } from './network.js';

const resolver = new Resolver();

defineNetwork(resolver);

const NAMES = ['sql', 'ai', 'rovo', 'drag', 'create', 'comment', 'dates', 'gate', 'link', 'page', 'mcp'];

resolver.define('getChecks', async () => {
  const [tickets, ...results] = await Promise.all([recentTickets(), ...NAMES.map(getResult)]);
  return {
    ...Object.fromEntries(NAMES.map((name, index) => [name, results[index]])),
    tickets,
    sampleEmail: SAMPLE_EMAIL,
  };
});

resolver.define('runSqlCheck', () => runCheck('sql', checkSql));
resolver.define('runPageCheck', ({ context }) => checkPage(context.accountId));

// Called by the timeline frame itself, which proves the frame can reach the app.
resolver.define('recordDrag', ({ payload }) =>
  saveResult('drag', { pass: true, detail: `Bar dragged to ${String(payload.label).slice(0, 40)} and saved.` }),
);

export const handler = resolver.getDefinitions();
