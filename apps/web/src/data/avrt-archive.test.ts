import test from 'node:test';
import assert from 'node:assert/strict';
import { deflateRawSync } from 'node:zlib';
import { createStarterProfile, parseBackup } from '@avaz/domain';
import { AVRT_LIMITS, decodeAvrtArchive, zipCrc32, type AvrtEntry } from './avrt-archive.ts';
import { avrtBackup, avrtSettings } from './avrt-backup.ts';

const encode = (text: string) => new TextEncoder().encode(text);
// Produced independently by Info-ZIP 3.0, with two entirely synthetic files and a public test-only password.
const independent = 'UEsDBBQACQAIAE6nY13spuAHIAAAAEAAAAASABwARGVmYXVsdERhdGEuc3FsaXRlVVQJAAOb/elqm/3panV4CwABBPYBAAAEFAAAAHzz7ugp2ZvVGNhCCq2VRdGlpATl2wOLS6CPSSMhigf3UEsHCOym4AcgAAAAQAAAAFBLAwQKAAkAAABOp2Nd1XnRSDoAAAAuAAAAEgAcAGF2YXpfc2V0dGluZ3MuanNvblVUCQADm/3papv96Wp1eAsAAQT2AQAABBQAAAB5t+odpPZ500Ht2AmC2572wHsfowcxRHWB05jnHSyFEH9/Re4E95Ifqb3p/2BOdptfmf0dqgcNBKxJUEsHCNV50Ug6AAAALgAAAFBLAQIeAxQACQAIAE6nY13spuAHIAAAAEAAAAASABgAAAAAAAAAAACkgQAAAABEZWZhdWx0RGF0YS5zcWxpdGVVVAUAA5v96Wp1eAsAAQT2AQAABBQAAABQSwECHgMKAAkAAABOp2Nd1XnRSDoAAAAuAAAAEgAYAAAAAAABAAAApIF8AAAAYXZhel9zZXR0aW5ncy5qc29uVVQFAAOb/elqdXgLAAEE9gEAAAQUAAAAUEsFBgAAAAACAAIAsAAAABIBAAAAAA==';
type Fixture = { path: string; bytes?: Uint8Array; method?: number; flags?: number; size?: number; attrs?: number; crc?: number; version?: number; extra?: Uint8Array };
const defaults: Fixture[] = [{ path: 'DefaultData.sqlite', bytes: encode('SQLite format 3\0synthetic') }, { path: 'avaz_settings.json', bytes: encode('{"picture_per_screen":40}') }];
function zip(entries: Fixture[] = defaults): Uint8Array {
  const local: Buffer[] = [], central: Buffer[] = []; let offset = 0;
  for (const item of entries) {
    const bytes = item.bytes ?? encode('synthetic'), name = Buffer.from(item.path), method = item.method ?? 0, body = method === 8 ? deflateRawSync(bytes) : bytes, extra = item.extra ?? new Uint8Array();
    const header = Buffer.alloc(30); header.writeUInt32LE(0x04034b50); header.writeUInt16LE(item.version ?? 20, 4); header.writeUInt16LE(item.flags ?? 0x800, 6); header.writeUInt16LE(method, 8); header.writeUInt32LE(item.crc ?? zipCrc32(bytes), 14); header.writeUInt32LE(body.length, 18); header.writeUInt32LE(item.size ?? bytes.length, 22); header.writeUInt16LE(name.length, 26); header.writeUInt16LE(extra.length, 28);
    const record = Buffer.alloc(46); record.writeUInt32LE(0x02014b50); record.writeUInt16LE(0x314, 4); record.writeUInt16LE(item.version ?? 20, 6); record.writeUInt16LE(item.flags ?? 0x800, 8); record.writeUInt16LE(method, 10); record.writeUInt32LE(item.crc ?? zipCrc32(bytes), 16); record.writeUInt32LE(body.length, 20); record.writeUInt32LE(item.size ?? bytes.length, 24); record.writeUInt16LE(name.length, 28); record.writeUInt16LE(extra.length, 30); record.writeUInt32LE(item.attrs ?? 0, 38); record.writeUInt32LE(offset, 42);
    local.push(header, name, Buffer.from(extra), Buffer.from(body)); central.push(record, name, Buffer.from(extra)); offset += header.length + name.length + extra.length + body.length;
  }
  const directory = Buffer.concat(central), end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50); end.writeUInt16LE(entries.length, 8); end.writeUInt16LE(entries.length, 10); end.writeUInt32LE(directory.length, 12); end.writeUInt32LE(offset, 16); return Buffer.concat([...local, directory, end]);
}

