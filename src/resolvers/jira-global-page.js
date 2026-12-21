import Resolver from '@forge/resolver';
import { checkPage } from '../checks/small-checks.js';
import { checkSql } from '../checks/sql-check.js';
import { getResult, runCheck } from '../checks/store.js';
import { defineDemo } from './demo.js';
import { defineNetwork } from './network.js';
import { defineNotices } from './notices.js';
import { defineSharedParts } from './shared-parts.js';
import { defineTimeline } from './timeline.js';

const resolver = new Resolver();

defineNetwork(resolver);
defineNotices(resolver);
defineTimeline(resolver);
defineSharedParts(resolver);
defineDemo(resolver);

const NAMES = ['sql', 'gate', 'page'];

resolver.define('getChecks', async () => {
  const results = await Promise.all(NAMES.map(getResult));
  return Object.fromEntries(NAMES.map((name, index) => [name, results[index]]));
});

resolver.define('runSqlCheck', () => runCheck('sql', checkSql));
resolver.define('runPageCheck', ({ context }) => checkPage(context.accountId));

export const handler = resolver.getDefinitions();
