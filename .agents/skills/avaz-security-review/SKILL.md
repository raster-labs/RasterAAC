---
name: avaz-security-review
description: "Independently review Avaz web, Node API, identity, data and Docker security against its threat model and acceptance gates. Use for security design and release review."
---

# Avaz security review

Read the latest authorized scope, AGENTS.md and docs/SECURITY.md. Review without editing implementation files. Planning documents define controls; they do not prove those controls exist. Use current official sources when API/identity/container behavior may have changed.

Trace each claimed control to actual code/configuration and a negative test. Start with actor/object authorization and session/credential boundaries, then injection, CSRF/XSS/CSP, uploads/SSRF, rate limits, database roles, secrets, container exposure, updates and recovery. Use SEC01–SEC12 and the scoped ASVS mapping; do not label a partial checklist an ASVS certification.

Try representative cross-profile IDs, stale memberships, replayed challenges/callbacks, forged or expired sessions, downgrade recovery, untrusted uploaded files/URLs and privileged runtime credentials in an authorized isolated environment. Production probes, account creation and external actions are not implied by a code-review assignment.

Respect AAC availability: an expired online session must not silently destroy local vocabulary. Verify the declared offline data policy and disclose the inability to instantly revoke disconnected copies. Public JavaScript, downloaded assets and customer-controlled images are inspectable; minification, source-map omission, anti-debugging or WASM cannot replace server authorization or protect embedded secrets.

Report reproducible findings with severity, affected data/control, evidence and remediation gate. Separate tests actually run from proposed tests and accepted residual risk. Require independent verification of fixed high-impact flaws, using meaningful failure cases rather than tests mirroring implementation.
