# FREQ Release Notes

All notable feature updates, visual improvements, and bug fixes for **FREQ**.

---

## [v0.5.74] — 2027-01-01

- **Flat Yellow Quest-Turn-In `?` Indicator & Direct Stats Jump:** Replaced the circular top-bar badge with a clean, flat yellow WoW-style `?` beside the account pill whenever new achievements are ready. Clicking it (or an unlock toast) clears the indicator, closes any open overlay or Local Files view, opens Stats, and scrolls smoothly straight to the Achievements shelf with a brief arrival highlight.
- **Performance & Memory Hardening:** Scoped the Settings cloud-card `MutationObserver` to Settings-only `childList` updates with microtask coalescing, paused background cloud-sync and friends-lobby timers when the window is hidden (`document.hidden`), and bounded in-memory comments, artist info, collection, and explore genre caches.
- **Dead-Code Pruning & Bug Fixes:** Removed obsolete launcher import prompts, unused privacy confirmation helpers, dead CSS selectors, stale DOM click listeners, and unused Rust entity helpers, and fixed the empty-Stats Home button handler.

## [v0.5.73] — 2027-01-01

- **Genre-Verified Artist Info & Last.fm Integration:** Explore views (Artist Orbit, Genre Iceberg, Explore feed, and related artist links) now pass genre context into Artist Info. Wikipedia and MusicBrainz candidates are scored against genre keywords and Last.fm similar artists—never blindly picking `(band)` first—and mismatched biographies are rejected in favor of Last.fm's verified biography, tags, listener counts, and direct `Last.fm ↗` link.
- **Streamlined 1-Click Google OAuth & Account Onboarding:** Removed disabled sign-in gates, double confirmation popups, simultaneous double Google login windows, and the premature pre-login playlist import detour. Clicking **Continue with Google** now runs a single browser OAuth flow with a live waiting indicator, an inline "Google hasn't verified this app" quick guide, automatic window refocus on return, instant live modal refresh + library bootstrap, and plain-English error recovery with 1-click Built-In YouTube Sign-In fallback.
- **Stats for Nerds & Performance Self-Test (Settings → System & Updates):** Added a live on-demand diagnostics panel showing FREQ process & system CPU draw, RAM working set & peak footprint, real `music.youtube.com` network RTT latency, local disk cache & `localStorage` breakdown, WebView render FPS & DOM node count, plus a one-click **Run Performance Self-Test** benchmark and sanitized **Copy Full Report** button (zero background polling when closed).
- **Frequency Tuning / Signal-Lock Hub Launcher Reveal:** Replaced the pixelated coalesce with an on-brand ~1.32s RF frequency-tuning reveal—driving the Hub from soft off-frequency distortion, horizontal sync drift, chromatic phase fringes, a live carrier oscilloscope wave, and a minimalist hairline tuner dial smoothly through a subtle overshoot into dead-center crystal-clear signal lock.

## [v0.5.72] — 2027-01-01

- **Faster Hub Launcher & Pixel-Coalesce Spawn Animation:** Removed the 3-second launcher staging delay, loaded Google Fonts non-blockingly, deferred hidden main-shell rendering until after first launcher paint, and added a crisp ~620ms theme-matched pixel-coalesce ("spawning in") assembly animation.
- **Security & Privacy Hardening:** Added per-session token auth, strict Tauri-origin CORS, symlink skipping, and absolute SystemRoot PowerShell path resolution in `local_files.rs`; blocked private/link-local IP ranges on `https://` Discord bridge URLs and hardened `mailto:` validation in `api.rs`; enforced YouTube video ID validation on Community QA reads/writes; and upgraded device/invite/lobby code generation to Web Crypto.
- **Bug Fixes & Performance:** Implemented missing `FreqCloud.sendPasswordReset(email)`, wired cloud auth/profile refresh listeners for Help & Stats, capped and deduplicated Community QA cache/lookups, replaced the 700ms Friends launcher polling interval with a `MutationObserver`, and deduplicated `CHANGELOG.md`.

## v0.5.71 (2027-01-01)
- Renamed built-in theme skins to Freqify, Freqle, FreqWire, Freqster, and Freqzaa across Appearance settings, search keywords, status badges, and achievements while preserving existing saved theme profiles.

## [v0.5.70] — 2027-01-01

- **Artist Profile & Discography Fix:** Restored the full Artist Discography section above the collapsible "In Your Playlists" dropdown and set Discography to open on the **Albums** tab by default (with automatic fallback for singles-only artists).
- **Strict Playlist-Only Track Filtering:** Removed Liked Music / Liked Songs fallbacks from "In Your Playlists" so liked YouTube videos no longer bleed into artist playlist views, added warmPlaylistsForOpenArtist() to populate uncached playlists automatically, and fixed page-specific Artist Discography refresh.

