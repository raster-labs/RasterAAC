# Deployment and operations plan

> **Deployment design baseline — 3 November 2026.** The isolated local stack is implemented. Executable definitions and local verification are in [infra](../infra/README.md), recovery instructions in [operations](OPERATIONS.md), and GitHub Actions release/external-PostgreSQL deployment in [release management](RELEASE-MANAGEMENT.md). Production provisioning/deployment has not occurred.

## Version baseline and sequence

The sequence is **M01 resource/contracts → S01 security design → B01 backend foundation → B02 identity/access → M02 React foundation → M03–M16**. B01 establishes the backend before frontend implementation; M13 integrates connected product features. Local AAC remains independent of server availability.

| Component | Planned family | Qualification rule |
|---|---|---|
| Node.js | 26 Active LTS | Select the current patched 26.x release at B01; align developer, CI and production runtimes. Official support runs through 30 April 2029. |
| API | TypeScript and Fastify 5 | Pin compatible compiler, plugins, database driver and session/OIDC libraries at B01; prove Node 26 compatibility. |
| PostgreSQL | 18 | Apply current 18.x fixes; upstream support ends 14 November 2030. PostgreSQL calls this a supported major, not an LTS edition. |
| Identity | Supported stable Keycloak | Separate service with its supported Java runtime supplied by its image; verify release and upgrade path at B01/B02. |
| Containers | Supported Docker Engine and Compose plugin | Pin tested host/tool/image versions at B01; confirm architecture, rootless constraints and volume ownership. |

These are families, not frozen patch pins. Node 26 entered LTS on 28 October 2026; workstation Node 24.18.1 is historical setup evidence. Fastify's support policy follows supported Node LTS lines, but its displayed table still lists older Node lines: qualify the actual dependency graph. PostgreSQL recommends current minor releases; Keycloak currently tests and supports PostgreSQL 18. [Node schedule](https://github.com/nodejs/Release/blob/main/schedule.json), [Fastify policy](https://fastify.dev/docs/latest/Reference/LTS/), [PostgreSQL policy](https://www.postgresql.org/support/versioning/), [Keycloak database matrix](https://www.keycloak.org/server/db).

## Services and network boundaries

```mermaid
flowchart LR
  Browser[React browser / local AAC] --> Edge[Edge TLS / static frontend]
  Edge --> API[Node BFF / domain API]
  Edge --> Identity[Keycloak login endpoints]
  API --> Identity
  API --> AppDB[(Application database)]
  Identity --> IdentityDB[(Identity database)]
  API --> Media[Private durable blob storage]
  Worker[Optional isolated worker] --> AppDB
  Worker --> Media
  AppDB --> Backup[Encrypted off-host backups]
  IdentityDB --> Backup
  Media --> Backup
```

