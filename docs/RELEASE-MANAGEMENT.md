# Release Management & Server Deployment

This document covers the GitHub Actions release pipeline, release branching and SemVer tagging model, private GitHub Container Registry (GHCR) publishing, and zero-repository-clone server deployment against an **external PostgreSQL 18** database.

## Overview

```mermaid
flowchart LR
  Main["main branch"] -->|"cut release branch"| RelBranch["release/vX.Y"]
  RelBranch -->|"push tag vX.Y.Z"| Actions["GitHub Actions (release.yml)"]
  Actions -->|"verify & PostgreSQL 18 tests"| Build["Build linux/amd64 Images"]
  Build -->|"Caddy + secrets-init + Trivy scan"| GHCR["Private GHCR (api, edge, keycloak)"]
  GHCR -->|"immutable tag + @sha256 digest"| Stamp["Render compose.deploy.yaml + SHA256SUMS"]
  Stamp -->|"attach deploy files"| GHRel["GitHub Release"]
  GHRel -->|"download compose.deploy.yaml"| Server["Linux Server (Docker Compose)"]
  Server -->|"TLS + least-privilege roles"| ExtPG[("External PostgreSQL 18")]
```

### Published Images (`linux/amd64`, private GHCR)

Each release builds and publishes three hardened, non-root, read-only container images to `ghcr.io/<owner>/<repo>/`:

| Image | Dockerfile | Purpose |
|---|---|---|
| `ghcr.io/<owner>/<repo>/edge` | [infra/edge/Dockerfile](../infra/edge/Dockerfile) | Compiled React frontend (`/srv`) + Caddy 2 reverse proxy with all four TLS modes baked in (`acme`, `internal`, `provided`, `proxy`). |
| `ghcr.io/<owner>/<repo>/api` | [infra/api/Dockerfile](../infra/api/Dockerfile) | Node 26 + Fastify 5 BFF/API, SQL migrations (`apps/api/dist/migrate.js`), and the baked-in secret-staging helper (`/app/infra/secrets/stage.mjs`). |
| `ghcr.io/<owner>/<repo>/keycloak` | [infra/keycloak/Dockerfile](../infra/keycloak/Dockerfile) | Optimized Keycloak 26 image with passkey realm configuration, identity migration mode, and schema-validation runtime. |

No floating `:latest` tags are published. Every image receives its SemVer tag (`:vX.Y.Z` or `:vX.Y.Z-rc.N`), a commit tag (`:sha-<12hex>`), and an immutable digest reference (`:vX.Y.Z@sha256:<digest>`) stamped into the release's `compose.deploy.yaml`.

### Release Artifacts Attached to Every GitHub Release

Downloading the release assets gives the server everything required without cloning the Git repository:

1. `compose.deploy.yaml` — Self-contained Docker Compose file with exact tag + `@sha256:` image digests baked in (generated from [deploy/compose.deploy.template.yaml](../deploy/compose.deploy.template.yaml)).
2. `.env.deploy.example` — Non-secret server configuration template ([deploy/.env.deploy.example](../deploy/.env.deploy.example)).
3. `bootstrap-secrets.sh` — One-time idempotent secret generator requiring only `bash` and `openssl` ([deploy/bootstrap-secrets.sh](../deploy/bootstrap-secrets.sh)).
4. `init-external-postgres.sh` — Idempotent PostgreSQL 18 least-privilege role & database initializer ([deploy/init-external-postgres.sh](../deploy/init-external-postgres.sh)).
5. `release-manifest.json` — Machine-readable release metadata, commit SHA, image digests, and Compose checksum.
6. `SHA256SUMS.txt` — SHA-256 checksums for verifying downloaded files on the server.

---

## 1. GitHub Repository Setup

Configure these settings once in your GitHub repository:

1. **Branch protection rules** (`Settings → Branches` or `Rulesets`):
   - Protect `main` and `release/v*`:
     - Require pull requests before merging.
     - Require status checks to pass: `Typecheck, Unit & PostgreSQL 18 Integration Tests` and `Build & Security-Validate Docker Images (linux/amd64)` (from [ci.yml](../.github/workflows/ci.yml)).
     - Restrict force pushes and deletions.
