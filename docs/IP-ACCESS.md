# Raster Voice — AAC · Speech & Communication: network access

Deployed on the user's Mac on 4 November 2026 (originally under the PIXIE name and rebranded to **Raster Voice** by Raster), following the explicit choice to use **only an IP address**, with passkeys deferred. The endpoint was subsequently updated to the user-assigned static Ethernet address **172.17.2.146** on the same day; see the [address-change receipt](../planning/ip-address-change.json).

- **Application:** https://172.17.2.146:9443/
- **First-time device setup:** http://172.17.2.146:9089/
- **Public certificate:** http://172.17.2.146:9089/raster-voice-root.crt (legacy alias `/pixie-root.crt` serves the same retained CA certificate)

The user reports a certificate warning and has accepted proceeding with initial testing. **Browser certificate trust remains unqualified and is an open go-live item.** Each client should trust the dedicated private CA for warning-free access and dependable offline/Service Worker capability tests. Open the setup page, download the public certificate, verify the fingerprint below through this trusted handoff, and install it as a trusted CA through the device's settings (including iPadOS/iOS Certificate Trust Settings). Use trusted-certificate access for release acceptance; a warning bypass is not evidence that browser trust is configured and disables Service Worker offline caching. No DNS entry, public hosting or external email is needed for this mode.

SHA-256 fingerprint:

```text
50:E3:B0:3C:FE:44:22:51:0D:6E:E3:45:67:95:51:12:76:DE:8D:82:8C:15:8A:3F:5B:68:29:05:D8:EB:10:E6
```

