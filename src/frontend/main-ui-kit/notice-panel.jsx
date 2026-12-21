// One notice in the ticket panel: the verdict, what a person must do, what was read from
// the email, its history, safe times and the runbook. Every decision comes from src/core.
import React from 'react';
import {
  Button, DynamicTable, Heading, Inline, Link, List, ListItem, LoadingButton, Lozenge, SectionMessage,
  Stack, Text,
} from '@forge/react';
import { explainRisk } from '../../core/explain-risk.js';
import { isClosed } from '../../core/lifecycle.js';
import { matchRefs } from '../../core/match-refs.js';
import { IMPACT_LABELS, claimedChange, maintenanceName } from '../../core/outcome-text.js';
import { findReached } from '../../core/redundancy.js';
import { periodLabel } from '../../core/time.js';
import { LEVEL_WORDS, buildTimeline, liveStatus } from '../../core/timeline.js';
import { ticketVerdict } from '../../core/verdict.js';
import { DismissButton } from './dismiss-button';
import { STATUS_LABELS, browserZone, localLabel } from './network-words';
import { Runbook } from './runbook';
import { SafeTimes } from './safe-times';

const APPEARANCE = { dark: 'error', possible: 'error', unknown: 'warning', 'last-path': 'warning', ok: 'success' };
const SOURCE_LABELS = { maintnote: 'Read by format', ai: 'Read by AI', person: 'Typed in by a person' };

const LOOK_AHEAD = 28 * 24 * 60 * 60 * 1000; // As far as the timeline.
const levelWords = (level) => LEVEL_WORDS[level].join(' ');

// The time zone of the first site this notice can affect, also when it is cancelled.
export function zoneOfNotice({ circuitRefs }, { sites, circuits, parts }) {
  const [first] = findReached(matchRefs(circuitRefs, circuits, parts), circuits);
  return sites.find(({ id }) => id === first?.circuit.siteId)?.timeZone ?? browserZone();
}

// The tickets with a notice that still needs review and could affect this site.
const reviewTickets = (site, { circuits, windows }) => [...new Set(windows
  .filter((window) => window.needsReview && findReached(window, circuits).some(({ circuit }) => circuit.siteId === site.id))
  .map(({ issueKey }) => issueKey))];

const SiteReasons = ({ entry: { site, level, risks, freezes }, portfolio }) => (
  <Stack space="space.050">
    {risks.map((risk) => (
      <Text key={risk.start}>{`${periodLabel(risk, site.timeZone)}: ${explainRisk(risk, portfolio).join(' ')}`}</Text>
    ))}
    {level === 'unknown' && (
      <Text>
        {'Totality cannot be sure, because a notice for this site still needs review: '}
        {reviewTickets(site, portfolio).map((key, index) => [index > 0 && ', ', <Link key={key} href={`/browse/${key}`} openNewTab>{key}</Link>])}
      </Text>
    )}
    {level === 'ok' && <Text>This work does not put the site at risk.</Text>}
    {freezes.map(({ id, reason }) => <Text key={id}>{`It overlaps a change freeze: ${reason}.`}</Text>)}
  </Stack>
);

// Also used by change-panel.jsx.
export const Verdict = ({ verdict: [worst, ...others], window, portfolio, now }) => (
  <Stack space="space.100">
    <SectionMessage appearance={APPEARANCE[worst.level]} title={`${levelWords(worst.level)}: ${worst.site.name}`}>
      <SiteReasons entry={worst} portfolio={portfolio} />
    </SectionMessage>
    {others.map((entry) => (
      <Stack key={entry.site.id} space="space.050">
        <Text weight="bold">{`${levelWords(entry.level)}: ${entry.site.name}`}</Text>
        <SiteReasons entry={entry} portfolio={portfolio} />
      </Stack>
    ))}
    {window.start <= now && <Text>This work is in progress.</Text>}
  </Stack>
);

// Why an accepted notice has no verdict any more.
function noVerdictReason({ status }, window, now) {
  if (isClosed(status)) return `This maintenance is ${status.toLowerCase()}. Totality no longer warns about it.`;
  // Windows that ended more than 30 days ago are not loaded.
  if (!window || liveStatus(window, now) === 'finished') return 'This maintenance is over.';
  return 'None of its circuits is in your network any more, so Totality cannot warn about it.';
}

