// "Notices": where carrier emails arrive, and a box to paste one by hand.
import React, { useCallback, useEffect, useState } from 'react';
import {
  Box, Button, ErrorMessage, Heading, HelperMessage, Inline, Label, Link, LoadingButton, SectionMessage, Select,
  Spinner, Stack, Text, TextArea, xcss,
} from '@forge/react';
import { invoke, requestJira } from '@forge/bridge';
import { DemoData } from './demo-data';
import { errorMessage } from './network-words';
import { RunbookSpace } from './runbook-space';

const FULL_WIDTH = xcss({ width: '100%' });

const option = ({ id, name }) => ({ value: id, label: name });

async function getJson(path) {
  const response = await requestJira(path);
  if (!response.ok) throw new Error(`Jira answered ${response.status}`);
  return response.json();
}

// Jira gives 50 projects at a time.
async function loadServiceProjects() {
  const projects = [];
  for (let page = { isLast: false }; !page.isLast;) {
    page = await getJson(`/rest/api/3/project/search?typeKey=service_desk&orderBy=name&startAt=${projects.length}`);
    projects.push(...page.values);
    if (page.values.length === 0) break;
  }
  return projects.map(option);
}

const loadWorkTypes = async (projectId) =>
  (await getJson(`/rest/api/3/project/${projectId}`)).issueTypes.filter((type) => !type.subtask).map(option);

const ChooseProject = ({ saved, onSaved, onCancel }) => {
  const [projects, setProjects] = useState(null);
  const [workTypes, setWorkTypes] = useState([]);
  const [project, setProject] = useState(null);
  const [workType, setWorkType] = useState(null);
  const [incidentTypes, setIncidentTypes] = useState([]);
  const [changeTypes, setChangeTypes] = useState([]);
  const [running, setRunning] = useState(false);
  const [problem, setProblem] = useState(null);

  const pick = async (choice) => {
    setProject(choice);
    setWorkType(null);
    setWorkTypes([]);
    setIncidentTypes([]);
    setChangeTypes([]);
    setProblem(null);
    try {
      const types = await loadWorkTypes(choice.value);
      setWorkTypes(types);
      setWorkType(types.find((type) => type.value === saved?.issueTypeId) ?? null);
      const current = saved?.id === choice.value ? saved : {};
      // Without an earlier choice, the names decide: "[System] Incident", but not "[System]
      // Post-incident review".
      const choose = (savedIds, usual) => types.filter(({ value, label }) => (savedIds ? savedIds.includes(value) : usual.test(label.trim())));
      setIncidentTypes(choose(current.incidentTypeIds, /\bincident$/i));
      setChangeTypes(choose(current.changeTypeIds, /\bchange$/i));
    } catch (error) {
      setProblem(`Could not load the work types: ${errorMessage(error)}`);
    }
  };

  useEffect(() => {
    loadServiceProjects()
      .then((list) => {
        setProjects(list);
        const current = list.find((item) => item.value === saved?.id);
        if (current) pick(current);
      })
      .catch((error) => {
        setProjects([]);
        setProblem(`Could not load your projects: ${errorMessage(error)}`);
      });
  }, []);

  const save = async () => {
    setRunning(true);
    try {
      const answer = await invoke('saveNoticeProject', {
        projectId: project.value, issueTypeId: workType.value, incidentTypeIds: incidentTypes.map(({ value }) => value), changeTypeIds: changeTypes.map(({ value }) => value),
      });
      if (answer.ok) await onSaved();
      else setProblem(answer.message);
    } catch (error) {
      setProblem(`Could not save: ${errorMessage(error)}`);
    } finally {
      setRunning(false);
    }
  };

  return (
    <Stack space="space.200">
      <Heading as="h3" size="small">Where do carrier notices arrive?</Heading>
      <Text>Totality reads every new ticket in this project and ignores all others. It answers with internal comments, which customers cannot see.</Text>
      <Text>Tickets that need a person get the label totality-needs-review. To list them, make a queue with this filter: labels = "totality-needs-review"</Text>
      <Box>
        <Label labelFor="project">Service project</Label>
        <Select inputId="project" options={projects ?? []} value={project} isLoading={!projects} onChange={pick} />
        {projects?.length === 0 && !problem && <ErrorMessage>You have no Jira Service Management project yet. Create one first.</ErrorMessage>}
      </Box>
      <Box>
        <Label labelFor="work-type">Work type for pasted notices</Label>
        <Select inputId="work-type" options={workTypes} value={workType} isDisabled={workTypes.length === 0} onChange={setWorkType} />
        <HelperMessage>Choose one that needs only a title and a description.</HelperMessage>
      </Box>
      <Box>
        <Label labelFor="incident-types">Work types that are incidents</Label>
        <Select inputId="incident-types" options={workTypes} value={incidentTypes} isMulti isDisabled={workTypes.length === 0} onChange={(chosen) => setIncidentTypes(chosen ?? [])} />
        <HelperMessage>Totality links a new incident to the carrier maintenance that was live at its site. Leave this empty to turn it off.</HelperMessage>
      </Box>
      <Box>
        <Label labelFor="change-types">Work types that are changes</Label>
        <Select inputId="change-types" options={workTypes} value={changeTypes} isMulti isDisabled={workTypes.length === 0} onChange={(chosen) => setChangeTypes(chosen ?? [])} />
        <HelperMessage>Your own work can take a site offline too. In the ticket of a change, a person picks its lines. Leave this empty to turn it off.</HelperMessage>
      </Box>
      {problem && <SectionMessage appearance="error"><Text>{problem}</Text></SectionMessage>}
      <Inline space="space.100">
        <LoadingButton appearance="primary" isLoading={running} isDisabled={!project || !workType} onClick={save}>Save</LoadingButton>
        {saved && <Button appearance="subtle" onClick={onCancel}>Cancel</Button>}
      </Inline>
    </Stack>
  );
};

