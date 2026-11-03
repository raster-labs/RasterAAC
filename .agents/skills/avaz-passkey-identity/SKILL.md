---
name: avaz-passkey-identity
description: "Plan, implement or review Avaz Keycloak passkeys, OIDC BFF sessions, credential recovery and application authorization. Use for identity-sensitive changes."
---

# Avaz passkey identity

Read AGENTS.md, current scope, docs/IDENTITY.md and SECURITY.md. Planning-only state does not authorize identity provisioning, real enrollment or application implementation. A later authorized start does not need redundant confirmation for routine work.

Use maintained Keycloak authentication flows rather than custom cryptographic ceremony code. Confirm exact release behavior for passwordless/discoverable credentials, required user verification, allowed RP ID/origins and supported authenticators. A production RP domain must be fixed before enrolling real credentials; development/staging use separate identity contexts.

The confidential Node BFF uses Authorization Code + PKCE S256 with exact callbacks, state/nonce and issuer/audience/signature validation. React receives an opaque cookie, not OAuth tokens. Cookie callback behavior, CSRF, fixation/rotation, session lifetime, logout/backchannel revocation and stale role membership need explicit tests.

Model identity by issuer/subject. Application profile access comes from current server grants; the IdP role name does not authorize arbitrary resource IDs. Step up before credential, grant, recovery and destructive account operations.

Design enrollment bootstrap and lost-authenticator recovery as carefully as sign-in. Adding a new passkey requires proof of the existing identity. Email/SMS-only reset cannot silently become equivalent to passkey assurance. Built-in second-factor recovery codes do not automatically recover a passwordless-only account. Qualify exact flows, notify affected users and revoke compromised sessions.

Keep offline local unlock/access separate from server authentication. Physical tablet/browser support and security-key alternatives require evidence; mocks and desktop emulation are insufficient. Never claim synced-credential counters alone prove cloning, or guarantee immediate revocation of disconnected copies.
