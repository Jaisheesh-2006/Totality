// The Totality panel on a ticket. This file loads the ticket and picks what to show;
// notice-panel.jsx shows one notice, incident-panel.jsx an incident, and change-panel.jsx a change.
import React, { useCallback, useEffect, useState } from 'react';
import ForgeReconciler, {
  Button, Inline, LoadingButton, Modal, ModalTransition, SectionMessage, Spinner, Stack, Text,
} from '@forge/react';
import { invoke, rovo } from '@forge/bridge';
import { ChangePanel } from './change-panel';
import { DismissButton } from './dismiss-button';
import { IncidentPanel } from './incident-panel';
import { ItemForm } from './item-form';
import { errorMessage } from './network-words';
import { NoticePanel, zoneOfNotice } from './notice-panel';

const isRovoOn = () => rovo.isEnabled().catch(() => false);

// Why this ticket cannot have a notice, or null.
function whyNot({ projectName, isNoticeProject, portfolio }) {
  if (!projectName) return 'A Jira admin must first choose the project for notices, on the Totality page under Notices.';
  if (!isNoticeProject) return `Totality only reads notices in the project ${projectName}.`;
  if (portfolio.circuits.length === 0) return 'Totality cannot match a notice yet. A Jira admin must first add your circuits, on the Totality page under Your network.';
  return null;
}

const Unread = ({ ticket, running, actions }) => {
  const problem = whyNot(ticket);
  if (problem) return <SectionMessage title="Nothing to show here"><Text>{problem}</Text></SectionMessage>;
  return (
    <Stack space="space.200">
      <Text>
        {`Totality has no notice from this ticket. It reads standard notices by itself. For any other email, ${
          ticket.isRovoOn ? 'let the Totality agent read it.' : 'type in the facts, because Rovo is not turned on for this site.'}`}
      </Text>
      {ticket.canEdit ? (
        <Inline space="space.100" rowSpace="space.100" shouldWrap>
          {ticket.isRovoOn && <Button appearance="primary" isDisabled={running !== null} onClick={actions.read}>Read this notice</Button>}
          <Button appearance={ticket.isRovoOn ? 'default' : 'primary'} isDisabled={running !== null} onClick={() => actions.edit(null)}>Type it in</Button>
          <DismissButton label="Not a notice" running={running} onDismiss={() => actions.dismiss()} />
        </Inline>
      ) : <Text>You need permission to edit this ticket to read it as a notice.</Text>}
    </Stack>
  );
};

const App = () => {
  const [ticket, setTicket] = useState(null); // What getTicket answered, with { now, isRovoOn }
  const [failure, setFailure] = useState(null); // Why loading failed
  const [message, setMessage] = useState(null); // { appearance, text }
  const [running, setRunning] = useState(null); // The name of the resolver that is working
  const [loading, setLoading] = useState(false);
  const [editing, setEditing] = useState(null); // { item }, where item is null for a new notice

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [answer, rovoOn] = await Promise.all([invoke('getTicket'), isRovoOn()]);
      setTicket({ ...answer, now: Date.now(), isRovoOn: rovoOn });
      setFailure(null);
    } catch (error) {
      setFailure(errorMessage(error));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  // Says what happened and loads the panel again. view.refresh() would also load the ticket
  // around it, but it restarts this panel, and the message would be gone.
  const finish = async (answer) => {
    setMessage({ appearance: answer.ok ? 'success' : 'warning', text: answer.message });
    await load();
  };

  const run = async (name, payload) => {
    setRunning(name);
    setMessage(null);
    try {
      await finish(await invoke(name, payload));
    } catch (error) {
      setMessage({ appearance: 'error', text: `Could not finish: ${errorMessage(error)}. It is safe to try again.` });
    } finally {
      setRunning(null);
    }
  };

  // Opens the Rovo chat with our agent and the request already filled in.
  const ask = async (prompt, text) => {
    try {
      await rovo.open({ type: 'forge', agentName: 'Totality', agentKey: 'totality-agent', prompt });
      setMessage({ appearance: 'information', text });
    } catch (error) {
      setMessage({ appearance: 'error', text: `Could not open Rovo: ${errorMessage(error)}` });
    }
  };

  const edit = (item) => setEditing({
    item: item && {
      id: item.id,
      isAccepted: !item.needsReview,
      notice: item.notice,
      timeZone: zoneOfNotice(item.notice, ticket.portfolio),
    },
  });

  const reload = () => {
    setMessage(null);
    return load();
  };

  const actions = {
    read: () => ask('Read this notice', 'The agent reads the notice in the Rovo chat. When it is done, press Reload.'),
    checkReply: () => ask("Check the carrier's reply", 'The agent tests every time the carrier offers, in the Rovo chat. Nothing changes until you decide.'),
    edit,
    confirm: (id) => run('confirmChange', { id }),
    dismiss: (id) => run('dismissNotice', { id }),
  };

  if (failure || ticket?.ready === false) {
    return (
      <Stack space="space.200" alignInline="start">
        {failure
          ? <SectionMessage appearance="error" title="Could not load this panel"><Text>{failure}</Text></SectionMessage>
          : <SectionMessage title="Setting up"><Text>Totality is preparing its database. Try again in a minute.</Text></SectionMessage>}
        <LoadingButton isLoading={loading} onClick={load}>Try again</LoadingButton>
      </Stack>
    );
  }
  if (!ticket) return <Spinner label="Loading" />;

  return (
    <Stack space="space.300">
      {message && <SectionMessage appearance={message.appearance}><Text>{message.text}</Text></SectionMessage>}
      {ticket.isIncident && (
        <IncidentPanel ticket={ticket} running={running} onPick={(siteId) => run('setIncidentSite', { siteId })} />
      )}
      {ticket.change && (
        <ChangePanel ticket={ticket} running={running} onSave={(circuitIds) => run('saveChange', { circuitIds })} />
      )}
      {!ticket.isIncident && !ticket.change && ticket.notices.length === 0 && <Unread ticket={ticket} running={running} actions={actions} />}
      {ticket.notices.map((item) => <NoticePanel key={item.id} item={item} ticket={ticket} running={running} actions={actions} />)}
      <Stack alignInline="start">
        <LoadingButton appearance="subtle" spacing="compact" isLoading={loading} onClick={reload}>Reload</LoadingButton>
      </Stack>
      <ModalTransition>
        {editing && (
          <Modal onClose={() => setEditing(null)}>
            <ItemForm
              type="notice"
              item={editing.item}
              portfolio={ticket.portfolio}
              onClose={() => setEditing(null)}
              onSaved={async (answer) => {
                setEditing(null);
                await finish(answer);
              }}
            />
          </Modal>
        )}
      </ModalTransition>
    </Stack>
  );
};

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
