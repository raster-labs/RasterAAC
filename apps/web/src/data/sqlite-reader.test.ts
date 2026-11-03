import test from 'node:test';
import assert from 'node:assert/strict';
import initSqlJs from 'sql.js';
import { importAvazTables } from '@avaz/domain';
import { readSqliteTables } from './sqlite-reader.ts';
import { importSQLite } from './import-client.ts';

test('SQLite reader preserves wide integers, blobs, unknown tables and actual Avaz joins', async () => {
  const SQL = await initSqlJs(); const db = new SQL.Database();
  try {
    db.run(`CREATE TABLE ZPICTURE (Z_PK INTEGER, ZID INTEGER, ZTAG_NAME TEXT);
      INSERT INTO ZPICTURE VALUES(1,700,'example');
      CREATE TABLE ZPAGESET (Z_PK INTEGER,ZID INTEGER,ZPARENT_ID INTEGER,ZTYPE TEXT,ZGRID_SIZE INTEGER,ZROW_INDEX INTEGER,ZCOLUMN_INDEX INTEGER,ZPICTURE_ID INTEGER,ZTAG_NAME TEXT);
      INSERT INTO ZPAGESET VALUES(88,10,-1,'D',40,0,0,700,'root'),(89,20,10,'D',40,0,0,700,'home'),(90,30,20,'T',40,7,0,700,'word');
      CREATE TABLE ZROOTPAGE(ZPAGESET_ID INTEGER,ZGRID_SIZE INTEGER);
      INSERT INTO ZROOTPAGE VALUES(10,40);
      CREATE TABLE FUTURE_DATA (wide INTEGER,payload BLOB);
      INSERT INTO FUTURE_DATA VALUES(9223372036854775807,X'000102FF');`);
    const copy = new SQL.Database(db.export());
    try {
      const progress: string[] = [];
      const tables = readSqliteTables(copy, event => progress.push(event.phase));
      assert.deepEqual(tables.FUTURE_DATA[0].wide, { $int64: '9223372036854775807' });
      assert.deepEqual(tables.FUTURE_DATA[0].payload, { $blob: 'AAEC/w==' });
      const board = importAvazTables(tables, { root_identifier: 20, picture_per_screen: 40 });
      assert.equal(board.homeId, '20'); assert.equal(board.placements['30'].row, 7);
      assert.equal(board.placements['30'].pictureId, '700'); assert.ok(progress.length);
      assert.throws(() => copy.run('DELETE FROM ZPAGESET'), /readonly/i);
    } finally { copy.close(); }
  } finally { db.close(); }
});

test('import rejects encrypted archives before starting a worker', async () => {
  await assert.rejects(importSQLite(new File(['not sqlite'], 'backup.avz')), /decoded SQLite/);
});