test('traditional encryption interoperates with independent Info-ZIP stored/deflated and descriptor entries', async () => {
  assert.equal(zipCrc32(encode('123456789')), 0xcbf43926);
  const data = Buffer.from(independent, 'base64'), entries = await decodeAvrtArchive(data, encode('synthetic-fixture-only'));
  assert.equal(entries.length, 2); assert.equal(entries[0].bytes.length, 64); assert.equal(avrtSettings(entries).root_identifier, 20);
  await assert.rejects(decodeAvrtArchive(data, encode('incorrect')), /password|damaged/);
  await assert.rejects(decodeAvrtArchive(data, new Uint8Array()), /password/);
  const damaged = Buffer.from(data); damaged[100] ^= 1;
  await assert.rejects(decodeAvrtArchive(damaged, encode('synthetic-fixture-only')), /CRC|decompress|password/);
});

test('archive decoder validates every entry including unrelated attachments and supports unencrypted archives', async () => {
  const entries = await decodeAvrtArchive(zip([...defaults, { path: 'folder/', bytes: new Uint8Array(), attrs: 0x40000000 }, { path: 'folder/attachment.bin', method: 8, bytes: encode('private fixture') }]), new Uint8Array());
  assert.equal(entries.length, 4); assert.equal(new TextDecoder().decode(entries[3].bytes), 'private fixture');
  await assert.rejects(decodeAvrtArchive(zip([...defaults, { path: 'unrelated.bin', crc: 0 }]), new Uint8Array()), /CRC/);
});

test('unsafe paths, duplicates, links and conflicting directory headers fail before decode', async () => {
  for (const path of ['../escape', '/absolute', 'C:/drive', 'a\\b', 'a//b', 'a/./b', 'a/../b', 'bad\0name']) await assert.rejects(decodeAvrtArchive(zip([...defaults, { path }]), new Uint8Array()), /path/i);
  for (const additions of [[{ path: 'DefaultData.sqlite' }], [{ path: 'a' }, { path: 'a/b' }], [{ path: 'é' }, { path: 'e\u0301' }], [{ path: 'link', attrs: 0xa1ff0000 }], [{ path: 'dir', attrs: 0x40000000 }]]) await assert.rejects(decodeAvrtArchive(zip([...defaults, ...additions]), new Uint8Array()), /path|link|directory/i);
});

test('header bounds, unsupported formats and expansion-size lies are rejected', async () => {
  for (const patch of [{ size: AVRT_LIMITS.database + 1 }, { method: 99 }, { flags: 0x840 }, { version: 45 }, { extra: new Uint8Array([1, 0, 0, 0]) }, { extra: new Uint8Array([1, 0, 20, 0]) }]) await assert.rejects(decodeAvrtArchive(zip([{ ...defaults[0], ...patch }, defaults[1]]), new Uint8Array()));
  await assert.rejects(decodeAvrtArchive(zip([{ ...defaults[0], bytes: new Uint8Array(8192), method: 8, size: 1 }, defaults[1]]), new Uint8Array()), /declared size/);
  const mismatch = zip(); mismatch[30] ^= 1; await assert.rejects(decodeAvrtArchive(mismatch, new Uint8Array()), /paths disagree/);
  const split = zip(); new DataView(split.buffer, split.byteOffset).setUint16(split.length - 18, 1, true); await assert.rejects(decodeAvrtArchive(split, new Uint8Array()), /Split/);
  await assert.rejects(decodeAvrtArchive(zip().subarray(0, -1), new Uint8Array()), /ZIP directory/);
  await assert.rejects(decodeAvrtArchive(zip([{ path: 'other' }, defaults[1]]), new Uint8Array()), /requires (?:its )?root/);
  await assert.rejects(decodeAvrtArchive(zip(), new Uint8Array(257)), /password/);
  const controller = new AbortController(); controller.abort(); await assert.rejects(decodeAvrtArchive(zip(), new Uint8Array(), { signal: controller.signal }), { name: 'AbortError' });
});

