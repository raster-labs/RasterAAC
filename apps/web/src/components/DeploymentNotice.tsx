import { useEffect, useState, type ReactNode } from 'react';
import { BRAND } from '@avaz/domain';
import { readDeployment, type LocalDeployment } from '../runtime/deployment';
import './DeploymentNotice.css';

let request: Promise<LocalDeployment | undefined> | undefined;
let resolved: LocalDeployment | undefined;

export function useDeployment(): LocalDeployment | undefined {
  const [deployment, setDeployment] = useState(resolved);
  useEffect(() => {
    let active = true;
    request ??= readDeployment().then(value => { resolved = value; return value; });
    void request.then(value => { if (active) setDeployment(value); });
    return () => { active = false; };
  }, []);
  return deployment;
}

export function DeploymentNotice({ compact = false, children }: { compact?: boolean; children?: ReactNode }) {
  const deployment = useDeployment();
  if (!deployment) return children ?? null;
  if (compact) return <span className="local-status deployment-indicator">Local mode · browser storage</span>;
  return <aside className="deployment-notice" aria-label="Local deployment">
    <strong>{BRAND.name} · Local mode</strong>
    <p>Your vocabulary is saved in this browser. Accounts and cloud sharing are off for this IP-only site. Export backups from your library to keep a separate copy.</p>
  </aside>;
}
