// "Demo data" on the Notices tab: loads a made-up story to try the app with, and removes
// it again. Both run in the background, so this asks how far they are until they end.
import React, { useCallback, useEffect, useState } from 'react';
import {
  Button, Heading, Inline, Link, List, ListItem, LoadingButton, Modal, ModalBody, ModalFooter, ModalHeader, ModalTitle,
  ModalTransition, ProgressBar, SectionMessage, Spinner, Stack, Text,
} from '@forge/react';
import { invoke } from '@forge/bridge';
import { FREE_TEXT, REPLY_TO } from '../../demo/notices.js';
import { count, errorMessage } from './network-words';

const ASK_AGAIN_MS = 2000;

const TicketLink = ({ issueKey }) => <Link href={`/browse/${issueKey}`} openNewTab>{issueKey}</Link>;

const Progress = ({ status: { state, done, total } }) => {
  const words = total === 0 ? 'Preparing' : `${done} of ${count(total, 'ticket')} done`;
  return (
    <Stack space="space.100">
      <Text>{`${state === 'loading' ? 'Loading' : 'Removing'} the demo data. This takes about a minute, and you can leave this page.`}</Text>
      <ProgressBar value={total === 0 ? 0 : done / total} isIndeterminate={total === 0} ariaLabel={words} />
      <Text>{words}</Text>
    </Stack>
  );
};

// Names everything that goes, so that nobody is surprised.
const ConfirmRemove = ({ contents, issueKeys, onClose, onRemove }) => {
  const [running, setRunning] = useState(false);
  const remove = async () => {
    setRunning(true);
    await onRemove();
    onClose();
  };
  const lines = [
    ['Sites, with all their circuits and change freezes', contents.sites],
    ['Shared parts', contents.parts],
    ['Change freezes', contents.freezes],
    ['Tickets, with their comments and notices', issueKeys],
  ].filter(([, names]) => names.length > 0);
  return (
    <>
      <ModalHeader><ModalTitle appearance="warning">Remove the demo data?</ModalTitle></ModalHeader>
      <ModalBody>
        <Stack space="space.200">
          <Text>This deletes the following and cannot be undone:</Text>
          <List type="unordered">
            {lines.map(([title, names]) => <ListItem key={title}>{`${title}: ${names.join(', ')}`}</ListItem>)}
          </List>
          <Text>A circuit that you added to one of these sites goes too. Everything else you added stays. So do runbook pages: delete those in Confluence.</Text>
        </Stack>
      </ModalBody>
      <ModalFooter>
        <Button appearance="subtle" onClick={onClose}>Cancel</Button>
        <LoadingButton appearance="danger" isLoading={running} onClick={remove}>Remove</LoadingButton>
      </ModalFooter>
    </>
  );
};

// `onChanged` runs when loading or removing has ended.
export const DemoData = ({ onChanged, onOpenTimeline }) => {
  const [demo, setDemo] = useState(null); // { status, running, canChange, contents }
  const [problem, setProblem] = useState(null);
  const [starting, setStarting] = useState(false);
  const [confirming, setConfirming] = useState(false);

  const refresh = useCallback(async () => {
    try {
      setDemo(await invoke('getDemo'));
      setProblem(null);
    } catch (error) {
      setProblem(errorMessage(error));
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const running = demo?.running ?? false;
  useEffect(() => {
    if (!running) return undefined;
    const timer = setInterval(refresh, ASK_AGAIN_MS);
    return () => {
      clearInterval(timer);
      onChanged();
    };
  }, [running, refresh]);

  const start = async (name) => {
    setStarting(true);
    try {
      const answer = await invoke(name);
      await refresh();
      if (!answer.ok) setProblem(answer.message);
    } catch (error) {
      setProblem(errorMessage(error));
    } finally {
      setStarting(false);
    }
  };

  if (!demo && !problem) return <Spinner label="Loading the demo data" />;

  const { status, canChange, contents } = demo ?? {};
  const state = running ? 'running' : status?.state ?? 'none';
  const issueKeys = status ? [...status.kept, ...status.issueKeys] : [];
  const loadButton = (label) => (
    <LoadingButton appearance="primary" isLoading={starting} onClick={() => start('loadDemo')}>{label}</LoadingButton>
  );
  const removeButton = <Button isDisabled={starting} onClick={() => setConfirming(true)}>Remove demo data</Button>;

  return (
    <Stack space="space.200">
      <Heading as="h3" size="small">Demo data</Heading>
      {problem && (
        <SectionMessage appearance="error" title="That did not work">
          <Text>{problem}</Text>
          {!demo && <Button onClick={refresh}>Try again</Button>}
        </SectionMessage>
      )}
      {running && <Progress status={status} />}
      {demo && !running && status?.kept.length > 0 && (
        <SectionMessage appearance="warning" title="Some demo tickets are still there">
          <Text>Jira did not let Totality delete these tickets. Please delete them yourself, then press "Remove demo data" once more:</Text>
          <Inline space="space.100" shouldWrap>{status.kept.map((key) => <TicketLink key={key} issueKey={key} />)}</Inline>
        </SectionMessage>
      )}
      {(state === 'none' || state === 'removed') && (
        <>
          <Text>Try Totality with a made-up story: three sites, seven circuits, twelve tickets from carriers, one change and one incident, which become real tickets in this project. One click removes all of it.</Text>
          {canChange
            ? <Inline space="space.100">{loadButton('Load demo data')}{state === 'removed' && removeButton}</Inline>
            : demo && <Text>Only a Jira admin can load it.</Text>}
        </>
      )}
      {state === 'loaded' && (
        <SectionMessage appearance="success" title="The demo data is loaded">
          <Text>Pune goes dark, Leeds might, and Austin is down to its last path. The dates count from the day you load it: to start from today again, remove it and load it once more.</Text>
          <Text>The timeline also asks whether two lines at Austin share a cable, because they were down together three times. Answer it and see what changes.</Text>
          <Text>Then open the Totality panel of these tickets:</Text>
          <List type="unordered">
            <ListItem><TicketLink issueKey={status.issueKeys[REPLY_TO]} />{' - the carrier offers three other times. Press "Check the carrier\'s reply".'}</ListItem>
            <ListItem><TicketLink issueKey={status.issueKeys[FREE_TEXT]} />{' - an email that is not in the standard format. Press "Read this notice".'}</ListItem>
            {status.changeKey && <ListItem><TicketLink issueKey={status.changeKey} />{' - your own change at Austin, at a safe time. Move it five hours earlier, and Totality says that the site goes dark.'}</ListItem>}
            <ListItem><TicketLink issueKey={status.issueKeys.at(-1)} />{' - an incident at Austin. Totality already found its likely cause.'}</ListItem>
          </List>
        </SectionMessage>
      )}
      {state === 'loaded' && (
        <Inline space="space.100">
          <Button appearance="primary" onClick={onOpenTimeline}>Open the timeline</Button>
          {canChange && removeButton}
        </Inline>
      )}
      {state === 'failed' && (
        <SectionMessage appearance="error" title="The demo data is not complete"><Text>{status.message}</Text></SectionMessage>
      )}
      {state === 'failed' && canChange && (
        <Inline space="space.100">{loadButton('Load again')}{removeButton}</Inline>
      )}
      <ModalTransition>
        {confirming && contents && (
          <Modal onClose={() => setConfirming(false)}>
            <ConfirmRemove
              contents={contents}
              issueKeys={issueKeys}
              onClose={() => setConfirming(false)}
              onRemove={() => start('removeDemo')}
            />
          </Modal>
        )}
      </ModalTransition>
    </Stack>
  );
};