test('settings parsing rejects arrays, malformed UTF-8 and invalid JSON', () => {
  for (const bytes of [encode('[]'), encode('{'), new Uint8Array([255])]) assert.throws(() => avrtSettings([{ path: 'avaz_settings.json', bytes, directory: false, crc32: 0 }]), /JSON object/);
});

test('AVRT preview preserves all valid media and source metadata without basename binding', async () => {
  const board = createStarterProfile(), cards = Object.values(board.placements).filter(card => card.kind === 'word').slice(0, 2);
  board.placements[cards[0].id].image = 'images/item.png'; board.placements[cards[1].id].image = 'item.png';
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl6VEAAAAAASUVORK5CYII=', 'base64');
  const entries: AvrtEntry[] = [...defaults.map(item => ({ path: item.path, bytes: item.bytes!, directory: false, crc32: zipCrc32(item.bytes!) })), ...['images/item.png', 'unbound.png'].map(path => ({ path, bytes: png, directory: false, crc32: zipCrc32(png) }))];
  const backup = await avrtBackup(board, entries, 'a'.repeat(64));
  assert.equal(backup.media.length, 2); assert.match(backup.profile.placements[cards[0].id].image!, /^media:avrt-/); assert.equal(backup.profile.placements[cards[1].id].image, 'item.png');
  assert.equal(backup.profile.placements[cards[0].id].raw?._web_source_image, 'images/item.png');
  assert.ok(backup.profile.raw?.metadata?._web_avrt_archive); assert.equal(board.placements[cards[0].id].image, 'images/item.png');
  assert.equal((await parseBackup(JSON.stringify(backup))).media.length, 2);
  await assert.rejects(avrtBackup(board, [...entries, { path: 'unknown.xyz', bytes: encode('unknown'), crc32: 0, directory: false }], 'a'.repeat(64)), /unsupported or invalid attachment/);
});

test('known mistake announcement binds exact included audio while raw settings and custom TTS remain intact', async () => {
  const board = createStarterProfile(); board.settings.mistake_button_audio_type = 'customAudio'; board.settings.mistake_button_audio_data = 'custom_audio/announcement.wav';
  const wav = new Uint8Array(44); wav.set(encode('RIFF')); wav.set(encode('WAVE'), 8);
  const entries: AvrtEntry[] = [{ path: 'custom_audio/announcement.wav', bytes: wav, crc32: zipCrc32(wav), directory: false }];
  const backup = await avrtBackup(board, entries, 'a'.repeat(64));
  assert.match(String(backup.profile.settings.mistake_button_audio_data), /^media:avrt-/);
  assert.equal(backup.profile.raw?.settings.mistake_button_audio_data, 'custom_audio/announcement.wav');
  assert.equal(board.settings.mistake_button_audio_data, 'custom_audio/announcement.wav');
  board.settings.mistake_button_audio_data = 'announcement.wav';
  assert.equal((await avrtBackup(board, entries, 'a'.repeat(64))).profile.settings.mistake_button_audio_data, 'announcement.wav');
  board.settings.mistake_button_audio_type = 'tts'; board.settings.mistake_button_audio_data = 'Please let me try again';
  assert.equal((await avrtBackup(board, entries, 'a'.repeat(64))).profile.settings.mistake_button_audio_data, 'Please let me try again');
});
