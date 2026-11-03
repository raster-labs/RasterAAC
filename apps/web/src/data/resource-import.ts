import { type Board, type Progress, DataValidationError, MAX_MEDIA_BYTES, classifyAudio, newId, sha256 } from '@avaz/domain';
import { inspectImageHeader } from './image-processing';

export const MAX_RESOURCE_FILES = 500;
export const MAX_RESOURCE_BYTES = 128 * 1024 * 1024;
export interface ResourceBinding { cardId: string; field: 'image' | 'audio'; sourceRef: string }
export interface ResourceMatch { path: string; fileIndex: number; bindings: ResourceBinding[] }
export interface ResourcePlan {
  profileId: string; revision: number; stripRootFolder: boolean; root?: string; totalBytes: number;
  matches: ResourceMatch[]; unmatchedFiles: string[]; unmatchedReferences: string[]; ambiguousPaths: string[];
  unsupported: { path: string; reason: string }[];
}
export interface ResourceMedia { id: string; path: string; blob: Blob; mime: string; size: number; sha256: string }
export interface ResourceBatch { profileId: string; revision: number; bindings: (ResourceBinding & { mediaId: string })[]; media: ResourceMedia[] }
const supported = /\.(png|jpe?g|gif|webp|mp3|wav|ogg|oga|m4a|mp4|webm)$/i;

/** No basename fallback, case folding, URL decoding, traversal or absolute paths. */
export function normalizeResourcePath(value: string): string | undefined {
  const path = value.replaceAll('\\', '/').normalize('NFC');
  if (!path || path.startsWith('/') || /^[a-z][a-z0-9+.-]*:/i.test(path) || /[\x00-\x1f\x7f]/.test(path)) return undefined;
  const parts = path.split('/').filter(part => part !== '' && part !== '.');
  if (!parts.length || parts.some(part => part === '..')) return undefined;
  return parts.join('/');
}

export function planResources(board: Board, files: readonly File[], options: { stripRootFolder?: boolean } = {}): ResourcePlan {
  const totalBytes = files.reduce((total, file) => total + file.size, 0);
  if (files.length > MAX_RESOURCE_FILES || totalBytes > MAX_RESOURCE_BYTES) throw new DataValidationError('Choose at most 500 files totaling 128 MiB per batch.');
  const paths = files.map(file => file.webkitRelativePath || file.name);
  const roots = new Set(paths.map(path => path.replaceAll('\\', '/').split('/')[0]));
  const root = paths.length && paths.every(path => path.includes('/')) && roots.size === 1 ? [...roots][0] : undefined;
  if (options.stripRootFolder && !root) throw new DataValidationError('The selected files do not share one containing folder to remove.');
  const plan: ResourcePlan = { profileId: board.id, revision: board.revision, stripRootFolder: !!options.stripRootFolder, root,
    totalBytes, matches: [], unmatchedFiles: [], unmatchedReferences: [], ambiguousPaths: [], unsupported: [] };
  const candidates = new Map<string, number[]>();
  files.forEach((file, index) => {
    const supplied = options.stripRootFolder ? paths[index].slice(paths[index].indexOf('/') + 1) : paths[index];
    const normalized = normalizeResourcePath(supplied);
    if (!normalized || !supported.test(normalized) || file.size < 1 || file.size > MAX_MEDIA_BYTES) { plan.unsupported.push({ path: paths[index], reason: !normalized ? 'Unsafe or absolute path' : !supported.test(normalized) ? 'Unsupported media format' : 'File must be nonempty and at most 32 MiB' }); return; }
    const list = candidates.get(normalized) ?? []; list.push(index); candidates.set(normalized, list);
  });
  const references = new Map<string, ResourceBinding[]>(); const invalid = new Set<string>();
  for (const card of Object.values(board.placements)) for (const field of ['image', 'audio'] as const) {
    const sourceRef = card[field];
    if (!sourceRef || sourceRef.startsWith('media:') || field === 'audio' && classifyAudio(sourceRef, card.label).kind !== 'file') continue;
    const path = normalizeResourcePath(sourceRef); if (!path) { invalid.add(sourceRef); continue; }
    const list = references.get(path) ?? []; list.push({ cardId: card.id, field, sourceRef }); references.set(path, list);
  }
  for (const [path, indices] of candidates) {
    if (indices.length !== 1) { plan.ambiguousPaths.push(path); continue; }
    const bindings = references.get(path);
    if (bindings) plan.matches.push({ path, fileIndex: indices[0], bindings }); else plan.unmatchedFiles.push(path);
  }
  const matched = new Set(plan.matches.map(match => match.path));
  plan.unmatchedReferences = [...references.keys()].filter(path => !matched.has(path)).concat([...invalid]);
  return plan;
}

