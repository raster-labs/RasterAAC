# Active authorization

The user has explicitly authorized implementation of the complete milestone sequence from M01 onward. Planning-only statements below and in earlier skills/documents are historical and superseded for local development. Proceed with application code, dependency installation, isolated development containers and necessary build/startup checks. Conduct integrated acceptance testing after implementation as requested; do not skip build/startup checks necessary to make progress. The latest user instructions additionally authorize publishing PIXIE from this Mac using only an IP address to its local subnet and the specified routed client subnet `172.16.0.0/21`, with passkeys deferred. Real-account enrollment, external sends and public-internet hosting are not authorized. Report missing resources/services and unverified parity honestly.

# Avaz React project instructions

## Current scope and entry points

This repository reconstructs Avaz AAC as a React web application with a Node.js backend, Docker deployment, PostgreSQL and passkey identity. The user has authorized full local implementation. Read the latest instruction and `planning/project-state.json` first; continue authorized work without requesting the same permission again.

Read `docs/MILESTONES.md` for sequencing, `docs/ARCHITECTURE.md` for boundaries and `docs/FEATURE-COVERAGE.md` for feature ownership. Load only the evidence relevant to the current task from `reference/manifest.json`. Read `docs/BACKEND-HANDOFF.md` when a feature needs external services. The source Android workspaces are evidence, not the implementation destination.

## Roles and ownership

The primary agent owns architecture, integration and acceptance. Project custom agents under `.codex/agents/` specialize in data, UI, runtime, backend, identity, platform, independent parity and security review. Delegate bounded files/tasks; central schemas, state stores, route registries and package manifests have one assigned writer at a time. An implementer cannot independently accept their own high-risk communication or persistence change.

If the user explicitly delegates implementation to Antigravity, use the available delegated-development-audit skill: Antigravity implements and Codex owns architecture, audit, acceptance and handback. This setup does not launch Antigravity or configure it as the current implementer.

## Reconstruction invariants

- Preserve ZID application identity separately from Z_PK. Configured Home is distinct from a structural root.
- Preserve placement-specific captions, picture references and all grid variants. ZLEVEL_ID is a cross-preset group, not depth.
- Keep content coordinates separate from the viewport. Hidden cards and normal taps must not silently move other slots.
- Folder pointers, explicit jump actions and automatic returns are distinct. Retain linked path context for Back.
- Use field-specific precedence. Property arrays merge in order; unknown keys/raw values survive import/export.
- Navigation, sentence composition and playback have independent lifetimes. Folder speech does not imply a sentence token. Source invocation order does not establish audible completion.
- Forty-one exported settings are one snapshot, not universal defaults. Respect locale/vocabulary/global scopes and source storage codes.
- Missing assets, prediction rules and hardware/provider support remain explicit capability gaps. Never call a placeholder or mock a parity-complete feature.

## Data and service boundaries

Keep decoded private databases, recordings, raw backups, binaries and keys out of Git and public build assets. `.local/evidence-paths.json` contains ignored local pointers. Use synthetic fixtures for committed tests; inspect real local data only as needed, without printing communication histories or custom content.

Do not connect the new product to original Avaz endpoints or reuse extracted credentials. The selected backend is Node.js 26 LTS / TypeScript / Fastify 5, PostgreSQL 18, and Keycloak passkeys/OIDC, deployed in Docker. Environment/domain/key/storage ownership still requires concrete deployment decisions; use project-owned contracts. The isolated local development services are authorized. External sends, purchases and public production deployment remain outside the current scope; the explicitly requested Mac IP-only LAN instance is authorized.

## Skills and verification

Use the project skills when relevant: `avaz-milestone-delivery` for milestone execution, `avaz-data-integrity` for imports/persistence/edit/export, and `avaz-parity-audit` for independent feature qualification. Backend/identity/platform/security work uses `avaz-secure-backend`, `avaz-passkey-identity`, `avaz-container-operations` and `avaz-security-review` respectively. Read each SKILL.md before applying it. Skills support the latest user instruction; they do not add approval gates.

`npm run setup:check` validates planning/setup consistency, reference hashes and skill/agent structure. It is not an application test. After M02, run tests appropriate to changed behavior. Follow `docs/ACCEPTANCE.md`; physical audible/touch evidence cannot be replaced by callback mocks or browser emulation.

Record implementation, review and qualification separately in `planning/milestones.json` and the feature coverage. Complete only gates actually met. If a resource/service blocks one stream, continue independent authorized work and report the precise unresolved requirement.

When a later user starts a milestone whose prerequisites are incomplete, identify the unmet gates first. Do the smallest necessary reversible local prerequisite work that is clearly implied by the requested outcome; do not expand it into every earlier milestone. Continue independent tasks within the requested scope. Record unfinished prerequisites honestly, and ask only for a material scope/product decision that cannot be inferred.

## Backend and security planning requirements

Read docs/SECURITY.md, docs/IDENTITY.md and docs/DEPLOYMENT.md for the relevant work. The architectural dependency prefix is M01 → S01 → B01 → B02 → M02. Identity and backend foundations precede React features; M13 integrates cloud/commercial behavior on those foundations. Application source, packages and isolated local runtime services are implemented under the later explicit authorization. Production deployment remains separate.

Treat browser code, downloaded assets and customer-controlled containers as inspectable. Keep secrets, credential/entitlement authority and protected operations on the server; never promise that reverse engineering is impossible. Use per-object/profile authorization, not UI-only role checks. Authentication is Keycloak WebAuthn/OIDC; Node BFF sessions and PostgreSQL membership enforce application access. Offline local use is a separate policy with unavoidable disconnected-revocation limits.

Security is part of each milestone. Independent review must cover identity, cross-profile access, destructive writes and release boundaries. Plans/scans do not establish production security or ASVS compliance. Production patches/digests are reverified at implementation; the local setup runtime is not a production qualification.
