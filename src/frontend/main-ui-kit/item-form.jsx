// The one form that adds or edits a site, circuit, shared part, freeze or notice. What each
// type asks for is described in FORMS, so a new type needs a new entry, not a new form.
// The backend checks every value again; this form only shows what it answers.
import React, { useState } from 'react';
import {
  Button, DatePicker, ErrorMessage, Form, HelperMessage, Inline, Label, LoadingButton, ModalBody, ModalFooter,
  ModalHeader, ModalTitle, RequiredAsterisk, SectionMessage, Select, Stack, Text, Textfield, TimePicker, useForm,
} from '@forge/react';
import { invoke } from '@forge/bridge';
import { matchKey } from '../../core/network.js';
import { IMPACT_LABELS } from '../../core/outcome-text.js';
import { PART_KIND_LABELS, STATUS_LABELS, allZones, browserZone, errorMessage, hourLabel, toLocalFields, zoneOfFreeze } from './network-words';

const EVERY_SITE = 'every-site';

const option = (value, label = value) => ({ value, label });
// The picker only offers 9:00 to 18:00 by itself, and then turns a typed 1:00 into 11:00.
// Maintenance is mostly at night. The 24-hour format matters as well: a typed 2:00 AM first
// matches "12:00 AM" in the list, and would be saved as midnight.
const HALF_HOURS = Array.from({ length: 48 }, (_, index) => `${String(Math.floor(index / 2)).padStart(2, '0')}:${index % 2 ? '30' : '00'}`);
const HOURS = Array.from({ length: 24 }, (_, hour) => option(hour, hourLabel(hour)));
const labelOptions = (labels) => Object.entries(labels).map(([value, label]) => option(value, label));

const zones = (saved) => allZones(saved).map((zone) => option(zone));

const siteOptions = ({ sites }) => sites.map((site) => option(site.id, site.name));

// Everything a notice can name. Two items with the same reference are one choice; the
// backend then says that the reference is not unique.
function refOptions({ sites, circuits, parts }) {
  const all = [
    ...circuits.map(({ ref, siteId }) => option(ref, `${ref} (${sites.find(({ id }) => id === siteId).name})`)),
    ...parts.filter(({ ref }) => ref).map(({ ref, name }) => option(ref, `${ref} (${name})`)),
  ];
  return [...new Map(all.map((item) => [matchKey(item.value), item])).values()];
}

// The notice's own words under a field, so nobody has to look for them.
const wordsFor = (item, fact) => {
  const words = item?.notice.quotes?.[fact];
  return words && `The notice says: "${words}"`;
};

