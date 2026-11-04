export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type RawRow = Record<string, JsonValue>;
export type RawTables = Record<string, RawRow[]>;
export type GridSize = 1 | 2 | 3 | 4 | 8 | 15 | 24 | 40 | 60 | 77 | 96 | 117;
export const GRID_PRESETS: Readonly<Record<GridSize, { rows: number; columns: number }>> = {
  1: { rows: 1, columns: 1 }, 2: { rows: 1, columns: 2 }, 3: { rows: 1, columns: 3 },
  4: { rows: 2, columns: 2 }, 8: { rows: 2, columns: 4 }, 15: { rows: 3, columns: 5 },
  24: { rows: 4, columns: 6 }, 40: { rows: 5, columns: 8 }, 60: { rows: 6, columns: 10 },
  77: { rows: 7, columns: 11 }, 96: { rows: 8, columns: 12 }, 117: { rows: 9, columns: 13 },
};
export const GRID_SIZES = Object.keys(GRID_PRESETS).map(Number) as GridSize[];
export function isGridSize(value: unknown): value is GridSize {
  return typeof value === 'number' && Object.hasOwn(GRID_PRESETS, value);
}

export type CardAction =
  | { type: 'none'; rawType?: string; rawData?: JsonValue }
  | { type: 'jump'; targetId: string | null; linkedPagesetId?: string; label?: string; rawType?: string; rawData?: JsonValue }
  | { type: 'youtube'; videoId: string; startTime?: string; endTime?: string; maxTime?: string; rawType?: string; rawData?: JsonValue }
  | { type: 'unknown'; rawType: string; rawData?: JsonValue };

export interface Card {
  id: string;
  label: string;
  kind: 'word' | 'folder';
  parentId: string | null;
  grid: GridSize;
  row: number;
  col: number;
  rowSpan?: number;
  colSpan?: number;
  pictureId?: string;
  levelId?: string;
  language?: string;
  symbol?: string;
  /** Source reference or local media ID; never implicitly a network fetch. */
  image?: string;
  audio?: string;
  color?: string;
  pointer?: string;
  action?: CardAction;
  hidden?: boolean;
  imageHidden?: boolean;
  partOfSpeech?: string;
  forms?: string[];
  extra?: RawRow;
  raw?: RawRow;
}

export interface Picture {
  id: string;
  label: string;
  image?: string;
  color?: string;
  partOfSpeech?: string;
  raw?: RawRow;
}
export interface Phrase { id: string; text: string; folderId?: string; folderName?: string; isDefault?: boolean; raw?: RawRow }
export interface PhraseFolder { id: string; name: string; isDefault?: boolean; raw?: RawRow }
/** Source ZFROZENPAGESET identity and reference; its other columns remain raw evidence. */
export interface FrozenPanelItem { id: string; cardId: string; grid: GridSize; raw?: RawRow }
export interface HistoryEntry { id: string; text: string; createdAt: string }
export interface ImportDiagnostic { code: string; message: string; count?: number; ids?: string[] }
export interface Board {
  id: string;
  name: string;
  language: string;
  grid: GridSize;
  homeId: string;
  homeIds: Partial<Record<GridSize, string>>;
  roots: Partial<Record<GridSize, string>>;
  placements: Record<string, Card>;
  pictures: Record<string, Picture>;
  settings: RawRow;
  phrases: Phrase[];
  /** Absent in older backups; explicit [] is authoritative and never resurrects raw source folders. */
  phraseFolders?: PhraseFolder[];
  /** Absent in older backups; explicit [] prevents deleted source memberships from returning. */
  frozenPanels?: FrozenPanelItem[];
  history?: HistoryEntry[];
  revision: number;
  createdAt: string;
  updatedAt: string;
  source?: { kind: 'starter' | 'avaz-sqlite' | 'web'; name?: string; sha256?: string; importedAt?: string; notice?: string };
  /** Lossless original table/column values; remains private local import data. */
  raw?: { tables: RawTables; settings: RawRow; metadata?: RawRow };
  diagnostics?: ImportDiagnostic[];
  /** Preserved overrides; only independently recovered fields are applied. */
  overrides?: RawRow[];
}
export type Profile = Board;
export interface FolderResolution { sourceId: string; parentId: string; linkedContext?: string }
export interface ProfileSummary { id: string; name: string; language: string; grid: GridSize; revision: number; updatedAt: string; source?: Board['source'] }
export interface Progress { phase: string; completed: number; total: number; message?: string }

export class DataValidationError extends Error {
  readonly issues: string[];
  constructor(issues: string[] | string) {
    const values = typeof issues === 'string' ? [issues] : issues;
    super(values.slice(0, 8).join('; ')); this.name = 'DataValidationError'; this.issues = values;
  }
}
export function newId(prefix = 'id'): string { return `${prefix}-${crypto.randomUUID()}`; }
