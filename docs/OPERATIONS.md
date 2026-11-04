# Local operations and recovery

This runbook covers the isolated `avaz-react` Docker project on the developer's computer. The local app is `http://localhost:8089`; Keycloak is `http://localhost:8180`. Port 8088 belongs to an unrelated service and is deliberately untouched. No production deployment, off-host disaster recovery, physical passkey qualification or service availability guarantee is established by these checks.

Run commands from the repository root. Keep `.local/` private and outside Git, public assets, container build contexts and shared reports.

## Routine startup and updates

```sh
node scripts/dev-secrets.mjs
node scripts/dev-stack.mjs up
node scripts/dev-stack.mjs status
```

The stack uses pinned PostgreSQL 18, Node 26, Keycloak and Caddy images. Separate owner/migration/runtime roles keep application and identity databases apart. The initialization job stages narrowly scoped secrets and sets writable volume ownership. API and backup media mounts explicitly disable Docker's empty-volume copy-up, so a helper cannot replace initialized permissions. Docker documents this behavior and the `volume-nocopy` option in its [volume guide](https://docs.docker.com/engine/storage/volumes/).

For an application-only update after builds/tests pass:

```sh
docker compose -p avaz-react -f compose.yaml build migrate
docker compose -p avaz-react -f compose.yaml run --rm --no-deps migrate
docker compose -p avaz-react -f compose.yaml up --detach --no-deps --wait api
```

Run the application migration before serving the new API. Migration 002 restricts audit-event mutations; migration 003 adds invitation, session and identity-lifecycle state; do not replace migrations with ad hoc permission changes. A Keycloak version/schema upgrade is separate: take and test a backup, stop its runtime, run the supported migration job, then start the runtime in schema-validation mode. Its realm importer skips existing realms, so changing a JSON file and restarting does not update an existing realm. Use a reviewed supported administrative change for that case.

`node scripts/dev-stack.mjs down` stops this project without deleting volumes. Do not use volume deletion as a restart or recovery shortcut. Public production uses the separate `compose.production.yaml`, required deployment inputs and promoted image digests. The selected private Ubuntu deployment uses `compose.lan.yaml` and the [LAN guide](LAN-DEPLOYMENT.md). Never combine either standalone definition with the development file. The backup helper in this runbook targets the development project; it is not a qualified LAN backup runner.

## Encrypted local backup

```sh
node scripts/backup-local.mjs create
```

The command prints the resulting private backup directory, not its contents or key. It generates `.local/backup-key` once as an independent random 32-byte key in a regular mode-0600 file. This is separate from the BFF session key. Preserve that key through a separately protected recovery channel; losing it makes these backups unrecoverable. Keeping the key beside backups on one computer is local development convenience, not off-host key custody or protection against compromise of that computer.

