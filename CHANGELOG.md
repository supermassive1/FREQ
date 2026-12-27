# FREQ Release Notes

All notable feature updates, visual improvements, and bug fixes for **FREQ**.

---

## [v0.4.37] — 2026-12-26
### Zero-Quota Music Graph Discovery, Playlist Editing, Minimalist Now Playing & 3D Living Winter Snow
* **Zero-Quota Music Graph Discovery Engine (MusicBrainz + ListenBrainz + Deezer):**
  * Whenever you play an artist, FREQ automatically builds a multi-source **Artist Scene Graph** combining **MusicBrainz** (exact sub-genres, band memberships, side projects & collaborators), **ListenBrainz** (real listener co-occurrence), and **Deezer** (related scene peers), then verifies every discovered artist resolves to real playable YouTube tracks and community playlists using **0 YouTube Data API daily search quota** (cached locally for 7 days).
  * **Quick Picks**, **Discovered for You**, **Mixed for You**, **Similar To**, **Community Playlists for You**, and **Vibe Radio** now dynamically adapt to the affiliated & listener-matched peers of the artist you're listening to—improving on YouTube Music's repetitive recommendations without ever burning daily API limits.
* **Right-Click Sidebar Playlist Rename:**
  * Right-click any playlist in the left sidebar to open a clean context menu and rename it on the spot—synced directly to your connected YouTube Music account and updated immediately across the sidebar and active playlist header.
* **Create a New Playlist from Thumbs-Up:**
  * Clicking the **Thumbs Up** button on the currently playing track now lets you name and create a brand-new YouTube playlist right inside the popup (with Private, Unlisted, or Public privacy) and immediately saves and likes the song into it.
* **Minimalist Now Playing Controls:**
  * Refined the **Like**, **Dislike**, **Playlist**, and **Similar Mix** controls in the Now Playing view into a sleek, compact action strip with crisp line icons, subtle hairline dividers, and active liked-state styling.
* **Balanced Quick Picks Grid:**
  * Redesigned the Home **Quick Picks** section into a compact, balanced 8-track responsive tile grid featuring hover play overlays, `Artist · Context` subtitles, right-aligned tabular durations, and hover-revealed **Like** and **Similar Mix** icon buttons that let you save or launch a mix without interrupting playback.
* **3D Living "Winter Snow ❄" Upgrade:**
  * **Layered Alpine Mountain Backdrop & Distant Cozy Cabin:** Moved the winter sky, traveling moon, and sculpted snow-capped mountains onto a dedicated background canvas behind the interface so peaks never clip through album artwork or cards—complete with a distant mountain cabin glowing with warm flickering window light and a chimney smokestack billowing wind-drifted smoke.
  * **Snowman, Winter-Bundled Bunny & Rare Owl Hangout:** A cartoon snowman stands on a deeper, cursor-sculptable snowbank resting cleanly above the bottom playback toolbar. The hopping snow bunny—wearing a knit winter beanie with both ears poking through and a matching scarf—leaps over or tumbles into the snowman. Every so often, the visiting snowy owl swoops down, scoops up the bunny, flies it to a perch on screen to sit side-by-side and hang out, and gently returns it safely to the snowbank.
  * **Snowy Owl Cloud Poofs, Corner-Drifting Ledge Snow & Search-Bar Icicles:** Whenever the snowy owl lands or takes flight, it kicks up a soft snow-cloud poof. Ledge snow resting on cards and panels now drifts gracefully off corners as spindrift in the wind, while growing, breaking icicles are kept exclusively on the search bar for a cleaner layout.
  * **Top-Bar Moon Phase & Local Weather:** Moved the **Moon Phase & Local Temperature** readout right beside the search bar so it stays clearly visible across every screen.

## [v0.4.36] — 2026-12-26
### Precision Lyrics Resync & Vibe-Locked Smart Radio
* **Precision Lyrics Sync & "Resync Lyrics" Button:**
  * Added a **Resync Lyrics** button right in the **Lyrics Stage** top bar (plus `-0.5s / 0.0s / +0.5s` timing offset controls in Stage Options) that re-syncs lyrics against LRCLIB and snaps the active highlight to your exact live playback position—without restarting or interrupting the song.
  * Automatically re-verifies LRCLIB with the track's **true YouTube duration** as soon as playback metadata loads, and runs a smooth real-time recursive clock sync loop while Lyrics Stage is open.
