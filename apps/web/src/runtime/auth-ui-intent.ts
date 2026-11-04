export const CLOUD_TABS = ['Sync', 'Sharing', 'Backups', 'Activity', 'Account'] as const;
export type CloudTab = typeof CLOUD_TABS[number];
interface UiIntent { version: 1; accountId: string; profileId: string; tab: CloudTab; createdAt: number }
interface StorageLike { getItem(key: string): string | null; setItem(key: string, value: string): void; removeItem(key: string): void }
const key = 'aac-auth-ui-intent';
const ttl = 10 * 60 * 1000;

/** Transient display context only: no operation, invitation token, draft or grant. */
export function rememberAuthUiIntent(accountId: string, profileId: string, tab: CloudTab, storage?: StorageLike, now = Date.now()): void {
  try { (storage ?? globalThis.sessionStorage).setItem(key, JSON.stringify({ version: 1, accountId, profileId, tab, createdAt: now } satisfies UiIntent)); } catch { /* Storage refusal must not block authentication. */ }
}

/** Consume once after current server identity and memberships are available. */
export function consumeAuthUiIntent(accountId: string, profiles: readonly { id: string; role: string }[], storage?: StorageLike, now = Date.now()): Pick<UiIntent, 'profileId' | 'tab'> | undefined {
  try {
    const store = storage ?? globalThis.sessionStorage, raw = store.getItem(key); store.removeItem(key);
    if (!raw || raw.length > 2048) return;
    const value = JSON.parse(raw) as Partial<UiIntent> | null;
    if (!value || value.version !== 1 || value.accountId !== accountId || typeof value.profileId !== 'string' || value.profileId.length > 256 || !CLOUD_TABS.includes(value.tab as CloudTab) || typeof value.createdAt !== 'number' || !Number.isFinite(value.createdAt) || now < value.createdAt || now - value.createdAt > ttl) return;
    const profile = profiles.find(item => item.id === value.profileId);
    const profileId = profile?.id ?? '';
    let tab = value.tab!;
    if ((tab === 'Sharing' || tab === 'Backups') && profile?.role !== 'owner' || tab === 'Activity' && profile?.role !== 'owner' && profile?.role !== 'auditor') tab = 'Account';
    return { profileId, tab };
  } catch { return; }
}
