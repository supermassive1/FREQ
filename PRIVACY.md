# Privacy Policy

**FREQ** (`https://github.com/supermassive1/FREQ`) is a local-first, open-source Windows desktop music player. Protecting user privacy is a foundational design requirement of this project.

## Core Privacy Commitments

- **No Telemetry or Analytics:** FREQ does not collect usage telemetry, behavioral analytics, advertising identifiers, or background crash reports.
- **No Developer Servers:** FREQ does not operate any backend server that collects, logs, or stores your personal information, listening history, or credentials.
- **Consent First:** No feature accesses or transmits personal account data without explicit, informed user consent.

## Data Stored Locally on Your Device

All application state is stored strictly on your local computer under your Windows user profile (`%APPDATA%\FREQ\FREQ\freq-profile.json`):

- UI preferences, selected themes, volume, and playback settings
- Listening history, liked/disliked tracks, search history, and custom playlist folders
- OAuth access/refresh tokens (only if you explicitly choose to sign in to YouTube Music or Spotify)

You can inspect or permanently delete all locally stored data at any time by signing out in **Settings** or deleting the `%APPDATA%\FREQ\FREQ\` directory.

## Outbound Network Connections

FREQ only communicates with external services required for user-initiated music playback, metadata, updates, or explicitly enabled optional features:

| Service | Purpose | When Contacted |
| ------- | ------- | -------------- |
| **YouTube Music / Google OAuth** | Music playback, library access, and playlist sync | Only when using YouTube Music or signing in with explicit user consent |
| **Spotify Web API / OAuth** | Library sync and playback control | Only when you explicitly choose to connect a Spotify account |
| **GitHub Releases API** (`api.github.com`) | Checking for new FREQ releases and verifying `SHA256SUMS.txt` | On startup check or when clicking **Check for Updates** |
| **MusicBrainz, ListenBrainz, Cover Art Archive, Deezer, iTunes, Wikipedia & LRCLIB** | Public read-only artist metadata, Fresh Releases, related-artist graphs, biographies, cover art, and synced lyrics | During music discovery, Artist Info, and lyric display (no personal account data sent) |
| **Open-Meteo Weather API** | Optional weather atmosphere for Live Themes | **Strictly opt-in.** Only contacted if you manually choose a region in Settings. FREQ never requests GPS location or performs IP-based geolocation. |

## Security & Questions

- To report a privacy or security issue privately, see [`SECURITY.md`](./SECURITY.md).
- For details on how official Windows releases are built and signed, see [`CODE_SIGNING_POLICY.md`](./CODE_SIGNING_POLICY.md).