* **Vibe-Locked Smart Radio (Home & Search):**
  * Starting a song from **Home** or **Search** now launches a dedicated **Vibe Radio** station seeded by that song's artist, title, and your active search mood—instead of falling back to an unrelated saved playlist on Next.
  * Uses **zero-quota YouTube discovery** and automatically refills the queue as you approach the end so your current mood stays consistent indefinitely.

## [v0.4.35] — 2026-12-26
### 99.9% Uptime YouTube Search Optimization & Living Winter Snow Theme
* **99.9% Uptime Search & Quota Overhaul:**
  * Collapsed search bar requests from **3 YouTube search calls down to 1**, added an automatic **24-hour local search cache**, and built a seamless **zero-quota YouTube search fallback** so you never hit a `429 Rate Limit Exceeded` wall even if YouTube's daily search bucket runs out.
  * Switched Artist pages to use YouTube's uploads playlist (`channels.list` + `playlistItems.list`, **0 search calls**) and added a 12-hour freshness cache on Home discovery shelves so normal launches use **0 search calls**.
* **Living "Winter Snow ❄" Theme Upgrade:**
  * **Faster, Dynamic Snow & Album Art Drifts:** Livelier snowfall and sweeping wind gusts that pile directly on top of album artwork, search bar, active tabs, and the bottom playback bar.
  * **Hopping Snow Bunny & Winter Sky:** A cute animated cartoon snow bunny now occasionally hops across the snowbank above the playback bar (wiggling its ears and kicking up tiny snow puffs), joined by twinkling stars and occasional shooting stars.
  * **Real-Time Moon Phase & Local Weather:** Pulls your local weather automatically (no API key needed) and renders the **Moon in its exact current phase** in the top-right corner alongside a subtle local temperature & condition pill.

## [v0.4.34] — 2026-12-26
### Interactive "Winter Snow" Theme & Cleaner Import Playlist Naming
* **New "Winter Snow" Interactive Theme:** Select **Winter Snow** in **Settings → Themes & Stage Appearance** (or **Lyrics Stage → Options**) for a dreamy dark winter midnight palette with animated, lightweight snow pixels that drift on gentle wind gusts, pile up naturally on top of album artwork cards, your search bar, active tabs, and the bottom playback bar, and blow across drifts so snow never sits static.
* **Source-Based Imported Playlist Names:** Imported playlists now default cleanly to **Last.fm Import**, **Spotify Import**, **Apple Import**, or **CSV Import** (auto-detecting Last.fm/Spotify/Apple CSVs) instead of naming the playlist after the first imported artist.

## [v0.4.33] — 2026-12-26
### Smart Batched Discography Importer & Priority Artist/Genre Focus
* **Transparent YouTube Batching Alert:** When importing large libraries, FREQ clearly lets you know that YouTube enforces daily playlist limits (not FREQ), imports your first wave immediately, and **silently batches the remaining songs in the background over time**.
* **Start With Your Favorite Artist or Genre:** Click any of your detected top favorite artists—or type a preferred artist or genre—to move those songs straight to the front of the first import batch so what matters most to you lands in your playlist first.
* **Persistent Background Import Queue:** Remaining tracks are saved safely across app restarts and trickle into your YouTube playlist automatically, with live progress and **Run Next Batch Now** / **Cancel** controls in **Settings → Playlist Import & Transfer**.

## [v0.4.31] — 2026-12-26
### Compact Importer UI, New-Playlist Glow & Zero-Quota Track Matching
* **Viewport-Fitted Importer & Continue Button:** Redesigned the Playlist Importer window to fit comfortably inside the app viewport with a fixed header, smooth internal scrolling, and a dedicated **Continue to FREQ** confirmation button once your favorite artists are seeded or your playlist is created.
* **Subtle New-Playlist Glow:** Newly created playlists now appear in your sidebar and **Your Playlists** shelf with a soft, pulsing ambient glow until you open them—highlighting what's fresh without cluttered badges.
* **Zero-Quota YouTube Track Matching:** Upgraded playlist importing to match songs against your local library and YouTube's public search first—cutting YouTube Data API search quota usage to **zero** during imports so you don't burn through daily search limits.

