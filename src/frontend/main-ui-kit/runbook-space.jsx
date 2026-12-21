// Where runbooks go: a Jira admin chooses one Confluence space on the Notices tab.
import React, { useState } from 'react';
import {
  Box, Button, Heading, HelperMessage, Inline, Label, LoadingButton, SectionMessage, Select, Stack, Text,
} from '@forge/react';
import { invoke } from '@forge/bridge';
import { errorMessage } from './network-words';

// `space` is { id, name }, or null until somebody has chosen.
export const RunbookSpace = ({ space, onSaved }) => {
  const [options, setOptions] = useState(null); // The spaces, once an admin wants to choose
  const [chosen, setChosen] = useState(null);
  const [running, setRunning] = useState(false);
  const [problem, setProblem] = useState(null);

  // Runs one request, and shows what went wrong.
  const run = async (action) => {
    setRunning(true);
    setProblem(null);
    try {
      setProblem(await action());
    } catch (error) {
      setProblem(errorMessage(error));
    } finally {
      setRunning(false);
    }
  };

  const open = () => run(async () => {
    const { ok, message, spaces } = await invoke('getSpaces');
    if (!ok) return message;
    if (!spaces) return 'Confluence is not connected to Totality. Everything else works, and a runbook can be saved as an internal comment on its ticket.';
    if (spaces.length === 0) return 'You cannot see any shared Confluence space. Create one first.';
    const list = spaces.map(({ id, name }) => ({ value: id, label: name }));
    setOptions(list);
    setChosen(list.find(({ value }) => value === space?.id) ?? null);
    return null;
  });

  const save = () => run(async () => {
    const { ok, message } = await invoke('saveRunbookSpace', { spaceId: chosen.value });
    if (!ok) return message;
    await onSaved();
    setOptions(null);
    return null;
  });

  return (
    <Stack space="space.200">
      <Heading as="h3" size="small">Runbooks</Heading>
      <Text>{space
        ? `Runbooks go to the Confluence space ${space.name}.`
        : 'From the ticket of a maintenance, one click writes a Confluence page with the plan for the night. Choose where these pages go.'}
      </Text>
      {options && (
        <Box>
          <Label labelFor="runbook-space">Confluence space</Label>
          <Select inputId="runbook-space" options={options} value={chosen} onChange={setChosen} />
          <HelperMessage>The people who create runbooks need permission to add pages there.</HelperMessage>
        </Box>
      )}
      {problem && <SectionMessage appearance="warning"><Text>{problem}</Text></SectionMessage>}
      <Inline space="space.100">
        {options
          ? <LoadingButton appearance="primary" isLoading={running} isDisabled={!chosen} onClick={save}>Save space</LoadingButton>
          : <LoadingButton isLoading={running} onClick={open}>{space ? 'Change space' : 'Choose a space'}</LoadingButton>}
        {options && <Button appearance="subtle" isDisabled={running} onClick={() => setOptions(null)}>Cancel</Button>}
      </Inline>
    </Stack>
  );
};
