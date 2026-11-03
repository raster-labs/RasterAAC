import { DataValidationError, type Progress } from '@avaz/domain';

/** Read-only compatibility adapter. Traditional ZIP encryption is not authenticated encryption. */
export const AVRT_LIMITS = { archive: 128 * 1024 ** 2, expanded: 128 * 1024 ** 2, database: 64 * 1024 ** 2, settings: 1024 ** 2, media: 32 * 1024 ** 2, entries: 1024, password: 256 } as const;
export interface AvrtEntry { path: string; bytes: Uint8Array; crc32: number; directory: boolean }
interface Entry { path: string; flags: number; method: number; time: number; crc32: number; size: number; compressed: number; start: number; end: number; directory: boolean }
type Options = { signal?: AbortSignal; onProgress?: (progress: Progress) => void };
const fail = (message: string): never => { throw new DataValidationError(message); };
const aborted = (signal?: AbortSignal) => { if (signal?.aborted) throw new DOMException('Archive import canceled', 'AbortError'); };
const crcTable = Uint32Array.from({ length: 256 }, (_, value) => { let n = value; for (let bit = 0; bit < 8; bit++) n = n & 1 ? (n >>> 1) ^ 0xedb88320 : n >>> 1; return n >>> 0; });
const crcByte = (crc: number, byte: number) => (crc >>> 8 ^ crcTable[(crc ^ byte) & 255]) >>> 0;
export function zipCrc32(bytes: Uint8Array): number { let crc = 0xffffffff; for (const byte of bytes) crc = crcByte(crc, byte); return (crc ^ 0xffffffff) >>> 0; }

function passwordDecrypt(bytes: Uint8Array, password: Uint8Array, check: number): Uint8Array {
  // PKWARE APPNOTE 6.1: three fixed algorithm state constants, never an application password.
  let a = 0x12345678, b = 0x23456789, c = 0x34567890;
  const update = (byte: number) => { a = crcByte(a, byte); b = (Math.imul((b + (a & 255)) >>> 0, 134775813) + 1) >>> 0; c = crcByte(c, b >>> 24); };
  for (const byte of password) update(byte);
  const plain = new Uint8Array(bytes.length);
  for (let index = 0; index < bytes.length; index++) { const temp = (c | 2) & 0xffff; const value = bytes[index] ^ ((Math.imul(temp, temp ^ 1) >>> 8) & 255); update(value); plain[index] = value;
    if (index === 11 && value !== check) fail('The supplied password did not unlock this archive, or the archive is damaged.'); }
  return plain.subarray(12);
}

