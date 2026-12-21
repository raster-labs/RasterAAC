# Raster Voice — AAC · Speech & Communication

A working React AAC (Augmentative and Alternative Communication) application by **Raster**, with a Node.js/Fastify backend, PostgreSQL 18, Keycloak passkeys and an isolated Docker stack. The original Android workspaces remain unchanged evidence. This is an independent reconstruction; original vocabulary media and premium services are not bundled.

The network application is **https://172.17.2.146:9443/**. Complete the one-time certificate setup at **http://172.17.2.146:9089/** on each device. This IP-only instance stores vocabulary in the browser; accounts/passkeys are deferred. See [IP access and operations](docs/IP-ACCESS.md).

The separate development application is **http://localhost:8089**. Use `localhost` consistently for passkeys. The development identity service binds only to localhost:8180; the database has no published port.

```sh
npm install --ignore-scripts
npm run dev:secrets
npm run stack:up
```

The stack preserves local database/media volumes when stopped with `npm run stack:down`. Never delete generated secrets while retaining initialized databases. See [container operations](infra/README.md) for enrollment, startup and production configuration.

For frontend-only development, use `npm run dev -- --port 5188`. Online identity uses the Docker application's exact origin; local vocabulary works without a server account. Node 26 is required.

## Application

- Picture boards with twelve capacities, stable slots, frozen rows, linked folders, configured Home, Back, pagination and search.
- Sentence building, shared picture/keyboard composition, available browser voices, custom speech text and local recordings.
- Vocabulary editing, linked-view layout overrides, bulk operations, undo, settings, touch accommodations and switch scanning.
- Original English starter pack, decoded SQLite/settings import, private local profiles and verified backups with media.
- Photo cropping, animated image import, audio recording, jump actions, optional YouTube playback, phrase/history library and communication books.
- Explicit cloud snapshots, conflict protection, recipient-bound sharing invitations, ownership transfer and role-restricted activity records.
- Invitation-only passkey accounts, credential/session management, account disabling and opaque BFF sessions with server authorization.
- Offline static shell, retained revision preview/restoration into a separate profile, downloaded backups and Docker deployment definitions.

The web prediction engine uses local vocabulary and phrases. It does not reproduce the unavailable proprietary prediction corpus. Browser speech/emoji are explicit replacements; they do not establish original asset or voice parity.

## Verification and status

```sh
npm run setup:check
npm run typecheck
npm run build
npm test
npm run test:e2e
node tests/auth-passkey.mjs
node infra/keycloak/test-lifecycle.mjs
```

`npm test` runs local unit/data/API tests. Actual PostgreSQL integration additionally requires the isolated test database described in [API documentation](apps/api/README.md); it is not established by skipped local database tests. The passkey suite uses a synthetic local-only account and a virtual authenticator. It sends no external email.

Read [implementation status](docs/IMPLEMENTATION.md) · [user guide](docs/USER-GUIDE.md), [qualification](docs/QUALIFICATION.md), [milestones](docs/MILESTONES.md), [feature catalog](docs/FEATURE-COVERAGE.md), and [acceptance gates](docs/ACCEPTANCE.md). Implementation and qualification are recorded separately. Full original parity, physical tablet/audio qualification, production account recovery and production deployment remain open.

## Architecture and working setup

React/IndexedDB owns local communication. Node validates online access using current PostgreSQL profile memberships. Keycloak owns passkey credentials; OAuth tokens stay in the server BFF. Browser code and downloaded data are inspectable. Secrets and privileged operations are protected on the server; disconnected local copies cannot be remotely revoked.

[Architecture](docs/ARCHITECTURE.md) · [security design](docs/SECURITY.md) · [identity](docs/IDENTITY.md) · [deployment](docs/DEPLOYMENT.md) · [agents and skills](docs/WORKING-SETUP.md) · [evidence](reference/README.md).

Eight project agent roles and seven project skills are configured. The current user instruction authorizes the full local milestone implementation sequence. No production deployment or real-user enrollment has occurred.

For the planned private Ubuntu server, use the separate [LAN deployment guide](docs/LAN-DEPLOYMENT.md). It prepares private HTTPS hostnames, isolated Docker data and operator-controlled invitation delivery without public hosting or external email. The server IP, local DNS and device certificate trust remain to be configured. [Required resources](docs/REQUIRED-RESOURCES.md) lists the remaining content, operator and device inputs.
