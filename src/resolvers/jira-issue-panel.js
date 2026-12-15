import Resolver from '@forge/resolver';
import { runTicketChecks } from '../checks/small-checks.js';
import { getTicket } from '../checks/store.js';

const resolver = new Resolver();

// The ticket comes from Atlassian's context, not from the browser's request.
resolver.define('getTicketCheck', async ({ context }) => (await getTicket(context.extension.issue.key)) ?? null);
resolver.define('runTicketChecks', ({ context }) => runTicketChecks(context.extension.issue.key));

export const handler = resolver.getDefinitions();
