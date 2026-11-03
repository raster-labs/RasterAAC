import { Board, DataValidationError } from './types.ts';
import { asObject, validateBoard } from './model.ts';

export const MAX_BACKUP_BYTES = 128 * 1024 * 1024;
export const MAX_MEDIA_BYTES = 32 * 1024 * 1024;
export const MEDIA_MIME_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'audio/mpeg', 'audio/wav', 'audio/x-wav', 'audio/ogg', 'audio/mp4', 'audio/x-m4a', 'audio/webm', 'video/webm']);
export interface BackupMedia { id: string; mime: string; base64: string; bytes: number; sha256: string }
export interface WebBackup { format: 'aac-web-backup'; schemaVersion: 1; createdAt: string; profile: Board; media: BackupMedia[]; sha256: string }
export async function sha256(data: Uint8Array | string): Promise<string> {
  const bytes = typeof data === 'string' ? new TextEncoder().encode(data) : data;
  const digest = await crypto.subtle.digest('SHA-256', new Uint8Array(bytes).buffer);
  return [...new Uint8Array(digest)].map(byte => byte.toString(16).padStart(2, '0')).join('');
}
export function encodeBase64(bytes: Uint8Array): string {
  let binary = ''; for (let index = 0; index < bytes.length; index += 0x8000) binary += String.fromCharCode(...bytes.subarray(index, index + 0x8000));
  return btoa(binary);
}
export function decodeBase64(encoded: string): Uint8Array {
  if (encoded.length > Math.ceil(MAX_MEDIA_BYTES / 3) * 4 || !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(encoded)) throw new DataValidationError('Invalid or oversized media encoding');
  let binary: string; try { binary = atob(encoded); } catch { throw new DataValidationError('Invalid media base64'); }
  return Uint8Array.from(binary, char => char.charCodeAt(0));
}
function payload(backup: Omit<WebBackup, 'sha256'> | WebBackup): Omit<WebBackup, 'sha256'> {
  return { format: backup.format, schemaVersion: backup.schemaVersion, createdAt: backup.createdAt, profile: backup.profile, media: backup.media };
}
export async function validateBackupMedia(media: BackupMedia[]): Promise<void> {
  const seen = new Set<string>(); let total = 0;
  if (media.length > 10000) throw new DataValidationError('Too many media entries');
  for (const item of media) {
    if (!item || typeof item.id !== 'string' || item.id.length < 1 || item.id.length > 256 || seen.has(item.id)) throw new DataValidationError('Invalid or duplicate media identifier');
    seen.add(item.id);
    if (!MEDIA_MIME_TYPES.has(item.mime) || !Number.isSafeInteger(item.bytes) || item.bytes < 0 || item.bytes > MAX_MEDIA_BYTES || typeof item.base64 !== 'string') throw new DataValidationError('Invalid media type or size');
    total += item.bytes;
    if (total > MAX_BACKUP_BYTES) throw new DataValidationError('Total media exceeds backup limit');
    const bytes = decodeBase64(item.base64);
    if (bytes.length !== item.bytes || await sha256(bytes) !== item.sha256) throw new DataValidationError('Media integrity check failed');
  }
}
export async function exportBackup(profile: Board, media: BackupMedia[] = []): Promise<string> {
  validateBoard(profile); await validateBackupMedia(media);
  const body: Omit<WebBackup, 'sha256'> = { format: 'aac-web-backup', schemaVersion: 1, createdAt: new Date().toISOString(), profile, media };
  const encoded = JSON.stringify(body);
  if (new TextEncoder().encode(encoded).length > MAX_BACKUP_BYTES) throw new DataValidationError('Backup exceeds 128 MiB');
  return JSON.stringify({ ...body, sha256: await sha256(encoded) });
}
export async function parseBackup(input: string | Uint8Array): Promise<WebBackup> {
  const bytes = typeof input === 'string' ? new TextEncoder().encode(input) : input;
  if (bytes.length > MAX_BACKUP_BYTES) throw new DataValidationError('Backup exceeds 128 MiB');
  let parsed: unknown;
  try { parsed = JSON.parse(typeof input === 'string' ? input : new TextDecoder('utf-8', { fatal: true }).decode(input)); } catch { throw new DataValidationError('Backup is not valid UTF-8 JSON'); }
  if (!asObject(parsed) || parsed.format !== 'aac-web-backup' || parsed.schemaVersion !== 1 || typeof parsed.createdAt !== 'string' || typeof parsed.sha256 !== 'string' || !Array.isArray(parsed.media) || !asObject(parsed.profile)) throw new DataValidationError('Unsupported backup format or schema version');
  const backup = parsed as unknown as WebBackup;
  if (await sha256(JSON.stringify(payload(backup))) !== backup.sha256) throw new DataValidationError('Backup integrity check failed');
  validateBoard(backup.profile); await validateBackupMedia(backup.media);
  return backup;
}
