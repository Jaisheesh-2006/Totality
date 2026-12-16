// Finds other times for this maintenance and drafts the email to the carrier. It uses the
// same functions as the timeline. Nothing is sent: a person does that.
import React, { useState } from 'react';
import { Button, CodeBlock, Heading, Inline, LoadingButton, SectionMessage, Stack, Text } from '@forge/react';
import { invoke } from '@forge/bridge';
import { draftReschedule } from '../../core/draft-email.js';
import { suggestTimes } from '../../core/safe-window.js';
import { periodLabel } from '../../core/time.js';
import { errorMessage } from './network-words';

export const SafeTimes = ({ windowId, issueKey, portfolio, now, timeZone, canEdit }) => {
  const [search, setSearch] = useState(null); // { running } or { slots, unsureSiteIds }
  const [start, setStart] = useState(null);
  const [saving, setSaving] = useState(null); // { running } or { ok, message }

  const find = () => {
    setSearch({ running: true });
    // The search blocks the panel for a moment, so let the button show that first.
    setTimeout(() => setSearch(suggestTimes(portfolio, windowId, now)), 30);
  };

  const choose = (time) => {
    setStart(time);
    setSaving(null);
  };

  const save = async () => {
    setSaving({ running: true });
    try {
      setSaving(await invoke('saveDraft', { windowId, start }));
    } catch (error) {
      setSaving({ ok: false, message: `Could not save: ${errorMessage(error)}` });
    }
  };

  const draft = start === null ? null : draftReschedule(portfolio, windowId, start, now);
  const unsure = (search?.unsureSiteIds ?? []).map((id) => portfolio.sites.find((site) => site.id === id).name);
  return (
    <Stack space="space.150">
      <Heading as="h3" size="small">Safe times</Heading>
      {!search?.slots && (
        <Inline><LoadingButton isLoading={Boolean(search?.running)} onClick={find}>Find safe times</LoadingButton></Inline>
      )}
      {search?.slots?.length === 0 && <Text>No safe time in the next 28 days.</Text>}
      {search?.slots?.length > 0 && (
        <Stack space="space.100">
          {unsure.length > 0 && (
            <SectionMessage appearance="warning">
              <Text>{`${unsure.join(', ')}: a notice still needs review and is not counted here. Check it before you choose a time.`}</Text>
            </SectionMessage>
          )}
          <Text>From 7 to 28 days ahead, because carriers need time to plan. Choose one to get a draft email.</Text>
          <Stack space="space.050" alignInline="start">
            {search.slots.map((slot) => (
              <Button key={slot.start} isSelected={slot.start === start} onClick={() => choose(slot.start)}>{periodLabel(slot, timeZone)}</Button>
            ))}
          </Stack>
        </Stack>
      )}
      {draft && !draft.ok && <SectionMessage appearance="warning"><Text>{draft.message}</Text></SectionMessage>}
      {draft?.ok && (
        <Stack space="space.100">
          <Heading as="h4" size="xsmall">Draft email</Heading>
          <CodeBlock text={draft.text} language="text" showLineNumbers={false} shouldWrapLongLines />
          {canEdit && !saving?.ok && (
            <Inline><LoadingButton isLoading={Boolean(saving?.running)} onClick={save}>{`Save to ${issueKey}`}</LoadingButton></Inline>
          )}
          {saving?.message && <SectionMessage appearance={saving.ok ? 'success' : 'error'}><Text>{saving.message}</Text></SectionMessage>}
          <Text>Totality never sends this email. You do.</Text>
        </Stack>
      )}
    </Stack>
  );
};
