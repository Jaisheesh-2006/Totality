// The ticket panel of an incident: the carrier maintenance that likely caused it, or a
// list to pick the site from. src/core/incidents.js decides what is a likely cause.
import React, { useState } from 'react';
import {
  Box, HelperMessage, Inline, Label, Link, List, ListItem, LoadingButton, SectionMessage, Select, Stack, Text,
} from '@forge/react';
import { describeCause, likelyCauses } from '../../core/incidents.js';

const PickSite = ({ sites, chosen, running, onPick }) => {
  const options = sites.map(({ id, name }) => ({ value: id, label: name }));
  const [site, setSite] = useState(options.find(({ value }) => value === chosen) ?? null);
  return (
    <Stack space="space.100">
      <Box>
        <Label labelFor="incident-site">{chosen ? 'Another site?' : 'Which site has the problem?'}</Label>
        <Select inputId="incident-site" options={options} value={site} onChange={setSite} />
        <HelperMessage>Totality then looks for carrier maintenance at that site.</HelperMessage>
      </Box>
      <Inline>
        <LoadingButton
          isLoading={running === 'setIncidentSite'}
          isDisabled={running !== null || !site || site.value === chosen}
          onClick={() => onPick(site.value)}
        >
          Save site
        </LoadingButton>
      </Inline>
    </Stack>
  );
};

const Cause = ({ causes, portfolio }) => (
  <SectionMessage appearance="warning" title={causes.length === 1 ? 'Likely cause: carrier maintenance' : 'Likely causes: carrier maintenance'}>
    <Stack space="space.100">
      <List type="unordered">
        {causes.map((cause) => {
          const { issueKey } = portfolio.windows.find(({ id }) => id === cause.windowId);
          return (
            <ListItem key={`${cause.windowId}|${cause.siteId}`}>
              <Text>
                {`${describeCause(cause, portfolio)} `}
                <Link href={`/browse/${issueKey}`} openNewTab>{issueKey}</Link>
              </Text>
            </ListItem>
          );
        })}
      </List>
      <Text>Timing is not proof: please check with the carrier.</Text>
    </Stack>
  </SectionMessage>
);

// `ticket` is what getTicket answered. Its `incident` is null when nobody has checked this
// ticket yet, for example because it is older than the setting.
export const IncidentPanel = ({ ticket, running, onPick }) => {
  const { incident, portfolio, canEdit } = ticket;
  const sites = portfolio.sites.filter(({ id }) => incident?.siteIds.includes(id));
  const causes = incident ? likelyCauses(incident, portfolio) : [];

  if (portfolio.sites.length === 0) {
    return <SectionMessage title="No sites yet"><Text>A Jira admin must first add your sites and circuits, on the Totality page under Your network.</Text></SectionMessage>;
  }
  return (
    <Stack space="space.200">
      {causes.length > 0 && <Cause causes={causes} portfolio={portfolio} />}
      {causes.length === 0 && sites.length > 0 && (
        <SectionMessage appearance="information" title="No carrier maintenance found">
          <Text>{`Totality knows of no carrier maintenance that was live at ${sites.map(({ name }) => name).join(' or ')} when this incident started.`}</Text>
        </SectionMessage>
      )}
      {sites.length === 0 && (
        <Text>
          {incident
            ? 'This ticket does not name one of your sites or lines, so Totality cannot look for a cause.'
            : 'Totality has not checked this incident yet. A new one takes up to a minute.'}
        </Text>
      )}
      {canEdit && <PickSite key={sites[0]?.id} sites={portfolio.sites} chosen={sites.length === 1 ? sites[0].id : undefined} running={running} onPick={onPick} />}
    </Stack>
  );
};
