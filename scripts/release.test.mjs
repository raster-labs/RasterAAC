import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { renderReleaseCompose } from './render-release-compose.mjs';
import { validateEnvironment } from '../infra/secrets/stage.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const fakeDigest = 'a'.repeat(64);
const validImages = {
  apiImage: `ghcr.io/example-org/avaz-react/api:v1.2.3@sha256:${fakeDigest}`,
  keycloakImage: `ghcr.io/example-org/avaz-react/keycloak:v1.2.3@sha256:${fakeDigest}`,
  edgeImage: `ghcr.io/example-org/avaz-react/edge:v1.2.3@sha256:${fakeDigest}`,
};

test('renderReleaseCompose stamps immutable tag+digest images with external Postgres and no repo bind-mounts', () => {
  const { rendered, manifest } = renderReleaseCompose({
    version: 'v1.2.3',
    commit: '0123456789abcdef',
    generatedAt: '2026-12-21T00:00:00.000Z',
    ...validImages,
  });

  assert.equal(manifest.version, 'v1.2.3');
  assert.equal(manifest.prerelease, false);
  assert.equal(manifest.externalPostgres, true);
  assert.equal(manifest.images.api, validImages.apiImage);
  assert.match(rendered, new RegExp(`image: ${validImages.apiImage.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`));
  assert.match(rendered, new RegExp(`image: ${validImages.keycloakImage.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`));
  assert.match(rendered, new RegExp(`image: ${validImages.edgeImage.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`));

  // External Postgres: no postgres container service, no repo source mounts
  assert.doesNotMatch(rendered, /^\s{2}postgres:\s*$/m);
  assert.doesNotMatch(rendered, /\.\/infra\//);
  assert.match(rendered, /host\.docker\.internal:host-gateway/);
  assert.match(rendered, /AVAZ_EXTERNAL_POSTGRES: "true"/);
});

test('renderReleaseCompose rejects floating tags, missing digests, and non-SemVer versions', () => {
  assert.throws(
    () =>
      renderReleaseCompose({
        version: '1.2.3',
        commit: '0123456',
        ...validImages,
      }),
    /Invalid release version tag/,
  );

  assert.throws(
    () =>
      renderReleaseCompose({
        version: 'v1.2.3',
        commit: '0123456',
        ...validImages,
        apiImage: 'ghcr.io/example-org/avaz-react/api:v1.2.3',
      }),
    /immutable version tag and @sha256 digest/,
  );

  assert.throws(
    () =>
      renderReleaseCompose({
        version: 'v1.2.3',
        commit: '0123456',
        ...validImages,
        edgeImage: `ghcr.io/example-org/avaz-react/edge:latest@sha256:${fakeDigest}`,
      }),
    /:latest/,
  );
});

test('validateEnvironment enforces external PostgreSQL, TLS mode, hostname, and digest rules', () => {
  const baseEnv = {
    AVAZ_PRODUCTION: 'true',
    AVAZ_EXTERNAL_POSTGRES: 'true',
    APP_HOST: 'aac.example.com',
    LOGIN_HOST: 'login.aac.example.com',
    EDGE_TLS_MODE: 'acme',
    ACME_EMAIL: 'ops@example.com',
    DB_HOST: 'host.docker.internal',
    DB_PORT: '5432',
    KEYCLOAK_DB_NAME: 'keycloak',
    DB_SSLMODE: 'verify-full',
    DB_JDBC_SSL_PARAMS: '&sslrootcert=/run/certs/postgres-ca.crt',
    API_IMAGE: validImages.apiImage,
    KEYCLOAK_IMAGE: validImages.keycloakImage,
    EDGE_IMAGE: validImages.edgeImage,
  };

  assert.equal(validateEnvironment(baseEnv).externalPostgres, true);
  assert.equal(validateEnvironment({ ...baseEnv, EDGE_TLS_MODE: 'internal', ACME_EMAIL: '' }).edgeTlsMode, 'internal');
  assert.equal(validateEnvironment({ ...baseEnv, EDGE_TLS_MODE: 'provided', ACME_EMAIL: '' }).edgeTlsMode, 'provided');
  assert.equal(validateEnvironment({ ...baseEnv, EDGE_TLS_MODE: 'proxy', ACME_EMAIL: '' }).edgeTlsMode, 'proxy');

  const invalidCases = [
    [{ EDGE_TLS_MODE: 'invalid' }, /EDGE_TLS_MODE/],
    [{ EDGE_TLS_MODE: 'acme', ACME_EMAIL: '' }, /ACME_EMAIL/],
    [{ DB_HOST: 'postgres' }, /DB_HOST/],
    [{ DB_HOST: 'localhost' }, /DB_HOST/],
    [{ DB_HOST: '127.0.0.1' }, /DB_HOST/],
    [{ DB_HOST: 'db.example.com:5432' }, /DB_HOST/],
    [{ DB_SSLMODE: 'disable' }, /DB_SSLMODE/],
    [{ DB_JDBC_SSL_PARAMS: 'invalid-no-amp' }, /DB_JDBC_SSL_PARAMS/],
    [{ APP_HOST: 'AAC.example.com' }, /DNS hostname/],
    [{ LOGIN_HOST: 'aac.example.com' }, /must be distinct/],
    [{ API_IMAGE: 'ghcr.io/example-org/avaz-react/api:v1.2.3' }, /pinned image digest/],
  ];

  for (const [override, pattern] of invalidCases) {
    assert.throws(() => validateEnvironment({ ...baseEnv, ...override }), pattern);
  }
});

test('shell scripts pass syntax checks and bootstrap-secrets.sh generates private idempotent secrets', () => {
  for (const [shell, relPath] of [
    ['sh', 'infra/edge/edge-entrypoint.sh'],
    ['bash', 'deploy/bootstrap-secrets.sh'],
    ['bash', 'deploy/init-external-postgres.sh'],
  ]) {
    const check = spawnSync(shell, ['-n', path.join(root, relPath)], { encoding: 'utf8' });
    assert.equal(check.status, 0, `${relPath} syntax failed: ${check.stderr}`);
  }

  // Test edge-entrypoint rejects invalid EDGE_TLS_MODE
  const badEdge = spawnSync('sh', [path.join(root, 'infra/edge/edge-entrypoint.sh')], {
    env: { ...process.env, EDGE_TLS_MODE: 'bogus' },
    encoding: 'utf8',
  });
  assert.notEqual(badEdge.status, 0);
  assert.match(badEdge.stderr, /Unsupported EDGE_TLS_MODE/);

  // Test bootstrap-secrets.sh in isolated temp dir
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'avaz-bootstrap-test-'));
  try {
    const secretsDir = path.join(tmp, 'secrets');
    const certsDir = path.join(tmp, 'certs');
    const envFile = path.join(tmp, '.env');
    fs.writeFileSync(
      envFile,
      [
        `SECRETS_DIR=${secretsDir}`,
        `CERTS_DIR=${certsDir}`,
        'DB_HOST=host.docker.internal',
        'DB_PORT=5432',
        'APP_DB_NAME=avaz',
        'DB_SSLMODE=verify-full',
        'DB_JDBC_SSL_PARAMS=&sslrootcert=/run/certs/postgres-ca.crt',
      ].join('\n') + '\n',
      { mode: 0o600 },
    );

    const first = spawnSync('bash', [path.join(root, 'deploy/bootstrap-secrets.sh'), '--env-file', envFile], {
      encoding: 'utf8',
    });
    assert.equal(first.status, 0, first.stderr);

    const expectedSecrets = [
      'app_password',
      'app_migration_password',
      'keycloak_password',
      'keycloak_migration_password',
      'oidc_client_secret',
      'identity_lifecycle_client_secret',
      'session_encryption_key',
      'app_database_url',
      'app_migration_url',
    ];
    const firstContents = new Map();
    for (const name of expectedSecrets) {
      const file = path.join(secretsDir, name);
      const stat = fs.lstatSync(file);
      assert.equal(stat.mode & 0o777, 0o600, `${name} should be mode 0600`);
      const value = fs.readFileSync(file, 'utf8').trim();
      assert.ok(value.length >= 32, `${name} should be strong random value`);
      // Output must never leak secrets
      assert.equal(first.stdout.includes(value), false, `${name} leaked to stdout`);
      firstContents.set(name, value);
    }

    assert.equal(fs.existsSync(path.join(secretsDir, 'keycloak_admin_password')), false);
    const keyBytes = Buffer.from(firstContents.get('session_encryption_key'), 'base64');
    assert.equal(keyBytes.length, 32);

    const appUrl = new URL(firstContents.get('app_database_url'));
    assert.equal(appUrl.hostname, 'host.docker.internal');
    assert.equal(appUrl.username, 'avaz_app');
    assert.equal(appUrl.searchParams.get('sslmode'), 'verify-full');
    assert.equal(appUrl.searchParams.get('sslrootcert'), '/run/certs/postgres-ca.crt');

    // Second run must be idempotent and preserve existing secrets
    const second = spawnSync('bash', [path.join(root, 'deploy/bootstrap-secrets.sh'), '--env-file', envFile], {
      encoding: 'utf8',
    });
    assert.equal(second.status, 0, second.stderr);
    for (const name of expectedSecrets) {
      assert.equal(fs.readFileSync(path.join(secretsDir, name), 'utf8').trim(), firstContents.get(name));
    }
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('rendered compose.deploy.yaml passes docker compose config structural validation when Docker is available', (t) => {
  const probe = spawnSync('docker', ['compose', 'version'], { encoding: 'utf8' });
  if (probe.status !== 0) {
    t.skip('docker compose not available in environment');
    return;
  }

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'avaz-compose-test-'));
  try {
    const composePath = path.join(tmp, 'compose.deploy.yaml');
    const { rendered } = renderReleaseCompose({
      version: 'v1.0.0-rc.1',
      commit: crypto.randomBytes(20).toString('hex'),
      ...validImages,
    });
    fs.writeFileSync(composePath, rendered, 'utf8');

    const envFile = path.join(tmp, '.env');
    fs.writeFileSync(
      envFile,
      [
        'APP_HOST=aac.example.com',
        'LOGIN_HOST=login.aac.example.com',
        'EDGE_TLS_MODE=acme',
        'ACME_EMAIL=ops@example.com',
        'DB_HOST=host.docker.internal',
        `SECRETS_DIR=${path.join(tmp, 'secrets')}`,
        `CERTS_DIR=${path.join(tmp, 'certs')}`,
      ].join('\n') + '\n',
    );

    const result = spawnSync(
      'docker',
      ['compose', '--file', composePath, '--env-file', envFile, 'config', '--format', 'json'],
      { encoding: 'utf8' },
    );
    assert.equal(result.status, 0, result.stderr);

    const model = JSON.parse(result.stdout);
    assert.equal('postgres' in model.services, false, 'postgres must not exist in external-DB release compose');
    for (const [name, service] of Object.entries(model.services)) {
      if (name !== 'edge') {
        assert.equal(service.ports?.length ?? 0, 0, `Only edge may publish ports, found on ${name}`);
      }
      assert.equal(service.read_only, true, `${name} must use read_only rootfs`);
      assert.ok(service.cap_drop?.includes('ALL'), `${name} must drop ALL capabilities`);
    }
    assert.equal(model.networks.identity.internal, true, 'identity network must remain internal');
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
