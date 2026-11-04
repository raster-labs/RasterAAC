# Identity lifecycle operations

The application uses invitation-only caregiver identities. A profile invitation and initial identity enrollment are separate: an operator creates a new Keycloak identity and issues its five-minute required-action invitation; after passkey enrollment and sign-in, the account can share its application sharing code. A profile owner invites that code, and the intended authenticated recipient accepts. Email never merges identities or grants an existing profile automatically.

`node infra/keycloak/configure-lifecycle.mjs plan` describes the local policy without changes. `apply` updates the existing local realm through supported Admin REST endpoints, signs out its existing identity sessions, then verifies the result. `verify` checks without modifying the realm. Successful verification writes private `.local/lifecycle-policy.json`. Enable `KEYCLOAK_LIFECYCLE_POLICY_VERIFIED=true` only after this succeeds and the passkey integration tests pass. The helper is restricted to the local Avaz realm; deployment configuration and administrator authority remain separate decisions.

The `avaz-lifecycle` service client uses only `realm-management/manage-users` in the isolated Avaz realm, with no realm-admin or client-management grant. This is still broad authority over that realm's users, including their credentials; it is a sensitive server/operator boundary, not a per-user credential. Its secret must remain in the server's private secret mount. Ordinary accounts receive no administrative token. Application routes derive the target identity from their authenticated server session.

Account and account-console clients and alternate credential-removal actions are disabled. Supported `webauthn-register-passwordless` application-initiated actions perform enrollment/addition; the BFF binds the callback to the existing account and forces fresh authentication. Application removal retains at least one passwordless credential. Removal is a durable job: BFF sessions are revoked before provider mutation, an account lock serializes jobs, and a retry handles a timeout after remote deletion without reopening sessions. Provider logout/disable jobs run after the application transaction commits to avoid backchannel deadlocks. Selective session retries do not hold the global login barrier after a successful global logout; global intent and completion serialize on the account row. The account cannot finish a new login while global identity revocation is pending; older in-flight logins are rejected.

Trusted realm administrators can bypass application credential policies using their own administrative authority. Protect and audit those credentials separately. The helper disables ordinary self-service bypasses; it does not restrict a trusted identity administrator.

## New-account invitation tool

The default is a dry run; no account or message is created:

```sh
node infra/keycloak/enroll.mjs --email caregiver@example.invalid --first-name Synthetic --last-name Caregiver
```

For a local synthetic invitation, start the isolated capture service and apply:

```sh
docker compose -p avaz-react -f compose.yaml --profile enrollment up -d mail-sink
node infra/keycloak/enroll.mjs --email caregiver@example.invalid --first-name Synthetic --last-name Caregiver --delivery local-capture --apply
```

The tool writes the real Keycloak action URL only into a mode-0600 record under `.local/enrollment/`; stdout contains the record path, not the URL, credential or recipient values. Local capture accepts only `@example.invalid` and does not forward messages. Open that private invitation in the intended test browser, verify email and register a discoverable, user-verified passkey. Then sign in through the application. Register a second independently recoverable authenticator through its account controls.

For a future authorized deployment, set a separately controlled `KEYCLOAK_OPERATOR_CLIENT_ID` and `KEYCLOAK_OPERATOR_SECRET_FILE`, supply the HTTPS `--issuer`, configure approved Keycloak SMTP, and use `--delivery email --apply --allow-external-send`. These flags are an operator action, not authorization to send from this development session. Real account enrollment, external mail delivery and production recovery have not been exercised. The tool refuses an address already present in the realm and never attaches registration actions to an existing identity as a recovery shortcut.

## Recovery and account retirement

Use a surviving passkey or supported security key to sign in, add a replacement, then remove a lost credential. A second synced copy controlled by the same provider is not an independent recovery authority. If every authenticator is lost, there is no automatic email/SMS reset. Escalate to the deployment's separately approved identity-proofing process; this implementation does not invent that authority or silently replace credentials.

Primary owners must transfer their profiles to an enabled existing member, with fresh confirmation by both parties, or deliberately delete them before disabling their account. Account disable immediately blocks application access and queues Keycloak disable/logout. It is not a claim of immediate physical data erasure or legal retention compliance. Failed provider jobs stay recorded for operator review; inspect counts/status only, protect recipient identifiers, and repair provider configuration before retrying. Do not clear `identity_pending` manually to bypass an unfinished revocation.

