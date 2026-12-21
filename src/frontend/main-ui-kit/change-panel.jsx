// The ticket panel of a change: which lines our own work takes down, and what that means
// for each site. Every decision comes from src/core.
import React, { useState } from 'react';
import {
  Box, Heading, HelperMessage, Inline, Label, LoadingButton, SectionMessage, Select, Stack, Text,
} from '@forge/react';
import { changeWindowId, whyBlocked } from '../../core/changes.js';
import { periodLabel } from '../../core/time.js';
import { ticketVerdict } from '../../core/verdict.js';
import { Verdict } from './notice-panel';

// One option per line, as "HN-AUS-402 (Austin clinic, Harbor Networks)".
const lineOptions = ({ sites, circuits }) => circuits.map(({ id, siteId, ref, carrier }) => ({
  value: id, label: `${ref} (${sites.find((site) => site.id === siteId).name}, ${carrier})`,
}));

const PickLines = ({ change, portfolio, running, onSave }) => {
  const options = lineOptions(portfolio);
  const isSaved = change.circuitIds !== null;
  const [lines, setLines] = useState(options.filter(({ value }) => (change.circuitIds ?? change.suggestedIds).includes(value)));
  const isSuggested = !isSaved && change.suggestedIds.length > 0;
  return (
    <Stack space="space.100">
      <Box>
        <Label labelFor="change-lines">Which lines go down during this change?</Label>
        <Select inputId="change-lines" options={options} value={lines} isMulti onChange={(chosen) => setLines(chosen ?? [])} />
        <HelperMessage>
          {isSuggested ? 'Suggested from the text of this ticket. Check them, then save.' : 'Leave it empty if this change takes no line down.'}
        </HelperMessage>
      </Box>
      <Inline>
        <LoadingButton
          appearance={isSaved ? 'default' : 'primary'}
          isLoading={running === 'saveChange'}
          isDisabled={running !== null}
          onClick={() => onSave(lines.map(({ value }) => value))}
        >
          Save lines
        </LoadingButton>
      </Inline>
    </Stack>
  );
};

const Info = ({ appearance = 'information', title, children }) => (
  <SectionMessage appearance={appearance} title={title}><Text>{children}</Text></SectionMessage>
);

// What Totality knows about this change now.
const Result = ({ ticket: { issueKey, change, portfolio, now } }) => {
  const { circuitIds, start, end, isDone } = change;
  if (isDone) return <Info title="This change is done">Totality no longer counts it.</Info>;
  if (circuitIds === null) {
    return <Info appearance="warning" title="Not checked yet">Totality does not count this change until a person has saved which lines go down.</Info>;
  }
  if (circuitIds.length === 0) return <Info title="No line goes down">A person said that this change takes no line down.</Info>;
  if (start === null || end === null || end <= start) {
    return <Info appearance="warning" title="Not checked yet">This change needs a planned start, and a planned end after it. Fill them in on this ticket, then press Reload.</Info>;
  }
  const windowId = changeWindowId(issueKey);
  const verdict = ticketVerdict(portfolio, windowId, now);
  if (verdict.length === 0) {
    return <Info title="Nothing to check">{end <= now ? 'The planned time of this change is over.' : 'None of its lines is in your network any more.'}</Info>;
  }
  return (
    <Stack space="space.100">
      <Verdict verdict={verdict} window={portfolio.windows.find(({ id }) => id === windowId)} portfolio={portfolio} now={now} />
      {whyBlocked(portfolio, windowId, now) && <Text>Jira stops this change at every step where an admin added the Totality rule.</Text>}
      <Text>{`Planned: ${periodLabel({ start, end }, verdict[0].site.timeZone)}`}</Text>
    </Stack>
  );
};

// `ticket` is what getTicket answered, with { now }.
export const ChangePanel = ({ ticket, running, onSave }) => {
  const { change, portfolio, canEdit } = ticket;
  if (portfolio.circuits.length === 0) {
    return <Info title="No lines yet">A Jira admin must first add your sites and circuits, on the Totality page under Your network.</Info>;
  }
  return (
    <Stack space="space.200">
      <Heading as="h2" size="medium">Does this change take a site offline?</Heading>
      <Result ticket={ticket} />
      {!change.isDone && (canEdit
        ? <PickLines key={ticket.now} change={change} portfolio={portfolio} running={running} onSave={onSave} />
        : <Text>You need permission to edit this ticket to choose the lines.</Text>)}
    </Stack>
  );
};
