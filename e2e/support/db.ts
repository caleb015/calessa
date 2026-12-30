import pg from 'pg';
import { DB_URL } from '../config.mjs';

// Prisma stores times in UTC in "timestamp without time zone" columns; read them as UTC, not local time.
pg.types.setTypeParser(1114, (value: string) => new Date(`${value.replace(' ', 'T')}Z`));

/** Empties every table in the browser-test database (never any other database). */
export async function resetDatabase(): Promise<void> {
  if (!/calessa_browser|localhost|127\.0\.0\.1/.test(DB_URL)) throw new Error(`Refusing to reset ${DB_URL}`);
  const client = new pg.Client({ connectionString: DB_URL });
  await client.connect();
  try {
    const { rows } = await client.query<{ tablename: string }>(
      "select tablename from pg_tables where schemaname = 'public' and tablename <> '_prisma_migrations'",
    );
    if (rows.length) await client.query(`truncate ${rows.map(r => `"${r.tablename}"`).join(', ')} restart identity cascade`);
  } finally {
    await client.end();
  }
}

/** Runs a read query against the browser-test database (for checking what a journey saved). */
export async function query<T extends pg.QueryResultRow>(sql: string, params: unknown[] = []): Promise<T[]> {
  const client = new pg.Client({ connectionString: DB_URL });
  await client.connect();
  try {
    return (await client.query<T>(sql, params)).rows;
  } finally {
    await client.end();
  }
}
