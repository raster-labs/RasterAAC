# Isolated application stack

The development Compose project is **avaz-react**. Its helper never deletes volumes or operates on other projects. Local application traffic is http://localhost:8089 and Keycloak is http://localhost:8180. Use localhost consistently: passkeys are scoped to the RP domain. No database port is published. Port8089 was selected because an unrelated existing project already owns8088; that project was left untouched.

```sh
npm run dev:secrets
npm run stack:up
node scripts/dev-stack.mjs status
node scripts/dev-stack.mjs logs
npm run stack:down
```

These commands build the API and React workspaces inside pinned Node images. They require the committed root lockfile. Stopping preserves database/media. Secrets are random, idempotently generated under ignored .local/dev-secrets with directory0700/file0600; values are never printed. Do not delete them while retaining initialized database volumes. Rotation requires coordinated database/client changes, not regeneration alone.

A one-shot root initializer copies only each service's required secrets into separate private volumes and sets volume ownership. This avoids Compose bind-secret permission remapping limitations while keeping host source files private. It has no network and only ownership/file access capabilities. API/identity run as UID1000, PostgreSQL UID999; all services drop capabilities and use read-only roots with explicit writable mounts. The PostgreSQL18 volume is mounted at /var/lib/postgresql with PGDATA=/var/lib/postgresql/18/docker.

PostgreSQL initialization creates avaz and keycloak databases and separate migration/runtime roles. Only migration services receive DDL credentials; default table/sequence privileges grant runtime DML. Identity migration starts the actual pinned Keycloak, imports the realm, waits for readiness and terminates. Normal Keycloak uses validate-only schema mode. Application migrations run the compiled migration entrypoint before the API. Realm imports skip an existing realm: changes require a deliberate supported realm/config update, not an assumption that restart overwrites configuration. Before a Keycloak version/schema upgrade, back up identity data and stop the normal Keycloak service; do not migrate a live mixed-version cluster.

## Local synthetic passkey enrollment

The avaz realm has no public registration, password login, direct user grant or implicit flow. The BFF cannot use a service-account grant; a separate confidential lifecycle client has realm-scoped user-management authority for server operations. Its browser flow accepts an existing cookie or a passwordless WebAuthn authenticator, with required user verification and resident credentials. The confidential avaz-bff client requires PKCE S256 and exact callback/logout URLs. No synthetic user or passkey is pre-created.

The development-only master realm bootstrap administrator is **local-admin**. Its generated password is in .local/dev-secrets/keycloak_admin_password; use it only locally and never paste it into logs or shared reports. The master realm is an operator bootstrap boundary, not a password fallback for avaz users. Production does not bootstrap this administrator and exposes no administrative route.

Keycloak's execute-actions-email endpoint sends an email and returns204; it does not return an enrollment URL. For isolated synthetic testing only, start the optional local capture profile:

```sh
docker compose --project-name avaz-react --file compose.yaml --profile enrollment up --detach mail-sink
```

For an automated synthetic fixture, run `node infra/keycloak/enroll-synthetic.mjs prepare`. It authenticates only to the fixed localhost operator endpoint, creates one synthetic user, invokes real execute-actions-email, reads the isolated capture and saves the action URL in ignored `.local/enrollment/latest.json` with mode0600. It prints no token or link. The browser test reads that private file and completes WebAuthn. Afterwards run `node infra/keycloak/enroll-synthetic.mjs delete`; the helper validates the actual synthetic identity before deletion and removes its captured messages. Earlier manually created captures remain private until explicitly removed.

The sink has no published port or internet route and accepts only recipients at example.invalid. It stores captured messages in its private mail_capture volume without logging their contents. In the local admin console, create an enabled synthetic avaz user with an example.invalid address and no password. Use the user's Credentials/Reset actions UI to request **Webauthn Register Passwordless**, with a five-minute action lifespan. This invokes the real execute-actions-email behavior into the isolated sink; no external recipient is contacted. An authenticated operator may retrieve that message through docker compose exec and open its single-use action link locally, complete real/virtual WebAuthn registration, then sign in through /auth/login. Do not publish the action link or captured message. Delete the synthetic user and captured message when the test no longer needs them.