Creation briefly stops only `avaz-react-api-1`, then restarts it in `finally`. This quiesces application writes while capturing the application database and media. Keycloak continues running. Each database dump and its expected row counts use the same exported, repeatable-read PostgreSQL snapshot. The two database snapshots are individually consistent; they are not one atomic cross-database snapshot. PostgreSQL describes consistent snapshots, custom archives and the single-database scope in [pg_dump](https://www.postgresql.org/docs/18/app-pgdump.html).

Custom-format `pg_dump` output for `avaz` and `keycloak`, and a bounded framed media archive, stream directly into AES-256-GCM encrypted files. There is no intermediate plaintext dump or media archive on disk. Per-backup encryption and manifest-authentication keys are derived separately using HKDF. Random IVs, an authentication tag and backup/component identifiers protect each encrypted envelope; an HMAC authenticates the manifest. The implementation uses the documented [Node crypto APIs](https://nodejs.org/api/crypto.html). Private manifest metadata contains table names/counts, hashes and sizes, not table contents; treat it as sensitive operational metadata.

Limits are 2 GiB plaintext per encrypted component, 4 GiB total, and 50,000 media files/512 MiB of media. Unsupported links, traversal names and malformed inputs fail. Backup files are mode 0600; directories are 0700. A completed, synced staging directory is atomically renamed only after all components succeed. A lock prevents concurrent local create/drill runs. These limits are deliberately local; do not silently raise them to accommodate production workloads.

## Restore drill

Use the exact directory printed by creation:

```sh
node scripts/backup-local.mjs drill .local/backups/backup-REPLACE-WITH-ACTUAL-ID
```

Only an immediate child of this repository's private backup directory is accepted. Container project/working-directory labels and the media volume label must match; remote Docker endpoints are rejected. The command authenticates the manifest and every component before creating any restore target.

Database restores use new random `avaz_drill_*` databases with new unprivileged owners, no passwords and no access to the live databases. They use the local PostgreSQL socket inside the isolated container. No option accepts a live restore destination. Row counts and logical column definitions/order, defaults, constraints and indexes must match the capture. Physical attribute-number gaps left by dropped PostgreSQL columns are normalized, because a logical dump does not preserve those tombstones. Sequence contents and other dump objects are restored by PostgreSQL, but this comparison is not an exhaustive logical-data equivalence proof.

Owners and grants are deliberately excluded from the dump/restore operation. A drill therefore **does not qualify ACL restoration**, production role provisioning or application cutover. PostgreSQL notes that restores execute source-provided SQL in its [pg_restore documentation](https://www.postgresql.org/docs/18/app-pgrestore.html); these drills accept only authenticated local backups and use a fresh restricted owner.

Media is decrypted into an ephemeral container's tmpfs, with no network, no capabilities and a read-only root filesystem. File counts, sizes and the content-tree hash must match. Disposable databases/roles are dropped in `finally`; a success report is written only after cleanup. Decrypted rows temporarily exist in those disposable PostgreSQL databases; dropping a database does not promise secure erasure of underlying storage. The source databases and media are never restore destinations.

## Repeatable verification and failures

```sh
node infra/backup/verify.mjs
node tests/auth-passkey.mjs
```

The backup verifier adds one uniquely named synthetic media fixture, captures/restores it, checks manifest/ciphertext tampering, truncation, symlinks and path rejection, then removes the fixture. It preserves the encrypted test backup. It briefly pauses the API during capture. Sanitized private results are `.local/backup-verification.json` and `.local/backup-drill-result.json`; shared summarized evidence is `infra/verification.json`. The identity test uses a real local Keycloak flow and a Chromium virtual authenticator; it does not qualify physical authenticators or production recovery.

On failure, inspect the bounded error and service status. Confirm the API restarted. A process killed with `SIGKILL` or a host crash cannot execute cleanup: inspect this project's containers, `.local/backup.lock`, `.stage-*` directories and generated `avaz_drill_*` objects before removing only confirmed stale artifacts. Never remove a lock while its recorded process is running. Never substitute the live database names into cleanup commands. Keep failed restore evidence without publishing data or credentials.

## Production recovery still required

Assign owners for off-host encrypted storage, separate key custody/KMS, retention, deletion, monitoring, backup scheduling, RPO/RTO, PostgreSQL WAL/PITR and restore exercises on a separate host. Recovery must also establish current runtime secrets, roles/grants, identity-server compatibility, durable media permissions and controlled application cutover. Retest passkey login/session revocation after restoring identity state; credential revocation and sessions may have changed since capture. Single-host Compose and this local drill do not establish high availability or meet a production recovery objective.

## Identity lifecycle startup

The lifecycle service requires the new private `identity_lifecycle_client_secret` in the API and identity secret mounts. `scripts/dev-secrets.mjs` creates it once without replacing existing values. The local `dev-stack.mjs up` starts lifecycle management disabled, verifies the live Keycloak policy through `configure-lifecycle.mjs verify`, then enables it only after success. A stale evidence file does not enable it. If verification fails, normal local AAC remains available and lifecycle routes fail closed.

For an existing local realm, review `node infra/keycloak/configure-lifecycle.mjs plan`, then use its `apply` operation and rerun startup. Applying policy signs out existing identity sessions. The normal realm importer does not update an existing realm. These helpers target this isolated development realm. Production policy verification, SMTP, operator credentials and the explicit `KEYCLOAK_LIFECYCLE_POLICY_VERIFIED` deployment setting require their own controlled rollout.

[Identity lifecycle operations](../infra/keycloak/LIFECYCLE.md) documents new-account invitations, surviving-passkey recovery and pending provider jobs. Never clear an account's pending identity flag to bypass unfinished revocation. The designated operator must investigate failed jobs and restore the provider operation first.
