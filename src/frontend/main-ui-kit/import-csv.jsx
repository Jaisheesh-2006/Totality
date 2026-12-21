// Adds many circuits at once from a spreadsheet. The backend reads the text and
// decides what fits; this screen shows its answer before anything is saved.
import React, { useState } from 'react';
import {
  Button, CodeBlock, DynamicTable, FilePicker, Label, LoadingButton, ModalBody, ModalFooter, ModalHeader,
  ModalTitle, SectionMessage, Stack, Text, TextArea,
} from '@forge/react';
import { invoke } from '@forge/bridge';
import { count, errorMessage } from './network-words';

const EXAMPLE = `site,time zone,allowed from,allowed to,carrier,reference,shared parts
Leeds warehouse,Europe/London,22,6,Northwind Fiber,NW-LEE-014,Canal Street duct
Leeds warehouse,Europe/London,22,6,Harbor Networks,HN-LEE-220,Canal Street duct; North entry`;

// The file picker hands over the file as base64 text.
const decodeFile = ({ data }) => {
  const bytes = Uint8Array.from(atob(data.split(',').pop()), (char) => char.charCodeAt(0));
  return new TextDecoder().decode(bytes);
};

const describe = ({ sites, parts, circuits }) =>
  `${count(sites, 'site')}, ${count(circuits, 'circuit')} and ${count(parts, 'shared part')}`;

// Long files push the list of problems out of view, so the message mentions it too.
const leftOut = ({ rejected }) =>
  rejected.length > 0 ? ` ${count(rejected.length, 'problem')} found, see the list below.` : '';

const Rejected = ({ rows }) => (
  <DynamicTable
    caption={`${count(rows.length, 'problem')} found`}
    head={{ cells: [{ key: 'line', content: 'Line' }, { key: 'reason', content: 'Why it is left out' }] }}
    rows={rows.map(({ line, reason }) => ({
      key: String(line),
      cells: [{ key: 'line', content: String(line) }, { key: 'reason', content: reason }],
    }))}
    rowsPerPage={10}
  />
);

export const ImportCsv = ({ onClose, onImported }) => {
  const [text, setText] = useState('');
  const [picked, setPicked] = useState({ text: '', count: 0 }); // The last file, and how many so far
  const [preview, setPreview] = useState(null);
  const [done, setDone] = useState(null);
  const [problem, setProblem] = useState(null);
  const [running, setRunning] = useState(false);

  // A preview is only true for the text it was made from.
  const changeText = (next) => {
    setText(next);
    setPreview(null);
    setProblem(null);
  };

  const pickFile = ([file]) => {
    try {
      if (!file) return;
      const content = decodeFile(file);
      changeText(content);
      setPicked({ text: content, count: picked.count + 1 });
    } catch {
      setProblem('Could not read this file. Paste its text below instead.');
    }
  };

  const run = async (name, onAnswer) => {
    setRunning(true);
    setProblem(null);
    try {
      const answer = await invoke(name, { text });
      if (answer.ok) await onAnswer(answer);
      else setProblem(answer.message);
    } catch (error) {
      setProblem(`Could not finish: ${errorMessage(error)}. It is safe to try again.`);
    } finally {
      setRunning(false);
    }
  };

  const finish = async (answer) => {
    setDone(answer);
    await onImported();
  };

  return (
    <>
      <ModalHeader>
        <ModalTitle>Import circuits</ModalTitle>
      </ModalHeader>
      <ModalBody>
        <Stack space="space.200">
          {problem && <SectionMessage appearance="error"><Text>{problem}</Text></SectionMessage>}
          {done ? (
            <SectionMessage appearance="success" title="Import finished"><Text>{`Added ${describe(done)}.${leftOut(done)}`}</Text></SectionMessage>
          ) : (
            <>
              <Text>One row per circuit. Separate shared parts with a semicolon. An import only adds: it never changes what is already saved.</Text>
              <CodeBlock text={EXAMPLE} showLineNumbers={false} shouldWrapLongLines />
              <FilePicker label="Choose a CSV file" onChange={pickFile} />
              <Label labelFor="csv-text">Or paste the rows, with the column names</Label>
              {/* No `value`: UI Kit sends it back too slowly, and fast typing would lose letters. */}
              <TextArea key={picked.count} id="csv-text" defaultValue={picked.text} isMonospaced minimumRows={6} onChange={(event) => changeText(event.target.value)} />
              {preview && (
                <SectionMessage appearance={preview.circuits > 0 ? 'information' : 'warning'} title={preview.circuits > 0 ? 'Ready to import' : 'Nothing to import'}>
                  <Text>{`This adds ${describe(preview)}.${leftOut(preview)}`}</Text>
                </SectionMessage>
              )}
            </>
          )}
          {(done ?? preview)?.rejected.length > 0 && <Rejected rows={(done ?? preview).rejected} />}
        </Stack>
      </ModalBody>
      <ModalFooter>
        <Button appearance="subtle" onClick={onClose}>{done ? 'Close' : 'Cancel'}</Button>
        {!done && !(preview?.circuits > 0) && (
          <LoadingButton appearance="primary" isLoading={running} isDisabled={!text.trim()} onClick={() => run('previewImport', setPreview)}>Preview</LoadingButton>
        )}
        {!done && preview?.circuits > 0 && (
          <LoadingButton appearance="primary" isLoading={running} onClick={() => run('runImport', finish)}>{`Import ${count(preview.circuits, 'circuit')}`}</LoadingButton>
        )}
      </ModalFooter>
    </>
  );
};
