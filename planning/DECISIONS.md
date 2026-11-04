# Decisions and open dependencies

Updated 4 November 2026. Local implementation and qualification are authorized and underway. This register records selected product/deployment decisions and the specific remaining dependencies.

## Selected baseline

| ID | Decision | Rationale and boundary |
|---|---|---|
| D01 | React + TypeScript + Vite | Interactive browser AAC; source parity remains traceable |
| D02 | IndexedDB local working data and offline communication | Network/identity outage must not destroy a provisioned board |
| D03 | Independent navigation, composition and playback state | Source activation is asynchronous |
| D04 | Preserve raw source identity alongside normalized models | ZID, per-preset variants and unknown fields survive migration |
| D05 | Workspace remains `/Users/pushparaj/projects/avaz-react` | Original Android workspaces stay evidence |
| D06 | Full local milestone implementation is authorized | Earlier planning-only restriction is superseded; production deployment, real-user enrollment and external sends remain separate |
| D07 | Node.js 26 LTS + TypeScript + Fastify 5 modular API/BFF | Fastify/runtime/plugins require compatibility tests and maintained patch pins |
| D08 | PostgreSQL 18 | Supported major through 2030-11-14; upstream uses five-year support, not an LTS label |
| D09 | Docker services with TLS edge and private data/admin interfaces | Single-host Compose baseline is not a high-availability promise |
| D10 | Maintained Keycloak with WebAuthn/passkeys and OIDC | Mature IdP owns ceremonies; release pinned at B01; identity configuration qualified at B02 |
| D11 | Confidential Node BFF and opaque secure cookies | OAuth tokens and provider credentials remain server-side |
| D12 | Server roles plus current profile ownership/membership | A browser role/ID or email never grants object access |
| D13 | Scoped ASVS 5.0 Level 2-oriented verification | Higher assurance for privileged identity/key operations; no compliance claim |
| D14 | S01/B01/B02 before M02 | Security/backend/identity foundations precede React feature development |
| D15 | No promise of impossible reverse engineering | Delivered code/assets/images are inspectable; authority and secrets stay on controlled servers |

| D16 | Invitation-only caregiver accounts | No open registration; initial operator invitation and profile-sharing consent are distinct |
| D17 | Private Ubuntu LAN server in Docker | Ubuntu 24.04 preferred, 22.04 also targeted; no public hosting required |
| D18 | Stable private app/login hostnames with trusted HTTPS | Defaults `aac.home.arpa` / `login.aac.home.arpa`; raw IP is not the passkey RP ID; actual DNS and client trust pending |
| D19 | Explicit snapshot synchronization and recipient-bound sharing | Revision conflicts preserve local work; two-party primary ownership transfer and role enforcement implemented |
| D20 | Strong replacement credential and last-passkey protection | Surviving passkey can add a replacement; total loss fails closed until approved operator recovery policy exists |

## Remaining decisions and evidence

| ID | Dependency | Owner | Due |
|---|---|---|---|
| O01 | Target languages, browsers and physical passkey/security-key support | Product + identity | M01/B02 |
| O02 | Authorized symbol/audio packs and replacement provenance | Resource owner | M01 plan; M10/M12 delivery |
| O03 | Prediction corpus, ranking and morphology rules | Runtime | M06 |
| O04 | Required voices and offline availability | Product/runtime | M05 |
| O05 | Reserved LAN IP, local DNS ownership, client HTTPS trust and actual Ubuntu host acceptance | Platform + identity | S01, fixed before credentials |
| O06 | Registry, exact image versions/digests, host architecture and Node26 plugins | Platform/backend | B01/B02 |
| O07 | Private media storage, encryption/KMS ownership, backup targets and RPO/RTO | Platform/data | B01, qualified M11/M16 |
| O08 | Named enrollment operators, total-key-loss recovery and offline local unlock/retention policy; session/step-up and last-key protection implemented | Product + identity/security | S01/B02 |
| O09 | Real-user acceptance of implemented explicit snapshots, recipient invitations and ownership transfers | Backend/data/product | M03/M13 |
| O10 | Web entitlement/device limits and explicit offline grace behavior | Product/backend | M13 |
| O11 | Switch/scanning/eye-gaze scope and inaccessible-authenticator alternatives | Accessibility/identity | M01/M09 |
| O12 | Additional AVRT formats/low-memory devices; native web export and inspected private AVRT worker flow implemented | Data/product | M11 |
| O13 | Unexported preferences and fresh-install defaults | Evidence/settings | M09/M12 |
| O14 | Optional voice/search/media/notification providers and support destinations | Integration | M10/M13/M14 |
| O15 | Patch/incident response, audit retention and recovery owners | Security/platform | B01/M16 |

These are decision checkpoints, not extra routine approval gates. Continue independent authorized work when an answer is pending. Production enrollment, deployment and external operations require the actual intended environment and authorization; the selected private-LAN setup has not yet been deployed.
