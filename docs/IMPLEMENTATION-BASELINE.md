# Implementation baseline — 3 November 2026

The user authorized the full milestone sequence. M01/S01 design entry gates are satisfied for isolated local development, with the production-specific gates below retained. This is not runtime/security acceptance.

- Initial scope: English India vocabulary import plus an original synthetic starter board. Primary desktop Chromium and Samsung Android tablet browser; physical-device acceptance remains pending. Additional language layout data can be imported without claiming language corpus parity.
- Missing stock symbols/audio and prediction/morphology resources remain explicit. Do not bundle the private decoded database, history or recordings. Provide user-controlled local import and truthful asset availability; the starter uses a separate nonproprietary symbol representation.
- Local environment: Docker project avaz-react, disposable development services/data, Node26, PostgreSQL18 and isolated Keycloak. No production domains, real identities or payments.
- Identity: Keycloak issuer/subject mapping, passkey-first hosted login, Node BFF opaque cookie and server profile grants. Local profile access does not assert online identity. Production recovery/onboarding require their own qualification; no silent weak fallback.
- Data: source ZID distinct from row keys; current server profile membership for protected operations; parameterized SQL, runtime vs migration credentials and staged imports. Scope owner/caregiver/communicator/auditor; infrastructure admin has no automatic content route.
- Security: reference SEC01–SEC12. Server holds authority/secrets; browser and downloaded assets are inspectable. Cookies/CSRF, output rendering, upload constraints, private database/admin surfaces and secret hygiene are required. Offline cached bytes are not remotely revocable.
- Local session policy uses bounded server sessions; caregiver workflow timers are configurable. No cloud uploads occur without user-triggered authenticated actions.
- Production gates: public app/login hosts and RP ID, DNS/TLS/region, keys/storage/backup operators, RPO/RTO, commercial/voice providers, full media/corpus availability and physical passkey support.

Resource recovery and provider decisions do not block local backend implementation. Full parity remains distinct from implemented substitute behavior. The final phase will perform integrated tests and report failed, pending and accepted gates explicitly.
