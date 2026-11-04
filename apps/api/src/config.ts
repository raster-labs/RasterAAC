import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

export interface Config {
  port: number; appOrigin: string; databaseUrl?: string; migrationDatabaseUrl?: string;
  issuer?: string; internalIssuer?: string; clientId: string; clientSecret?: string;
  encryptionKey?: Buffer; mediaDir: string; insecureLocal: boolean;
  sessionIdleSeconds: number; sessionMaxSeconds: number; stepUpSeconds: number;
  snapshotMaxBytes: number;
  adminClientId?: string; adminClientSecret?: string; lifecyclePolicyVerified?: boolean;
}
function secret(env: NodeJS.ProcessEnv, name: string): string | undefined {
  if (env[name] && env[`${name}_FILE`]) throw new Error(`Specify only ${name} or ${name}_FILE`);
  return (env[`${name}_FILE`] ? readFileSync(env[`${name}_FILE`]!, 'utf8') : env[name])?.trim() || undefined;
}
const localHosts = new Set(['localhost', '127.0.0.1', '[::1]']);
function publicUrl(value: string, insecure: boolean): URL {
  const u = new URL(value);
  if (u.username || u.password || u.search || u.hash) throw new Error('Invalid public URL configuration');
  if (u.protocol !== 'https:' && !(insecure && u.protocol === 'http:' && localHosts.has(u.hostname)))
    throw new Error('Public URLs require HTTPS; insecure mode is localhost-only');
  return u;
}
export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const insecureLocal = env.ALLOW_INSECURE_LOCAL === 'true';
  const origin = publicUrl(env.APP_ORIGIN || 'http://localhost:8088', insecureLocal);
  if (origin.pathname !== '/') throw new Error('APP_ORIGIN must have no path');
  const issuer = env.OIDC_ISSUER ? publicUrl(env.OIDC_ISSUER, insecureLocal).href.replace(/\/$/, '') : undefined;
  let internalIssuer = issuer;
  if (env.OIDC_INTERNAL_URL) {
    const u = new URL(env.OIDC_INTERNAL_URL);
    if (!['http:', 'https:'].includes(u.protocol) || u.username || u.password || u.search || u.hash)
      throw new Error('Invalid OIDC_INTERNAL_URL');
    if (issuer && u.pathname.replace(/\/$/, '') !== new URL(issuer).pathname) throw new Error('OIDC internal realm path must match issuer');
    internalIssuer = u.href.replace(/\/$/, '');
  }
  const encodedKey = secret(env, 'SESSION_ENCRYPTION_KEY');
  const encryptionKey = encodedKey ? Buffer.from(encodedKey, 'base64') : undefined;
  if (encryptionKey && (encryptionKey.length !== 32 || encryptionKey.toString('base64') !== encodedKey))
    throw new Error('SESSION_ENCRYPTION_KEY must be canonical base64 encoding of 32 random bytes');
  const port = Number(env.PORT || 3000);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid PORT');
  const snapshotMaxBytes = Number(env.SNAPSHOT_MAX_BYTES || 96 * 1024 * 1024);
  if (!Number.isInteger(snapshotMaxBytes) || snapshotMaxBytes < 1024 || snapshotMaxBytes > 128 * 1024 * 1024)
    throw new Error('SNAPSHOT_MAX_BYTES must be between 1024 and 134217728');
  return { port, appOrigin: origin.origin, databaseUrl: secret(env, 'DATABASE_URL'),
    migrationDatabaseUrl: secret(env, 'MIGRATION_DATABASE_URL'), issuer, internalIssuer,
    clientId: env.OIDC_CLIENT_ID || 'avaz-bff', clientSecret: secret(env, 'OIDC_CLIENT_SECRET'),
    encryptionKey, mediaDir: resolve(env.MEDIA_DIR || './.local/media'), insecureLocal,
    sessionIdleSeconds: 15 * 60, sessionMaxSeconds: 8 * 60 * 60, stepUpSeconds: 5 * 60, snapshotMaxBytes,
    adminClientId: env.OIDC_ADMIN_CLIENT_ID, adminClientSecret: secret(env,'OIDC_ADMIN_CLIENT_SECRET'),
    lifecyclePolicyVerified: env.KEYCLOAK_LIFECYCLE_POLICY_VERIFIED==='true' };
}
export function lifecycleConfigured(c: Config): boolean { return identityConfigured(c)&&!!c.adminClientId&&!!c.adminClientSecret&&c.lifecyclePolicyVerified===true; }
export function identityConfigured(c: Config): boolean {
  return !!(c.databaseUrl && c.issuer && c.internalIssuer && c.clientSecret && c.encryptionKey);
}
