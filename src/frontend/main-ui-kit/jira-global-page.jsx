import React from 'react';
import ForgeReconciler, { Tab, TabList, TabPanel, Tabs } from '@forge/react';
import { ChecksTab } from './checks-tab';
import { NetworkTab } from './network-tab';

const App = () => (
  <Tabs id="totality-tabs">
    <TabList>
      <Tab>Your network</Tab>
      <Tab>Platform checks</Tab>
    </TabList>
    <TabPanel><NetworkTab /></TabPanel>
    <TabPanel><ChecksTab /></TabPanel>
  </Tabs>
);

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
