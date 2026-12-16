// "Your network": the sites, circuits, shared parts and freezes the engine works with.
import React, { useCallback, useEffect, useState } from 'react';
import {
  Box, Button, ButtonGroup, DynamicTable, EmptyState, Heading, Inline, LoadingButton, Modal, ModalBody, ModalFooter,
  ModalHeader, ModalTitle, ModalTransition, SectionMessage, Spinner, Stack, Text, xcss,
} from '@forge/react';
import { invoke } from '@forge/bridge';
import { ImportCsv } from './import-csv';
import { ItemForm } from './item-form';
import { PART_KIND_LABELS, count, errorMessage, hourLabel, localLabel, zoneOfFreeze } from './network-words';

// Without this, a tab is only as wide as its content.
const FULL_WIDTH = xcss({ width: '100%' });

const circuitsAt = (site, { circuits }) => circuits.filter((circuit) => circuit.siteId === site.id);
const circuitsUsing = (part, { circuits }) => circuits.filter((circuit) => circuit.dependsOn.includes(part.id));
const nameOf = (list, id) => list.find((item) => item.id === id)?.name ?? '';

// One entry per table: its columns, what each cell shows, and what deleting an item
// also changes, so that nobody is surprised.
const SECTIONS = [
  {
    type: 'site',
    list: 'sites',
    title: 'Sites',
    add: 'Add site',
    columns: ['Name', 'Time zone', 'Maintenance allowed', 'Circuits'],
    cells: (site, portfolio) => [
      site.name,
      site.timeZone,
      site.allowedFrom === site.allowedTo ? 'Any time' : `${hourLabel(site.allowedFrom)} to ${hourLabel(site.allowedTo)}`,
      String(circuitsAt(site, portfolio).length),
    ],
    label: (site) => site.name,
    deleting: (site, portfolio) => {
      const freezes = portfolio.freezes.filter((freeze) => freeze.siteId === site.id);
      return `This also deletes its ${count(circuitsAt(site, portfolio).length, 'circuit')} and ${count(freezes.length, 'change freeze')}.`;
    },
  },
  {
    type: 'circuit',
    list: 'circuits',
    title: 'Circuits',
    add: 'Add circuit',
    needsSite: true,
    columns: ['Site', 'Carrier', 'Reference', 'Shared parts'],
    cells: (circuit, { sites, parts }) => [
      nameOf(sites, circuit.siteId),
      circuit.carrier,
      circuit.ref,
      circuit.dependsOn.map((id) => nameOf(parts, id)).join(', ') || 'None',
    ],
    label: (circuit) => `${circuit.carrier} ${circuit.ref}`,
    deleting: (circuit, { sites }) => `Totality will no longer count it as a path to ${nameOf(sites, circuit.siteId)}.`,
  },
  {
    type: 'part',
    list: 'parts',
    title: 'Shared parts',
    add: 'Add shared part',
    columns: ['Name', 'Kind', 'Reference', 'Used by'],
    cells: (part, portfolio) => [
      part.name,
      PART_KIND_LABELS[part.kind] ?? part.kind,
      part.ref ?? '',
      count(circuitsUsing(part, portfolio).length, 'circuit'),
    ],
    label: (part) => part.name,
    deleting: (part, portfolio) => {
      const using = circuitsUsing(part, portfolio).length;
      return using > 0 ? `It is shared by ${count(using, 'circuit')}. Without it, Totality can miss a risk.` : 'No circuit uses it.';
    },
  },
  {
    type: 'freeze',
    list: 'freezes',
    title: 'Change freezes',
    add: 'Add change freeze',
    columns: ['Reason', 'Where', 'Start', 'End', 'Time zone'],
    cells: (freeze, { sites }) => {
      const timeZone = zoneOfFreeze(freeze, sites);
      return [
        freeze.reason,
        freeze.siteId ? nameOf(sites, freeze.siteId) : 'Every site',
        localLabel(freeze.start, timeZone),
        localLabel(freeze.end, timeZone),
        timeZone,
      ];
    },
    label: (freeze) => freeze.reason,
    deleting: () => 'Totality will no longer warn about maintenance in this period.',
  },
];

const Section = ({ section, portfolio, canEdit, onEdit, onDelete }) => {
  const { type, title, add, columns, cells, label, needsSite } = section;
  const items = portfolio[section.list];
  const head = [...columns, ...(canEdit ? ['Actions'] : [])];
  return (
    <Stack space="space.100">
      <Inline spread="space-between" alignBlock="center">
        <Heading as="h3" size="small">{title}</Heading>
        {canEdit && (
          <Button isDisabled={needsSite && portfolio.sites.length === 0} onClick={() => onEdit(type, null)}>{add}</Button>
        )}
      </Inline>
      <DynamicTable
        label={title}
        head={{ cells: head.map((content) => ({ key: content, content })) }}
        rows={items.map((item) => ({
          key: item.id,
          cells: [
            ...cells(item, portfolio).map((content, index) => ({ key: columns[index], content })),
            ...(canEdit ? [{
              key: 'Actions',
              content: (
                <ButtonGroup label={`Actions for ${label(item)}`}>
                  <Button spacing="compact" onClick={() => onEdit(type, item)}>Edit</Button>
                  <Button spacing="compact" appearance="subtle" onClick={() => onDelete(section, item)}>Delete</Button>
                </ButtonGroup>
              ),
            }] : []),
          ],
        }))}
        rowsPerPage={20}
        emptyView={`No ${title.toLowerCase()} yet.`}
      />
    </Stack>
  );
};