The setup page is HTTP and contains only instructions and the public CA certificate; it never accepts credentials or communication data. Verify the fingerprint here before trusting a download. The application is HTTPS. Caddy renews the IP certificate using its persistent private CA. Client trust was not installed automatically. [Caddy local HTTPS](https://caddyserver.com/docs/automatic-https#local-https)

## What is available

Picture boards, frozen panels, keyboard/text communication, browser speech, editing, local profiles, imports, backups, revision recovery and other browser-local functions are available. Vocabulary and recordings stay in that browser's IndexedDB. Export a backup before clearing browser data, switching devices or changing the server address. Different devices have separate local profiles. The former address `https://172.17.0.229:9443/` and the current address are separate browser storage origins: existing boards have not been migrated automatically. Import an exported backup at the new address; this change does not delete the old browser storage.

Online accounts, passkeys, shared server profiles and cloud synchronization are deferred. This instance has no route to the existing API or identity service. `/auth/session` returns an anonymous unavailable session; all other account/API/administration paths return an unavailable response, and non-GET/HEAD methods are rejected. A UI notice explains local storage and backups. Existing backend code and development data are retained for later use.

Visible branding, install metadata, icon labels, help, import descriptions and export filenames use **Raster Voice** (by Raster). Internal compatibility identifiers, the retained CA volume (`pixie-ip_ip_tls_data`), LaunchAgent label (`com.pixie.aac.ip-access`), and original imported metadata remain unchanged so existing profiles, backups and installed certificates continue to work. No communication vocabulary or saved card positions were renamed.

## Keep it available

Keep this Mac awake, logged in and connected through its current wired interface, with Colima/Docker running. Ethernet adapter `en6` is manually configured with static address **172.17.2.146**, subnet mask **255.255.252.0**, and gateway **172.17.3.254**. The bridge stops if that address disappears; it never falls back to listening on every interface. This is a single Mac service, not an always-on or high-availability server.

The user LaunchAgent `com.pixie.aac.ip-access` runs the Node TCP bridge at login and restarts it after failure. The Docker edge has `restart: unless-stopped`. If Colima is not running after reboot, start it and then run the PIXIE start command. The helper does not reconfigure the shared Colima VM, router, firewall or system certificate store.

From the repository (using Node 26, e.g. `/opt/homebrew/bin/node`):

```sh
/opt/homebrew/bin/node scripts/ip-access.mjs status
/opt/homebrew/bin/node scripts/ip-access.mjs stop
/opt/homebrew/bin/node scripts/ip-access.mjs start
```

The user also selected the routed client network `172.16.0.0/21` (mask `255.255.248.0`, addresses `172.16.0.0–172.16.7.255`). It is an additional permitted client subnet; the server address remains `172.17.2.146`. The following command saves an explicitly selected subnet in the private configuration, and `start` applies it:

```sh
node scripts/ip-access.mjs allow-subnet 172.16.0.0/21
node scripts/ip-access.mjs start
```

The optional `allowedClientSubnets` list accepts at most 16 distinct canonical IPv4 CIDRs, aligned to their network boundaries and wholly within RFC1918 private address blocks. An absent or empty list retains only the interface's own subnet. Malformed entries reject the entire configuration. Both HTTPS and certificate setup check the socket's actual peer address; forwarding headers cannot extend access. Adding an already configured subnet is idempotent. Back up the private configuration before deliberate policy changes; removing an entry requires a deliberate private configuration edit and restart.

`stop` removes only PIXIE's owned LaunchAgent and stops its containers. Data and certificates remain. `start` recreates only the PIXIE containers, retains the CA, registers its user LaunchAgent (or atomically restarts an unchanged owned definition), and verifies both HTTPS certificate/IP validation and setup-page readiness. For source updates, run `node scripts/ip-access.mjs build` before `start`. Initialization is idempotent with `node scripts/ip-access.mjs init 172.17.2.146`; it refuses an unexpected address change.

Local state is in ignored `.local/ip-access/`. The configuration and logs are private; the exported CA contains no private key. The persistent Docker volumes are `pixie-ip_ip_tls_data` and `pixie-ip_ip_tls_config`. Preserve them securely; deleting the CA requires distributing new trust to clients. Never delete volumes as routine cleanup.

## Exposure and checks

The Mac relay binds only `172.17.2.146:9443` and `:9089` and accepts IPv4 clients in the selected interface's `172.17.0.0/22` subnet plus the explicitly configured `172.16.0.0/21` client subnet. Its TLS target is fixed at `127.0.0.1:19443`; it forwards encrypted bytes without handling TLS keys or application data. Connection limits, timeouts and backpressure bound the relay. The setup HTTP listener serves only the exact public files and rejects unexpected Host values and paths.

For IT: PIXIE's Docker subnet is `10.201.7.0/24` (gateway `10.201.7.1`); Docker's allocation pool is `10.201.0.0/16` in `/24` blocks, and its default bridge is `10.200.0.0/24`. An unrelated existing stack also uses `172.19.0.0/16`. None overlaps this Mac's `172.17.0.0/22` or the selected `172.16.0.0/21` client subnet. Clients use the Mac URL above, not a container IP. Other unlisted routed subnets remain blocked.

IT must provide routing in both directions between the client subnet and the Mac, and permit these client-initiated connections and their return traffic:

| Source | Destination | TCP port | Purpose |
|---|---|---|---|
| `172.16.0.0/21` | `172.17.2.146` | `9443` | Raster Voice HTTPS application |
| `172.16.0.0/21` | `172.17.2.146` | `9089` | Public certificate setup only |

The application change does not modify router/VLAN/firewall policy. It assumes the Mac sees client source addresses in the allowed ranges; if a router translates them to a different address, IT must identify that translated source before any further allowlist change. End-to-end access must be checked from a device on `172.16.0.0/21`; host-side checks do not establish that network path. See the [subnet access receipt](../planning/ip-subnet-access.json).

Docker publishes the static edge only to loopback `127.0.0.1:19443`. A dedicated normal bridge is necessary because Docker suppressed port publishing on an internal-only network on this host. The bridge allows outbound traffic, but shares no API/database network, Docker socket or identity credentials. The edge uses a non-root user, read-only root filesystem and dropped capabilities. Its one-shot, no-network initializer receives only the file-ownership capabilities needed to initialize its two private volumes. HTTP/3 is disabled because the Mac relay forwards TCP only.

Original deployment qualification (before the address change): production build; 32 domain and 68 web/data/runtime tests; 66 browser checks on the stable matching Docker frontend; six focused local-mode UI checks; literal-IP TLS verification from the Mac and the Samsung tablet over actual Wi-Fi using the explicit public CA; unavailable account/admin routes; write-method denial; public-certificate-only download; alias/subnet guards; and restart with the same CA. Tests did not bypass TLS or install a root certificate in a global trust store. Tablet browser trust/install acceptance is recorded separately from the command-line TLS check.

The first startup attempts exposed and repaired an initializer directory-traversal permission issue and Docker's internal-network publishing behavior. An earlier device curl probe had a remote-shell quoting error; the corrected single-URL probe passed and its temporary public certificate was removed. An immediate launchd bootout/bootstrap also failed once during restart; unchanged owned jobs now use `kickstart -k` to avoid that teardown race. The final service is healthy. Retained evidence distinguishes those attempts. See the [original deployment receipt](../planning/ip-access.json) and private `.local/ip-access/` receipts for those artifact and check scopes. The [address-change receipt](../planning/ip-address-change.json) records the current endpoint: explicit-CA TLS including the new IP, static app/asset delivery, setup links, closed account routes, and independent verification passed. The existing application image and CA volumes were retained; a frontend rebuild was unnecessary. No tablet was attached during this address change, so physical client access at the new URL remains unchecked.
