import Resolver from '@forge/resolver';
import { defineDemo } from './demo.js';
import { defineNetwork } from './network.js';
import { defineNotices } from './notices.js';
import { defineTimeline } from './timeline.js';

const resolver = new Resolver();

defineNetwork(resolver);
defineNotices(resolver);
defineTimeline(resolver);
defineDemo(resolver);

export const handler = resolver.getDefinitions();
