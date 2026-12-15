// The temporary platform checks from PLAN.md, phase 0. Delete this file together
// with src/checks before the production deploy.
import React, { useCallback, useEffect, useState } from 'react';
import {
  Box, Button, Frame, Heading, Inline, LoadingButton, Lozenge, SectionMessage, Spinner, Stack, Text,
} from '@forge/react';
import { events, invoke } from '@forge/bridge';

const STATUS = {
  pass: { appearance: 'success', label: 'Pass' },
  fail: { appearance: 'removed', label: 'Fail' },
  waiting: { appearance: 'default', label: 'Not run' },
};

const Check = ({ number, title, status, detail, children }) => (
  <Stack space="space.100">
    <Inline space="space.100" alignBlock="center">
      <Lozenge appearance={STATUS[status].appearance}>{STATUS[status].label}</Lozenge>
      <Heading as="h3" size="small">{`${number}. ${title}`}</Heading>
    </Inline>
    <Text>{detail}</Text>
    {children}
  </Stack>
);

const FROM_PANEL = 'Open an emailed ticket and press "Run ticket checks" in the Totality panel.';
const SMALL_CHECKS = [
  { name: 'create', title: 'Create a ticket', hint: FROM_PANEL },
  { name: 'comment', title: 'Internal comment', hint: FROM_PANEL },
  { name: 'dates', title: 'Planned start and end of a change', hint: FROM_PANEL },
  { name: 'link', title: 'Link two tickets', hint: FROM_PANEL },
  { name: 'page', title: 'Confluence page', hint: 'Can the app create a page in your personal space?' },
  { name: 'gate', title: 'Block a change', hint: 'Add the Totality rule to the change workflow, then move a change with "Totality block test" in its title.' },
  { name: 'mcp', title: 'Outside AI tool', hint: 'Connect an outside AI tool and ask it to check the Totality connection.' },
];

const statusOf = (result) => (result ? (result.pass ? 'pass' : 'fail') : 'waiting');

export const ChecksTab = () => {
  const [checks, setChecks] = useState(null);
  const [error, setError] = useState(null);
  const [running, setRunning] = useState(null);

  const refresh = useCallback(async () => {
    try {
      setChecks(await invoke('getChecks'));
      setError(null);
    } catch (problem) {
      setError(problem?.message ?? String(problem));
    }
  }, []);

  const run = async (name) => {
    setRunning(name);
    try {
      await invoke(name);
      await refresh();
    } catch (problem) {
      setError(problem?.message ?? String(problem));
    } finally {
      setRunning(null);
    }
  };

  useEffect(() => {
    refresh();
    const subscription = events.on('totality.dragged', refresh);
    return () => {
      subscription.then((active) => active.unsubscribe());
    };
  }, [refresh]);

  if (!checks && !error) return <Spinner label="Loading checks" />;

  const statuses = [statusOf(checks?.sql), statusOf(checks?.rovo), statusOf(checks?.drag),
    ...SMALL_CHECKS.map(({ name }) => statusOf(checks?.[name]))];
  const passed = statuses.filter((status) => status === 'pass').length;

  return (
    <Box paddingBlock="space.200">
      <Stack space="space.400">
        <Inline space="space.200" alignBlock="center">
          <Heading as="h2" size="medium">{`Platform checks: ${passed} of ${statuses.length} passed`}</Heading>
          <Button onClick={refresh}>Refresh</Button>
        </Inline>
        {error && (
          <SectionMessage appearance="error" title="The app returned an error">
            <Text>{error}</Text>
          </SectionMessage>
        )}

        <Check number={1} title="Database" status={statuses[0]} detail={checks?.sql?.detail ?? 'Can we store and read data?'}>
          <Inline>
            <LoadingButton isLoading={running === 'runSqlCheck'} isDisabled={running !== null} onClick={() => run('runSqlCheck')}>Run database check</LoadingButton>
          </Inline>
        </Check>

        <Check number={2} title="Rovo agent" status={statuses[1]} detail={checks?.rovo?.detail ?? 'Open any ticket, open Rovo, choose the Totality agent and ask: "Is Totality connected to this ticket?"'} />

        <Check number={3} title="Timeline dragging" status={statuses[2]} detail={checks?.drag?.detail ?? 'Drag the blue bar to another time.'}>
          <Frame resource="timeline" height="140px" />
        </Check>

        {SMALL_CHECKS.map(({ name, title, hint }, index) => (
          <Check key={name} number={index + 4} title={title} status={statusOf(checks?.[name])} detail={checks?.[name]?.detail ?? hint}>
            {name === 'page' && (
              <Inline>
                <LoadingButton isLoading={running === 'runPageCheck'} isDisabled={running !== null} onClick={() => run('runPageCheck')}>Run Confluence check</LoadingButton>
              </Inline>
            )}
          </Check>
        ))}
      </Stack>
    </Box>
  );
};
