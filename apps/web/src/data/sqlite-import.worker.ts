/// <reference lib="webworker" />
import initSqlJs from 'sql.js';
import wasmUrl from 'sql.js/dist/sql-wasm.wasm?url';
import { type RawRow, type ImportOptions, type Progress, importAvazTables, sha256 } from '@avaz/domain';

import { readSqliteTables } from './sqlite-reader';

const worker = self as unknown as DedicatedWorkerGlobalScope;
worker.onmessage = async event => {
  let database: import('sql.js').Database | undefined;
  try {
    const { bytes, settings, options } = event.data as { bytes: ArrayBuffer; settings: RawRow; options: ImportOptions };
    const progress = (phase: string, completed: number, total: number, message?: string) => worker.postMessage({ type: 'progress', progress: { phase, completed, total, message } satisfies Progress });
    progress('opening', 0, 1, 'Loading the local SQLite reader');
    const SQL = await initSqlJs({ locateFile: () => wasmUrl });
    database = new SQL.Database(new Uint8Array(bytes));
    const tables = readSqliteTables(database, item => worker.postMessage({ type: 'progress', progress: item }));
    progress('validating', 0, 1, 'Checking identities, parents and grid references');
    const board = importAvazTables(tables, settings, { ...options, sha256: await sha256(new Uint8Array(bytes)) });
    progress('complete', 1, 1); worker.postMessage({ type: 'result', board });
  } catch (error) { worker.postMessage({ type: 'error', message: error instanceof Error ? error.message : 'Database import failed' }); }
  finally { database?.close(); }
};