2. **Tag protection rules** (`Settings → Rulesets → Tag rules`):
   - Protect `v*` against deletion and non-fast-forward updates so released versions remain immutable.
3. **GitHub Actions & GHCR permissions** (`Settings → Actions → General`):
   - Workflow permissions: `Read repository contents and packages permissions` (the workflows request narrowly scoped `packages: write`, `contents: write`, and `attestations: write` only on jobs that require them).
   - After the first release push, confirm the three GHCR packages (`api`, `edge`, `keycloak`) are set to **Private** under your account/org Packages settings.
4. **Artifact Attestations note**:
   - [release.yml](../.github/workflows/release.yml) runs `actions/attest-build-provenance` by default. If your private repository is on a GitHub Free plan where Artifact Attestations are unavailable, set the repository variable `ENABLE_ATTESTATIONS=false` under `Settings → Secrets and variables → Actions → Variables`.
5. **Server pull token**:
   - Create a fine-grained or classic Personal Access Token (or org machine account token) with **`read:packages` only** so the deployment server can pull private GHCR images without write access to code or packages.

---

## 2. Branching, Tagging & Cutting Releases

### Branching Policy

- **`main`**: Integration trunk. Every pull request and push runs [ci.yml](../.github/workflows/ci.yml) (typecheck, build, domain/web/API tests against real PostgreSQL 18, release tests, multi-mode Caddy validation, secrets-init validation, and Trivy scanning). No images are pushed to GHCR on branch pushes.
- **`release/vX.Y`**: Stabilization and patch line for a major.minor series (for example, `release/v1.0`, `release/v1.1`). All tags `vX.Y.Z` and `vX.Y.Z-rc.N` **must** belong to the matching `release/vX.Y` branch; [release.yml](../.github/workflows/release.yml) enforces this lineage before building or publishing.
- **Hotfixes**: Apply targeted fixes on `release/vX.Y` via PR, tag `vX.Y.(Z+1)`, and cherry-pick or forward-merge back to `main`.

### Option A: Cut a Release via GitHub UI (`Cut Release` workflow)

Open **Actions → Cut Release → Run workflow** ([cut-release.yml](../.github/workflows/cut-release.yml)):

1. **Create the release branch**:
   - `action`: `create-branch`
   - `version`: `1.0` (creates `release/v1.0` from `main`)
2. **Create and publish a release candidate or stable tag**:
   - `action`: `create-tag`
   - `version`: `1.0.0-rc.1` (prerelease) or `1.0.0` (stable)
   - `publish_now`: `true` (automatically invokes `release.yml` via `workflow_call`)

### Option B: Cut a Release via Git CLI

```sh
# 1. Cut release branch from main
git checkout main && git pull --ff-only
git checkout -b release/v1.0
git push -u origin release/v1.0

# 2. Tag a release candidate or stable version on release/v1.0
git tag -a v1.0.0 -m "Release v1.0.0"
git push origin v1.0.0
```

Pushing `v1.0.0` triggers [release.yml](../.github/workflows/release.yml), which verifies lineage and tests, validates and Trivy-scans all three images before pushing, publishes to GHCR, renders `compose.deploy.yaml`, and creates the GitHub Release.

---

## 3. External PostgreSQL 18 Preparation

PostgreSQL 18 runs **outside Docker** (either bare-metal on the same Ubuntu server or on a dedicated database server / managed PostgreSQL service).

### Host & Network Requirements

