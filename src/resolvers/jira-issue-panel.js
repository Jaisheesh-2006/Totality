import Resolver from '@forge/resolver';
import { getTicket } from '../checks/store.js';

const resolver = new Resolver();

// The ticket comes from Atlassian's context, not from the browser's request.
resolver.define('getTicketCheck', async ({ context }) => (await getTicket(context.extension.issue.key)) ?? null);

export const handler = resolver.getDefinitions();
