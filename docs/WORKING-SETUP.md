# Working setup and agent usage

The React, Node, PostgreSQL and Keycloak implementation now runs in an isolated Docker stack. Full local milestone implementation was explicitly authorized. See [implementation](IMPLEMENTATION.md), [qualification](QUALIFICATION.md), and [container guide](../infra/README.md).

## Open and verify

Open `/Users/pushparaj/projects/avaz-react` in Codex. Read AGENTS.md and planning/project-state.json, then run:

```sh
cd /Users/pushparaj/projects/avaz-react
npm run setup:check
```

This metadata command needs no installed packages. Application builds require npm install. It checks documentation/configuration, source hashes, milestone ordering and registry integrity. It does not validate a running API, WebAuthn ceremony, database, container or security control.

Node 26.13.0/npm 11.20.0 and Docker are available locally. Application dependencies and pinned images are installed. Maintain package-lock.json and infra/image-lock.json and recheck updates before release.

## Dependency order

M01 scope/evidence → S01 security/access design → B01 Node/PostgreSQL/Docker foundation → B02 passkey identity/authorization → M02 React foundation → remaining M03–M16 features and release. Existing feature milestone IDs are preserved. M13 now integrates connected product workflows on B01/B02 rather than establishing the backend for the first time.

## Agent roles

| Agent | Ownership |
|---|---|
| Primary agent | Architecture, scope, coordination, integration and acceptance |
| avaz_data_engineer | Vocabulary identity, import, local/server data boundaries and recovery |
| avaz_ui_engineer | React shell, grid, editor/settings and accessible interaction |
| avaz_runtime_engineer | Speech, prediction, morphology, media and asynchronous/offline behavior |
| avaz_parity_reviewer | Independent source/feature parity review |
| avaz_backend_engineer | Node API/BFF, scoped PostgreSQL service contracts and jobs |
| avaz_identity_engineer | Keycloak passkeys, sessions, recovery and application access contract |
| avaz_platform_engineer | Docker isolation, supported versions, database operations, secrets and restore |
| avaz_security_reviewer | Independent threat/control review and negative security evidence |

The eight TOML definitions live in .codex/agents/. Up to three child agents may run concurrently; role count is not concurrency. Model/provider/permissions inherit from the session. Bounded implementation and independent review agents were used in the authorized session; no external developer service was started. Read-only review is an instruction, not a separate sandbox guarantee.

Project-scoped agent files follow [official custom-agent guidance](https://learn.chatgpt.com/docs/agent-configuration/subagents). New definitions need a session opened in this repository; configuration/metadata checks do not prove discovery in an already-open chat. Normal project-trust rules still apply; global trust/settings were not changed.

## Project skills

| Skill | Purpose |
|---|---|
| $avaz-milestone-delivery | Scope, dependency order and evidence-based delivery |
| $avaz-data-integrity | Vocabulary identity, settings scope and recoverable writes |
| $avaz-parity-audit | Independent functional reconstruction review |
| $avaz-secure-backend | Node/PostgreSQL service authorization and data handling |
| $avaz-passkey-identity | WebAuthn/OIDC sessions, enrollment and recovery |
| $avaz-container-operations | Container boundaries, secrets, migrations and restoration |
| $avaz-security-review | Independent web/identity/API/deployment security assessment |

Seven repository skills live in .agents/skills/, each with SKILL.md and agents/openai.yaml. This is a documented [repository skill location](https://learn.chatgpt.com/docs/build-skills). The registry is planning/agent-skill-registry.json. Global skills were not modified. If discovery has not refreshed, read the relevant SKILL.md directly before using it.

## Next-task examples

Planning continuation:

> Review S01’s threat model and the remaining domain, RP ID, recovery and hosting decisions. Do not implement or start services.

Continuing authorized implementation:

> Use $avaz-milestone-delivery. Start the M01/S01 work and then the B01 backend foundation within the agreed scope. Consult the current implementation register and continue remaining gates.

> Start B02 using $avaz-passkey-identity after B01 acceptance, and independently review the identity boundary with $avaz-security-review.

These are example prompts, not actions underway. A later request can authorize multiple milestones; do not add repetitive confirmations after each one. Resolve required missing environment/product decisions without assuming authorization to deploy or enroll users.

## Continuity and review

Keep planning, implementation and acceptance separate. Backend, identity and platform agents coordinate one writer for schemas, package manifests, session interfaces and deployment definitions. Security and parity reviewers independently inspect actual evidence before acceptance. A copied plan or successful setup check is not a security certification.

Use the selected Node/PostgreSQL/Keycloak/Docker baseline and preserve server authority. Do not promise that public client code or owner-controlled images are impossible to reverse engineer. Keep offline AAC usable within its declared local-access policy and report revocation/copy limits honestly.

If Antigravity is later designated as developer, use the available delegated-development-audit workflow. No Antigravity process or remote developer was configured by this setup revision.