Required-action registration alone does not establish a production invitation or recovery policy. Real account enrollment, recovery, operator phishing-resistant access and physical authenticator qualification remain explicit acceptance work. Do not use an impersonation session, forged token, password fallback or skipped callback as passkey test evidence.

## Production definition

compose.production.yaml is a **standalone definition**, not an override of the development file. It fails configuration when APP_HOST, LOGIN_HOST, ACME_EMAIL, SECRETS_DIR or promoted API_IMAGE/KEYCLOAK_IMAGE/EDGE_IMAGE references are missing. The initializer additionally rejects non-digest images and invalid/local production domains. Build and qualify the local images, then promote reviewed immutable images through the authorized registry workflow; production definitions do not build mutable tags. Provide externally provisioned secret files with the same filenames; app_database_url/app_migration_url target their declared database and roles. Production does not use dev-secrets.mjs. It publishes only80/443 on the TLS edge, disables insecure-local API mode, exposes only avaz protocol/resources routes on the identity hostname and blocks master/admin/management paths. Configure trusted host/network boundaries before use. Internal same-host HTTP is an explicit current boundary; cross-host deployment requires encrypted authenticated service transport.

```sh
docker compose --file compose.production.yaml config --quiet
```

This validates structure only. No production stack has been deployed. Its initial identity administrator must be established through Keycloak's supported temporary bootstrap-admin procedure on the protected operator path and replaced with the approved administrator/recovery controls; no permanent bootstrap password is supplied by this definition.

Named volumes are persistence, not backups or HA. Before release, establish encrypted off-host database/WAL and media backups, independent key custody, retention, restore drills and measured RPO/RTO. A database restore alone does not restore media. Never run down --volumes as a routine stop. Do not use floating image tags: infra/image-lock.json records the verified multi-platform index digests. Recheck security updates, schema migration compatibility and actual restore behavior before changing them.

## Private server and identity lifecycle

The planned private Ubuntu host uses the separate [LAN deployment guide](../docs/LAN-DEPLOYMENT.md), including private DNS, trusted HTTPS, independent volumes and operator-controlled enrollment. Its SMTP capture can accept explicitly configured local domains without relaying messages externally. No LAN stack has been deployed.

For credential/session management, durable lifecycle jobs, operator enrollment and policy verification, see [identity lifecycle operations](keycloak/LIFECYCLE.md). Development startup initially disables privileged lifecycle operations and enables them only after the live Keycloak policy verifies. Realm import alone does not update an existing realm. Run `node infra/keycloak/test-lifecycle.mjs` for the synthetic actual-provider lifecycle checks.

## Verification boundary

Run `node tests/auth-passkey.mjs` for the real localhost Keycloak + virtual-WebAuthn integration suite after the stack and enrollment capture service are up. It uses only synthetic recipients/accounts, records sanitized results in `.local/auth-e2e-result.json`, and removes its synthetic identity. It exercises registration, code/PKCE login, CSRF denial, stale/fresh step-up, session rotation, logout and signed backchannel revocation. This does not qualify physical authenticators or production recovery.

Compose parsing, shell/Node syntax and secret permissions are structural checks. Build/startup, schema validation under runtime roles, cross-database denial, WebAuthn flows, browser behavior and restore require separate recorded execution. Local localhost HTTP is a development exception; a tablet accessing a LAN IP requires an approved HTTPS domain/origin and corresponding realm configuration, not changing the loopback bind to expose the dev administrator.

Primary references: [Keycloak containers](https://www.keycloak.org/server/containers), [Keycloak database](https://www.keycloak.org/server/db), [WebAuthn configuration](https://www.keycloak.org/docs/latest/server_admin/index.html#_webauthn), [execute-actions-email implementation](https://github.com/keycloak/keycloak/blob/26.8.1/services/src/main/java/org/keycloak/services/resources/admin/UserResource.java), [PostgreSQL image storage layout](https://hub.docker.com/_/postgres), [Compose secrets](https://docs.docker.com/compose/how-tos/use-secrets/).