// `fields` describes the inputs, `start` gives their first values and `toItem` turns
// what was typed into what the backend expects. `item` is null when adding. Only a type
// that is not part of the network has its own `title` and `resolver`.
const FORMS = {
  site: {
    noun: 'site',
    fields: (portfolio, item) => [
      { name: 'name', label: 'Name', input: 'text', required: true },
      { name: 'timeZone', label: 'Time zone', input: 'select', required: true, options: zones(item?.timeZone ?? browserZone()) },
      { name: 'allowedFrom', label: 'Maintenance allowed from', input: 'select', required: true, options: HOURS },
      { name: 'allowedTo', label: 'Maintenance allowed until', input: 'select', required: true, options: HOURS, help: 'Local time at the site. The same hour twice means any time.' },
    ],
    start: (item) => item ?? { name: '', timeZone: browserZone(), allowedFrom: 22, allowedTo: 6 },
    toItem: (values) => values,
  },
  circuit: {
    noun: 'circuit',
    fields: (portfolio) => [
      { name: 'siteId', label: 'Site', input: 'select', required: true, options: siteOptions(portfolio) },
      { name: 'carrier', label: 'Carrier', input: 'text', required: true },
      { name: 'ref', label: 'Circuit reference', input: 'text', required: true, help: 'As the carrier writes it in maintenance notices.' },
      { name: 'dependsOn', label: 'Shared parts', input: 'multi', options: portfolio.parts.map((part) => option(part.id, part.name)), help: 'Physical things this circuit has in common with others, such as a duct.' },
    ],
    start: (item) => item ?? { siteId: null, carrier: '', ref: '', dependsOn: [] },
    toItem: (values) => values,
  },
  part: {
    noun: 'shared part',
    fields: () => [
      { name: 'name', label: 'Name', input: 'text', required: true, help: 'For example: Canal Street duct.' },
      { name: 'kind', label: 'Kind', input: 'select', required: true, options: labelOptions(PART_KIND_LABELS) },
      { name: 'ref', label: 'Reference', input: 'text', help: 'If the carrier names this part in notices.' },
    ],
    start: (item) => ({ name: item?.name ?? '', kind: item?.kind ?? 'last-mile', ref: item?.ref ?? '' }),
    toItem: (values) => values,
  },
  freeze: {
    noun: 'change freeze',
    fields: (portfolio, item) => [
      { name: 'reason', label: 'Reason', input: 'text', required: true },
      { name: 'siteId', label: 'Where', input: 'select', required: true, options: [option(EVERY_SITE, 'Every site'), ...siteOptions(portfolio)] },
      { name: 'startDate', label: 'Start', input: 'date', required: true, with: 'startTime', errorFrom: 'start' },
      { name: 'endDate', label: 'End', input: 'date', required: true, with: 'endTime', errorFrom: 'end' },
      { name: 'timeZone', label: 'Time zone for every site', input: 'select', options: zones(browserZone()), help: 'A freeze for one site always uses the time zone of that site.' },
    ],
    start: (item, { sites }) => {
      if (!item) return { reason: '', siteId: EVERY_SITE, timeZone: browserZone(), startDate: '', startTime: '', endDate: '', endTime: '' };
      const start = toLocalFields(item.start, zoneOfFreeze(item, sites));
      const end = toLocalFields(item.end, zoneOfFreeze(item, sites));
      return {
        reason: item.reason, siteId: item.siteId ?? EVERY_SITE, timeZone: browserZone(),
        startDate: start.date, startTime: start.time, endDate: end.date, endTime: end.time,
      };
    },
    toItem: ({ reason, siteId, timeZone, startDate, startTime, endDate, endTime }) => ({
      reason, timeZone, siteId: siteId === EVERY_SITE ? null : siteId, start: `${startDate}T${startTime}`, end: `${endDate}T${endTime}`,
    }),
  },
  // `item` is { id, isAccepted, notice, timeZone }. The carrier and the reference of an
  // accepted notice are locked (docs/decisions/person-corrects-notices.md).
  notice: {
    title: (item) => (item ? 'Correct this notice' : 'Type in this notice'),
    resolver: 'saveReview',
    fields: (portfolio, item) => [
      ...(item?.isAccepted ? [] : [
        { name: 'provider', label: 'Carrier', input: 'text', required: true },
        { name: 'maintenanceId', label: 'Maintenance reference', input: 'text', required: true, help: 'The number the carrier gives this work.' },
      ]),
      { name: 'circuitRefs', label: 'Circuits and shared parts', input: 'multi', required: true, options: refOptions(portfolio), help: 'Missing one? Add it first, on the Totality page under Your network.' },
      { name: 'startDate', label: 'Start', input: 'date', required: true, with: 'startTime', errorFrom: 'start', help: wordsFor(item, 'start') },
      { name: 'endDate', label: 'End', input: 'date', required: true, with: 'endTime', errorFrom: 'end', help: wordsFor(item, 'end') },
      { name: 'timeZone', label: 'Time zone of these times', input: 'select', required: true, options: zones(item?.timeZone ?? browserZone()), help: wordsFor(item, 'timeZone') },
      { name: 'impact', label: 'Impact', input: 'select', required: true, options: labelOptions(IMPACT_LABELS), help: wordsFor(item, 'impact') },
      { name: 'status', label: 'Status', input: 'select', required: true, options: labelOptions(STATUS_LABELS), help: wordsFor(item, 'status') ?? 'A cancelled or completed notice needs no times.' },
    ],
    start: (item, portfolio) => {
      const { provider, maintenanceId, circuitRefs = [], start = null, end = null, impact = null, status = 'CONFIRMED' } = item?.notice ?? {};
      const timeZone = item?.timeZone ?? browserZone();
      const local = (time) => (time === null ? { date: '', time: '' } : toLocalFields(time, timeZone));
      const named = new Set(circuitRefs.map(matchKey));
      return {
        provider: provider ?? '', maintenanceId: maintenanceId ?? '', timeZone, impact, status,
        circuitRefs: refOptions(portfolio).map(({ value }) => value).filter((ref) => named.has(matchKey(ref))),
        startDate: local(start).date, startTime: local(start).time, endDate: local(end).date, endTime: local(end).time,
      };
    },
    toItem: ({ startDate, startTime, endDate, endTime, ...facts }) => {
      const join = (date, time) => (date || time ? `${date}T${time}` : '');
      return { ...facts, start: join(startDate, startTime), end: join(endDate, endTime) };
    },
  },
};