1. **Same-host bare-metal PostgreSQL 18 (Ubuntu)**:
   - Set `DB_HOST=host.docker.internal` in `.env` (the compose file maps `host.docker.internal` to Docker's `host-gateway`).
   - In `postgresql.conf`:
     - Listen on the Docker bridge IP (or private interface), not `0.0.0.0` if unneeded: e.g. `listen_addresses = 'localhost,172.17.0.1'` (or your explicit bridge subnet gateway).
     - Enable TLS: `ssl = on`, `ssl_cert_file = ...`, `ssl_key_file = ...` (and `ssl_ca_file` if using a private CA).
     - Enforce SCRAM: `password_encryption = scram-sha-256`.
   - In `pg_hba.conf`, allow **only** TLS + `scram-sha-256` from the Docker bridge subnet for the four specific roles and two databases:
     ```text
     hostssl avaz     avaz_app          172.16.0.0/12 scram-sha-256
     hostssl avaz     avaz_migrator     172.16.0.0/12 scram-sha-256
     hostssl keycloak keycloak_app      172.16.0.0/12 scram-sha-256
     hostssl keycloak keycloak_migrator 172.16.0.0/12 scram-sha-256
     ```
   - Ensure host firewall rules (e.g. `ufw`/`nftables`) allow TCP `5432` from the Docker bridge interface (`br-*` / `docker0`) while keeping `5432` blocked on external NICs.

2. **Separate dedicated PostgreSQL server / managed Postgres**:
   - Set `DB_HOST` to the database server's DNS hostname or private IP.
   - Use `DB_SSLMODE=verify-full`. If the database server uses a private CA, place its public CA certificate at `${CERTS_DIR}/postgres-ca.crt` and set `DB_JDBC_SSL_PARAMS=&sslrootcert=/run/certs/postgres-ca.crt`. If it uses a publicly trusted CA (e.g. AWS RDS/Cloud SQL), leave `DB_JDBC_SSL_PARAMS=` empty.

---

## 4. First-Time Server Deployment (Zero Git Clone)

Prerequisites on the `linux/amd64` server: Docker Engine + Compose v2 plugin, `openssl`, and `psql` (if running `init-external-postgres.sh` from this host).

### Step 1: Create deployment directory and download release files

```sh
sudo mkdir -p /opt/avaz && sudo chown "$USER:$USER" /opt/avaz
cd /opt/avaz

# Download the 6 release assets from your GitHub Release (or use gh release download v1.0.0)
sha256sum -c SHA256SUMS.txt
chmod 755 bootstrap-secrets.sh init-external-postgres.sh
```

### Step 2: Log in to private GHCR (read-only token)

```sh
echo "$GHCR_READ_PAT" | docker login ghcr.io -u <github-username> --password-stdin
```

### Step 3: Configure `.env` (non-secret values)

```sh
cp .env.deploy.example .env
chmod 600 .env
```

Edit `.env` to set `APP_HOST`, `LOGIN_HOST`, `DB_HOST`, `DB_SSLMODE`, `SECRETS_DIR`, `CERTS_DIR`, and `EDGE_TLS_MODE`:

| `EDGE_TLS_MODE` | When to use | Required `.env` / cert settings |
|---|---|---|
| `acme` | Public domain with automatic Let's Encrypt HTTPS | `ACME_EMAIL`, `EDGE_BIND_IP=0.0.0.0`, ports `80`/`443` |
| `internal` | Private LAN domain (`aac.home.arpa`) using Caddy's internal CA | `EDGE_BIND_IP=<server-lan-ip>`, ports `80`/`443`; distribute Caddy's public root CA to clients |
| `provided` | Organization / custom TLS certificate | Place `server.crt` (leaf + chain covering both `APP_HOST` and `LOGIN_HOST` SANs) and `server.key` in `CERTS_DIR` |
| `proxy` | Behind an existing TLS reverse proxy (Nginx/Traefik/HAProxy) | `EDGE_BIND_IP=127.0.0.1`, `EDGE_HTTP_PORT=8080`, `EDGE_HTTPS_PORT=8443`; proxy forwards `Host` and `X-Forwarded-Proto: https` to `127.0.0.1:8080` |

### Step 4: Generate private secrets & initialize external PostgreSQL

```sh
# 1. Generate mode-0600 secrets in SECRETS_DIR and prepare CERTS_DIR
sudo ./bootstrap-secrets.sh --env-file .env
# Add --with-bootstrap-admin ONLY if you need a temporary local-admin for first-run Keycloak setup.

# 2. If using a private PostgreSQL CA or EDGE_TLS_MODE=provided, copy public CA / TLS files into CERTS_DIR now:
#    sudo cp /path/to/postgres-ca.crt /etc/avaz/certs/postgres-ca.crt
#    sudo cp /path/to/server.crt /path/to/server.key /etc/avaz/certs/

# 3. Initialize the 4 least-privilege roles and 2 databases in external PostgreSQL 18
#    Same-host bare-metal Postgres:
sudo ./init-external-postgres.sh --secrets-dir /etc/avaz/secrets --sudo-postgres
#    Or remote PostgreSQL admin:
#    PGHOST=db.internal.example PGPORT=5432 PGUSER=postgres PGSSLMODE=verify-full \
#      sudo -E ./init-external-postgres.sh --secrets-dir /etc/avaz/secrets
```

### Step 5: Pull images and start the stack

```sh
docker compose -f compose.deploy.yaml --env-file .env pull
docker compose -f compose.deploy.yaml --env-file .env up -d
docker compose -f compose.deploy.yaml --env-file .env ps
```

Startup runs automatically in dependency order:
1. `secrets-init` validates environment/image digests/certs, stages per-service mode-0400 secrets into isolated Docker volumes, and initializes writable volume permissions.
2. `migrate` (`avaz_migrator`) and `identity-migrate` (`keycloak_migrator`) apply idempotent application and Keycloak migrations against external PostgreSQL.
3. `keycloak` (`keycloak_app`, validate-only schema mode) starts and becomes healthy.
4. `api` (`avaz_app`) starts and passes `/api/health/ready`.
5. `edge` (frontend + Caddy) starts and serves HTTPS traffic.

If you enabled `KEYCLOAK_BOOTSTRAP_ADMIN=true` for first-run operator setup, retire the temporary bootstrap admin afterward, set `KEYCLOAK_BOOTSTRAP_ADMIN=false` in `.env`, remove `${SECRETS_DIR}/keycloak_admin_password`, and run `docker compose -f compose.deploy.yaml --env-file .env up -d`.

---

## 5. Routine Upgrades & Rollbacks

### Upgrading to a New Version (`vX.Y.Z`)

1. **Back up first**: take a verified backup of your external PostgreSQL databases (`avaz` and `keycloak`) and the Docker `media` volume before upgrading.
2. **Download and verify the new release's `compose.deploy.yaml`**:
   ```sh
   cd /opt/avaz
   cp compose.deploy.yaml "compose.deploy.yaml.prev.$(date +%Y%m%d%H%M%S)"
   # Download new compose.deploy.yaml and SHA256SUMS.txt from the GitHub Release
   sha256sum --ignore-missing -c SHA256SUMS.txt
   ```
3. **Pull and deploy** (your `.env`, `SECRETS_DIR`, `CERTS_DIR`, external PostgreSQL, and Docker volumes remain untouched):
   ```sh
   docker compose -f compose.deploy.yaml --env-file .env pull
   docker compose -f compose.deploy.yaml --env-file .env up -d
   docker compose -f compose.deploy.yaml --env-file .env ps
   ```

### Rolling Back

- **Application-only rollback (no incompatible schema change)**: restore the previous release's `compose.deploy.yaml` and run `docker compose -f compose.deploy.yaml --env-file .env up -d`.
- **Rollback after schema or Keycloak version changes**: stop the stack (`docker compose -f compose.deploy.yaml --env-file .env down` — **never** pass `--volumes`), restore your pre-upgrade external PostgreSQL backup (`avaz` and `keycloak`) and `media` backup, restore the previous `compose.deploy.yaml`, and run `up -d`.

---

## 6. Local Release Verification Commands

Developers can verify the release tooling locally before pushing tags:

```sh
npm run setup:check
npm run typecheck
npm test
node --test scripts/release.test.mjs
```

See [DEPLOYMENT.md](DEPLOYMENT.md) and [OPERATIONS.md](OPERATIONS.md) for overall security boundaries, backup/PITR requirements, and identity lifecycle verification.
