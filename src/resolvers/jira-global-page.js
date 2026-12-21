import Resolver from '@forge/resolver';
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

resolver.define('getChecks', async () => ({ sql: await getResult('sql') }));

resolver.define('runSqlCheck', () => runCheck('sql', checkSql));

export const handler = resolver.getDefinitions();
