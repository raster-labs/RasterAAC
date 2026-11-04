# Private LAN deployment

Prepared 4 November 2026 for an Ubuntu **24.04 LTS** server; Ubuntu **22.04 LTS** is also an intended host. Docker currently documents support for both. Use its official Ubuntu apt repository and Compose plugin, then record the installed versions and architecture. Host installation and LAN startup have not been performed. The server's address, DNS administration, client trust and hardware acceptance remain deployment inputs. [Docker Ubuntu installation](https://docs.docker.com/engine/install/ubuntu/)

This setup serves the application on a private server using `aac.home.arpa` and the separate login hostname `login.aac.home.arpa`. Both names must resolve locally to the server's reserved LAN IPv4 address. No public domain, public DNS record or public certificate service is required. Passkey authentication uses the stable login hostname; an IP address is not the relying-party identifier. Keep the names stable before enrolling real credentials.

The application remains a web application: it needs a browser-trusted HTTPS origin for passkeys, microphone/camera and installed offline behavior. Clicking through certificate warnings or disabling browser TLS checks is not qualification. An optional **HTTP-only IP shortcut** redirects to the application hostname; it does not remove the DNS/trust requirement and deliberately drops paths/query parameters.

## Separate deployment and exposure

Use [compose.lan.yaml](../compose.lan.yaml) through [lan-stack.mjs](../scripts/lan-stack.mjs). It uses project `avaz-lan`, separate `.local/lan-secrets`, and its own `avaz-lan_*` persistent volumes. It does not reuse the existing `avaz-react` development containers, ports `8089`/`8180`, database, media, CA or identity credentials. A LAN installation starts with separate accounts and data; moving profiles requires deliberate backup/import.

Only the edge publishes `LAN_BIND_IP:80` and `LAN_BIND_IP:443`. PostgreSQL, Keycloak HTTP/administration/management, Node API, health endpoint and SMTP capture have no host port. The edge permits only realm protocol/resources on the login hostname, returning 404 for `/admin`. Internal database and identity networks stay private. API, identity, database and edge run as non-root users with read-only filesystems and reduced capabilities; the narrowly scoped secret initializer owns/chmods volumes before runtime starts.