const PasteNotice = () => {
  const [text, setText] = useState('');
  const [round, setRound] = useState(0); // Goes up to empty the box
  const [running, setRunning] = useState(false);
  const [problem, setProblem] = useState(null);
  const [created, setCreated] = useState(null); // { issueKey, isStandard }

  // The last ticket says nothing about the next notice.
  const changeText = (next) => {
    setText(next);
    setCreated(null);
  };

  const send = async () => {
    setRunning(true);
    setProblem(null);
    setCreated(null);
    try {
      const answer = await invoke('pasteNotice', { text });
      if (answer.ok) {
        setCreated(answer);
        setText('');
        setRound(round + 1);
      } else {
        setProblem(answer.message);
      }
    } catch (error) {
      setProblem(`Could not create the ticket: ${errorMessage(error)}`);
    } finally {
      setRunning(false);
    }
  };

  return (
    <Stack space="space.200">
      <Heading as="h3" size="small">Paste a notice</Heading>
      <Box>
        <Label labelFor="notice-text">Text of the email or of its .ics file</Label>
        {/* No `value`: UI Kit sends it back too slowly, and fast typing would lose letters. */}
        <TextArea key={round} id="notice-text" isMonospaced minimumRows={8} onChange={(event) => changeText(event.target.value)} />
      </Box>
      {problem && <SectionMessage appearance="error"><Text>{problem}</Text></SectionMessage>}
      {created && (
        <SectionMessage appearance="success" title="Ticket created">
          <Text>
            <Link href={`/browse/${created.issueKey}`} openNewTab>{created.issueKey}</Link>
            {created.isStandard
              ? ' is being read now. The result appears there as a comment within a minute.'
              : ' is not in the standard format, so the Totality agent must read it. Open the ticket and press "Read this notice" in the Totality panel.'}
          </Text>
        </SectionMessage>
      )}
      <Inline>
        <LoadingButton appearance="primary" isLoading={running} isDisabled={!text.trim()} onClick={send}>Create ticket</LoadingButton>
      </Inline>
    </Stack>
  );
};

export const NoticesTab = ({ onOpenTimeline }) => {
  const [setup, setSetup] = useState(null); // { ready, project, canChoose, runbookSpace, hasCircuits }
  const [problem, setProblem] = useState(null);
  const [choosing, setChoosing] = useState(false);

  const refresh = useCallback(async () => {
    try {
      setSetup(await invoke('getNoticeSetup'));
      setProblem(null);
    } catch (error) {
      setProblem(errorMessage(error));
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  if (!setup && !problem) return <Spinner label="Loading notices" />;
  if (problem || !setup.ready) {
    return (
      <Box paddingBlock="space.200" xcss={FULL_WIDTH}>
        <Stack space="space.200" alignInline="start">
          {problem
            ? <SectionMessage appearance="error" title="Could not load this page"><Text>{problem}</Text></SectionMessage>
            : <SectionMessage title="Setting up"><Text>Totality is preparing its database. Try again in a minute.</Text></SectionMessage>}
          <Button onClick={refresh}>Try again</Button>
        </Stack>
      </Box>
    );
  }

  const { project, canChoose, runbookSpace, hasCircuits } = setup;
  const finishChoosing = async () => {
    await refresh();
    setChoosing(false);
  };

  return (
    <Box paddingBlock="space.200" xcss={FULL_WIDTH}>
      <Stack space="space.400">
        <Heading as="h2" size="medium">Notices</Heading>
        {!hasCircuits && (
          <SectionMessage appearance="warning" title="Add your network first">
            <Text>Totality cannot match a notice until your circuits are saved under Your network.</Text>
            {canChoose && (
              <Text>{project
                ? 'To look around first, load the demo data at the bottom of this page.'
                : 'To look around first, choose a project here. After that, you can load demo data on this page.'}
              </Text>
            )}
          </SectionMessage>
        )}
        {!project && !canChoose && (
          <SectionMessage title="Not ready yet"><Text>A Jira admin must first choose the project where carrier notices arrive.</Text></SectionMessage>
        )}
        {canChoose && (!project || choosing) && (
          <ChooseProject saved={project} onSaved={finishChoosing} onCancel={() => setChoosing(false)} />
        )}
        {project && !choosing && (
          <>
            <Inline space="space.200" alignBlock="center">
              <Text>{`Totality reads every new ticket in ${project.name} (${project.key}).`}</Text>
              {canChoose && <Button spacing="compact" onClick={() => setChoosing(true)}>Change project</Button>}
            </Inline>
            {!project.incidentTypeIds && canChoose && (
              <SectionMessage title="New: find the cause of an incident">
                <Text>Totality can link an incident to the carrier maintenance that likely caused it. Press "Change project" and choose which work types are incidents.</Text>
              </SectionMessage>
            )}
            {!project.changeTypeIds && canChoose && (
              <SectionMessage title="New: check your own changes">
                <Text>Totality can count your team's changes together with carrier maintenance. Press "Change project" and choose which work types are changes.</Text>
              </SectionMessage>
            )}
            <PasteNotice />
            {canChoose && <RunbookSpace space={runbookSpace} onSaved={refresh} />}
            <DemoData onChanged={refresh} onOpenTimeline={onOpenTimeline} />
          </>
        )}
      </Stack>
    </Box>
  );
};
