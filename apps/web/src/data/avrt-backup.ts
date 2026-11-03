import { type Board, type BackupMedia, type WebBackup, DataValidationError, classifyAudio, encodeBase64, exportBackup, parseSettings, sha256 } from '@avaz/domain';
import type { AvrtEntry } from './avrt-archive';
import { normalizeResourcePath, validateResourceBlob } from './resource-import';

export function avrtSettings(entries: readonly AvrtEntry[]) {
  const settings = entries.find(entry => entry.path === 'avaz_settings.json' && !entry.directory);
  if (!settings) throw new DataValidationError('The archive settings are missing.');
  try { return parseSettings(new TextDecoder('utf-8', { fatal: true }).decode(settings.bytes)); }
  catch { throw new DataValidationError('Archive settings must be a valid UTF-8 JSON object.'); }
}

/** Convert a fully checked archive into the existing atomic web-backup restore contract. */
export async function avrtBackup(board: Board, entries: readonly AvrtEntry[], archiveSha256: string): Promise<WebBackup> {
  const media: BackupMedia[] = [], paths = new Map<string, BackupMedia>();
  const metadata: { path: string; bytes: number; crc32: number; sha256: string; mediaId?: string }[] = [];
  for (const entry of entries) {
    if (entry.directory) continue;
    const hash = await sha256(entry.bytes);
    const record: typeof metadata[number] = { path: entry.path, bytes: entry.bytes.length, crc32: entry.crc32, sha256: hash };
    if (!['DefaultData.sqlite', 'avaz_settings.json'].includes(entry.path)) {
      let checked: Awaited<ReturnType<typeof validateResourceBlob>>;
      try { checked = await validateResourceBlob(new Blob([new Uint8Array(entry.bytes).buffer]), entry.path); }
      catch { throw new DataValidationError('The archive includes an unsupported or invalid attachment. Import a decoded database and supported media separately; nothing has been saved.'); }
      const item: BackupMedia = { id: `avrt-${await sha256(entry.path)}`, mime: checked.mime, bytes: entry.bytes.length, base64: encodeBase64(entry.bytes), sha256: checked.sha256 };
      const normalized = normalizeResourcePath(entry.path);
      if (!normalized || paths.has(normalized)) throw new DataValidationError('Archive media paths are ambiguous.');
      paths.set(normalized, item); media.push(item); record.mediaId = item.id;
    }
    metadata.push(record);
  }
  const placements = { ...board.placements }, used = new Set<string>(); let missing = 0;
  for (const card of Object.values(placements)) for (const field of ['image', 'audio'] as const) {
    const sourceRef = card[field]; if (!sourceRef || field === 'audio' && classifyAudio(sourceRef, card.label).kind !== 'file') continue;
    const normalized = normalizeResourcePath(sourceRef), item = normalized ? paths.get(normalized) : undefined;
    if (!item || !item.mime.startsWith(field === 'image' ? 'image/' : 'audio/')) { missing++; continue; }
    const raw = { ...placements[card.id].raw }; let key = `_web_source_${field}`, suffix = 1;
    while (Object.hasOwn(raw, key) && raw[key] !== sourceRef) key = `_web_source_${field}_${suffix++}`;
    raw[key] = sourceRef; placements[card.id] = { ...placements[card.id], [field]: `media:${item.id}`, raw }; used.add(item.id);
  }
  const settings = { ...board.settings }, announcement = settings.mistake_button_audio_data;
  if (['customAudio', 'tts'].includes(String(settings.mistake_button_audio_type)) && typeof announcement === 'string' && classifyAudio(announcement, '').kind === 'file') {
    const path = normalizeResourcePath(announcement), item = path ? paths.get(path) : undefined;
    if (item?.mime.startsWith('audio/')) { settings.mistake_button_audio_data = `media:${item.id}`; used.add(item.id); }
    else missing++;
  }
  const raw = board.raw ?? { tables: {}, settings: board.settings }, extra = { ...raw.metadata };
  let key = '_web_avrt_archive', suffix = 1; while (Object.hasOwn(extra, key)) key = `_web_avrt_archive_${suffix++}`;
  extra[key] = { format: 'traditional-zip', archiveSha256, entries: metadata, directories: entries.filter(entry => entry.directory).map(entry => entry.path) };
  const profile: Board = { ...board, placements, settings, raw: { ...raw, metadata: extra }, diagnostics: [...(board.diagnostics ?? []),
    { code: 'avrt-checked', message: 'Every archive entry passed CRC verification. The legacy ZIP format does not authenticate its author.' },
    ...(missing ? [{ code: 'avrt-missing-media', message: 'Picture or recording references have no exact included-file match; these references remain unresolved.', count: missing }] : []),
    ...(media.length > used.size ? [{ code: 'avrt-unbound-media', message: 'Included media without an exact card reference is preserved in this profile backup.', count: media.length - used.size }] : []),
  ] };
  // Reuse domain validation, media hashing and the 128 MiB serialized-backup ceiling.
  return JSON.parse(await exportBackup(profile, media)) as WebBackup;
}
