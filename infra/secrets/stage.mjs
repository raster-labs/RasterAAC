import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { mounts } from './spec.mjs';

const VALID_TLS_MODES = new Set(['acme', 'internal', 'provided', 'proxy']);
const VALID_DB_SSLMODES = new Set(['require', 'verify-ca', 'verify-full']);

function isValidDnsHostname(host, requireLowercase = false) {
  if (!host || host.length > 253) return false;
  if (requireLowercase && host !== host.toLowerCase()) return false;
  if (!/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i.test(host)) return false;
  if (/(?:^|\.)(?:invalid|localhost|local)$/i.test(host)) return false;
  return true;
}

export function validateEnvironment(env = process.env) {
  const production = env.AVAZ_PRODUCTION === 'true';
  const lan = env.AVAZ_LAN === 'true';
  const externalPostgres = env.AVAZ_EXTERNAL_POSTGRES === 'true';
  const bootstrapAdmin = env.KEYCLOAK_BOOTSTRAP_ADMIN === 'true';
  const edgeTlsMode = env.EDGE_TLS_MODE || '';

  if (production && lan) {
    throw new Error('Choose either the public-production or private-LAN deployment definition.');
  }

  if (lan) {
    const address = env.LAN_BIND_IP || '';
    const parts = address.split('.').map(Number);
    const valid =
      parts.length === 4 &&
      parts.every((n) => Number.isInteger(n) && n >= 0 && n <= 255) &&
      parts.join('.') === address;
    if (
      !valid ||
      !(parts[0] === 10 || (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) || (parts[0] === 192 && parts[1] === 168))
    ) {
      throw new Error('LAN_BIND_IP must be an explicit RFC1918 IPv4 address on the local server.');
    }
    for (const name of ['APP_HOST', 'LOGIN_HOST']) {
      if (!isValidDnsHostname(env[name] || '', false)) {
        throw new Error('LAN passkeys require a stable DNS hostname: ' + name);
      }
    }
    if ((env.APP_HOST || '').toLowerCase() === (env.LOGIN_HOST || '').toLowerCase()) {
      throw new Error('Application and identity hosts must be distinct.');
    }
  }

  if (production) {
    for (const name of ['API_IMAGE', 'KEYCLOAK_IMAGE', 'EDGE_IMAGE']) {
      if (!/^[a-zA-Z0-9./:_-]+@sha256:[a-f0-9]{64}$/.test(env[name] || '')) {
        throw new Error('Production requires a pinned image digest: ' + name);
      }
    }
    for (const name of ['APP_HOST', 'LOGIN_HOST']) {
      if (!isValidDnsHostname(env[name] || '', externalPostgres)) {
        throw new Error('Production requires a valid DNS hostname: ' + name);
      }
    }
    if ((env.APP_HOST || '').toLowerCase() === (env.LOGIN_HOST || '').toLowerCase()) {
      throw new Error('Application and identity hosts must be distinct');
    }
  }

  if (externalPostgres) {
    if (!VALID_TLS_MODES.has(edgeTlsMode)) {
      throw new Error('EDGE_TLS_MODE must be one of acme, internal, provided, or proxy.');
    }
    if (edgeTlsMode === 'acme') {
      const email = (env.ACME_EMAIL || '').trim();
      if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        throw new Error('EDGE_TLS_MODE=acme requires a valid ACME_EMAIL.');
      }
    }
    const dbHost = (env.DB_HOST || '').trim();
    if (!dbHost || /[\s/@?#:\\]/.test(dbHost) || ['postgres', 'localhost', '127.0.0.1', '::1'].includes(dbHost.toLowerCase())) {
      throw new Error('DB_HOST must point to your external PostgreSQL host (use host.docker.internal for same-host Postgres or the DB server IP/hostname, not localhost or postgres).');
    }
    const dbPort = Number(env.DB_PORT || '5432');
    if (!Number.isInteger(dbPort) || dbPort < 1 || dbPort > 65535) {
      throw new Error('DB_PORT must be a valid TCP port (1-65535).');
    }
    const kcDbName = (env.KEYCLOAK_DB_NAME || 'keycloak').trim();
    if (!/^[a-zA-Z0-9_-]{1,63}$/.test(kcDbName)) {
      throw new Error('KEYCLOAK_DB_NAME must be a valid PostgreSQL identifier.');
    }
    const sslMode = (env.DB_SSLMODE || 'require').trim();
    const allowInsecureDbTls = env.ALLOW_INSECURE_DB_TLS === 'true';
    if (!VALID_DB_SSLMODES.has(sslMode) && !(allowInsecureDbTls && sslMode === 'disable')) {
      throw new Error('DB_SSLMODE must be require, verify-ca, or verify-full (set ALLOW_INSECURE_DB_TLS=true only for explicit local exceptions).');
    }
    const jdbcParams = (env.DB_JDBC_SSL_PARAMS || '').trim();
    if (jdbcParams && !/^(&[a-zA-Z0-9_.-]+=[a-zA-Z0-9_./:-]+)+$/.test(jdbcParams)) {
      throw new Error('DB_JDBC_SSL_PARAMS must be empty or safe &key=value JDBC parameters.');
    }
  }

  return { production, lan, externalPostgres, bootstrapAdmin, edgeTlsMode };
}

function readBoundedRegularFile(filePath, minBytes, maxBytes, label) {
  const stat = fs.lstatSync(filePath);
  if (!stat.isFile() || stat.isSymbolicLink() || stat.size < minBytes || stat.size > maxBytes) {
    throw new Error('Invalid input file: ' + label);
  }
  return fs.readFileSync(filePath);
}

