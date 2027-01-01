# FREQ Release Notes

All notable feature updates, visual improvements, and bug fixes for **FREQ**.

---

## v0.5.71 (2027-01-01)
- Renamed built-in theme skins to Freqify, Freqle, FreqWire, Freqster, and Freqzaa across Appearance settings, search keywords, status badges, and achievements while preserving existing saved theme profiles.

## [v0.5.70] — 2027-01-01

- **Artist Profile & Discography Fix:** Restored the full Artist Discography section above the collapsible "In Your Playlists" dropdown and set Discography to open on the **Albums** tab by default (with automatic fallback for singles-only artists).
- **Strict Playlist-Only Track Filtering:** Removed Liked Music / Liked Songs fallbacks from "In Your Playlists" so liked YouTube videos no longer bleed into artist playlist views, added warmPlaylistsForOpenArtist() to populate uncached playlists automatically, and fixed page-specific Artist Discography refresh.

## v0.5.71 (2027-01-01)
- Renamed built-in theme skins to Freqify, Freqle, FreqWire, Freqster, and Freqzaa across Appearance settings, search keywords, status badges, and achievements while preserving existing saved theme profiles.

## [v0.5.64] — 2026-12-31

- **EQ & Audio Engine Persistence:** Added eplay_cached_eq in player.rs so active 10-band equalizer curves re-apply cleanly across native and local track transitions, plus safe default scrobble platform deserialization.
- **Live Achievement & Cloud Sync Signatures:** Added monotonic revision tracking (setMax, getRevision) in chievements-engine.js and expanded live evaluation signatures for FREQ Cloud sign-in, Last.fm status, Friends count, and Local Files playback.

## v0.5.71 (2027-01-01)
- Renamed built-in theme skins to Freqify, Freqle, FreqWire, Freqster, and Freqzaa across Appearance settings, search keywords, status badges, and achievements while preserving existing saved theme profiles.

## [v0.5.38] — 2026-12-30

- **Live Settings Update Card:** Fixed the Settings → About/Updates panel so checking for updates immediately refreshes the displayed latest version, status note, and install controls in place without switching tabs.

## v0.5.71 (2027-01-01)
- Renamed built-in theme skins to Freqify, Freqle, FreqWire, Freqster, and Freqzaa across Appearance settings, search keywords, status badges, and achievements while preserving existing saved theme profiles.

## [v0.5.37] — 2026-12-30

- **Release Packaging & Icon Asset Sync:** Verified Windows Setup installer and portable archive bundling with the refreshed FREQ application icon set.

## v0.5.71 (2027-01-01)
- Renamed built-in theme skins to Freqify, Freqle, FreqWire, Freqster, and Freqzaa across Appearance settings, search keywords, status badges, and achievements while preserving existing saved theme profiles.

## [v0.5.36] — 2026-12-30

- **Updated FREQ Application Icons:** Rolled out the new high-contrast FREQ desktop icon suite across req.exe, the Windows taskbar, Dark Fluent Setup.exe, and window titlebars.

## v0.5.71 (2027-01-01)
- Renamed built-in theme skins to Freqify, Freqle, FreqWire, Freqster, and Freqzaa across Appearance settings, search keywords, status badges, and achievements while preserving existing saved theme profiles.

## [v0.5.2] — 2026-12-30

- **Artist Orbit & Genre Iceberg Discovery (lastfm.rs):** Launched interactive **Artist Orbit** radial similarity maps and **Genre Iceberg** 4-depth strata views (sampling Last.fm tag pages 1, 4, 10, and 22) with in-memory graph caching and noise-tag filtering.
- **Liked State Consistency:** Unified ideo_id liked-track state lookups across discovery cards and track lists.

## v0.5.71 (2027-01-01)
- Renamed built-in theme skins to Freqify, Freqle, FreqWire, Freqster, and Freqzaa across Appearance settings, search keywords, status badges, and achievements while preserving existing saved theme profiles.

## [v0.5.11] — 2026-12-30

- **Performance & Startup Trace Buffer:** Added the in-app FREQ Perf Trace ring buffer tracking invoke() latencies, snapshot render times, and click-to-paint metrics for instant performance diagnostics.

## v0.5.71 (2027-01-01)
- Renamed built-in theme skins to Freqify, Freqle, FreqWire, Freqster, and Freqzaa across Appearance settings, search keywords, status badges, and achievements while preserving existing saved theme profiles.

## [v0.4.97] — 2026-12-29

- **Clean OAuth Binary Guard:** Added cargo clean -p freq --release and a strict FREQ_YT_CLIENT_ID format check in uild-windows.yml so cached artifacts or placeholder secrets can never ship without valid embedded Google OAuth credentials.

