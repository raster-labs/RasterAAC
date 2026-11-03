import type { Database } from 'sql.js';
import { type JsonValue, type RawRow, type RawTables, type Progress, encodeBase64 } from '@avaz/domain';

const MAX_ROWS = 500_000;
const MAX_CELLS = 12_000_000;
const MAX_TEXT_BYTES = 128 * 1024 * 1024;
function scalar(value: unknown): JsonValue {
  if (typeof value === 'bigint') return value >= BigInt(Number.MIN_SAFE_INTEGER) && value <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(value) : { $int64: value.toString() };
  if (value instanceof Uint8Array) return { $blob: encodeBase64(value) };
  if (value === null || typeof value === 'number' || typeof value === 'string') return value;
  throw new Error('Unsupported SQLite field type');
}
export function readSqliteTables(database: Database, onProgress?: (progress: Progress) => void): RawTables {
  const report = (phase: string, completed: number, total: number, message?: string) => onProgress?.({ phase, completed, total, message });
    database.run('PRAGMA query_only=ON');
    const check = database.exec('PRAGMA quick_check');
    if (check[0]?.values[0]?.[0] !== 'ok') throw new Error('SQLite integrity check failed');
    const names = database.exec("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name")[0]?.values.map(row => String(row[0])) ?? [];
    if (names.length > 128) throw new Error('Database contains too many tables');
    const tables: RawTables = Object.create(null); let totalRows = 0; let totalCells = 0; let textBytes = 0;
    for (let tableIndex = 0; tableIndex < names.length; tableIndex++) {
      const name = names[tableIndex]; const quoted = `"${name.replaceAll('"', '""')}"`;
      const statement = database.prepare(`SELECT * FROM ${quoted}`);
      const rows: RawRow[] = []; const columns = statement.getColumnNames();
      if (columns.length > 256) { statement.free(); throw new Error('Table has too many columns'); }
      try {
        while (statement.step()) {
          if (++totalRows > MAX_ROWS || (totalCells += columns.length) > MAX_CELLS) throw new Error('Database exceeds row or cell import limits');
          // sql.js supports useBigInt; its older DefinitelyTyped declarations omit this argument.
          const get = statement.get as unknown as (params: null, config: { useBigInt: boolean }) => unknown[];
          const values = get.call(statement, null, { useBigInt: true });
          const row: RawRow = {};
          columns.forEach((column, index) => {
            const value = scalar(values[index]);
            if (typeof value === 'string') textBytes += value.length * 2;
            if (textBytes > MAX_TEXT_BYTES) throw new Error('Database text exceeds import limits');
            Object.defineProperty(row, column, { value, enumerable: true, writable: true, configurable: true });
          });
          rows.push(row);
          if (rows.length % 5000 === 0) report('reading', tableIndex, names.length, `Reading ${name}: ${rows.length.toLocaleString()} records`);
        }
      } finally { statement.free(); }
      tables[name] = rows; report('reading', tableIndex + 1, names.length, `Read ${name}`);
    }
    return tables;
}