// A Select works with whole { label, value } options, but the rest of the app with
// plain values. These two translate in each direction.
const toInput = (field, value) => {
  if (field.input === 'select') return field.options.find((item) => item.value === value) ?? null;
  if (field.input === 'multi') return field.options.filter((item) => value.includes(item.value));
  return value;
};
const fromInput = (field, value) => {
  if (field.input === 'select') return value?.value ?? null;
  if (field.input === 'multi') return (value ?? []).map((item) => item.value);
  return value;
};

const Field = ({ field, register, getFieldId, error }) => {
  const { name, label, input, options, required, help } = field;
  const id = getFieldId(name);
  const isInvalid = Boolean(error);
  return (
    <Stack space="space.050">
      <Label labelFor={id}>{label}{required && <RequiredAsterisk />}</Label>
      {input === 'text' && <Textfield {...register(name)} isInvalid={isInvalid} />}
      {(input === 'select' || input === 'multi') && (
        <Select {...register(name)} inputId={id} options={options} isMulti={input === 'multi'} isInvalid={isInvalid} />
      )}
      {input === 'date' && (
        <Inline space="space.100">
          <DatePicker {...register(name)} isInvalid={isInvalid} shouldShowCalendarButton />
          <TimePicker {...register(field.with)} isInvalid={isInvalid} times={HALF_HOURS} timeFormat="HH:mm" timeIsEditable label={`${label} time`} />
        </Inline>
      )}
      {help && !error && <HelperMessage>{help}</HelperMessage>}
      {error && <ErrorMessage>{error}</ErrorMessage>}
    </Stack>
  );
};

// Goes inside a <Modal>. It is its own component so that closing the modal also
// forgets what was typed.
export const ItemForm = ({ type, item, portfolio, onClose, onSaved }) => {
  const form = FORMS[type];
  const fields = form.fields(portfolio, item);
  const first = form.start(item, portfolio);
  const [problem, setProblem] = useState(null); // What the backend answered: { message, errors }
  const { handleSubmit, register, getFieldId, formState } = useForm({
    defaultValues: { ...first, ...Object.fromEntries(fields.map((field) => [field.name, toInput(field, first[field.name])])) },
  });

  const save = handleSubmit(async (typed) => {
    setProblem(null);
    const values = { ...typed, ...Object.fromEntries(fields.map((field) => [field.name, fromInput(field, typed[field.name])])) };
    try {
      const answer = await invoke(form.resolver ?? 'saveNetworkItem', { type, item: { ...form.toItem(values), id: item?.id } });
      if (answer.ok) await onSaved(answer);
      else setProblem(answer);
    } catch (error) {
      setProblem({ message: `Could not save: ${errorMessage(error)}`, errors: {} });
    }
  });

  return (
    <Form onSubmit={save}>
      <ModalHeader>
        <ModalTitle>{form.title?.(item) ?? `${item ? 'Edit' : 'Add a'} ${form.noun}`}</ModalTitle>
      </ModalHeader>
      <ModalBody>
        <Stack space="space.200">
          {problem && (
            <SectionMessage appearance="error" title={problem.message}>
              {problem.errors.id && <Text>{problem.errors.id}</Text>}
            </SectionMessage>
          )}
          {fields.map((field) => (
            <Field key={field.name} field={field} register={register} getFieldId={getFieldId} error={problem?.errors[field.errorFrom ?? field.name]} />
          ))}
        </Stack>
      </ModalBody>
      <ModalFooter>
        <Button appearance="subtle" onClick={onClose}>Cancel</Button>
        <LoadingButton appearance="primary" type="submit" isLoading={formState.isSubmitting}>Save</LoadingButton>
      </ModalFooter>
    </Form>
  );
};
