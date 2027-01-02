# FREQ Release Notes

All notable feature updates, visual improvements, and bug fixes for **FREQ**.

---



## [v0.5.80] — 2027-01-02

### APP-WIDE AMBIENT SIGNAL DRIFT STACK
- **Shared App-Wide RF Signal Drift Engine (`signal-drift.js`):** Added a single zero-bloat engine that sleeps at 0% CPU until a rare randomized cooldown fires, picking a visible UI module across the entire app—menu bar, profile pill, sidebar nav, transport toolbar, Now Playing art, track lists, cards, Stats tiles, and Friends dock—to briefly slip out of frequency and hunt smoothly back into dead-center crystal lock.
- **Three Organic Subtlety Tiers & Smart Guardrails:** Balances quick chromatic micro-slips, soft feathered RF panel re-locks, and rare full tuner-scale + signal-lock halo sweeps without ever interrupting hovered controls, active typing, scrolling, Launcher Hub, or Chat Mode (which retains its own full-window RF tuning on every open and lobby switch).
- **Ambient Signal Drift Control (Settings → Appearance):** Dial cadence between `Rare (Default)`, `Subtle`, `Frequent`, or `Off`, with a 1-click `Test Drift` button to watch it jump across random UI modules immediately.

### RELIABLE CROSS-APP PREVIOUS / NEXT PLAYBACK HISTORY
- **True Song-to-Song Playback Timeline (`⏮` / `⏭`):** Previous and Next now follow a dedicated cross-app playback history stack across Discover, Now Playing, Artist A → Artist B, Search, Playlists, and Spotify mode (strictly track playback history—never UI page navigation). Hitting Previous always returns to the exact song you played before, even after switching artists or replacing the queue, and hitting Next walks cleanly back forward through those exact tracks before continuing into Up Next or Discover peers so single-track queues never dead-end.

### THEMED WINDOWS TASKBAR HOVER CONTROLS
- **Compact Theme-Matched Taskbar Hover (`taskbar.rs`):** Removed the cluttered shrunk app-window live preview via DWM iconic thumbnail representation—replacing it with an ultra-slim (~24px) theme-colored FREQ frequency-carrier strip—and upgraded the Previous, Play/Pause, and Next taskbar hover buttons to frameless (`THBF_NOBACKGROUND`), 4×4 anti-aliased studio controls that dynamically match all 17 FREQ themes live as you switch skins.

### LAST.FM GENRE ONBOARDING & TUNE MY GENRES
- **New-User Explore Genre Prompt (No Inherited Personal Defaults):** Removed hardcoded Metalcore/Hardstyle/Death Metal starter defaults for new profiles. Brand-new accounts are now prompted to define their own genre preferences the first time they open Explore after connecting their account, without interrupting existing users.
- **Last.fm Top 50 + Full-Scope Genre Search (`Tune My Genres`):** Pulls Last.fm's top 50 most popular genres via `chart.getTopTags` alongside a live search bar querying Last.fm's full tag universe (`tag.getInfo` + `tag.getSimilar`) so listeners can pick mainstream styles or ultra-niche microgenres (e.g., Midwest Emo, Math Rock, Shoegaze, Progressive Math Shoegaze) — accessible anytime via the **Tune My Genres** button in Explore.

## [v0.5.77] — 2027-01-02

### FULL-SCREEN CHAT MODE, RF SINE-WAVE TUNING BACKDROP & MULTI-TAB LOBBY SWITCHING
- **Top Menu Chat Mode Entry & Seamless Dock Handoff:** Added a direct `Chat Mode` button right in the top desktop menu bar (alongside `File → Open Chat Mode` / `Ctrl+Shift+M` and a `⤢` expand toggle in the bottom-right dock). Switch fluidly between the compact bottom-right Messenger dock and the full-screen Chat Mode window without interrupting playback.
- **Direct-Window RF Frequency Tuning & 60–90s Auto-Readjustment:** Applies the Launcher Hub's signature RF frequency-lock animation directly to the Chat Mode window itself (real DOM signal detune, feathered RF wash bands, micro-static shimmer, cyan/magenta chromatic ghost outlines, minimalist frequency tuner scale, and signal-lock halo) over a blurred sine-wave backdrop—locking in on open and lobby switches, and organically drifting slightly out of sync every 60–90 seconds before hunting back into crystal-clear lock (respecting `prefers-reduced-motion` and halting cleanly when closed or hidden).
- **Multi-Tab Workspace & Dynamic Multi-Lobby Switching:** Open multiple Friend DM tabs and Listening Lobby tabs simultaneously in a studio-style tab bar. Switching between Friend DMs keeps your active Listening Lobby playing; clicking another Lobby tab or a friend's live session dynamically retunes your synced audio session with clean Firebase RTDB teardown.

## [v0.5.76] — 2027-01-02

