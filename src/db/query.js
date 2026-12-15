import { sql } from '@forge/sql';

// Runs one SQL statement and returns its rows. Values always go in `params`, never
// in the text, so nothing a person types can become a command. The functions that
// store data receive this as an argument, so tests can use another database.
export const runQuery = async (text, params = []) =>
  (await sql.prepare(text).bindParams(...params).execute()).rows;