// What each row shows, and which quotes prove it. A fact without `quotes` was copied word
// for word.
const FACTS = [
  { label: 'Carrier', fields: ['provider'], value: ({ provider }) => provider },
  { label: 'Reference', fields: ['maintenanceId'], value: ({ maintenanceId }) => maintenanceId },
  { label: 'Circuits', fields: ['circuitRefs'], value: ({ circuitRefs }) => circuitRefs.join(', ') },
  {
    label: 'When',
    fields: ['start', 'end'],
    quotes: ['start', 'end', 'timeZone'],
    // A time that could not be read is null, and an end before the start is no period.
    value: (notice, timeZone) => (notice.start !== null && notice.end > notice.start ? periodLabel(notice, timeZone) : null),
  },
  { label: 'Impact', fields: ['impact'], quotes: ['impact'], value: ({ impact }) => IMPACT_LABELS[impact] },
  { label: 'Status', fields: ['status'], quotes: ['status'], value: ({ status }) => STATUS_LABELS[status] },
];

function exactWords(notice, { fields, quotes }) {
  if (!quotes) return fields.some((field) => notice[field]?.length > 0) ? 'Copied as written' : 'Not stated';
  const found = new Set(quotes.map((name) => notice.quotes?.[name]).filter(Boolean));
  return [...found].map((text) => `"${text}"`).join(', ') || 'Not stated';
}

const WhatWeRead = ({ notice, timeZone }) => {
  const isTypedIn = notice.source === 'person';
  const columns = ['Fact', 'Totality uses', ...(isTypedIn ? [] : ['Words in the notice'])];
  const rows = FACTS.map((fact) => {
    const isCorrected = fact.fields.some((field) => notice.corrected?.includes(field));
    const shown = fact.value(notice, timeZone) || 'Not clear';
    const contents = [
      fact.label,
      isCorrected ? <Inline space="space.100" shouldWrap><Text>{shown}</Text><Lozenge appearance="information">Corrected</Lozenge></Inline> : shown,
      ...(isTypedIn ? [] : [isCorrected && !fact.quotes ? 'Changed by a person' : exactWords(notice, fact)]),
    ];
    return { key: fact.label, cells: contents.map((content, index) => ({ key: columns[index], content })) };
  });
  return (
    <Stack space="space.100">
      <Inline space="space.100" alignBlock="center">
        <Heading as="h3" size="small">What we read</Heading>
        <Lozenge>{SOURCE_LABELS[notice.source]}</Lozenge>
      </Inline>
      <DynamicTable label="What we read" head={{ cells: columns.map((content) => ({ key: content, content })) }} rows={rows} />
    </Stack>
  );
};

// A resent or late email changed nothing, so those two are left out.
const CHANGE_LABELS = {
  new: 'Received',
  updated: 'Updated',
  rescheduled: 'Moved',
  corrected: 'Corrected by a person',
  started: 'Started',
  completed: 'Completed',
  cancelled: 'Cancelled',
};

const Changes = ({ changes, notice, timeZone }) => {
  const shown = changes.filter(({ change }) => CHANGE_LABELS[change]);
  if (shown.length === 0) return null;
  // The times before a change, when it moved them. What came after it is what the next
  // change replaced, or else what is saved now.
  const movedFrom = ({ previous }, index) => {
    const after = shown[index + 1]?.previous ?? notice;
    return previous?.start && (previous.start !== after.start || previous.end !== after.end)
      ? `. Before: ${periodLabel(previous, timeZone)}` : '';
  };
  return (
    <Stack space="space.100">
      <Heading as="h3" size="small">Changes so far</Heading>
      <List type="ordered">
        {shown.map((entry, index) => (
          <ListItem key={`${entry.issueKey}|${entry.change}`}>
            <Text>
              {`${CHANGE_LABELS[entry.change]} on ${localLabel(entry.at, browserZone())} in `}
              <Link href={`/browse/${entry.issueKey}`} openNewTab>{entry.issueKey}</Link>
              {movedFrom(entry, index)}
            </Text>
          </ListItem>
        ))}
      </List>
    </Stack>
  );
};

