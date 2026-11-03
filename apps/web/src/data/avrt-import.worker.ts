/// <reference lib="webworker" />
import initSqlJs from 'sql.js';
import wasmUrl from 'sql.js/dist/sql-wasm.wasm?url';
import { type Progress, importAvazTables, sha256 } from '@avaz/domain';
import { decodeAvrtArchive } from './avrt-archive';
import { avrtBackup, avrtSettings } from './avrt-backup';
import { readSqliteTables } from './sqlite-reader';

const worker = self as unknown as DedicatedWorkerGlobalScope;
worker.onmessage = async event => {
  let database: import('sql.js').Database | undefined;
  const { bytes, password, name } = event.data as { bytes: ArrayBuffer; password: Uint8Array; name: string };
  const progress = (item: Progress) => worker.postMessage({ type: 'progress', progress: item });
  try {
    const archive = new Uint8Array(bytes), entries = await decodeAvrtArchive(archive, password, { onProgress: progress });
    password.fill(0);
    const source = entries.find(entry => entry.path === 'DefaultData.sqlite')!;
    if (new TextDecoder().decode(source.bytes.subarray(0, 16)) !== 'SQLite format 3\0') throw new Error('The archive database is not SQLite.');
    const settings = avrtSettings(entries);
    progress({ phase: 'opening', completed: 0, total: 1, message: 'Reading the checked local vocabulary' });
    const SQL = await initSqlJs({ locateFile: () => wasmUrl }); database = new SQL.Database(source.bytes);
    const tables = readSqliteTables(database, progress);
    const board = importAvazTables(tables, settings, { sourceName: name, name: name.replace(/\.[^.]+$/, ''), sha256: await sha256(source.bytes) });
    progress({ phase: 'media', completed: 0, total: 1, message: 'Preserving included media and checking exact references' });
    const backup = await avrtBackup(board, entries, await sha256(archive));
    worker.postMessage({ type: 'result', backup });
  } catch (error) { worker.postMessage({ type: 'error', message: error instanceof Error ? error.message : 'AVRT import failed. No data was saved.' }); }
  finally { password?.fill(0); database?.close(); }
};