## [v0.5.64] — 2026-12-31

- **EQ & Audio Engine Persistence:** Added 
eplay_cached_eq in player.rs so active 10-band equalizer curves re-apply cleanly across native and local track transitions, plus safe default scrobble platform deserialization.
- **Live Achievement & Cloud Sync Signatures:** Added monotonic revision tracking (setMax, getRevision) in chievements-engine.js and expanded live evaluation signatures for FREQ Cloud sign-in, Last.fm status, Friends count, and Local Files playback.

## [v0.5.38] — 2026-12-30

- **Live Settings Update Card:** Fixed the Settings → About/Updates panel so checking for updates immediately refreshes the displayed latest version, status note, and install controls in place without switching tabs.

## [v0.5.37] — 2026-12-30

- **Release Packaging & Icon Asset Sync:** Verified Windows Setup installer and portable archive bundling with the refreshed FREQ application icon set.

## [v0.5.36] — 2026-12-30

- **Updated FREQ Application Icons:** Rolled out the new high-contrast FREQ desktop icon suite across req.exe, the Windows taskbar, Dark Fluent Setup.exe, and window titlebars.

## [v0.5.2] — 2026-12-30

- **Artist Orbit & Genre Iceberg Discovery (lastfm.rs):** Launched interactive **Artist Orbit** radial similarity maps and **Genre Iceberg** 4-depth strata views (sampling Last.fm tag pages 1, 4, 10, and 22) with in-memory graph caching and noise-tag filtering.
- **Liked State Consistency:** Unified ideo_id liked-track state lookups across discovery cards and track lists.

## [v0.5.11] — 2026-12-30

- **Performance & Startup Trace Buffer:** Added the in-app FREQ Perf Trace ring buffer tracking invoke() latencies, snapshot render times, and click-to-paint metrics for instant performance diagnostics.

## [v0.4.97] — 2026-12-29

- **Clean OAuth Binary Guard:** Added cargo clean -p freq --release and a strict FREQ_YT_CLIENT_ID format check in uild-windows.yml so cached artifacts or placeholder secrets can never ship without valid embedded Google OAuth credentials.

## [v0.4.96] — 2026-12-29

- **Embedded OAuth Release Pipeline:** Rebuilt the Windows release pipeline to compile embedded desktop Google OAuth environment variables directly into req.exe.

## [v0.4.88] — 2026-12-28

- **Official Studio Duration Verification:** Added lookup_official_catalog_duration() cross-checking Apple Music / iTunes and Deezer track lengths so YouTube stream resolution locks onto authentic studio recordings.
- **Zero-Quota Candidate Scoring & Junk Filtering:** Added search_raw_yt_candidates_zero_quota() and word-bounded disqualifiers (is_junk_track_candidate) to reject unwanted live, karaoke, slowed/reverb, and commentary uploads.

## [v0.4.87] — 2026-12-28

- **Release Checkpoint:** Version alignment and packaging checkpoint preparing for zero-quota catalog duration verification.

## [v0.4.85] — 2026-12-28

- **AI-Generated Music Filter:** Added is_ai_generated_music() metadata screening across track, artist, and album fields to keep mixes, radio, and discovery shelves focused on real recording artists.

## [v0.4.83] — 2026-12-28

- **Build Metadata Sync:** Synchronized Windows Tauri bundle and Cargo crate version manifests for 0.4.83.

## [v0.4.82] — 2026-12-28

- **Windowed Queue Rendering & Compact Artist Grid:** Windowed the Now Playing queue view to 60 tracks around the active song for smooth DOM rendering, tightened Library "Your Artists" cards to fit 7–8+ per row (with a 50-artist quick view toggle), and made theme selection feedback instant.

## [v0.4.80] — 2026-12-28

- **Focused Discography Stage & Full-Album Playback:** Added the focused top-stage Discography release drawer and playDiscoAlbumQueue() to queue and play entire albums with verified cover artwork.

## [v0.4.78] — 2026-12-28

- **5-Stage Verified Album Tracklist Cascade:** Upgraded get_release_tracks in pi.rs to resolve album tracklists across (1) direct iTunes collectionId, (2) direct Deezer lbumId, (3) iTunes Artist+Album cross-search, (4) Deezer Artist+Album cross-search, and (5) validated-UUID MusicBrainz release groups.

## [v0.4.20] — 2026-12-26

### Rust Compilation Fix for Home Buffet & Similar Artists
* **Restored Missing `BackendState` Methods (`main.rs`):** Re-added `similar_artists_for_style` and `build_quick_picks_buffet` inside `impl BackendState` (fixing `rustc` `E0599` errors on `Self::similar_artists_for_style` and `self.build_quick_picks_buffet`), while keeping the genre-safe `artist_thumb_lookup` and `disliked_video_ids` filtering from `v0.4.17`.
