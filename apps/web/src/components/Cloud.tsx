import { AccountSecurity, captureInvitation } from './AccountSecurity';
import { useDeployment } from './DeploymentNotice';
import { ProfileSharing } from './ProfileSharing';
import { AuditLog } from './AuditLog';
import { useEffect, useRef, useState } from 'react';
import { CloudUpload, CloudDownload, Fingerprint, LogOut, RefreshCw } from 'lucide-react';
import { BRAND, type Board, type BackupMedia, type JsonValue, newId, validateBoard, encodeBase64, sha256 } from '@avaz/domain';
import { repository } from '../data/repository';
import { api, getSession, signOut, type Session } from '../runtime/api';
import { Field } from './common';
import { currentMediaReferences, selectCloudMedia } from '../runtime/cloud-media';
import { CLOUD_TABS, type CloudTab, consumeAuthUiIntent, rememberAuthUiIntent } from '../runtime/auth-ui-intent';

type Role = 'owner' | 'caregiver' | 'communicator' | 'auditor';
interface CloudProfile { id: string; name: string; role: Role; revision: number;primaryOwnerId?:string;ownedByMe?:boolean }
interface CloudMedia { serverId: string; sha256: string; mime: string; size: number }
interface Backup { id: string; label: string; revision: number; createdAt: string }
interface PendingUpload { accountId: string; profileId: string; localRevision: number; baseRevision: number; mutationId: string; payload: string }
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const maxCloudMediaBytes = 8 * 1024 * 1024;
function mediaReferences(board: Board): string[] {
  return [...currentMediaReferences(board)];
}

function mediaManifest(board: Board): Record<string, CloudMedia> {
  const value = board.settings.web_cloud_media;
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  const result: Record<string, CloudMedia> = Object.create(null);
  for (const [id, candidate] of Object.entries(value)) {
    if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) throw new Error('The cloud media manifest is invalid.');
    const item = candidate as Record<string, JsonValue>;
    if (!uuid.test(String(item.serverId)) || typeof item.sha256 !== 'string' || !/^[a-f0-9]{64}$/.test(item.sha256) ||
      typeof item.mime !== 'string' || typeof item.size !== 'number' || item.size <= 0 || item.size > maxCloudMediaBytes)
      throw new Error('The cloud media manifest is invalid.');
    result[id] = { serverId: String(item.serverId), sha256: item.sha256, mime: item.mime, size: item.size };
  }
  return result;
}

function describeError(error: unknown): string {
  const e = error as Error & { status?: number; details?: { error?: { code?: string } } };
  const code = e.details?.error?.code;
  const messages: Record<string, string> = {
    step_up_required: 'Confirm your passkey again before changing access or deleting this profile.',
    last_passkey_required: 'Add another passkey before removing this one.',
    identity_lifecycle_unavailable: 'Account management is not configured yet. Local communication is available.',
    invitation_unavailable: 'This invitation is expired, revoked, already used, or belongs to another account.',
    invitation_invalid: 'This invitation is unavailable for the signed-in account.',
    owned_profiles_require_resolution: 'Transfer primary ownership or delete your owned cloud profiles first.',
    transfer_unavailable: 'This transfer is expired, cancelled, or unavailable for this account.',
    recipient_already_member: 'This account already has access. Change its role in the member list.',
    invitation_limit_reached: 'Revoke unused invitations before creating more.',
    ownership_transfer_unavailable: 'This transfer is expired, cancelled, or unavailable for this account.',
    recipient_unavailable: 'The recipient could not be invited. Confirm their sharing code.',
    permission_denied: 'Your current role does not permit this action.',
    authentication_required: 'Sign in again. Your local communication is unchanged.',
    identity_unavailable: 'Sign-in is unavailable. Your local communication is unchanged.',
    revision_conflict: 'The cloud profile changed. Download a separate copy and compare it before saving again.',
    mutation_id_reused: 'This upload no longer matches its earlier attempt. Refresh and download a copy before retrying.',
    media_in_use: 'This media is retained by a vocabulary or backup.',
    media_quota_exceeded: 'This cloud profile has reached its media limit.',
    invalid_media_format: 'One media file is not a supported cloud image or audio format. The vocabulary was not saved.',
    media_manifest_invalid: 'A cloud media reference is unavailable. Download a copy or create a new cloud profile before retrying.',
    primary_owner_required: 'The primary owner cannot be removed or demoted.',
    member_account_unavailable: 'That account is unavailable. Ask the person for their current sharing code.',
    snapshot_too_large: 'This vocabulary exceeds the configured cloud snapshot limit. Export a local backup instead.',
    request_too_large: 'This transfer exceeds the server limit. Export a local backup instead.',
  };
  return messages[code ?? ''] ?? (e.status === 413 ? messages.snapshot_too_large : e.message || 'The operation did not complete.');
}

