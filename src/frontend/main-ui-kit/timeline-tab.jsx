// The timeline is the one screen that UI Kit cannot draw, because its bars can be
// dragged. Everything in it, also loading and errors, is in static/timeline.
import React from 'react';
import { Box, Frame, xcss } from '@forge/react';

const FULL_WIDTH = xcss({ width: '100%' });

export const TimelineTab = () => (
  <Box paddingBlock="space.200" xcss={FULL_WIDTH}>
    <Frame resource="timeline" />
  </Box>
);
