---
name: avaz-container-operations
description: "Plan, implement or audit Avaz Docker deployment, PostgreSQL and Keycloak operations, secret delivery, image provenance and tested recovery."
---

# Avaz container operations

Read AGENTS.md, planning/project-state.json, docs/DEPLOYMENT.md and planning/version-policy.json. The current request permits planning/setup only, not Dockerfiles/Compose execution, image builds/pulls, database creation, realm provisioning or deployment. Later explicit implementation scope controls local work; external operations still need authorization for that environment.

Keep TLS edge, Node API/BFF, Keycloak, PostgreSQL and optional worker as separate trust boundaries. Publish only intended entry points. Restrict administrative and management interfaces and database reachability independently of application authentication.

Pin maintained versions and immutable production digests after testing architecture/plugin/database compatibility. Keep application build contexts free of source backups, .env files and keys; build secrets must not persist in layers. Use non-root runtime, dropped capabilities, no-new-privileges and read-only filesystems with measured write paths. Rootless Docker is preferred where operationally supported; document evidence for exceptions.

Use separate app/identity DB credentials and separate owner/migration/runtime/backup privileges. Keycloak upgrades have their own supported schema workflow; do not prescribe manual DDL that bypasses it. Protect database/media volumes and encryption keys; filesystem containers are not backups.

Test migrations, restore/PITR, media consistency, health/readiness, graceful shutdown, restart and update rollback using disposable data before release. No Docker socket mounts, privileged containers, public database or permanent bootstrap administrator shortcuts. Do not call a single-host Compose setup highly available or assume encryption-at-rest covers administrators with key access.

Return version/digest evidence, exposure map, secret-delivery path, recovery results and unresolved operational owners. No runtime is secure merely because this checklist exists.
