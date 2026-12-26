# FREQ Release Changelog

## [v0.4.22] — 2026-12-26
### Permanent Volume Lock & Post-Update Release Notes Modal
* **Root-Cause Volume Fix Across All Tracks (`player.rs`):** Fixed the cross-frame WebView2 injection bug where `FALLBACK_BRIDGE_JS` was running inside the `youtube.com/embed` child iframe and overwriting volume back to 75%/100%, and added native `HTMLMediaElement.prototype.volume` / `muted` setter interception plus `yt-player-volume` `localStorage` sync on `music.youtube.com` so YouTube can no longer blast 100% volume on track switches or mid-song.
* **Post-Update "What's New" Release Notes Modal (`storage.rs`, `main.rs`, `app.js`, `styles.css`):** Added `last_seen_version` tracking in `freq-profile.json` and embedded `CHANGELOG.md` directly in the binary. Whenever FREQ updates (including across multiple skipped versions, e.g. `v0.4.20` → `v0.4.25`), a "What's New" modal automatically displays all new features and fixes since your previous version, and can also be reopened anytime from **Settings → View What's New**.

## [v0.4.20] — 2026-12-26
### Rust Compilation Fix for Home Buffet & Similar Artists
* **Restored Missing `BackendState` Methods (`main.rs`):** Re-added `similar_artists_for_style` and `build_quick_picks_buffet` inside `impl BackendState` (fixing `rustc` `E0599` errors on `Self::similar_artists_for_style` and `self.build_quick_picks_buffet`), while keeping the genre-safe `artist_thumb_lookup` and `disliked_video_ids` filtering from `v0.4.17`.

## [v0.4.19] — 2026-12-26
### CI Workflow & Tauri CLI Compatibility Fix
* **Restored Reliable Tauri CLI v2 Install (`.github/workflows/build-windows.yml`):** Replaced `taiki-e/install-action@tauri-cli` (which failed with exit code 1) with `cargo install tauri-cli --version "^2" --locked` (using `swatinem/rust-cache@v2` so `tauri-cli` is cached alongside Rust dependencies after the first run), restoring reliable cloud builds and GitHub Release uploads.

## [v0.4.18] — 2026-12-26 (Temporary Testing Polling & Taskbar Attention)
### Temporary Testing Changes (Easy to Revert Later)
* **1-Minute GitHub Release Polling & Everywhere Toast (`app.js`, `main.rs`):** Reduced the background update poll interval from 30 minutes to **60 seconds** (`60 * 1000` ms) and automatically pops the toast notification (`An update is available (vX.Y.Z) — click 'Update and Relaunch' in the top bar or Settings.`) whenever a new release is detected—even if the user is on the Platform Launcher, Lyrics Stage, or any sub-view.
* **Windows Taskbar Icon Attention Flash (`main.rs`):** When a new GitHub release is detected while the window isn't focused, calls `window.request_user_attention(Some(UserAttentionType::Critical))` on the main window so the FREQ icon on the Windows taskbar flashes/illuminates until focused, and clears attention (`None`) once focused or when updating.

## [v0.4.17] — 2026-12-26
### Volume Control, Similar-Artist Artwork Matching & Faster CI
* **Full-App Dynamic Volume Enforcement (`player.rs`):** Fixed volume staying stuck at 100% by adding an explicit `freq_vol_pct` localStorage key, ensuring `readSavedVolume()` checks both `freq_vol_pct` (0–100) and `freq_target_vol` (0–1), keeping a short 1.4s transition ramp on new video loads while immediately honoring manual slider adjustments across the entire app, and clamping any YouTube drift or mute overrides back to the user's chosen level.
* **Accurate Similar-Artist Artwork (`main.rs`):** Stopped circular "Similar to `<Artist>`" cards from borrowing unrelated hip-hop/scrobble thumbnails (such as Dr. Dre or Outkast on metalcore bands). Each similar artist now looks up matching artist/genre tracks first and falls back to a clean artist monogram badge instead of an unrelated band's cover.
* **Streamlined GitHub Actions Workflow (`.github/workflows/build-windows.yml`):** Coupled `tauri-cli` installation into a single `taiki-e/install-action@tauri-cli` step and removed the redundant duplicate `Upload freq.exe artifact` step so builds complete faster.

