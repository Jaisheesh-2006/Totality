import React, { useState } from 'react';
import ForgeReconciler, { Tab, TabList, TabPanel, Tabs, Text } from '@forge/react';
import { ChecksTab } from './checks-tab';
import { NetworkTab } from './network-tab';
import { NoticesTab } from './notices-tab';
import { TimelineTab } from './timeline-tab';

const TABS = [
  { title: 'Timeline', Content: TimelineTab },
  { title: 'Your network', Content: NetworkTab },
  { title: 'Notices', Content: NoticesTab },
  { title: 'Platform checks', Content: ChecksTab },
];

const App = () => {
  const [selected, setSelected] = useState(0);
  return (
    <Tabs id="totality-tabs" selected={selected} onChange={setSelected}>
      <TabList>{TABS.map(({ title }) => <Tab key={title}>{title}</Tab>)}</TabList>
      {/* Forge draws every panel at once. Filling only the open one makes a tab load
          fresh data each time it is opened. */}
      {TABS.map(({ title, Content }, index) => (
        <TabPanel key={title}>{index === selected ? <Content onOpenTimeline={() => setSelected(0)} /> : <Text> </Text>}</TabPanel>
      ))}
    </Tabs>
  );
};

ForgeReconciler.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
