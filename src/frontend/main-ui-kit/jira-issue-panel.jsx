import React, { useEffect, useState } from 'react';
import ForgeReconciler, { Button, Inline, LoadingButton, Spinner, Stack, Text } from '@forge/react';
import { invoke, rovo } from '@forge/bridge';

const describe = (ticket) => {
  if (!ticket) return 'Totality has not processed this ticket. It only sees tickets created after the app was updated.';
  if (ticket.error) return `Totality saw this ticket, then hit a problem: ${ticket.error}`;
  if (!ticket.checkedAt) return 'Totality saw this ticket and is still reading it. Reload in about 20 seconds.';
  const circuits = (ticket.ics ?? []).flatMap((file) => file.circuitRefs ?? []);
  return circuits.length > 0
    ? `Totality read a maintenance notice for circuit ${circuits.join(', ')}.`
    : 'Totality saw this ticket. It has no standard notice file attached.';
};

const App = () => {
  const [message, setMessage] = useState(null);
  const [running, setRunning] = useState(false);
  useEffect(() => {
    invoke('getTicketCheck')
      .then((ticket) => setMessage(describe(ticket)))
      .catch((error) => setMessage(`Could not load: ${error?.message ?? error}`));
  }, []);

  // Opens the Rovo chat with our agent and the request already filled in.
  const readNotice = async () => {
    try {
      if (!(await rovo.isEnabled())) {
        setMessage('Rovo is not turned on for this site.');
        return;
      }
      await rovo.open({ type: 'forge', agentName: 'Totality', agentKey: 'totality-agent', prompt: 'Read this notice' });
    } catch (error) {
      setMessage(`Could not open Rovo: ${error?.message ?? error}`);
    }
  };

  const runChecks = async () => {
    setRunning(true);
    try {
      await invoke('runTicketChecks');
      setMessage('Ticket checks finished. See the results on the Totality page.');
    } catch (error) {
      setMessage(`Could not run the checks: ${error?.message ?? error}`);
    } finally {
      setRunning(false);
    }
  };

  if (!message) return <Spinner label="Loading" />;
  return (
    <Stack space="space.100">
      <Text>{message}</Text>
      <Inline space="space.100">
        <Button onClick={readNotice}>Read this notice</Button>
        <LoadingButton isLoading={running} onClick={runChecks}>Run ticket checks</LoadingButton>
      </Inline>
    </Stack>
  );
};

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