## v0.5.71 (2027-01-01)
- Renamed built-in theme skins to Freqify, Freqle, FreqWire, Freqster, and Freqzaa across Appearance settings, search keywords, status badges, and achievements while preserving existing saved theme profiles.

## [v0.4.96] — 2026-12-29

- **Embedded OAuth Release Pipeline:** Rebuilt the Windows release pipeline to compile embedded desktop Google OAuth environment variables directly into req.exe.

## v0.5.71 (2027-01-01)
- Renamed built-in theme skins to Freqify, Freqle, FreqWire, Freqster, and Freqzaa across Appearance settings, search keywords, status badges, and achievements while preserving existing saved theme profiles.

## [v0.4.88] — 2026-12-28

- **Official Studio Duration Verification:** Added lookup_official_catalog_duration() cross-checking Apple Music / iTunes and Deezer track lengths so YouTube stream resolution locks onto authentic studio recordings.
- **Zero-Quota Candidate Scoring & Junk Filtering:** Added search_raw_yt_candidates_zero_quota() and word-bounded disqualifiers (is_junk_track_candidate) to reject unwanted live, karaoke, slowed/reverb, and commentary uploads.

## v0.5.71 (2027-01-01)
- Renamed built-in theme skins to Freqify, Freqle, FreqWire, Freqster, and Freqzaa across Appearance settings, search keywords, status badges, and achievements while preserving existing saved theme profiles.

## [v0.4.87] — 2026-12-28

- **Release Checkpoint:** Version alignment and packaging checkpoint preparing for zero-quota catalog duration verification.

## v0.5.71 (2027-01-01)
- Renamed built-in theme skins to Freqify, Freqle, FreqWire, Freqster, and Freqzaa across Appearance settings, search keywords, status badges, and achievements while preserving existing saved theme profiles.

## [v0.4.85] — 2026-12-28

- **AI-Generated Music Filter:** Added is_ai_generated_music() metadata screening across track, artist, and album fields to keep mixes, radio, and discovery shelves focused on real recording artists.

## v0.5.71 (2027-01-01)
- Renamed built-in theme skins to Freqify, Freqle, FreqWire, Freqster, and Freqzaa across Appearance settings, search keywords, status badges, and achievements while preserving existing saved theme profiles.

## [v0.4.83] — 2026-12-28

- **Build Metadata Sync:** Synchronized Windows Tauri bundle and Cargo crate version manifests for 0.4.83.

## v0.5.71 (2027-01-01)
- Renamed built-in theme skins to Freqify, Freqle, FreqWire, Freqster, and Freqzaa across Appearance settings, search keywords, status badges, and achievements while preserving existing saved theme profiles.

## [v0.4.82] — 2026-12-28

- **Windowed Queue Rendering & Compact Artist Grid:** Windowed the Now Playing queue view to 60 tracks around the active song for smooth DOM rendering, tightened Library "Your Artists" cards to fit 7–8+ per row (with a 50-artist quick view toggle), and made theme selection feedback instant.

## v0.5.71 (2027-01-01)
- Renamed built-in theme skins to Freqify, Freqle, FreqWire, Freqster, and Freqzaa across Appearance settings, search keywords, status badges, and achievements while preserving existing saved theme profiles.

## [v0.4.80] — 2026-12-28

- **Focused Discography Stage & Full-Album Playback:** Added the focused top-stage Discography release drawer and playDiscoAlbumQueue() to queue and play entire albums with verified cover artwork.

## v0.5.71 (2027-01-01)
- Renamed built-in theme skins to Freqify, Freqle, FreqWire, Freqster, and Freqzaa across Appearance settings, search keywords, status badges, and achievements while preserving existing saved theme profiles.

## [v0.4.78] — 2026-12-28

- **5-Stage Verified Album Tracklist Cascade:** Upgraded get_release_tracks in pi.rs to resolve album tracklists across (1) direct iTunes collectionId, (2) direct Deezer lbumId, (3) iTunes Artist+Album cross-search, (4) Deezer Artist+Album cross-search, and (5) validated-UUID MusicBrainz release groups.

## v0.5.71 (2027-01-01)
- Renamed built-in theme skins to Freqify, Freqle, FreqWire, Freqster, and Freqzaa across Appearance settings, search keywords, status badges, and achievements while preserving existing saved theme profiles.

## [v0.4.20] — 2026-12-26

### Rust Compilation Fix for Home Buffet & Similar Artists
* **Restored Missing `BackendState` Methods (`main.rs`):** Re-added `similar_artists_for_style` and `build_quick_picks_buffet` inside `impl BackendState` (fixing `rustc` `E0599` errors on `Self::similar_artists_for_style` and `self.build_quick_picks_buffet`), while keeping the genre-safe `artist_thumb_lookup` and `disliked_video_ids` filtering from `v0.4.17`.