Private host binding is one control, not proof of router isolation. Do not forward these ports from the public internet. Docker documents that published ports can bypass ordinary UFW rules; verify the actual Docker firewall path and LAN ACLs on the chosen host rather than relying only on an `ufw status` display. No firewall or router rules are changed by this helper. [Docker firewall prerequisites](https://docs.docker.com/engine/install/ubuntu/#firewall-limitations)

## Prepare configuration without starting services

Install a supported Node.js 26 runtime for the helpers, Docker Engine/Compose, and the reviewed repository on the server. The helper accepts only a local Unix Docker endpoint; it refuses remote TCP/SSH contexts. `LAN_BIND_IP` must be a canonical RFC1918 address. Actual startup also requires that address to be assigned to a non-loopback server interface. Reserve the address with DHCP or the server's network configuration; the helper does not configure either.

The following address is an **example**, not the discovered server address:

```sh
LAN_BIND_IP=192.168.50.20 node scripts/lan-stack.mjs init
node scripts/lan-stack.mjs config --env-file .local/lan.env
```

`init` creates private per-service secrets, retains existing values, checks database URL consistency and writes a new `.local/lan.env` if none exists. It does not start Docker services. Review the generated file; it contains configuration paths, never secret values. Required/default values:

| Variable | Contract |
|---|---|
| `LAN_BIND_IP` | Explicit server RFC1918 IPv4, never `0.0.0.0`, loopback, public or IPv6 |
| `APP_HOST` / `LOGIN_HOST` | Distinct lowercase DNS names; defaults `aac.home.arpa` / `login.aac.home.arpa` |
| `LAN_TLS_MODE` | `internal` by default, or `provided` with a matching certificate/key |
| `LAN_IP_REDIRECT` | `false` by default; `true` enables `http://LAN_BIND_IP/` → application hostname |
| `LAN_BOOTSTRAP_ADMIN` | `false` by default; enable only for the explicit first identity bootstrap |
| `LAN_SECRETS_DIR` / `LAN_CERTS_DIR` | Separate private directories; default `.local/lan-secrets` / `.local/lan-certs` |
| `LAN_API_IMAGE`, `LAN_KEYCLOAK_IMAGE`, `LAN_EDGE_IMAGE` | Named `avaz-lan-*:local` builds by default, or explicitly provisioned immutable digests |

The script generates `LAN_TLS_ARGUMENTS` from the selected mode; arbitrary injected Caddy configuration is rejected. DNS suffixes contain 2–63 letters, matching the secret initializer's hostname rules. Development secret reuse is rejected through both direct paths and existing directory aliases, before initialization and before secret reads. Use the helper so Docker receives the computed TLS arguments and validated paths. Neither the helper nor the secret initializer treats the LAN setup as publicly deployed production.

Local application builds reuse the repository's pinned base images and lockfile. Their generated `:local` image tags are **not promoted immutable release artifacts**. Record image IDs, source revision, scans and acceptance before deployment. To use reviewed digest images, provision them separately and set all three variables; `build` refuses to rebuild digest references.

```sh
node scripts/lan-stack.mjs build --env-file .local/lan.env
node scripts/lan-stack.mjs validate --env-file .local/lan.env
```

`config` validates Compose exposure/isolation without starting services. `validate` additionally runs `caddy validate` in an ephemeral container with `--network none`, no published ports, non-root identity and temporary CA/config storage. It does not install trust or create persistent LAN volumes. Validation requires the reviewed edge image to exist locally; it never pulls one automatically. Caddy validation checks provisioning as well as syntax, without running the configured listeners. [Caddy validation](https://caddyserver.com/docs/command-line#caddy-validate)

## TLS and client trust

**Internal CA:** [Caddyfile.lan](../infra/edge/Caddyfile.lan) uses `tls internal`, `local_certs` and `skip_install_trust`. No public ACME is contacted. The CA remains in the persistent edge data volume. Caddy does not automatically make a remote tablet trust it: install the public root certificate through the client's supported trust mechanism and verify its fingerprint independently. [Caddy local HTTPS](https://caddyserver.com/docs/automatic-https#local-https), [trust installation control](https://caddyserver.com/docs/caddyfile/options#skip-install-trust)

After an authorized startup, this command exports **only** the public root certificate:

```sh
node scripts/lan-stack.mjs export-root --env-file .local/lan.env
```

It writes `.local/lan-trust/root.crt`, prints its SHA-256 fingerprint, refuses to overwrite an existing export and never reads/exports `root.key`. Do not copy the CA's private key to clients or expose the whole Caddy volume. Preserve the CA securely with server recovery material; losing it means distributing a newly trusted root. Public root distribution is not an invitation token or login credential.

On Ubuntu clients, an administrator can install the verified public root in the system trust store; browsers may additionally use their own store. On Android, use the device's certificate installation controls and verify the actual browser trusts both hosts. A successful desktop trust installation does not qualify the Samsung tablet, WebAuthn authenticator or assistive hardware. No command here bypasses TLS verification.

**Provided certificate:** set `LAN_TLS_MODE=provided`; place `server.crt` (leaf plus chain) and `server.key` in `LAN_CERTS_DIR`. Both application/login names must appear in SANs, the certificate must be current, and the private key must match. Supply a server leaf key, not your organization's CA key. The edge's UID/GID 1000 must be able to read it; use a suitably owned directory and 0400/0440 key permissions, without other-user access. Validate on the actual Ubuntu host. Certificate renewal/replacement is the operator's responsibility, followed by validation and controlled edge restart. [Caddy supplied certificate configuration](https://caddyserver.com/docs/caddyfile/directives/tls)

## Explicit startup and private account bootstrap

The setup is prepared for review. Do not run `up` until the actual server IP, DNS, trust approach and initial operator are chosen. Once those are available and deployment is authorized:

```sh
node scripts/lan-stack.mjs up --env-file .local/lan.env
node scripts/lan-stack.mjs status --env-file .local/lan.env
```

`up` uses already built/provisioned images, preserves volumes, and initially leaves privileged account lifecycle operations disabled. For the first bootstrap, set `LAN_BOOTSTRAP_ADMIN=true` in the reviewed env file before startup; the temporary `local-admin` credential remains in protected server files/secret volumes and administration is not exposed through the edge. LAN operator tooling runs a bounded one-shot container on the private identity network rather than opening an administrative port. Provision the host-only, realm-scoped operator before applying the lifecycle policy:

```sh
node infra/keycloak/bootstrap-operator.mjs plan --lan --env-file .local/lan.env
node infra/keycloak/bootstrap-operator.mjs apply --lan --env-file .local/lan.env
node infra/keycloak/configure-lifecycle.mjs apply --lan --env-file .local/lan.env
node infra/keycloak/configure-lifecycle.mjs verify --lan --env-file .local/lan.env
node scripts/lan-stack.mjs activate-identity --env-file .local/lan.env
```

`activate-identity` enables the API flag only after a successful live policy verification. A caller-supplied environment flag cannot skip that check. Ordinary `up` resets the flag, so reverify after startup or identity-policy changes. First-run bootstrap, enrollment and passkey return must still be qualified against this HTTPS issuer; localhost enrollment evidence is not automatically transferable.

No external SMTP service is required for the prepared private enrollment path. The enrollment-profile mail sink accepts only explicitly configured internal recipient aliases under the login hostname and captures messages in a private volume without relaying them. For example, an operator can assign `caregiver1@login.aac.home.arpa` and deliver the captured expiring enrollment URL privately to the intended person. This alias is not a verified real-world email address, and email-only recovery remains disabled. Never publish the capture volume or paste enrollment tokens into logs/docs. The LAN enrollment tool uses `--lan --env-file .local/lan.env --delivery private-capture`; follow its recipient and output-file contract.

The `avaz-operator` client has only the reviewed `avaz` realm management roles; its `identity_operator_client_secret` remains in the private host secrets directory and is never staged into the API. The helper persists the private credential before remote provisioning so an interrupted setup can recover; it verifies the granted scope before reporting successful setup or retiring bootstrap authority. Later LAN operator commands prefer this credential. After operator provisioning and live policy verification, explicitly retire the temporary `local-admin` identity:

```sh
node infra/keycloak/bootstrap-operator.mjs apply --lan --env-file .local/lan.env --retire-bootstrap
```

Then set `LAN_BOOTSTRAP_ADMIN=false` in the env file for subsequent starts. Retirement disables the exact bootstrap identity and requests its session logout; deleting a local secret alone would not disable an identity already stored by Keycloak. Keep the host-only operator credential protected for future policy and enrollment administration.

## Acceptance and recovery

Before calling the LAN installation usable, check from another intended LAN device: both names resolve to the selected address; both HTTPS chains are trusted without exceptions; `/admin` is unavailable at the edge; no database, API, management or SMTP port is reachable; resident user-verified passkey enrollment/sign-in/cancellation/step-up works; local AAC survives logout/outage; microphone/speech/hold/scanning and backup restore behave correctly. Measure the actual device and browser, not just an emulator.

Keep application/identity databases, media, configuration, secrets and CA state in the server recovery plan. `down` stops the stack without deleting volumes:

```sh
node scripts/lan-stack.mjs down --env-file .local/lan.env
```

Never add `--volumes` as routine cleanup. This single-host stack has no high-availability claim. Confirm storage capacity, encrypted off-host backups, key custody and restore procedure before relying on it for ongoing communication.

Validation recorded for this change: Compose isolation/exposure checks; internal-CA and supplied-certificate Caddy provisioning checks in isolated containers; 35 configuration assertions, five remote-endpoint/context rejection assertions and 14 additional hostname/directory-alias assertions; no LAN listener, host DNS/firewall change, permanent trust installation or actual enrollment. A temporary supplied-certificate fixture initially used a host temp path unavailable to the local Docker VM; rerunning under the shared ignored workspace succeeded, and fixture keys were removed. Ubuntu hosting, real DNS, client trust and hardware authentication remain unqualified.