/** Signature and bounded image dimensions; actual codec playback still depends on the browser. */
export async function validateResourceBlob(blob: Blob, path: string): Promise<{ mime: string; sha256: string }> {
  if (blob.size < 1 || blob.size > MAX_MEDIA_BYTES) throw new DataValidationError(`${path}: file exceeds the 32 MiB limit or is empty.`);
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const ascii = (offset: number, text: string) => text.split('').every((char, index) => bytes[offset + index] === char.charCodeAt(0));
  let mime: string;
  if (/\.(png|jpe?g|gif|webp)$/i.test(path)) {
    try { mime = inspectImageHeader(bytes).mime; }
    catch (error) { throw new DataValidationError(`${path}: ${error instanceof Error ? error.message : 'Invalid image header.'}`); }
  }
  else if (/\.wav$/i.test(path) && bytes.length >= 44 && ascii(0, 'RIFF') && ascii(8, 'WAVE')) mime = 'audio/wav';
  else if (/\.(ogg|oga)$/i.test(path) && bytes.length >= 27 && ascii(0, 'OggS') && bytes[4] === 0) mime = 'audio/ogg';
  else if (/\.(m4a|mp4)$/i.test(path) && bytes.length >= 16 && ascii(4, 'ftyp') && new DataView(bytes.buffer).getUint32(0) >= 16 && new DataView(bytes.buffer).getUint32(0) <= bytes.length) mime = 'audio/mp4';
  else if (/\.webm$/i.test(path) && bytes.length >= 16 && bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3 && new TextDecoder().decode(bytes.slice(0, 4096)).includes('webm')) mime = 'audio/webm';
  else if (/\.mp3$/i.test(path)) {
    let offset = 0;
    if (bytes.length >= 10 && ascii(0, 'ID3')) {
      if ([bytes[6], bytes[7], bytes[8], bytes[9]].some(value => value > 127)) throw new DataValidationError(`${path}: invalid MP3 metadata header.`);
      offset = 10 + (bytes[6] << 21 | bytes[7] << 14 | bytes[8] << 7 | bytes[9]) + ((bytes[5] & 0x10) ? 10 : 0);
    }
    const end = Math.min(bytes.length - 4, offset + 4096); let frame = false;
    for (let i = offset; i <= end; i++) if (bytes[i] === 255 && (bytes[i + 1] & 0xe0) === 0xe0 && (bytes[i + 1] & 0x18) !== 0x08 && (bytes[i + 1] & 0x06) !== 0 && (bytes[i + 2] & 0xf0) !== 0xf0 && (bytes[i + 2] & 0x0c) !== 0x0c) { frame = true; break; }
    if (!frame) throw new DataValidationError(`${path}: no valid MP3 frame header found.`);
    mime = 'audio/mpeg';
  } else throw new DataValidationError(`${path}: unsupported or invalid media header.`);
  return { mime, sha256: await sha256(bytes) };
}

export async function prepareResources(board: Board, files: readonly File[], plan: ResourcePlan, selectedPaths: readonly string[], options: { signal?: AbortSignal; onProgress?: (progress: Progress) => void } = {}): Promise<ResourceBatch> {
  if (plan.profileId !== board.id || plan.revision !== board.revision) throw new DataValidationError('The profile changed. Preview resource matches again.');
  const fresh = planResources(board, files, { stripRootFolder: plan.stripRootFolder });
  const requested = new Set(selectedPaths); const matches = fresh.matches.filter(match => requested.has(match.path));
  if (!matches.length || matches.length !== requested.size) throw new DataValidationError('Choose only unambiguous exact matches from this preview.');
  const batch: ResourceBatch = { profileId: board.id, revision: board.revision, bindings: [], media: [] };
  for (let index = 0; index < matches.length; index++) {
    if (options.signal?.aborted) throw new DOMException('Resource import canceled', 'AbortError');
    const match = matches[index]; const file = files[match.fileIndex]; const checked = await validateResourceBlob(file, match.path);
    if (match.bindings.some(binding => !checked.mime.startsWith(`${binding.field === 'image' ? 'image' : 'audio'}/`))) throw new DataValidationError(`${match.path}: file type does not match the card's picture/audio field.`);
    const id = newId('resource'); batch.media.push({ id, path: match.path, blob: file.slice(0, file.size, checked.mime), mime: checked.mime, size: file.size, sha256: checked.sha256 });
    for (const binding of match.bindings) batch.bindings.push({ ...binding, mediaId: id });
    options.onProgress?.({ phase: 'resources', completed: index + 1, total: matches.length, message: `Checked ${match.path}` });
  }
  if (options.signal?.aborted) throw new DOMException('Resource import canceled', 'AbortError');
  return batch;
}