Use `node scripts/identity-jobs.mjs status` for bounded local metadata-only status. `node scripts/identity-jobs.mjs retry <job-UUID>` is a dry run; adding `--apply` schedules an unfinished failed job for the normal worker and appends an audit event. Completed, active, unknown or currently locked jobs are rejected. This local operator tool verifies the workspace/container/database boundary and never clears the login barrier. Its separate isolated PostgreSQL acceptance exercised dry-run immutability, exact retry fields, audit creation and locked/completed/active rejection.

Primary implementation references: [Keycloak 26.8.1 UserResource](https://github.com/keycloak/keycloak/blob/26.8.1/services/src/main/java/org/keycloak/services/resources/admin/UserResource.java), [credential deletion helper](https://github.com/keycloak/keycloak/blob/26.8.1/services/src/main/java/org/keycloak/authentication/requiredactions/util/CredentialDeleteHelper.java), and [passwordless credential provider](https://github.com/keycloak/keycloak/blob/26.8.1/services/src/main/java/org/keycloak/credential/WebAuthnPasswordlessCredentialProvider.java). Physical authenticator accessibility, fixed production RP domains, approved recovery authority and off-host operation remain qualification gates.

## Local executable evidence

Run `node infra/keycloak/test-lifecycle.mjs` after the isolated stack and `mail-sink` are healthy and lifecycle policy verification succeeds. It uses only new `@example.invalid` invitations and virtual Chromium authenticators, performs real Keycloak ceremonies, and removes its identity, application account/jobs and captured invitation. It retains audit metadata and a private aggregate receipt at `.local/auth-lifecycle-e2e-result.json`; it creates no screenshots or traces.

The 2026-11-04 run verified invitation enrollment, fresh same-account second-passkey registration, selective application/provider session revocation, durable credential removal, last-passkey refusal, revoke-all and account disable against Keycloak 26.8.1. Disabled `delete_credential` AIA was ignored without deleting a credential; disabled account clients rejected authorization and direct Account REST credential deletion with the ordinary user's actual token was denied. The application does not depend on an error response from an ignored AIA. This is local virtual-authenticator qualification, not physical-device or production recovery acceptance.

The API PostgreSQL suite additionally exercises recipient-bound invitation replay/expiry and two-party ownership transfer, session revocation while a destructive request waits for a profile lock, account/FK/session lock ordering, concurrent credential removal, and a provider deletion that succeeds remotely but returns an error. The independent reviewer reran all ten API tests against the isolated `avaz_test` database with no skips.

## Fresh realm-template import check

`node infra/keycloak/test-fresh-realm.mjs` creates one uniquely named disposable realm through supported Admin REST using the complete source `RealmRepresentation`. It binds every template environment placeholder, uses fresh ephemeral secrets, and routes SMTP/backchannel bindings to non-delivery loopback endpoints. It verifies required actions, resident user-verified passkeys, the password-free browser flow, disabled self-service clients, confidential PKCE settings and actual lifecycle service-token permissions. That token can manage users only in its disposable realm and cannot manage clients or users in the live Avaz realm. The tool deletes only its generated realm and verifies a 404 afterward; no messages, host ports, live Avaz configuration, schema or volumes are changed.

The 2026-11-04 check exposed and corrected the missing explicit `VERIFY_EMAIL` required action in the fresh template. The final check passed against Keycloak 26.8.1; `.local/fresh-realm-validation.json` records its template hash and cleanup. This verifies fresh server-side realm import and service-account initialization. It does not execute Docker `start.sh`, Keycloak startup `--import-realm`, environment expansion inside that process, or migrations against a brand-new PostgreSQL database. Those startup paths remain distinct from this bounded Admin REST check.

## Private LAN operator and invitation delivery

The LAN deployment uses the separate `avaz-lan` Docker project and `.local/lan.env`, with an explicit RFC1918 bind address and distinct DNS names for the application and identity service. Run the following only on the selected Ubuntu server after reviewing `docs/DEPLOYMENT.md` and the LAN setup instructions. No LAN deployment or real-user enrollment was performed during implementation.

A DNS hostname over HTTPS is required for the passkey relying party. A raw private IP or a hostname ending in `.localhost` does not replace it. Arrange LAN DNS (or deliberate per-device host mappings), verify the server certificate/root fingerprint, and install the approved internal CA trust on every participating browser/device before enrolling passkeys. Caddy's private CA key stays on the server. Changing the identity hostname/RP later is a credential migration, not a cosmetic URL edit.

The initial identity migration may use `LAN_BOOTSTRAP_ADMIN=true` to create the temporary `local-admin` bootstrap account. Its password is in the isolated private LAN secrets directory. Administration has no published host port and no public proxy route. The operator helper verifies the local Unix Docker endpoint, project labels, workspace, selected public hostname, unpublished identity/capture ports and internal identity network before using a one-shot pinned Node container. That process is nonroot, read-only, capability-free and bounded; credentials travel through captured stdin/stdout, with Docker logging disabled. It does not require exposing an admin console or installing a host SMTP service.

Start with dry runs, then provision the dedicated host operator explicitly:

```sh
node infra/keycloak/bootstrap-operator.mjs plan --lan --env-file .local/lan.env
node infra/keycloak/bootstrap-operator.mjs apply --lan --env-file .local/lan.env
node infra/keycloak/configure-lifecycle.mjs apply --lan --env-file .local/lan.env
node infra/keycloak/configure-lifecycle.mjs verify --lan --env-file .local/lan.env
node scripts/lan-stack.mjs activate-identity --env-file .local/lan.env
```

The `avaz-operator` client receives exactly `manage-clients`, `manage-realm` and `manage-users` within the Avaz realm; this is trusted operator authority and can change that realm's security policy. It has no master-realm grant. Its separate `identity_operator_client_secret` is mode0600 on the host and is excluded from staged application secrets and build context. Routine LAN operator commands prefer it after provisioning. The API continues to use its narrower `avaz-lifecycle` identity credential. A failed partial bootstrap retains its private secret; retry the explicit bootstrap command after inspecting the recorded state rather than deleting or replacing keys blindly.

Once the dedicated operator and policy are verified, retire the temporary administrator through a separate explicit action:

```sh
node infra/keycloak/bootstrap-operator.mjs apply --lan --env-file .local/lan.env --retire-bootstrap
```

The helper first verifies the replacement operator's actual realm access and denied master access, then requires exactly one `local-admin` marked `is_temporary_admin=true`. It disables that account and requests logout; it never deletes users or alters another administrator. The result is recorded privately in `.local/lan-operator-policy.json`, with a separate per-attempt receipt. A successful disable is recorded before requesting logout so partial completion is preserved. Set `LAN_BOOTSTRAP_ADMIN=false` for subsequent starts. Retrying bootstrap provisioning after successful retirement requires a separately controlled recovery operation; the ordinary application does not recreate master access or reset lost operator credentials.

For a caregiver invitation, choose an internal identifier in the configured `LOGIN_HOST` domain. This is a locally captured address, not a claim that a mailbox or external mail service exists:

```sh
node infra/keycloak/enroll.mjs --lan --env-file .local/lan.env --email caregiver1@login.aac.home.arpa --first-name Planned --last-name Caregiver
node infra/keycloak/enroll.mjs --lan --env-file .local/lan.env --email caregiver1@login.aac.home.arpa --first-name Planned --last-name Caregiver --apply
```

The default LAN delivery is `private-capture`. Before creating an identity, the tool verifies the capture container and Keycloak's isolated `mail-sink:1025` configuration; it refuses external SMTP, other recipient domains and `--allow-external-send`. Keycloak generates the supported five-minute action token. The tool extracts only a URL matching the exact configured issuer and writes it into a mode0600 file in `.local/lan-enrollment`; it never prints the URL. The authorized operator must deliver it privately to the intended person, who opens it on a device that trusts the configured HTTPS identity host. Possession of that invitation establishes the bootstrap enrollment; the email-verification state reflects that action token, not independent proof of an external mailbox. No account reset or existing-account recovery is performed by this tool.

Seven pure LAN guard/capture checks and five bootstrap-retirement/privilege negatives pass. Real Keycloak service-account provisioning was exercised in a disposable realm. Actual Ubuntu installation, LAN container startup, internal CA trust, device passkeys and retirement of a real LAN bootstrap account remain deployment acceptance tasks.

The final independent LAN/operator source review reran all twelve guard and retirement tests successfully and found no remaining blocker within that scope. It performed no LAN launch, real enrollment or bootstrap retirement.