function catalog(bytes: Uint8Array): Entry[] {
  if (bytes.length < 22 || bytes.length > AVRT_LIMITS.archive) fail('Choose an AVRT ZIP archive up to 128 MiB.');
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const range = (offset: number, length: number, limit = bytes.length) => { if (!Number.isSafeInteger(offset) || offset < 0 || length < 0 || offset + length > limit) fail('Archive headers are truncated or inconsistent.'); };
  const u16 = (offset: number) => { range(offset, 2); return view.getUint16(offset, true); };
  const u32 = (offset: number) => { range(offset, 4); return view.getUint32(offset, true); };
  let end = -1;
  for (let offset = bytes.length - 22; offset >= Math.max(0, bytes.length - 65557); offset--) if (u32(offset) === 0x06054b50 && offset + 22 + u16(offset + 20) === bytes.length) { end = offset; break; }
  if (end < 0) fail('This file has no supported ZIP directory.');
  const count = u16(end + 10), directorySize = u32(end + 12), directoryStart = u32(end + 16);
  if (u16(end + 4) || u16(end + 6) || u16(end + 8) !== count || count < 2 || count > AVRT_LIMITS.entries || directoryStart + directorySize !== end) fail('Split, ZIP64, empty or oversized archives are unsupported.');
  const names = new Map<string, boolean>(), entries: Entry[] = [], ranges: { start: number; end: number }[] = [];
  let offset = directoryStart, total = 0;
  function extra(start: number, length: number) { const last = start + length; range(start, length); while (start < last) { range(start, 4, last); const type = u16(start), size = u16(start + 2); start += 4; range(start, size, last); if (type === 1 || type === 0x9901) fail('ZIP64 and AES-encrypted archives are unsupported.'); start += size; } }
  for (let index = 0; index < count; index++) {
    range(offset, 46, end); if (u32(offset) !== 0x02014b50) fail('Invalid ZIP directory record.');
    const flags = u16(offset + 8), method = u16(offset + 10), time = u16(offset + 12), crc32 = u32(offset + 16), compressed = u32(offset + 20), size = u32(offset + 24);
    const nameLength = u16(offset + 28), extraLength = u16(offset + 30), commentLength = u16(offset + 32), attributes = u32(offset + 38), local = u32(offset + 42);
    if (u16(offset + 6) > 20 || u16(offset + 34) || flags & ~0x080f || ![0, 8].includes(method)) fail('Unsupported ZIP version, flags, encryption or compression.');
    range(offset + 46, nameLength + extraLength + commentLength, end);
    const rawName = bytes.subarray(offset + 46, offset + 46 + nameLength);
    if (!nameLength || nameLength > 1024 || !(flags & 0x800) && rawName.some(byte => byte > 127)) fail('Archive paths require ASCII or explicitly marked UTF-8.');
    let name: string; try { name = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(rawName); } catch { return fail('Invalid archive path encoding.'); }
    const directory = name.endsWith('/'), path = directory ? name.slice(0, -1) : name;
    if (/[:\\\x00-\x1f\x7f]/.test(path) || path.split('/').some(part => !part || part === '.' || part === '..')) fail('Unsafe archive path.');
    const normalized = path.normalize('NFC'); if (names.has(normalized)) fail('Duplicate or ambiguously normalized archive paths.'); names.set(normalized, directory);
    const fileType = attributes >>> 16 & 0xf000;
    if (![0, 0x4000, 0x8000].includes(fileType) || fileType === 0x4000 && !directory || fileType === 0x8000 && directory || attributes & 0x10 && !directory) fail('Archive links, special files or inconsistent directory attributes are unsupported.');
    const limit = path === 'DefaultData.sqlite' ? AVRT_LIMITS.database : path === 'avaz_settings.json' ? AVRT_LIMITS.settings : AVRT_LIMITS.media;
    if (size > limit || (total += size) > AVRT_LIMITS.expanded || directory && size !== 0 || (flags & 1) && compressed < 12) fail('Archive expanded size exceeds its limits.');
    extra(offset + 46 + nameLength, extraLength);
    range(local, 30, directoryStart); if (u32(local) !== 0x04034b50 || u16(local + 4) > 20 || u16(local + 6) !== flags || u16(local + 8) !== method || u16(local + 10) !== time) fail('Local and central ZIP headers disagree.');
    const localName = u16(local + 26), localExtra = u16(local + 28), start = local + 30 + localName + localExtra;
    range(local + 30, localName + localExtra, directoryStart);
    if (localName !== nameLength || rawName.some((value, n) => value !== bytes[local + 30 + n])) fail('Local and central ZIP paths disagree.');
    extra(local + 30 + localName, localExtra); range(start, compressed, directoryStart);
    let entryEnd = start + compressed;
    if (flags & 8) {
      if ([crc32, compressed, size].some((value, n) => u32(local + 14 + n * 4) !== 0 && u32(local + 14 + n * 4) !== value)) fail('Local ZIP descriptor metadata is inconsistent.');
      range(entryEnd, 12, directoryStart); const descriptor = u32(entryEnd) === 0x08074b50 ? entryEnd + 4 : entryEnd; range(descriptor, 12, directoryStart);
      if (u32(descriptor) !== crc32 || u32(descriptor + 4) !== compressed || u32(descriptor + 8) !== size) fail('Invalid ZIP data descriptor.'); entryEnd = descriptor + 12;
    } else if (u32(local + 14) !== crc32 || u32(local + 18) !== compressed || u32(local + 22) !== size) fail('ZIP lengths or checksums disagree.');
    ranges.push({ start: local, end: entryEnd }); entries.push({ path, flags, method, time, crc32, compressed, size, start, end: start + compressed, directory });
    offset += 46 + nameLength + extraLength + commentLength;
  }
  if (offset !== end) fail('Unexpected ZIP directory content.');
  ranges.sort((a, b) => a.start - b.start); for (let index = 1; index < ranges.length; index++) if (ranges[index].start < ranges[index - 1].end) fail('Overlapping archive entries are refused.');
  for (const name of names.keys()) { const parts = name.split('/'); for (let length = 1; length < parts.length; length++) if (names.get(parts.slice(0, length).join('/')) === false) fail('Archive paths contain a file/directory conflict.'); }
  if (names.get('DefaultData.sqlite') !== false || names.get('avaz_settings.json') !== false) fail('AVRT requires root DefaultData.sqlite and avaz_settings.json entries.');
  return entries;
}

async function inflate(bytes: Uint8Array, expected: number, signal?: AbortSignal): Promise<Uint8Array> {
  let stream: DecompressionStream; try { stream = new DecompressionStream('deflate-raw'); } catch { return fail('This browser cannot decode raw DEFLATE. Use a current browser or a decoded SQLite export.'); }
  const reader = new Blob([new Uint8Array(bytes).buffer]).stream().pipeThrough(stream).getReader();
  const output = new Uint8Array(expected); let size = 0;
  try { while (true) { aborted(signal); const next = await reader.read(); if (next.done) break; if (size + next.value.length > expected) fail('Archive decompression exceeded its declared size.'); output.set(next.value, size); size += next.value.length; } }
  catch (error) { await reader.cancel().catch(() => {}); if (error instanceof DataValidationError || error instanceof DOMException && error.name === 'AbortError') throw error; return fail('The archive could not be decompressed with this password.'); }
  finally { reader.releaseLock(); }
  if (size !== expected) fail('Archive decompressed length does not match its header.'); return output;
}

/** No password guessing, network calls, storage writes or source-key extraction. */
export async function decodeAvrtArchive(bytes: Uint8Array, password: Uint8Array, options: Options = {}): Promise<AvrtEntry[]> {
  aborted(options.signal); const entries = catalog(bytes);
  if (password.length > AVRT_LIMITS.password || entries.some(entry => entry.flags & 1) && !password.length) fail('Provide the archive password, up to 256 UTF-8 bytes.');
  const result: AvrtEntry[] = [];
  for (const [index, entry] of entries.entries()) {
    aborted(options.signal); let compressed = bytes.subarray(entry.start, entry.end);
    if (entry.flags & 1) compressed = passwordDecrypt(compressed, password, entry.flags & 8 ? entry.time >>> 8 : entry.crc32 >>> 24);
    const output = entry.method === 8 ? await inflate(compressed, entry.size, options.signal) : new Uint8Array(compressed);
    if (output.length !== entry.size || zipCrc32(output) !== entry.crc32) fail('Archive CRC verification failed; no data was imported.');
    result.push({ path: entry.path, directory: entry.directory, bytes: output, crc32: entry.crc32 });
    options.onProgress?.({ phase: 'archive', completed: index + 1, total: entries.length, message: 'Checking every archive entry locally' });
  }
  aborted(options.signal); return result;
}