- **Persistent Bottom-Right Friends & Lobby Dock:** Removed the Launcher Hub friends pill and upgraded the bottom-right Messenger-style floating dock with expanded height, compact `+` / `⚙` header setup popovers, Live Friend Cards with pure CSS `transform` EQ bars and 1-click **Tune In**, and Rich Interactive Track & Lobby Invite Cards (1-click **Play**, **Queue**, and **Join Session**).
- **Shared Lobby Taste Opt-Out & RTDB Hygiene:** Added a guest **Don't count toward taste** toggle (`skipTaste`) so synced lobby tracks don't skew your scrobbles or taste radio, wired Firebase `onDisconnect().remove()` + clean host Leave / New Code room deletion so ghost lobbies never linger, and gated the 10s host timestamp heartbeat on having active listeners.
- **Snapshot & Perf Trace Speedups:** Memoized `guard.snapshot()` derived Home/artist/changelog payloads in Rust to eliminate the ~441ms IPC floor on `get_state`, `toggle_play_pause`, and `update_settings`, debounced scrub-color and lyric-size sliders (`#settings-scrub-color-picker`, `#rng-fs`, `#st-fs`), and aligned Stats for Nerds Self-Test checks (`search_dropdown` tracks & `get_artist_discography` release counts).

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

- **Updated FREQ Application Icons:** Rolled out the new high-contrast FREQ desktop icon suite across 
req.exe, the Windows taskbar, Dark Fluent Setup.exe, and window titlebars.

## [v0.5.2] — 2026-12-30

- **Artist Orbit & Genre Iceberg Discovery (lastfm.rs):** Launched interactive **Artist Orbit** radial similarity maps and **Genre Iceberg** 4-depth strata views (sampling Last.fm tag pages 1, 4, 10, and 22) with in-memory graph caching and noise-tag filtering.
- **Liked State Consistency:** Unified 
ideo_id liked-track state lookups across discovery cards and track lists.

## [v0.5.11] — 2026-12-30

- **Performance & Startup Trace Buffer:** Added the in-app FREQ Perf Trace ring buffer tracking invoke() latencies, snapshot render times, and click-to-paint metrics for instant performance diagnostics.

## [v0.4.97] — 2026-12-29

- **Clean OAuth Binary Guard:** Added cargo clean -p freq --release and a strict FREQ_YT_CLIENT_ID format check in uild-windows.yml so cached artifacts or placeholder secrets can never ship without valid embedded Google OAuth credentials.

## [v0.4.96] — 2026-12-29

- **Embedded OAuth Release Pipeline:** Rebuilt the Windows release pipeline to compile embedded desktop Google OAuth environment variables directly into 
req.exe.

## [v0.4.88] — 2026-12-28

- **Official Studio Duration Verification:** Added lookup_official_catalog_duration() cross-checking Apple Music / iTunes and Deezer track lengths so YouTube stream resolution locks onto authentic studio recordings.
- **Zero-Quota Candidate Scoring & Junk Filtering:** Added search_raw_yt_candidates_zero_quota() and word-bounded disqualifiers (is_junk_track_candidate) to reject unwanted live, karaoke, slowed/reverb, and commentary uploads.

## [v0.4.87] — 2026-12-28

- **Release Checkpoint:** Version alignment and packaging checkpoint preparing for zero-quota catalog duration verification.

## [v0.4.85] — 2026-12-28

- **AI-Generated Music Filter:** Added is_ai_generated_music() metadata screening across track, artist, and album fields to keep mixes, radio, and discovery shelves focused on real recording artists.

## [v0.4.83] — 2026-12-28

- **Build Metadata Sync:** Synchronized Windows Tauri bundle and Cargo crate version manifests for 
0.4.83.

## [v0.4.82] — 2026-12-28

- **Windowed Queue Rendering & Compact Artist Grid:** Windowed the Now Playing queue view to 60 tracks around the active song for smooth DOM rendering, tightened Library "Your Artists" cards to fit 7–8+ per row (with a 50-artist quick view toggle), and made theme selection feedback instant.

## [v0.4.80] — 2026-12-28

- **Focused Discography Stage & Full-Album Playback:** Added the focused top-stage Discography release drawer and playDiscoAlbumQueue() to queue and play entire albums with verified cover artwork.

## [v0.4.78] — 2026-12-28

- **5-Stage Verified Album Tracklist Cascade:** Upgraded get_release_tracks in pi.rs to resolve album tracklists across (1) direct iTunes collectionId, (2) direct Deezer lbumId, (3) iTunes Artist+Album cross-search, (4) Deezer Artist+Album cross-search, and (5) validated-UUID MusicBrainz release groups.

## [v0.4.20] — 2026-12-26

### Rust Compilation Fix for Home Buffet & Similar Artists
* **Restored Missing `BackendState` Methods (`main.rs`):** Re-added `similar_artists_for_style` and `build_quick_picks_buffet` inside `impl BackendState` (fixing `rustc` `E0599` errors on `Self::similar_artists_for_style` and `self.build_quick_picks_buffet`), while keeping the genre-safe `artist_thumb_lookup` and `disliked_video_ids` filtering from `v0.4.17`.