const ConfirmDelete = ({ section, item, portfolio, onClose, onDeleted }) => {
  const [running, setRunning] = useState(false);
  const [problem, setProblem] = useState(null);
  const remove = async () => {
    setRunning(true);
    try {
      const answer = await invoke('deleteNetworkItem', { type: section.type, id: item.id });
      if (answer.ok) await onDeleted();
      else setProblem(answer.message);
    } catch (error) {
      setProblem(`Could not delete everything: ${errorMessage(error)}. It is safe to try again.`);
    } finally {
      setRunning(false);
    }
  };
  return (
    <>
      <ModalHeader>
        <ModalTitle appearance="warning">{`Delete ${section.label(item)}?`}</ModalTitle>
      </ModalHeader>
      <ModalBody>
        <Stack space="space.200">
          {problem && <SectionMessage appearance="error"><Text>{problem}</Text></SectionMessage>}
          <Text>{`${section.deleting(item, portfolio)} This cannot be undone.`}</Text>
        </Stack>
      </ModalBody>
      <ModalFooter>
        <Button appearance="subtle" onClick={onClose}>Cancel</Button>
        <LoadingButton appearance="danger" isLoading={running} onClick={remove}>Delete</LoadingButton>
      </ModalFooter>
    </>
  );
};

export const NetworkTab = () => {
  const [network, setNetwork] = useState(null); // { ready, canEdit, portfolio }
  const [problem, setProblem] = useState(null);
  const [dialog, setDialog] = useState(null); // { name: 'edit' | 'delete' | 'import', ... }

  const refresh = useCallback(async () => {
    try {
      setNetwork(await invoke('getNetwork'));
      setProblem(null);
    } catch (error) {
      setProblem(errorMessage(error));
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const close = () => setDialog(null);
  const closeAndRefresh = async () => {
    await refresh();
    close();
  };
  const edit = (type, item) => setDialog({ name: 'edit', type, item });

  if (problem) {
    return (
      <Box paddingBlock="space.200" xcss={FULL_WIDTH}>
        <Stack space="space.200" alignInline="start">
          <SectionMessage appearance="error" title="Could not load your network"><Text>{problem}</Text></SectionMessage>
          <Button onClick={refresh}>Try again</Button>
        </Stack>
      </Box>
    );
  }
  if (!network) return <Spinner label="Loading your network" />;
  if (!network.ready) {
    return (
      <Box paddingBlock="space.200" xcss={FULL_WIDTH}>
        <Stack space="space.200" alignInline="start">
          <SectionMessage title="Setting up"><Text>Totality is preparing its database. Try again in a minute.</Text></SectionMessage>
          <Button onClick={refresh}>Try again</Button>
        </Stack>
      </Box>
    );
  }

  const { canEdit, portfolio } = network;
  const isEmpty = SECTIONS.every(({ list }) => portfolio[list].length === 0);
  const importButton = <Button onClick={() => setDialog({ name: 'import' })}>Import from CSV</Button>;

  return (
    <Box paddingBlock="space.200" xcss={FULL_WIDTH}>
      <Stack space="space.400">
        {!canEdit && !isEmpty && (
          <SectionMessage title="You can look, but not change"><Text>Only Jira admins can change the network. Ask one to add or correct something.</Text></SectionMessage>
        )}
        {isEmpty && !canEdit && (
          <EmptyState
            header="No network yet"
            description="A Jira admin needs to add your sites and internet circuits first. After that, you can see them here."
          />
        )}
        {isEmpty && canEdit && (
          <EmptyState
            header="Tell Totality about your network"
            description="Add each site and the internet circuits that reach it. Totality uses them to see when maintenance would take a site offline. To look around first, load the demo data in the Notices tab."
            primaryAction={<Button appearance="primary" onClick={() => edit('site', null)}>Add your first site</Button>}
            secondaryAction={importButton}
          />
        )}
        {!isEmpty && (
          <>
            <Inline spread="space-between" alignBlock="center">
              <Heading as="h2" size="medium">Your network</Heading>
              {canEdit && importButton}
            </Inline>
            {SECTIONS.map((section) => (
              <Section
                key={section.type}
                section={section}
                portfolio={portfolio}
                canEdit={canEdit}
                onEdit={edit}
                onDelete={(target, item) => setDialog({ name: 'delete', section: target, item })}
              />
            ))}
          </>
        )}
      </Stack>

      <ModalTransition>
        {dialog && (
          <Modal onClose={close} width={dialog.name === 'import' ? 'large' : 'medium'}>
            {dialog.name === 'edit' && (
              <ItemForm type={dialog.type} item={dialog.item} portfolio={portfolio} onClose={close} onSaved={closeAndRefresh} />
            )}
            {dialog.name === 'delete' && (
              <ConfirmDelete section={dialog.section} item={dialog.item} portfolio={portfolio} onClose={close} onDeleted={closeAndRefresh} />
            )}
            {dialog.name === 'import' && <ImportCsv onClose={close} onImported={refresh} />}
          </Modal>
        )}
      </ModalTransition>
    </Box>
  );
};
