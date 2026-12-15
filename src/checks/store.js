// Check results live in key-value storage, not Forge SQL, so a database
// problem cannot hide the results of the other checks.
import { NeedsAuthenticationError } from '@forge/api';
import { kvs } from '@forge/kvs';

export const errorText = (error) =>
  [error?.message, error?.context?.responseText, error?.debug?.message].filter(Boolean).join(' | ').slice(0, 600) ||
  String(error);

export const saveResult = async (name, result) => {
  const record = { ...result, at: Date.now() };
  await kvs.set(`check:${name}`, record);
  return record;
};

// Run a check and save what happened, including a crash.
export const runCheck = async (name, check) => {
  let result;
  try {
    result = await check();
  } catch (error) {
    // Forge shows its "Allow access" prompt only if this error reaches it.
    if (error instanceof NeedsAuthenticationError) throw error;
    console.error(`Check ${name} failed`, error);
    result = { pass: false, detail: errorText(error) };
  }
  return saveResult(name, result);
};

export const getResult = (name) => kvs.get(`check:${name}`);
