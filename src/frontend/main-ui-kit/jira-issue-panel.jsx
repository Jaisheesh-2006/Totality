import React, { useEffect, useState } from 'react';
import ForgeReconciler, { Button, Inline, LoadingButton, SectionMessage, Spinner, Stack, Text } from '@forge/react';
import { invoke, rovo } from '@forge/bridge';
import { errorMessage } from './network-words';

const App = () => {
  const [closing, setClosing] = useState(undefined); // undefined while loading, null when nothing waits
  const [message, setMessage] = useState(null); // { appearance, text }
  const [running, setRunning] = useState(null); // The name of the button that is working.

  useEffect(() => {
    invoke('getClosing')
      .then((answer) => setClosing(answer.closing))
      .catch((error) => {
        setClosing(null);
        setMessage({ appearance: 'error', text: `Could not load: ${errorMessage(error)}` });
      });
  }, []);

  // Opens the Rovo chat with our agent and the request already filled in.
  const readNotice = async () => {
    try {
      if (!(await rovo.isEnabled())) {
        setMessage({ appearance: 'warning', text: 'Rovo is not turned on for this site.' });
        return;
      }
      await rovo.open({ type: 'forge', agentName: 'Totality', agentKey: 'totality-agent', prompt: 'Read this notice' });
    } catch (error) {
      setMessage({ appearance: 'error', text: `Could not open Rovo: ${errorMessage(error)}` });
    }
  };

  const confirm = async () => {
    setRunning('confirm');
    try {
      const answer = await invoke('confirmClosing');
      setMessage({ appearance: answer.ok ? 'success' : 'warning', text: answer.message });
      if (answer.ok) setClosing(null);
    } catch (error) {
      setMessage({ appearance: 'error', text: `Could not confirm: ${errorMessage(error)}. It is safe to try again.` });
    } finally {
      setRunning(null);
    }
  };

  const runChecks = async () => {
    setRunning('checks');
    try {
      await invoke('runTicketChecks');
      setMessage({ appearance: 'success', text: 'Ticket checks finished. See the results on the Totality page.' });
    } catch (error) {
      setMessage({ appearance: 'error', text: `Could not run the checks: ${errorMessage(error)}` });
    } finally {
      setRunning(null);
    }
  };

  if (closing === undefined) return <Spinner label="Loading" />;
  return (
    <Stack space="space.200">
      {message && <SectionMessage appearance={message.appearance}><Text>{message.text}</Text></SectionMessage>}
      {closing && (
        <SectionMessage appearance="warning" title={`Is ${closing.name} really ${closing.status}?`}>
          <Text>{`The email says: "${closing.words}". Totality keeps warning about this maintenance until you confirm.`}</Text>
          <LoadingButton appearance="primary" isLoading={running === 'confirm'} onClick={confirm}>Confirm</LoadingButton>
        </SectionMessage>
      )}
      <Text>Standard notices are read automatically. For any other email, let the Totality agent read it. The result appears as an internal comment.</Text>
      <Inline space="space.100">
        <Button onClick={readNotice}>Read this notice</Button>
        <LoadingButton isLoading={running === 'checks'} onClick={runChecks}>Run ticket checks</LoadingButton>
      </Inline>
    </Stack>
  );
};

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
