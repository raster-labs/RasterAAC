import { Pool, type PoolClient, type QueryResult, type QueryResultRow } from 'pg';
import { randomUUID } from 'node:crypto';
import { ApiError } from './errors.js';
export interface Queryable { query(sql: string, values?: unknown[]): Promise<QueryResult>; }
export class Database {
  readonly pool?: Pool;
  constructor(url?: string) {
    if (url) {
      this.pool = new Pool({ connectionString: url, max: 10, connectionTimeoutMillis: 5000,
        idleTimeoutMillis: 30000, statement_timeout: 10000, query_timeout: 12000 });
      // Idle-connection errors must not log connection strings or terminate AAC delivery.
      this.pool.on('error', () => {});
    }
  }
  async query<T extends QueryResultRow = QueryResultRow>(sql: string, values: unknown[] = []): Promise<QueryResult<T>> {
    if (!this.pool) throw new ApiError(503, 'database_unavailable');
    return this.pool.query<T>(sql, values);
  }
  async transaction<T>(fn: (tx: PoolClient) => Promise<T>): Promise<T> {
    if (!this.pool) throw new ApiError(503, 'database_unavailable');
    const client = await this.pool.connect();
    try { await client.query('BEGIN'); const result = await fn(client); await client.query('COMMIT'); return result; }
    catch (e) { await client.query('ROLLBACK').catch(() => {}); throw e; }
    finally { client.release(); }
  }
  async close(): Promise<void> { await this.pool?.end(); }
}
export async function audit(db: Queryable, actor: string | null, profile: string | null, action: string, resourceId?: string): Promise<void> {
  // Event names and opaque IDs only: never captions, recordings, snapshots, tokens, emails or arbitrary input.
  await db.query('INSERT INTO audit_events (id,actor_id,profile_id,action,resource_id) VALUES ($1,$2,$3,$4,$5)',
    [randomUUID(), actor, profile, action, resourceId ?? null]);
}
