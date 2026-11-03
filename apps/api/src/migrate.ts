import { readFile, readdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { Pool } from 'pg';
import { loadConfig } from './config.js';

export async function migrate(connectionString: string): Promise<void> {
  const pool = new Pool({ connectionString, max: 1, connectionTimeoutMillis: 10000 });
  const client = await pool.connect();
  try {
    await client.query("SELECT pg_advisory_lock(77421006)");
    await client.query('CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, sha256 text NOT NULL, applied_at timestamptz NOT NULL DEFAULT now())');
    const directory = new URL('../migrations/', import.meta.url);
    for (const name of (await readdir(directory)).filter(n => /^\d+.*\.sql$/.test(n)).sort()) {
      const sql = await readFile(new URL(name, directory), 'utf8');
      const hash = createHash('sha256').update(sql).digest('hex');
      const existing = await client.query('SELECT sha256 FROM schema_migrations WHERE name=$1', [name]);
      if (existing.rowCount) { if (existing.rows[0].sha256 !== hash) throw new Error(`Migration changed: ${name}`); continue; }
      await client.query('BEGIN');
      try {
        await client.query(sql);
        await client.query('INSERT INTO schema_migrations(name,sha256) VALUES($1,$2)', [name, hash]);
        await client.query('COMMIT');
      } catch (error) { await client.query('ROLLBACK'); throw error; }
      process.stdout.write(`Applied ${name}\n`);
    }
  } finally { await client.query('SELECT pg_advisory_unlock(77421006)').catch(() => {}); client.release(); await pool.end(); }
}
if (process.argv[1] && fileURLToPath(import.meta.url) === fileURLToPath(new URL(`file://${process.argv[1]}`))) {
  const config = loadConfig();
  if (!config.migrationDatabaseUrl) throw new Error('MIGRATION_DATABASE_URL or MIGRATION_DATABASE_URL_FILE required');
  await migrate(config.migrationDatabaseUrl);
}
