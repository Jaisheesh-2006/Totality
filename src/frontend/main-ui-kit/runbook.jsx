// The runbook of one maintenance: a Confluence page with the plan for the night. The backend
// writes it (src/ingest/write-runbook.js); this only asks for it and shows where it is.
import React, { useState } from 'react';
import { Heading, Inline, Link, LoadingButton, SectionMessage, Stack, Text } from '@forge/react';
import { invoke } from '@forge/bridge';
import { errorMessage } from './network-words';

// `saved` is { url, title, isCurrent } or null. `isPlanned` is false once the maintenance is
// over or cancelled. Nobody can create a runbook then, but an older one stays in reach.
export const Runbook = ({ noticeId, saved, isPlanned, canEdit }) => {
  // 'page' or 'comment', or null. The button that is working is not disabled: that would lose
  // the place of a person who uses the keyboard.
  const [running, setRunning] = useState(null);
  const [answer, setAnswer] = useState(null); // { ok, message, canComment, runbook }

  const create = async (kind) => {
    if (running !== null) return;
    setRunning(kind);
    try {
      setAnswer(await invoke('createRunbook', { id: noticeId, asComment: kind === 'comment' }));
    } catch (error) {
      setAnswer({ ok: false, message: `Could not create the runbook: ${errorMessage(error)}`, canComment: true });
    } finally {
      setRunning(null);
    }
  };

  const runbook = answer?.runbook ?? saved;
  const isOutdated = Boolean(runbook) && !runbook.isCurrent;
  const canCreate = canEdit && isPlanned && (!runbook || isOutdated);
  if (!runbook && !canCreate) return null;

  return (
    <Stack space="space.100">
      <Heading as="h3" size="small">Runbook</Heading>
      {!runbook && <Text>One page for the people on duty: when, which lines, what to check, and who to call. It opens in Confluence.</Text>}
      {isOutdated && (
        <SectionMessage appearance="warning" title={isPlanned ? 'The runbook is out of date' : 'The runbook no longer applies'}>
          <Text>{isPlanned
            ? 'The facts have changed since it was written. A new one does not copy what people typed into the old page.'
            : 'This maintenance is cancelled or completed. Tell the people who use the page.'}
          </Text>
        </SectionMessage>
      )}
      {runbook && <Text><Link href={runbook.url} openNewTab>{isOutdated ? 'Open the old runbook' : 'Open the runbook'}</Link></Text>}
      {canCreate && (
        <Inline>
          <LoadingButton appearance={isOutdated ? 'primary' : 'default'} isLoading={running === 'page'} isDisabled={running === 'comment'} onClick={() => create('page')}>
            {isOutdated ? 'Create a new runbook' : 'Approve and create runbook'}
          </LoadingButton>
        </Inline>
      )}
      {answer && <SectionMessage appearance={answer.ok ? 'success' : 'warning'}><Text>{answer.message}</Text></SectionMessage>}
      {answer?.canComment && (
        <Inline>
          <LoadingButton isLoading={running === 'comment'} isDisabled={running === 'page'} onClick={() => create('comment')}>Save as an internal comment</LoadingButton>
        </Inline>
      )}
    </Stack>
  );
};
