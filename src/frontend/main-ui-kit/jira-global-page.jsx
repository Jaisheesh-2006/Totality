import React, { useCallback, useEffect, useState } from 'react';
import ForgeReconciler, {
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

const statusOf = (result) => (result ? (result.pass ? 'pass' : 'fail') : 'waiting');

// Checks 3 and 4 are both read from the tickets the app has seen.
function ticketChecks(tickets) {
  const email = tickets.find((ticket) => ticket.channel === 'email');
  const latest = tickets[0];
  const trigger = email
    ? { status: 'pass', detail: `${email.issueKey} arrived by email and the app saw it.` }
    : latest
      ? {
          status: latest.error ? 'fail' : 'waiting',
          detail: latest.error
            ? `The app saw ${latest.issueKey}, then hit a problem: ${latest.error}`
            : latest.checkedAt
              ? `The app saw ${latest.issueKey}, but it did not arrive by email (channel: ${latest.channel}).`
              : `The app saw ${latest.issueKey}. Details come about 20 seconds later, so refresh soon.`,
        }
      : { status: 'waiting', detail: 'Email a notice to your service desk, then refresh.' };

  // Judge the .ics check on an emailed ticket when there is one.
  const withIcs = tickets.find((t) => t.channel === 'email' && t.ics?.length) ?? tickets.find((t) => t.ics?.length);
  if (!withIcs) {
    return { trigger, ics: { status: 'waiting', detail: 'Attach test/fixtures/initial.ics to that email, then refresh.' } };
  }
  const file = withIcs.ics.find((item) => item.notices > 0) ?? withIcs.ics[0];
  const timing =
    withIcs.filesAtOnce === undefined
      ? 'We could not tell whether it was there immediately.'
      : withIcs.filesAtOnce >= withIcs.filesLater
        ? 'It was there immediately.'
        : 'It arrived after the ticket was created, so the app must wait before reading.';
  return {
    trigger,
    ics: file.notices > 0
      ? { status: 'pass', detail: `Read ${file.name} on ${withIcs.issueKey}: circuit ${file.circuitRefs.join(', ') || 'none'}. ${timing}` }
      : { status: 'fail', detail: `${file.name} on ${withIcs.issueKey}: ${file.error ?? 'no notice found inside'}.` },
  };
}

const App = () => {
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

  const { trigger, ics } = ticketChecks(checks?.tickets ?? []);
  const statuses = [statusOf(checks?.sql), statusOf(checks?.ai), trigger.status, ics.status, statusOf(checks?.rovo), statusOf(checks?.drag)];
  const passed = statuses.filter((status) => status === 'pass').length;

  return (
    <Box paddingBlock="space.200">
      <Stack space="space.400">
        <Inline space="space.200" alignBlock="center">
          <Heading as="h2" size="medium">{`Platform checks: ${passed} of 6 passed`}</Heading>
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

        <Check number={2} title="AI reading" status={statuses[1]} detail={checks?.ai?.detail ?? 'Can AI read a free-text notice correctly?'}>
          <Inline>
            <LoadingButton isLoading={running === 'runAiCheck'} isDisabled={running !== null} onClick={() => run('runAiCheck')}>Run AI check</LoadingButton>
          </Inline>
        </Check>

        <Check number={3} title="Emailed ticket" status={trigger.status} detail={trigger.detail} />
        <Check number={4} title="Attached notice file" status={ics.status} detail={ics.detail} />

        <Check number={5} title="Rovo agent" status={statuses[4]} detail={checks?.rovo?.detail ?? 'Open any ticket, open Rovo, choose the Totality agent and ask: "Is Totality connected to this ticket?"'} />

        <Check number={6} title="Timeline dragging" status={statuses[5]} detail={checks?.drag?.detail ?? 'Drag the blue bar to another time.'}>
          <Frame resource="timeline" height="140px" />
        </Check>
      </Stack>
    </Box>
  );
};

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