## [v0.4.30] — 2026-12-26
### Launcher Fix & CSV Taste-Analyzer Playlist Importer
* **Fixed Onboarding Launcher Flow:** Resolved the bug where clicking a platform on the startup launcher stacked the cards into a single column and prevented entering the app. Clicking **YouTube Music** now cleanly advances to the **Import Your Playlists?** step and lets you continue straight into FREQ.
* **Multi-CSV Playlist Importer & Favorite Artist Analyzer:** Made **CSV Import** the primary import flow—upload one or multiple `.csv` exports (from Spotify/Exportify, Apple Music, or Last.fm) at once. FREQ aggregates play counts and playlist appearances across all files to rank your top favorite artists.
* **Seed Taste & Build Playlists Automatically:** Use your ranked favorite artists to instantly seed FREQ's Home recommendations and mixes, or save the imported playlist directly to your connected YouTube Google account. Accessible from onboarding, **Library**, and **Settings**.

## [v0.4.29] — 2026-12-26
### Free Playlist Importer (Spotify, Apple Music & Last.fm)
* **Onboarding Playlist Import Prompt:** New users are now asked right in the startup launcher whether they want to import existing playlists from **Spotify**, **Apple Music**, or **Last.fm** (with a one-click **Yes** or **No, Skip** choice).
* **Import Anytime from Settings:** Established users can launch the **Playlist Importer** anytime under **Settings → Playlist Import & Transfer**.
* **Direct YouTube Account Saving:** FREQ reads public Spotify/Apple Music playlist links, Last.fm profiles (Top Tracks, Loved, or Recent), or exported CSV/text tracklists, matches each song on YouTube, and creates the new playlist directly in your connected YouTube Google account—completely free.

## [v0.4.27] — 2026-12-26
### Branded Platform Launcher & New Geometric "F" App Icon
* **Branded Startup Launcher:** Redesigned the initial platform selection screen using the geometric **FREQ** wordmark, dark studio surfaces, crisp platform cards, and a cleaner footer toggle.
* **New Geometric "F" App Icon:** Replaced the old red play-button icon across the Windows taskbar, title bar, top header, and startup launcher with a clean geometric **F** monogram badge.

## [v0.4.26] — 2026-12-26
### New "FREQ Studio" Skin & Clean Geometric Wordmark
* **FREQ Studio Skin:** Added a brand-new **FREQ Studio** skin inspired by dark studio hardware—featuring deep matte charcoal surfaces, framed album cards, a crimson active-tab accent bar, and a centered playback bar with a bold crimson play button.
* **Clean Geometric FREQ Wordmark:** Styled the **FREQ** brand mark in crisp off-white geometric lettering with a clean, balanced **Q**.
* **Switch Skins in Settings & Stage Options:** Select **FREQ Studio** (or any of the 6 skins) from **Settings → Themes & Stage Appearance** or directly inside **Lyrics Stage → Options**.