// What a person must decide about a notice that waits for them.
const Todo = ({ item, isEditable, running, actions }) => {
  const { id, notice, canConfirm } = item;
  const closes = isClosed(notice.status);
  const status = notice.status.toLowerCase();
  return (
    <SectionMessage
      appearance="warning"
      title={!canConfirm ? 'A person must check this notice'
        : closes ? `Is ${maintenanceName(notice)} really ${status}?` : `Did ${maintenanceName(notice)} really change?`}
    >
      <Stack space="space.100">
        {canConfirm
          ? <Text>{`${closes ? `The email says: "${notice.quotes.status}".` : `The AI read that it ${claimedChange(notice)}. An offer is not a change.`
          } Nothing has changed yet. Totality keeps warning about the saved times until you confirm.`}</Text>
          : <List type="unordered">{notice.problems.map((problem) => <ListItem key={problem}>{problem}</ListItem>)}</List>}
        {isEditable ? (
          // Not a ButtonGroup: that one does not wrap, and the panel is narrow next to Rovo.
          <Inline space="space.100" rowSpace="space.100" shouldWrap>
            {canConfirm && (
              <LoadingButton appearance="primary" isLoading={running === 'confirmChange'} isDisabled={running !== null} onClick={() => actions.confirm(id)}>Confirm</LoadingButton>
            )}
            <Button appearance={canConfirm ? 'default' : 'primary'} isDisabled={running !== null} onClick={() => actions.edit(item)}>Correct this notice</Button>
            <DismissButton label={!canConfirm ? 'Not a notice' : closes ? `It is not ${status}` : 'It did not change'} running={running} onDismiss={() => actions.dismiss(id)} />
          </Inline>
        ) : <Text>You need permission to edit this ticket to decide.</Text>}
      </Stack>
    </SectionMessage>
  );
};

// `ticket` is what getTicket answered, with { now, isRovoOn }. `actions` is { edit, confirm, dismiss, checkReply }
// and `running` the name of the resolver that is working, or null.
export const NoticePanel = ({ item, ticket, running, actions }) => {
  const { portfolio, now, issueKey, canEdit, isNoticeProject } = ticket;
  const { id, notice, needsReview, changes } = item;
  const window = portfolio.windows.find((other) => other.id === id);
  const verdict = ticketVerdict(portfolio, id, now);
  // What the timeline shows now. While a change waits, the saved times can still take a site dark.
  const levelNow = (site) => buildTimeline(portfolio, { now, from: now, to: now + LOOK_AHEAD })
    .rows.find((row) => row.site.id === site.id).level;
  const timeZone = zoneOfNotice(notice, portfolio);
  const isCurrent = item.issueKey === issueKey;
  const isEditable = canEdit && isNoticeProject && isCurrent;
  const isAtRisk = verdict.some(({ level, freezes }) => level !== 'ok' || freezes.length > 0);

  return (
    <Stack space="space.200">
      <Heading as="h2" size="medium">{maintenanceName(notice)}</Heading>
      {needsReview && <Todo item={item} isEditable={isEditable} running={running} actions={actions} />}
      {needsReview && verdict.length > 0 && (
        <Text>{`Until then: ${verdict.map(({ site }) => `${site.name} is shown as ${LEVEL_WORDS[levelNow(site)][1]}`).join(', ')}.`}</Text>
      )}
      {!needsReview && (verdict.length > 0
        ? <Verdict verdict={verdict} window={window} portfolio={portfolio} now={now} />
        : <SectionMessage appearance="information"><Text>{noVerdictReason(notice, window, now)}</Text></SectionMessage>)}
      {!isCurrent && (
        <Text>
          {'The newest facts about this maintenance come from '}
          <Link href={`/browse/${item.issueKey}`} openNewTab>{item.issueKey}</Link>
        </Text>
      )}
      <WhatWeRead notice={notice} timeZone={timeZone} />
      {!needsReview && isEditable && (
        <Inline><Button isDisabled={running !== null} onClick={() => actions.edit(item)}>Correct this notice</Button></Inline>
      )}
      <Changes changes={changes} notice={notice} timeZone={timeZone} />
      {!needsReview && canEdit && ticket.hasReply && ticket.isRovoOn && window?.start > now && (
        <Stack space="space.100">
          <Heading as="h3" size="small">{"The carrier's reply"}</Heading>
          <Text>If the carrier offers other times, the Totality agent tests each one against all your sites.</Text>
          <Inline><Button appearance="primary" isDisabled={running !== null} onClick={actions.checkReply}>{"Check the carrier's reply"}</Button></Inline>
        </Stack>
      )}
      {!needsReview && isAtRisk && window.start > now && (
        // The key empties it after a reload, because the old times may no longer be safe.
        <SafeTimes key={now} windowId={id} issueKey={item.issueKey} portfolio={portfolio} now={now} timeZone={verdict[0].site.timeZone} canEdit={canEdit && isCurrent} />
      )}
      {!needsReview && <Runbook key={`runbook-${now}`} noticeId={id} saved={item.runbook} isPlanned={verdict.length > 0} canEdit={isEditable} />}
    </Stack>
  );
};