Only the edge publishes application traffic, normally HTTPS 443 with an explicit certificate-renewal/redirect policy for any HTTP listener. It routes the same-origin API and selected identity hostname. Database, worker, health/metrics and management ports remain private. Restrict Keycloak administration independently; a different hostname alone is insufficient. Fix hostnames, trusted proxies and forwarded-header handling. Re-encrypt proxy-to-service traffic or document and qualify an isolated same-host exception; require authenticated TLS across external hosts/services. [Keycloak production guidance](https://www.keycloak.org/server/configuration-production).

Use explicit service networks, attaching only required services. PostgreSQL has no public host-port mapping. Internal Compose networks remove default external connectivity, but a container attached to another network can still access the internet; enforce necessary outbound restrictions separately. Isolate processing workers from identity administration and unrelated secrets. One PostgreSQL cluster may initially host separate application and identity databases, but shares capacity and failure risk. This single-host baseline makes no high-availability claim. [Compose networking](https://docs.docker.com/compose/how-tos/networking/).

## Database ownership and migrations

Separate application and Keycloak databases, owners, credentials and schemas. Domain code must not access identity tables; link accounts through validated issuer/subject identity and application memberships.

- A non-login application owner owns objects. A dedicated migration role can assume ownership during controlled jobs. The ordinary API role receives only required schema usage, table/sequence operations and function execution.
- Runtime roles have no superuser, database/role creation or row-security bypass privilege. Restrict connection rights, schema creation, default privileges and search paths deliberately. Backup credentials are separate. [PostgreSQL role attributes](https://www.postgresql.org/docs/18/role-attributes.html).
- Keycloak owns only identity data. B02 must qualify its supported manual/validate migration workflow before restricting runtime DDL; the application migration runner must not manage Keycloak tables. [Keycloak migration configuration](https://www.keycloak.org/server/db#_setting_jpa_provider_configuration_option_for_migrationstrategy).
- Version and serialize migrations, bound locks/timeouts and use expand/contract changes when versions coexist. Test upgrades and recovery on synthetic data before promotion. Destructive migrations require a recoverable backup and concrete recovery procedure; application rollback may not reverse schema changes.

Application authorization checks every object and operation. PostgreSQL row-level security is an additional S01 decision; if adopted, test owner/bypass behavior, transaction-scoped tenant context and connection-pool reuse. Preserve imported provenance, logical IDs, preset placements and unknown properties through cloud round trips.

## Containers, builds and secrets

Prefer rootless Docker where the host supports required networking, storage and resource controls. Run services as intended non-root users. Require minimal capabilities, `no-new-privileges`, supported seccomp/host confinement, resource/PID limits and restricted mounts; qualify necessary exceptions. Never expose the Docker socket, use privileged containers or share host namespaces. Give the API a read-only root filesystem with bounded temporary storage; PostgreSQL and Keycloak retain explicitly required writable paths. [Rootless Docker](https://docs.docker.com/engine/security/rootless/), [Docker security](https://docs.docker.com/engine/security/), [Compose controls](https://docs.docker.com/reference/compose-file/services/).

Use minimal multi-stage builds, locked dependencies and explicit image versions/digests. Pair pinning with vulnerability review, rebuilds and tested security updates. Record image provenance, dependency inventory and promotion evidence; exclude private evidence, local backups and development tools. [Docker build guidance](https://docs.docker.com/build/building/best-practices/).

Deliver secrets through a selected secret manager or protected mounted files, granting only required services access. Never commit, bake into layers, expose in frontend configuration or log them. Compose secrets provide per-service file mounts; they do not themselves encrypt host files or provide a secret-management service. Qualify image-specific file-secret support and rotation. Backup encryption keys must remain recoverable independently of the failed host. [Compose secrets](https://docs.docker.com/compose/how-tos/use-secrets/).

## Durable data and recovery

Store PostgreSQL data and private media outside container writable layers. A storage adapter covers durable local volumes and later private object storage. PostgreSQL holds media ownership, hashes, MIME/size, processing and lifecycle metadata; blobs use opaque identifiers. Verify staged uploads, bound resource consumption and authorize downloads or short-lived signed access. Never serve arbitrary uploads as trusted application content.

Plan encrypted off-host database/media backups with explicit retention and key ownership. Production recovery should combine verified base backups and continuous WAL archiving for point-in-time recovery when the agreed objective requires it; periodic logical dumps alone do not provide that capability. Monitor WAL coverage, archive failures and capacity. [PostgreSQL PITR](https://www.postgresql.org/docs/18/continuous-archiving.html).

Recovery covers application data, identity data, media versions/manifests, configuration and required keys. Database restoration does not restore missing blobs: coordinate retention, delayed deletion and backup manifests. Restore into isolation, verify integrity/permissions, reconcile identity references, invalidate restored sessions where required, and measure recovery time/data loss. Agree RPO/RTO before claiming availability. Neither persistent volumes nor successful backup jobs prove recoverability.

## Operational gates and ownership

B01 demonstrates least-privilege failures, private ports, secret exclusion, migration serialization, graceful shutdown and synthetic backup/restore. Separate liveness from readiness; route only to initialized services, using bounded dependency retries. Keycloak readiness remains down during initialization even when its process is live. [Keycloak readiness](https://www.keycloak.org/server/configuration-production).

B02 qualifies identity, session expiry/revocation, authorization and administration. M13 adds sync/media/backup failure tests; M15/M16 qualify recovery, patching, monitoring and rollback. Logs use request IDs, outcomes and redacted operational fields; omit sentence text, tokens, recordings and private import content. Bound retention/access and redact URLs/errors too.

Open owners/decisions: hosting and region, domain/RP ID, edge/certificates, storage, KMS/secrets, backup operation, capacity, availability target, RPO/RTO and incident response. Sessions initially use PostgreSQL; add Redis only when a documented requirement justifies another stateful service.