## [v0.4.25] — 2026-12-26
### Keyboard Media Controls & Mute Button
* **Dedicated Media Key Support:** Your keyboard's **Play/Pause**, **Previous**, **Next**, and **Stop** buttons now control FREQ seamlessly—even when the app is minimized or in the background.
* **Keyboard Volume Knob & Mute:** When FREQ is your active window, turning your keyboard's volume knob or pressing **Volume Up / Down / Mute** adjusts FREQ's in-app volume directly (and switches back to normal Windows volume when you're in another app).
* **Clickable Mute Button:** Click the speaker icon next to the volume slider (or press **M**) to mute and unmute while remembering your previous volume level.

## [v0.4.23] — 2026-12-26
### Release Notes Polish & Modal Fix
* **Fixed "What's New" Close Controls:** Resolved an issue where clicking **Got It** or **✕** wouldn't close the update window. You can now dismiss it with the buttons, by clicking outside the card, or by pressing **Esc**.
* **Clearer Update Summaries:** Rewrote release notes to be concise and easy to scan—highlighting what changed for your listening experience without technical clutter.

## [v0.4.22] — 2026-12-26
### Reliable Volume Control & "What's New" Pop-Up
* **Consistent Volume Between Songs:** Fixed an issue where volume could jump back to 100% when switching tracks or mid-song. Your chosen volume level now stays locked from song to song.
* **What's New After Updates:** FREQ now shows a quick summary of new features and fixes the first time you launch after an update—even if you skipped a few versions. You can revisit it anytime in **Settings → View What's New**.

## [v0.4.18] — 2026-12-26
### Faster Update Notifications
* **Instant Update Alerts:** FREQ now alerts you wherever you are in the app as soon as a new version is ready to install.
* **Taskbar Notification:** Your Windows taskbar icon subtly highlights when a fresh update is waiting for you.

## [v0.4.17] — 2026-12-26
### Accurate Artist Artwork
* **Fixed Similar-Artist Covers:** Resolved an issue where unrelated album covers could appear on "Similar to" artist cards. Every recommended artist now shows matching artwork or a clean artist badge.

## [v0.4.16] — 2026-12-26
### Smarter Diagnostics
* **Easier-to-Read Logs:** Upgraded diagnostic logs with clear timestamps and session details so troubleshooting any issue is fast and straightforward.

## [v0.4.14] — 2026-12-26
### Home Screen Layout & Mix Variety
* **Promoted "Mixed for You":** Moved **Mixed for You** closer to the top of your Home screen, right under **Discovered for You**.
* **Fresh Artwork Across Shelves:** Removed repetitive covers under **More from** artist rows, cleaned up `- Topic` channel suffixes, and enabled one-click playback on **Community Playlists for You**.

## [v0.4.13] — 2026-12-26
### Smooth Auto-Advance & Volume Readout
* **In-Sync Auto-Advance:** Fixed an issue where the next song could start playing in the background without updating Now Playing or synced lyrics.
* **Live Volume Percentage:** Added a clear percentage indicator next to the volume slider and made dragging smooth and responsive on every screen.

## [v0.4.12] — 2026-12-26
### 5 Full-App Themes & Album Collages
* **5 Built-In Themes:** Switch between **FREQ Dark**, **FREQ OLED**, **Studio Light**, **Spotify Skin**, and **Apple Music Skin** in Settings or Lyrics Stage Options—complete with tailored layouts and accent colors.
* **2×2 Album-Art Collages:** Replaced blank placeholder tiles on lower Home shelves with crisp 2×2 album-art mosaics.

## [v0.4.10] — 2026-12-26
### Smarter Search, Balanced Now Playing & Comments
* **Album & Playlist Search:** Searching an artist plus an album name now surfaces matching **Albums & Playlists** right at the top so you can play the full tracklist in one click.
* **Balanced Now Playing Screen:** Aligned the Now Playing card, action buttons (**Like**, **Dislike**, **Add to Playlist**, **Similar Mix**), and **Up Next** queue cleanly at any window size.
* **YouTube Comments Support:** Added a one-click reconnect option to enable YouTube comments and automatic fallback to official music video comments when available.

## [v0.4.8 – v0.4.9] — 2026-12-26
### Personalized Discovery & Ranked Search
* **Smarter Recommendations:** FREQ now remembers your searches, taste seeds, and dislikes across sessions so your Home screen gets better over time.
* **Ranked Search Dropdown:** Live search results now show matching **Artists** and **Most Popular Songs** ranked by popularity.
* **Now Playing Glow & Comments:** Added a subtle sidebar glow when tracks change and a **Comments** feed on the Now Playing page.

## [v0.4.5 – v0.4.7] — 2026-12-26
### Platform Launcher, Auto-Updater & Queue Stability
* **Platform Launcher:** Added a clean startup launcher with a **"Remember my choice"** option.
* **One-Click Updates:** Added automatic update checks with a top-bar **Update and Relaunch** button.
* **Protected Playback Queue:** Background library syncs no longer interrupt or replace the song you're currently playing.

## [v0.4.0 – v0.4.4] — 2026-12-26
### Next-Generation FREQ Desktop App
* **Faster, Lighter Desktop Experience:** Rebuilt FREQ with a sleek modern interface, seamless background YouTube Music playback, synced **Lyrics Stage** with full playback controls, and **Fresh Releases** discovery.
