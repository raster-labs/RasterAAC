import { useEffect, useRef, useState } from 'react';
import { api } from '../runtime/api';

interface AuditEvent { id: string; actorId: string | null; action: string; resourceId: string | null; createdAt: string }
function checkedEvents(value: unknown): AuditEvent[] {
  const events = (value as { events?: unknown })?.events;
  const text = (item: unknown, size = 256): item is string => typeof item === 'string' && item.length <= size;
  if (!Array.isArray(events) || events.length > 200 || events.some(item => !item || typeof item !== 'object' || !text(item.id) || !text(item.action, 120) || !text(item.createdAt) || !Number.isFinite(Date.parse(item.createdAt)) || item.actorId !== null && !text(item.actorId) || item.resourceId !== null && !text(item.resourceId))) throw new Error('The activity response could not be displayed safely. Refresh to try again.');
  return events as AuditEvent[];
}

/** Displays only the server's redacted event metadata, never vocabulary/history. */
export function AuditLog({ profileId, allowed, busy }: { profileId: string; allowed: boolean; busy: boolean }) {
  const [events, setEvents] = useState<AuditEvent[]>([]), [loading, setLoading] = useState(false), [error, setError] = useState('');
  const [reload, setReload] = useState(0); const generation = useRef(0);
  useEffect(() => {
    const current = ++generation.current, controller = new AbortController(); setEvents([]); setError('');
    if (!profileId || !allowed) { setLoading(false); return; }
    setLoading(true);
    void api<unknown>(`/api/audit?profileId=${encodeURIComponent(profileId)}`, { signal: AbortSignal.any([controller.signal,AbortSignal.timeout(20000)]) }).then(value => { const next = checkedEvents(value); if (generation.current === current) setEvents(next); }).catch(cause => {
      if (controller.signal.aborted || generation.current !== current) return;
      setError((cause as { status?: number }).status === 403 || (cause as { status?: number }).status === 404 ? 'Activity access is no longer available. Refresh cloud profiles to check your current role.' : (cause as Error).name==='TimeoutError'?'Activity request timed out. Refresh to try again.':(cause as Error).message);
    }).finally(() => { if (generation.current === current) setLoading(false); });
    return () => { generation.current++; controller.abort(); };
  }, [profileId, allowed, reload]);
  if (!profileId || !allowed) return <p>Select a cloud profile where you are an owner or auditor to view security activity.</p>;
  return <section aria-label="Profile security activity"><p>Latest 200 security events for this cloud profile. These records contain event names, account/resource identifiers and timestamps; communication messages and recordings are excluded. Older events are not available through this view.</p>
    <button disabled={busy || loading} onClick={() => setReload(value => value + 1)}>Refresh activity</button>
    {loading && <p role="status">Loading security activity…</p>}{error && <p role="alert">{error}</p>}
    {!loading && !error && !events.length && <p>No security events are available for this profile.</p>}
    <ul className="library-list">{events.map(event => <li key={event.id}><div><strong>{event.action}</strong><small><time dateTime={event.createdAt}>{new Date(event.createdAt).toLocaleString()}</time></small><small>Account: {event.actorId ?? 'Unavailable'}{event.resourceId ? ` · Resource: ${event.resourceId}` : ''}</small></div></li>)}</ul>
  </section>;
}
