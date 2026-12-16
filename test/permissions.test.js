import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canEditTicket, isJiraAdmin } from '../src/resolvers/permissions.js';

// A fake Jira: `answer(path)` gives the body, and `paths` records what was asked.
const fakeJira = (answer, status = 200) => {
  const paths = [];
  return {
    paths,
    async requestJira(path) {
      paths.push(path.value);
      const body = answer(path.value);
      return {
        ok: status < 300, status, json: async () => body, text: async () => JSON.stringify(body),
      };
    },
  };
};

// These bodies would mean "yes" if the status were ignored, so only the status can give false.
const EDITABLE = { fields: { summary: { required: true } } };
const ADMIN = { permissions: { ADMINISTER: { havePermission: true } } };

test('a person with at least one editable field may edit the ticket', async () => {
  const jira = fakeJira(() => EDITABLE);
  assert.equal(await canEditTicket('NET-42', jira), true);
  assert.ok(jira.paths.some((path) => path.includes('NET-42')), `asked: ${jira.paths}`);
});

test('a person with no editable fields may not edit the ticket', async () => {
  for (const body of [{ fields: {} }, {}, { fields: null }]) {
    assert.equal(await canEditTicket('NET-42', fakeJira(() => body)), false, JSON.stringify(body));
  }
});

test('mypermissions saying yes in a service project does not let a person edit', async () => {
  const jira = fakeJira((path) => (path.includes('mypermissions')
    ? { permissions: { EDIT_ISSUES: { havePermission: true } } }
    : { fields: {} }));
  assert.equal(await canEditTicket('NET-42', jira), false);
});

test('only a real true makes a person a Jira admin', async () => {
  assert.equal(await isJiraAdmin(fakeJira(() => ADMIN)), true);
  for (const body of [
    { permissions: { ADMINISTER: { havePermission: false } } },
    { permissions: { ADMINISTER: { havePermission: 'true' } } },
    { permissions: {} },
    {},
  ]) {
    assert.equal(await isJiraAdmin(fakeJira(() => body)), false, JSON.stringify(body));
  }
});

test('when Jira refuses, the answer is no', async (t) => {
  t.mock.method(console, 'error', () => {}); // restored by node:test when this test ends
  for (const status of [401, 403, 404, 500]) {
    assert.equal(await canEditTicket('NET-42', fakeJira(() => EDITABLE, status)), false, `edit, ${status}`);
  }
  for (const status of [401, 403, 500]) {
    assert.equal(await isJiraAdmin(fakeJira(() => ADMIN, status)), false, `admin, ${status}`);
  }
});
