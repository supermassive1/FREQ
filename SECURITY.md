# Security Policy

## Supported Versions

Security fixes and integrity updates are provided for the latest official Windows release of **FREQ**:

| Version | Supported |
| ------- | --------- |
| Latest release (`main`) | Yes |
| Older releases | No (please update to the latest release) |

---

## Reporting a Vulnerability

If you discover a security vulnerability in FREQ, please **do not** open a public GitHub issue.

Instead, report it privately using GitHub Security Advisories:

- **Private Vulnerability Report:** https://github.com/supermassive1/FREQ/security/advisories/new

Please include:
- A clear description of the vulnerability and its potential impact.
- Steps to reproduce or a minimal proof of concept.
- The FREQ version and Windows version affected.

We aim to acknowledge reports within **7 days** and will coordinate remediation and disclosure once a fix is verified and released.

---

## Verifying Release Integrity (`SHA256SUMS.txt`)

Every official GitHub Release publishes a `SHA256SUMS.txt` manifest containing the SHA-256 cryptographic checksums for all release artifacts:
- `freq.exe`
- `FREQ-vX.Y.Z-Setup.exe`
- `FREQ-vX.Y.Z-windows-x64.zip`

### Automatic Verification (Built-In Updater)
FREQ's built-in desktop updater downloads `SHA256SUMS.txt` from the official GitHub Release and automatically verifies the SHA-256 hash of the downloaded binary before replacing `freq.exe`. If the checksum does not match, the update is deleted and aborted immediately.

### Manual Verification on Windows

Using **PowerShell**:
```powershell
Get-FileHash .\FREQ-vX.Y.Z-Setup.exe -Algorithm SHA256
Get-Content .\SHA256SUMS.txt
```

Using **Command Prompt**:
```cmd
certutil -hashfile FREQ-vX.Y.Z-Setup.exe SHA256
```

Confirm that the resulting 64-character SHA-256 hash matches the corresponding entry in `SHA256SUMS.txt` (comparison is case-insensitive).

---

## Build Provenance & Code Signing Policy

- **Transparent CI Builds:** Official Windows binaries are built directly from public source code in this repository via GitHub Actions (`.github/workflows/build-windows.yml`) on GitHub-hosted `windows-latest` runners—never manually compiled and uploaded from private workstations.
- **Checksums Generated in CI:** `SHA256SUMS.txt` is generated automatically within the same CI workflow job immediately after compilation and packaging, then published alongside the binaries on GitHub Releases.
- **Code Signing Policy:** Official signed Windows releases (once code signing is active via SignPath Foundation or an equivalent trusted certificate authority) are produced strictly from the protected `main` branch through automated CI workflows maintained by the repository maintainers. Unverified third-party builds or modified binaries are never signed or distributed as official FREQ releases.

---

## Privacy & Local-First Commitments

- **No Telemetry or Tracking:** FREQ does not collect usage telemetry, analytics, or personal identifying data.
- **Local Credentials & State:** Music service tokens, playlists, and settings remain stored locally on the user's machine.
- **Consent-First Optional Features:** Any optional network feature (such as Regional Weather in Live Themes) is strictly opt-in and uses explicit user-selected regions rather than IP geolocation or device location tracking.

For full details, see [`PRIVACY.md`](./PRIVACY.md) and [`CODE_SIGNING_POLICY.md`](./CODE_SIGNING_POLICY.md).