All notable infrastructure, playback engine, discovery, and interface updates for **FREQ** (native Rust + Tauri v2 desktop streaming client).

---

## [v0.4.16] — 2026-12-26
### Diagnostics & Release Automation
* **Structured Diagnostic Logging (`logger.rs`):** Replaced raw Unix epoch integers with human-readable ISO-8601 UTC timestamps with millisecond precision (`YYYY-MM-DD HH:MM:SS.mmm UTC`), elapsed session uptime (`+MM:SS.mmm`), process role & OS PID (`main:<pid>` / `engine:<pid>`), named thread context (`thread=player-events`), session launch headers, and captured stack traces on panics and debug exceptions.
* **Automated GitHub Release Notes (`build-windows.yml`):** Added automatic changelog extraction so every GitHub Release displays its version update log directly on the Releases page and bundles `CHANGELOG.md` inside the portable Windows `.zip`.

## [v0.4.14] — 2026-12-26
### Playback & Home Curation
* **Mid-Song Volume Spike Fix (`player.rs`):** Restored continuous `targetVolume` enforcement in both the IFrame and YouTube Music fallback engines so YouTube cannot reset audio back to 100% mid-track (30–60s in), while preserving smooth 3-second fade-in ramps during track transitions and free dynamic adjustment from the UI slider.
* **Promoted "Mixed for You" Shelf:** Moved **Mixed for You** directly underneath **Discovered for You** near the top of the Home page and filtered out generic `"YouTube Music"` genre tags.
* **Home Artwork Variance & Community Playlist Wiring:** Stripped `- Topic` suffixes from `More from <Artist>` and `Similar to <Artist>` shelves, replaced duplicate 4-in-a-row covers with distinct 2×2 album-art collages per card, and wired click-to-play on **Community Playlists for You**.

## [v0.4.13] — 2026-12-26
### Auto-Advance & Volume UX
* **Fixed Auto-Advance Desync (`player.rs`):** Added `expectedVideoId` monitoring and single-fire end-of-track detection (`fireEndedOnce`) to prevent YouTube Music's internal autoplay from hijacking playback without updating FREQ's Now Playing metadata, timer, or synced lyrics.
* **Dynamic Volume Slider + Percentage Indicator (`app.js`, `index.html`, `styles.css`):** Added drag-state protection (`isDraggingVolume`) and optimistic state updates so 400ms playback ticks never pull the slider back, plus a live volume percentage readout (`0%–100%`) beside the slider on all screens.

## [v0.4.12] — 2026-12-26
### Visual Skins & Lower-Home Artwork
* **5 Full-Application UI Skins (`storage.rs`, `styles.css`, `app.js`):** Added **FREQ Dark**, **FREQ OLED**, **Studio Light**, **Spotify Skin** (black canvas, floating rounded `#121212` panels, green accent, rearranged bottom transport bar), and **Apple Music Skin** (frosted macOS light aesthetic, Apple Red accent, top-anchored transport bar with centered Now Playing pill). Selectable in both Settings and Lyrics Stage Options.
* **2×2 Album-Art Collages (`main.rs`, `app.js`, `styles.css`):** Replaced blank placeholder cards on lower Home shelves (**Mixed for You**, **Daily Discover & All Time Essentials**, **Featured & Trending Community Playlists**, **Similar To**, and **Podcasts**) with real 2×2 artwork collages and frosted mix strips.

## [v0.4.10] — 2026-12-26
### Search Precision, Now Playing Symmetry & YouTube Comments
* **Stringent Keyword & Album/Playlist Search (`api.rs`, `app.js`):** Added an **Albums & Playlists** section to the search dropdown with multi-word album-intent detection (e.g., `"Artist + Album Name"`) that prioritizes full album/playlist tracklists and loads them directly into Now Playing.
* **Symmetric Now Playing Layout (`styles.css`, `app.js`):** Rebuilt Now Playing with an equal 50/50 split grid and a 2×2 aligned action button bar (**Like**, **Dislike**, **+ Add to Playlist**, **Similar Mix**) that stays uniform in both fullscreen and windowed sizes.
* **YouTube Comments OAuth & Fallback (`api.rs`, `main.rs`):** Added the `youtube.force-ssl` OAuth scope, added a one-click **Reconnect Google Account** prompt when tokens lack comment permissions, and added automatic fallback to official music video comments when auto-generated Art Tracks disable comments.

