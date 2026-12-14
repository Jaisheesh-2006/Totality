// Check 1: can we create a table, write a row and read it back?
import { randomUUID } from 'node:crypto';
import { sql } from '@forge/sql';

export async function checkSql() {
  const started = Date.now();
  await sql.executeDDL(
    'CREATE TABLE IF NOT EXISTS platform_check (id VARCHAR(36) PRIMARY KEY, note VARCHAR(100) NOT NULL, start_utc BIGINT NOT NULL)',
  );
  const id = randomUUID();
  const time = Date.UTC(2026, 11, 15, 18, 0);
  await sql.prepare('INSERT INTO platform_check (id, note, start_utc) VALUES (?, ?, ?)').bindParams(id, 'Pune ✓', time).execute();
  const { rows } = await sql.prepare('SELECT note, start_utc FROM platform_check WHERE id = ?').bindParams(id).execute();
  await sql.prepare('DELETE FROM platform_check WHERE id = ?').bindParams(id).execute();

  const row = rows[0];
  const pass = rows.length === 1 && row.note === 'Pune ✓' && Number(row.start_utc) === time;
  return {
    pass,
    detail: pass
      ? `Wrote and read a row in ${Date.now() - started} ms. Times come back as a ${typeof row.start_utc}.`
      : `Read back something different: ${JSON.stringify(rows).slice(0, 300)}`,
  };
}