function writeAtomicOwned(target, data, uid, mode) {
  const temp = target + '.new';
  fs.rmSync(temp, { force: true });
  fs.writeFileSync(temp, data, { mode, flag: 'wx' });
  fs.chownSync(temp, uid, uid);
  fs.renameSync(temp, target);
}

function ensureOwnedDir(directory, uid, mode) {
  fs.mkdirSync(directory, { recursive: true });
  fs.chownSync(directory, uid, uid);
  fs.chmodSync(directory, mode);
}

function validateExternalDatabaseUrl(rawValue, name) {
  const trimmed = rawValue.toString('utf8').trim();
  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error('Invalid PostgreSQL connection URL in secret: ' + name);
  }
  if (!['postgres:', 'postgresql:'].includes(parsed.protocol)) {
    throw new Error('Secret must use postgres:// or postgresql:// scheme: ' + name);
  }
  if (!parsed.hostname || ['postgres', 'localhost', '127.0.0.1', '[::1]'].includes(parsed.hostname.toLowerCase())) {
    throw new Error('External PostgreSQL URL must reference host.docker.internal or a reachable DB host, not localhost or postgres: ' + name);
  }
}

export function stageSecrets({
  env = process.env,
  source = '/source',
  certsSource = '/certs-source',
  stagedRoot = '/staged',
  writableDirs = ['/media', '/caddy-data', '/caddy-config'],
  postgresDataDir = '/postgres-data',
  mailCaptureDir = '/mail-capture',
} = {}) {
  const { production, externalPostgres, bootstrapAdmin, edgeTlsMode } = validateEnvironment(env);

  for (const [mount, { uid, files }] of Object.entries(mounts)) {
    if (externalPostgres && mount === 'postgres') continue;
    const directory = path.join(stagedRoot, mount);
    ensureOwnedDir(directory, uid, 0o700);
    for (const name of files) {
      if (production && name === 'keycloak_admin_password' && !bootstrapAdmin) continue;
      const input = path.join(source, name);
      const data = readBoundedRegularFile(input, 16, 8192, name);
      if (externalPostgres && (name === 'app_database_url' || name === 'app_migration_url')) {
        validateExternalDatabaseUrl(data, name);
      }
      writeAtomicOwned(path.join(directory, name), data, uid, 0o400);
    }
  }

  if (externalPostgres) {
    const dbCertsDir = path.join(stagedRoot, 'db-certs');
    const edgeCertsDir = path.join(stagedRoot, 'edge-certs');
    ensureOwnedDir(dbCertsDir, 1000, 0o700);
    ensureOwnedDir(edgeCertsDir, 1000, 0o700);

    const pgCaSource = path.join(certsSource, 'postgres-ca.crt');
    const pgCaTarget = path.join(dbCertsDir, 'postgres-ca.crt');
    const requiresPgCa = (env.DB_JDBC_SSL_PARAMS || '').includes('/run/certs/postgres-ca.crt');
    if (fs.existsSync(pgCaSource)) {
      const caBytes = readBoundedRegularFile(pgCaSource, 64, 128 * 1024, 'postgres-ca.crt');
      const cert = new crypto.X509Certificate(caBytes);
      if (!cert.ca) {
        throw new Error('postgres-ca.crt must be a CA certificate.');
      }
      writeAtomicOwned(pgCaTarget, caBytes, 1000, 0o444);
    } else if (requiresPgCa) {
      throw new Error('DB_JDBC_SSL_PARAMS references /run/certs/postgres-ca.crt, but postgres-ca.crt is missing from CERTS_DIR.');
    } else {
      fs.rmSync(pgCaTarget, { force: true });
    }

    const edgeCertTarget = path.join(edgeCertsDir, 'server.crt');
    const edgeKeyTarget = path.join(edgeCertsDir, 'server.key');
    if (edgeTlsMode === 'provided') {
      const certBytes = readBoundedRegularFile(path.join(certsSource, 'server.crt'), 64, 128 * 1024, 'server.crt');
      const keyBytes = readBoundedRegularFile(path.join(certsSource, 'server.key'), 64, 16 * 1024, 'server.key');
      const cert = new crypto.X509Certificate(certBytes);
      const appHost = env.APP_HOST || '';
      const loginHost = env.LOGIN_HOST || '';
      if (!cert.checkHost(appHost, { subject: 'never' }) || !cert.checkHost(loginHost, { subject: 'never' })) {
        throw new Error('Provided TLS server.crt must include both APP_HOST and LOGIN_HOST in its SAN extension.');
      }
      if (Date.now() < Date.parse(cert.validFrom) || Date.now() >= Date.parse(cert.validTo)) {
        throw new Error('Provided TLS server.crt is expired or not yet valid.');
      }
      if (!cert.publicKey.equals(crypto.createPublicKey(crypto.createPrivateKey(keyBytes)))) {
        throw new Error('Provided TLS server.crt and server.key do not match.');
      }
      writeAtomicOwned(edgeCertTarget, certBytes, 1000, 0o444);
      writeAtomicOwned(edgeKeyTarget, keyBytes, 1000, 0o400);
    } else {
      fs.rmSync(edgeCertTarget, { force: true });
      fs.rmSync(edgeKeyTarget, { force: true });
    }
  }

  for (const directory of writableDirs) {
    ensureOwnedDir(directory, 1000, 0o700);
  }

  if (!externalPostgres) {
    fs.chownSync(postgresDataDir, 999, 999);
    fs.chmodSync(postgresDataDir, 0o700);
  }

  if (fs.existsSync(mailCaptureDir)) {
    fs.chownSync(mailCaptureDir, 1000, 1000);
    fs.chmodSync(mailCaptureDir, 0o700);
  }

  console.log('Scoped secret volumes and writable directories initialized; values withheld.');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  stageSecrets();
}