## [v0.4.8 – v0.4.9] — 2026-12-26
### Persistent Taste Engine, Ranked Search Dropdown & Community Comments
* **Persistent Taste & Discovery Graph (`storage.rs`, `main.rs`):** Persisted `search_history`, `taste_seeds`, `disliked_video_ids`, and `cached_buffet` in `freq-profile.json` so Home recommendations evolve across sessions and load instantly on launch.
* **YouTube Community Playlists & Cold-Start Onboarding:** Added live **Community Playlists for You** discovery and a **"Tune Your Music Buffet"** onboarding modal for brand-new users with empty libraries.
* **Ranked Search Dropdown (`api.rs`, `app.js`):** Replaced instant random-play search with a live dropdown displaying matching **Artists** and **Most Popular Songs** sorted descending by YouTube view count.
* **Now Playing Sidebar Glow & Comments Panel:** Added a subtle pulsing glow under **Now Playing** in the sidebar whenever the active track changes, and introduced the **YouTube Community → Comments** feed on the Now Playing page.

## [v0.4.7] — 2026-12-26
### Queue Stability & Buffet Home Engine
* **Fixed Now Playing Hijack Race Condition (`main.rs`):** Added a `user_selected_track` guard so background `bootstrap_profile` syncs never overwrite the user's active queue or reset `current_idx` after playback starts.
* **Buffet Home Curation:** Added live **Discovered for You** similar-genre recommendations seeded by recent listening history, sampled user YouTube playlists into **Quick picks**, and deduplicated top **Listen again** tracks from **Quick picks**.

## [v0.4.5 – v0.4.6] — 2026-12-26
### Platform Launcher, In-App Auto-Updater & Multi-Format Installers
* **Multi-Platform Launcher Screen:** Restored the startup **Platform Launcher** featuring **YouTube Music** (Active) alongside upcoming **Spotify**, **Apple Music**, and **Amazon Music** cards, with a persisted **"Remember my choice on future launches"** option.
* **In-App GitHub Auto-Updater (`updater.rs`):** Added automatic GitHub Release update checking with a top-bar notification (`An update is available (vX.Y.Z). Update and Relaunch.`) and self-updating binary swap on Windows.
* **Full Release Packaging (`build-windows.yml`):** Automated publishing of portable `.zip`, Windows `.msi`, NSIS `-setup.exe`, and standalone `freq.exe` directly to GitHub Releases.

## [v0.4.3 – v0.4.4] — 2026-12-26
### Cloud Build Optimization & Lyrics Stage Overhaul
* **Faster GitHub Actions Builds (`Cargo.toml`, `build-windows.yml`):** Aligned `tao` (`0.33`) and `wry` (`0.51`) with Tauri v2 to eliminate duplicate Windows/WebView2 crate compilation, enabled `shared-key: "freq-windows"` Rust caching, and split release optimization profiles to cut cloud builds from ~9 minutes down to ~1.5 minutes.
* **Lyrics Stage Viewport & Full Transport Bar (`app.js`, `styles.css`, `index.html`):** Fixed `scrollIntoView()` shifting the entire Lyrics Stage viewport and creating an empty bottom gap; replaced the mini center pill with the full Home transport bar (scrub bar, Like/Dislike, Add to Playlist, volume, shuffle, repeat) and stripped `- Topic` / `Suggested • ...` clutter.

## [v0.4.0 – v0.4.2] — 2026-12-26
### Tauri v2 Architecture Migration
* **Native Rust + Tauri v2 Rewrite:** Migrated FREQ from `eframe`/`egui` to a lightweight **Tauri v2** Rust backend with a zero-node HTML/CSS/ES6 JavaScript frontend, headless WebView2 audio engine (`--engine`), Google OAuth + YouTube Premium session sync, LRCLIB synced lyrics, ListenBrainz Fresh Releases, and automated PowerShell + GitHub Actions deployment.
