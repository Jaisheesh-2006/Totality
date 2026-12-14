import React, { useEffect, useState } from 'react';
import ForgeReconciler, { Spinner, Text } from '@forge/react';
import { invoke } from '@forge/bridge';

const describe = (ticket) => {
  if (!ticket) return 'Totality has not processed this ticket. It only sees tickets created after the app was updated.';
  if (ticket.error) return `Totality saw this ticket, then hit a problem: ${ticket.error}`;
  if (!ticket.checkedAt) return 'Totality saw this ticket and is still reading it. Reload in about 20 seconds.';
  const circuits = (ticket.ics ?? []).flatMap((file) => file.circuitRefs ?? []);
  return circuits.length > 0
    ? `Totality read a maintenance notice for circuit ${circuits.join(', ')}.`
    : 'Totality saw this ticket. It has no standard notice file attached.';
};

const App = () => {
  const [message, setMessage] = useState(null);
  useEffect(() => {
    invoke('getTicketCheck')
      .then((ticket) => setMessage(describe(ticket)))
      .catch((error) => setMessage(`Could not load: ${error?.message ?? error}`));
  }, []);
  return message ? <Text>{message}</Text> : <Spinner label="Loading" />;
};

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