export function Cloud({ board, onOpenProfile }: { board: Board; onOpenProfile: (b: Board) => Promise<void> }) {
  const localDeployment = useDeployment();
  const [session, setSession] = useState<Session>();
  const [profiles, setProfiles] = useState<CloudProfile[]>([]);
  const [status, setStatus] = useState(''); const [busy, setBusy] = useState(false);
  const [selected, setSelected] = useState('');
  const [backups, setBackups] = useState<Backup[]>([]); const [tab, setTab] = useState<CloudTab>(()=>{let reopen=false;try{reopen=sessionStorage.getItem('aac-open-account')==='1';}catch{}return captureInvitation()||reopen?'Account':'Sync';});
  const [includeHistory, setIncludeHistory] = useState(false);
  const pending = useRef<PendingUpload | undefined>(undefined);
  const createdProfile = useRef<{id:string;accountId:string;localId:string} | undefined>(undefined);
  const stagedMedia = useRef<{profileId:string;accountId:string;items:Record<string,CloudMedia>} | undefined>(undefined);
  const mounted = useRef(true);
  const loadGeneration = useRef(0), intentConsumed = useRef(false), loadedAccount = useRef<string | undefined>(undefined);
  const selectedProfile = profiles.find(p => p.id === selected);
  const owner = selectedProfile?.role === 'owner';
  const canRead = selectedProfile && selectedProfile.role !== 'auditor';
  const canWrite = !selected || owner || selectedProfile?.role === 'caregiver';
  const canAudit = !!selectedProfile && (owner || selectedProfile.role === 'auditor');
  const rememberAuthIntent = () => { if (session?.account) rememberAuthUiIntent(session.account.id, selected, tab); };

  async function load() {
    const generation = ++loadGeneration.current;
    const s = await getSession(); if (!mounted.current || generation !== loadGeneration.current) return;
    setSession(s);
    if (s.authenticated) {
      const result = await api<{ profiles: CloudProfile[] }>('/api/profiles');
      if (!mounted.current || generation !== loadGeneration.current) return;
      if (loadedAccount.current && loadedAccount.current !== s.account?.id) {
        setSelected(''); setBackups([]); setTab('Account'); pending.current=undefined; createdProfile.current=undefined; stagedMedia.current=undefined;
      }
      loadedAccount.current = s.account?.id; setProfiles(result.profiles);
      setSelected(previous => result.profiles.some(profile => profile.id === previous) ? previous : '');
      if (!intentConsumed.current && s.account) {
        intentConsumed.current = true;
        const intent = consumeAuthUiIntent(s.account.id, result.profiles);
        if (intent) { setSelected(intent.profileId); setTab(intent.tab); }
      }
    } else { setProfiles([]); setBackups([]); setSelected(''); loadedAccount.current=undefined; }
  }
  useEffect(() => { try{sessionStorage.removeItem('aac-open-account');}catch{} mounted.current = true; void load().catch(e => { if (mounted.current) setStatus(describeError(e)); });
    return () => { mounted.current = false; loadGeneration.current++; }; }, []);
  async function run(task: () => Promise<void>) {
    setBusy(true); setStatus('');
    try { await task(); } catch (e) { if (mounted.current) setStatus(describeError(e)); }
    finally { if (mounted.current) setBusy(false); }
  }
  async function currentAccount() {
    const current = await getSession();
    if (!current.authenticated || !current.account) throw new Error('Sign in again before transferring data.');
    if (session?.account && session.account.id !== current.account.id) {
      pending.current = undefined; await load();
      throw new Error('The signed-in account changed. Refresh and deliberately choose a cloud profile before transferring data.');
    }
    return current.account;
  }
  async function restoreCopy(snapshot: Board, cloudRevision?: number) {
    validateBoard(snapshot);
    const account = await currentAccount();
    const manifest = mediaManifest(snapshot), media: BackupMedia[] = [];
    let total = 0;
    for (const [id, item] of Object.entries(manifest)) {
      total += item.size;
      if (total > 128 * 1024 * 1024) throw new Error('This media set exceeds the local restore limit. The active profile is unchanged.');
      setStatus(`Downloading private media ${media.length + 1} of ${Object.keys(manifest).length}…`);
      const response = await fetch(`/api/media/${item.serverId}`, { credentials: 'same-origin', signal: AbortSignal.timeout(30000) });
      if (!response.ok) throw new Error(`A required media file could not be downloaded (${response.status}). The active profile is unchanged.`);
      const blob = await response.blob();
      if (blob.size !== item.size || blob.size > maxCloudMediaBytes || blob.type.split(';')[0] !== item.mime) throw new Error('A media file failed its size or type check.');
      const bytes = new Uint8Array(await blob.arrayBuffer());
      if (await sha256(bytes) !== item.sha256) throw new Error('A media file failed its integrity check.');
      media.push({ id, mime: item.mime, bytes: item.size, sha256: item.sha256, base64: encodeBase64(bytes) });
    }
    for (const ref of mediaReferences(snapshot)) if (!manifest[ref]) throw new Error('This cloud snapshot lacks a required private media entry. The active profile is unchanged.');
    if ((await currentAccount()).id !== account.id) throw new Error('The account changed during download. No profile was restored.');
    const settings: Board['settings'] = { ...snapshot.settings, web_cloud_profile: selected, web_cloud_account: account.id };
    if (cloudRevision !== undefined) settings.web_cloud_revision = cloudRevision;
    else { delete settings.web_cloud_revision; delete settings.web_cloud_profile; delete settings.web_cloud_account; delete settings.web_cloud_media; }
    const copy = { ...snapshot, id: newId('profile'), revision: 0, name: `${snapshot.name} · ${cloudRevision === undefined ? 'restored' : 'cloud copy'}`, settings };
    const saved = await repository.restoreBackup({ format: 'aac-web-backup', schemaVersion: 1, createdAt: new Date().toISOString(),
      profile: copy, media, sha256: '' }, { asNew: false, expectedRevision: 0 });
    await onOpenProfile(saved);
    setStatus('Downloaded a separate local profile with its private media.');
  }
  async function download() {
    const value = await api<{ revision: number; snapshot: Board }>(`/api/profiles/${selected}/snapshot`);
    if (!value.snapshot?.placements) throw new Error('This cloud profile has no vocabulary yet.');
    await restoreCopy(value.snapshot, value.revision);
  }
  async function upload() {
    const account = await currentAccount();
    let profileId = selected;
    let revision = Number(board.settings.web_cloud_revision ?? 0);
    const isNew = createdProfile.current?.id === profileId && createdProfile.current.accountId === account.id && createdProfile.current.localId === board.id;
    if (profileId && (board.settings.web_cloud_profile !== profileId || board.settings.web_cloud_account !== account.id) && pending.current?.profileId !== profileId && !isNew)
      throw new Error('Download this cloud profile first, or choose “Create a new cloud profile.” A local copy cannot overwrite an unrelated profile.');
    if (!profileId) {
      const result = await api<CloudProfile>('/api/profiles', { method: 'POST', body: JSON.stringify({ name: board.name.slice(0, 120) }) });
      profileId = result.id; revision = 0; setSelected(profileId); await load();
      createdProfile.current = {id:profileId,accountId:account.id,localId:board.id};
    }
    if (createdProfile.current?.id === profileId) revision = 0;
    if (pending.current && (pending.current.profileId !== profileId || pending.current.accountId !== account.id || pending.current.localRevision !== board.revision)) pending.current = undefined;
    if (!pending.current) {
      const localMedia = selectCloudMedia(board, await repository.listMedia(board.id));
      const manifest: Record<string, CloudMedia> = Object.create(null);
      const localIds = new Set(localMedia.map(item=>item.id));
      for (const ref of mediaReferences(board)) if (!localIds.has(ref)) throw new Error('A referenced local media file is missing. Restore it before cloud upload.');
      const previous = board.settings.web_cloud_profile===profileId && board.settings.web_cloud_account===account.id ? mediaManifest(board) : {};
      if (stagedMedia.current?.profileId!==profileId || stagedMedia.current.accountId!==account.id) stagedMedia.current={profileId,accountId:account.id,items:Object.create(null)};
      for (const item of localMedia) {
        if (item.size > maxCloudMediaBytes) throw new Error('Cloud media is limited to 8 MiB per file. This profile remains local; export a backup to preserve larger recordings.');
        const reusable=stagedMedia.current.items[item.id] ?? previous[item.id];
        if (reusable && reusable.sha256===item.sha256 && reusable.size===item.size) {manifest[item.id]=reusable;continue;}
        setStatus(`Uploading private media ${Object.keys(manifest).length + 1} of ${localMedia.length}…`);
        const bytes = new Uint8Array(await item.blob.arrayBuffer());
        const mime = item.mime === 'audio/x-wav' ? 'audio/wav' : item.mime === 'audio/x-m4a' ? 'audio/mp4' : item.mime;
        const result = await api<{ id: string; sha256: string; mimeType: string; size: number }>(`/api/media?profileId=${profileId}`,
          { method: 'POST', body: JSON.stringify({ mimeType: mime, dataBase64: encodeBase64(bytes) }) });
        if (result.sha256 !== await sha256(bytes) || result.size !== item.size) throw new Error('The media upload did not pass its integrity check.');
        manifest[item.id] = { serverId: result.id, sha256: result.sha256, mime: result.mimeType, size: result.size };
        stagedMedia.current.items[item.id]=manifest[item.id];
      }
      const snapshot = structuredClone(board);
      if (!includeHistory) {
        delete snapshot.history;
        if (snapshot.raw) for (const table of Object.keys(snapshot.raw.tables)) if (/HISTORY/i.test(table)) delete snapshot.raw.tables[table];
      }
      snapshot.settings = { ...snapshot.settings, web_cloud_profile: profileId, web_cloud_account: account.id,
        web_cloud_media: manifest as unknown as JsonValue };
      pending.current = { accountId: account.id, profileId, localRevision: board.revision, baseRevision: revision,
        mutationId: crypto.randomUUID(), payload: JSON.stringify(snapshot) };
    }
    const attempt = pending.current;
    if ((await currentAccount()).id !== account.id) throw new Error('The account changed during upload. The cloud vocabulary was not saved.');
    setStatus('Saving the cloud vocabulary…');
    const result = await api<{ revision: number }>(`/api/profiles/${profileId}/snapshot`, { method: 'PUT',
      body: JSON.stringify({ baseRevision: attempt.baseRevision, mutationId: attempt.mutationId, snapshot: JSON.parse(attempt.payload) }),
      signal: AbortSignal.timeout(60000) });
    const remoteBoard = JSON.parse(attempt.payload) as Board;
    try { await onOpenProfile({ ...board, settings: { ...board.settings, web_cloud_profile: profileId, web_cloud_account: account.id,
      web_cloud_revision: result.revision, web_cloud_media: remoteBoard.settings.web_cloud_media } }); }
    catch { throw new Error('The cloud saved successfully, but local tracking could not be updated. Download a cloud copy before saving again.'); }
    pending.current = undefined; createdProfile.current=undefined; stagedMedia.current=undefined;
    await load(); setStatus('Cloud vocabulary and private media saved.');
  }

  return <><div className="account-intro"><Fingerprint size={44} /><div><h3>{localDeployment ? 'Your communication, on this browser' : 'Your communication, across devices'}</h3><p>{localDeployment ? `${BRAND.name} is running in local mode. Your vocabulary and communication tools work without an online account.` : 'Local communication works without an account. Sign in with a passkey to save private snapshots and manage shared access.'}</p></div></div>
    {!session ? <p>Checking sign-in availability…</p> : !session.authenticated ? <>
      {!localDeployment && session.available !== false && <a className="button primary" href="/auth/login?returnTo=%2F%3Faccount%3Dsecurity">Sign in with a passkey</a>}
      {(localDeployment || session.available === false) && <p className="notice">{localDeployment ? 'Online accounts and cloud sharing are not enabled on this IP-only site. Use your library to export or import local backups.' : 'Sign-in is currently unavailable. You can continue communicating locally.'}</p>}
      {!localDeployment && <><p className="muted">Caregiver accounts are invitation-only. Use the enrollment invitation from your account operator, then sign in with your passkey.</p>
      <button onClick={() => run(load)} disabled={busy}>Check again</button></>}</> : <>
      <div className="signed-in"><span>Signed in as <strong>{session.account?.displayName}</strong></span><button disabled={busy} onClick={() => run(signOut)}><LogOut size={16} /> Sign out</button></div>
      <nav className="tabs">{CLOUD_TABS.map(t => <button disabled={busy} key={t} className={t === tab ? 'active' : ''} onClick={() => setTab(t)}>{t}</button>)}</nav>
      <Field label="Cloud profile"><select disabled={busy} value={selected} onChange={e => { setSelected(e.target.value); setBackups([]); pending.current = undefined; }}><option value="">Create a new cloud profile</option>{profiles.map(p => <option key={p.id} value={p.id}>{p.name} · {p.role}</option>)}</select></Field>
      {tab === 'Sync' && <><p>Saving uploads the current vocabulary and private media. Downloading creates a separate local copy. Simultaneous changes require you to compare copies.</p>
        <label><input type="checkbox" disabled={busy} checked={includeHistory} onChange={e => { setIncludeHistory(e.target.checked); pending.current = undefined; }} /> Include communication history in this upload</label>
        <p className="muted">History stays local unless selected. Source media that has not been supplied remains unavailable.</p>
        <div className="button-row"><button className="primary" disabled={busy || !canWrite} onClick={() => run(upload)}><CloudUpload size={18} /> Save to cloud</button><button disabled={busy || !canRead} onClick={() => run(download)}><CloudDownload size={18} /> Download copy</button><button disabled={busy} onClick={() => run(load)}><RefreshCw size={18} /> Refresh</button></div></>}
      {tab === 'Sharing' && <ProfileSharing key={selected} profileId={selected} owner={!!owner} primaryOwnerId={selectedProfile?.primaryOwnerId} ownedByMe={selectedProfile?.ownedByMe} currentAccountId={session.account?.id} busy={busy} run={run} status={setStatus} onChanged={load} onAuthNavigate={rememberAuthIntent}/>}
      {tab === 'Activity' && <AuditLog key={selected} profileId={selected} allowed={canAudit} busy={busy}/>}
      {tab === 'Backups' && <><p>A cloud backup captures the last saved cloud vocabulary and retains its private media. Save local changes to cloud first.</p>
        <div className="button-row"><button disabled={!owner || busy} onClick={() => run(async () => { await api(`/api/profiles/${selected}/backups`, { method: 'POST', body: JSON.stringify({ label: `${selectedProfile?.name ?? 'Vocabulary'} ${new Date().toLocaleDateString()}`.slice(0, 120) }) }); setStatus('Backup of the current cloud vocabulary created.'); })}>Back up saved cloud vocabulary</button><button disabled={!owner || busy} onClick={() => run(async () => { setBackups((await api<{ backups: Backup[] }>(`/api/profiles/${selected}/backups`)).backups); })}>List backups</button></div>
        {backups.map(b => <div className="list-row" key={b.id}><span>{b.label} · revision {b.revision} · {new Date(b.createdAt).toLocaleString()}</span><button disabled={busy || !owner} onClick={() => run(async () => { const result = await api<{ snapshot: Board }>(`/api/profiles/${selected}/backups/${b.id}`); await restoreCopy(result.snapshot); })}>Restore copy</button><button className="danger" disabled={busy || !owner} onClick={() => { if (confirm('Delete this cloud backup?')) void run(async () => { await api(`/api/profiles/${selected}/backups/${b.id}`, { method: 'DELETE' }); setBackups(items => items.filter(x => x.id !== b.id)); }); }}>Delete</button></div>)}</>}
      {tab === 'Account' && <><AccountSecurity busy={busy} run={run} status={setStatus} onChanged={load} onAuthNavigate={rememberAuthIntent} onLoggedOut={async()=>{pending.current=undefined;createdProfile.current=undefined;stagedMedia.current=undefined;setSelected('');await load();}}/>
        <h3>Remove cloud profile</h3><p>Export a backup before deleting a cloud profile. Local downloaded copies remain on their devices.</p>
        <button className="danger" disabled={!owner || busy} onClick={() => { if (confirm('Permanently delete this cloud profile and its server data?')) void run(async () => { await api(`/api/profiles/${selected}`, { method: 'DELETE' }); setSelected(''); await load(); setStatus('Cloud profile deleted.'); }); }}>Delete selected cloud profile</button></>}
    </>}{busy && <p role="status">Working…</p>}{status && <p role="status" className="notice">{status}</p>}</>;
}
