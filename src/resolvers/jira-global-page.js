import Resolver from '@forge/resolver';
import { checkAi } from '../checks/ai-check.js';
import { checkSql } from '../checks/sql-check.js';
import { getResult, recentTickets, runCheck, saveResult } from '../checks/store.js';

const resolver = new Resolver();

resolver.define('getChecks', async () => {
  const [sql, ai, rovo, drag, tickets] = await Promise.all([
    getResult('sql'),
    getResult('ai'),
    getResult('rovo'),
    getResult('drag'),
    recentTickets(),
  ]);
  return { sql, ai, rovo, drag, tickets };
});

resolver.define('runSqlCheck', () => runCheck('sql', checkSql));
resolver.define('runAiCheck', () => runCheck('ai', checkAi));

// Called by the timeline frame itself, which proves the frame can reach the app.
resolver.define('recordDrag', ({ payload }) =>
  saveResult('drag', { pass: true, detail: `Bar dragged to ${String(payload.label).slice(0, 40)} and saved.` }),
);

export const handler = resolver.getDefinitions();
