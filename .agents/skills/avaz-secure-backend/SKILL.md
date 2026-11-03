---
name: avaz-secure-backend
description: "Plan, implement or audit the Avaz Node TypeScript BFF/API and PostgreSQL application boundary, including profile authorization, scoped queries and secure service contracts."
---

# Avaz secure backend

Use only the latest authorized scope from AGENTS.md and planning/project-state.json. Current setup remains planning-only. Read docs/BACKEND-HANDOFF.md and the relevant sections of SECURITY.md and IDENTITY.md. B01 establishes the backend before B02 identity and M02 React; M13 adds connected product workflows.

The baseline is Node 26 LTS, TypeScript, Fastify 5 and PostgreSQL 18. Reverify maintained patches and plugin compatibility before implementation; planning version choices are not runtime qualification.

For each endpoint or job, specify actor, profile/workspace scope, operation and resource before touching data. Keycloak supplies verified issuer/subject identity; current application grants and ownership are server authority. Role claims or user-supplied IDs alone never authorize a vocabulary, asset, backup or sync operation. Apply equivalent checks to downloads and workers.

Use parameterized SQL, typed input and output contracts, bounded uploads/queries/work, transactions, idempotent retries and safe error responses. Keep migration privileges separate from runtime. Where RLS is added, test the actual runtime role and pooled-connection context; it complements application authorization.

BFF sessions are opaque Secure HttpOnly host-only cookies; OAuth tokens and credentials remain server-side. Protect state-changing cookie requests against CSRF and rotate/revoke sessions. Local communication is not a per-tap API round trip. Reauthorize queued sync on reconnect and preserve rejected local changes for recovery.

Verify allow/deny and failure cases against real disposable PostgreSQL when implementation exists. Do not log sentence text, recordings, credentials or signed media URLs. Record actual security tests and unresolved gates; do not call mocked authorization production-ready.
