use crate::platform::Platform;
use directories::ProjectDirs;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::fs;
use std::path::PathBuf;
use std::time::{SystemTime, UNIX_EPOCH};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum ThemeMode {
    #[serde(alias = "StudioDark")]
    Ambient,
    FreqStudio,
    WinterSnow,
    IslandLife,
    Oled,
    Light,
    Spotify,
    AppleMusic,
    Kazaa,
    LimeWire,
    Napster,
}

impl Default for ThemeMode {
    fn default() -> Self {
        Self::Ambient
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum StageEffect {
    Blur,
    Pulse,
    Minimal,
}

impl Default for StageEffect {
    fn default() -> Self {
        Self::Blur
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum UiSkin {
    Glass,
    Minimal,
    HighContrast,
}

impl Default for UiSkin {
    fn default() -> Self {
        Self::Glass
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum LyricFont {
    Sans,
    Mono,
}

impl Default for LyricFont {
    fn default() -> Self {
        Self::Sans
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum FpsCap {
    Auto,
    Fps30,
    Fps60,
}

impl Default for FpsCap {
    fn default() -> Self {
        Self::Fps60
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TrackItem {
    pub id: String,
    pub video_id: String,
    pub title: String,
    pub artist: String,
    pub album: String,
    pub genre: String,
    pub thumbnail_url: String,
    pub duration_sec: u32,
    pub lyrics: Vec<(f32, String)>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct YouTubeAuthState {
    pub client_id: String,
    pub client_secret: String,
    pub access_token: String,
    pub refresh_token: String,
    pub expires_at_unix: u64,
    pub connected_account: String,
    #[serde(default)]
    pub account_handle: String,
    #[serde(default)]
    pub connected_email: String,
    #[serde(default)]
    pub email_scope_consented: bool,
    #[serde(default)]
    pub yt_session_connected: bool,
}

fn env_or_empty(key: &str) -> String {
    std::env::var(key)
        .ok()
        .map(|v| v.trim().to_string())
        .unwrap_or_default()
}

impl Default for YouTubeAuthState {
    fn default() -> Self {
        Self {
            client_id: env_or_empty("FREQ_YT_CLIENT_ID"),
            client_secret: env_or_empty("FREQ_YT_CLIENT_SECRET"),
            access_token: String::new(),
            refresh_token: String::new(),
            expires_at_unix: 0,
            connected_account: String::new(),
            account_handle: String::new(),
            connected_email: String::new(),
            email_scope_consented: false,
            yt_session_connected: false,
        }
    }
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct SpotifyAuthState {
    #[serde(default)]
    pub client_id: String,
    #[serde(default)]
    pub access_token: String,
    #[serde(default)]
    pub refresh_token: String,
    #[serde(default)]
    pub expires_at_unix: u64,
    #[serde(default)]
    pub connected_account: String,
    #[serde(default)]
    pub spotify_user_id: String,
    #[serde(default)]
    pub connected_email: String,
    #[serde(default)]
    pub email_scope_consented: bool,
    #[serde(default)]
    pub product: String,
    #[serde(default)]
    pub playlists_count: usize,
    #[serde(default)]
    pub saved_tracks_count: usize,
    #[serde(default)]
    pub session_connected: bool,
    #[serde(default)]
    pub session_consent_accepted: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SpotifyTrackItem {
    pub id: String,
    #[serde(default)]
    pub spotify_uri: String,
    pub title: String,
    pub artist: String,
    #[serde(default)]
    pub album: String,
    #[serde(default)]
    pub genre: String,
    #[serde(default)]
    pub thumbnail_url: String,
    #[serde(default)]
    pub duration_sec: u32,
    #[serde(default)]
    pub preview_url: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SpotifyImportedPlaylist {
    pub id: String,
    pub title: String,
    #[serde(default)]
    pub source_url: String,
    #[serde(default)]
    pub cover_url: String,
    #[serde(default)]
    pub tracks: Vec<SpotifyTrackItem>,
    #[serde(default)]
    pub imported_at: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PlaylistFolder {
    pub id: String,
    pub name: String,
    #[serde(default)]
    pub playlist_ids: Vec<String>,
}

fn default_scrobble_duration() -> u32 {
    210
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ScrobbleEntry {
    pub platform: Platform,
    pub title: String,
    pub artist: String,
    pub album: String,
    pub genres: Vec<String>,
    pub timestamp: u64,
    #[serde(default)]
    pub video_id: String,
    #[serde(default)]
    pub thumbnail_url: String,
    #[serde(default = "default_scrobble_duration")]
    pub duration_sec: u32,
}

fn default_true() -> bool {
    true
}


#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SearchHistoryEntry {
    pub query: String,
    pub timestamp: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CachedCommunityPlaylist {
    pub id: String,
    pub title: String,
    pub channel: String,
    pub thumbnail_url: String,
    pub seed_label: String,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct CachedBuffet {
    #[serde(default)]
    pub updated_at: u64,
    #[serde(default)]
    pub community_playlists: Vec<CachedCommunityPlaylist>,
    #[serde(default)]
    pub discovered_tracks: Vec<TrackItem>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct CachedArtistGraph {
    #[serde(default)]
    pub artist: String,
    #[serde(default)]
    pub mbid: String,
    #[serde(default)]
    pub genres: Vec<String>,
    #[serde(default)]
    pub related_artists: Vec<String>,
    #[serde(default)]
    pub affiliated_artists: Vec<String>,
    #[serde(default)]
    pub youtube_verified_tracks: Vec<TrackItem>,
    #[serde(default)]
    pub community_playlists: Vec<CachedCommunityPlaylist>,
    #[serde(default)]
    pub updated_at: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PendingPlaylistTrack {
    pub artist: String,
    pub title: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PendingPlaylistBatch {
    pub playlist_id: String,
    pub playlist_title: String,
    #[serde(default)]
    pub priority_focus: String,
    #[serde(default)]
    pub remaining_tracks: Vec<PendingPlaylistTrack>,
    #[serde(default)]
    pub total_tracks: usize,
    #[serde(default)]
    pub completed_tracks: usize,
    #[serde(default)]
    pub next_run_after_unix: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct FreqProfileStore {
    pub default_platform: Option<Platform>,
    pub theme_mode: ThemeMode,
    pub stage_effect: StageEffect,
    pub lyric_glow: bool,
    pub lyric_font_size: f32,
    pub volume: f32,
    #[serde(default)]
    pub debug_logging: bool,
    #[serde(default)]
    pub onboarding_dismissed: bool,
    #[serde(default)]
    pub show_stage_player: bool,
    #[serde(default)]
    pub ui_skin: UiSkin,
    #[serde(default)]
    pub lyric_font: LyricFont,
    #[serde(default)]
    pub ui_font: String,
    #[serde(default)]
    pub weather_region: String,
    #[serde(default)]
    pub display_name: String,
    #[serde(default)]
    pub fps_cap: FpsCap,
    #[serde(default = "default_true")]
    pub word_highlight: bool,
    #[serde(default = "default_true")]
    pub show_stage_playback_bar: bool,
    #[serde(default = "default_true")]
    pub show_stage_queue_history: bool,
    #[serde(default)]
    pub remember_platform: bool,
    #[serde(default)]
    pub github_token: String,
    pub yt_auth: YouTubeAuthState,
    #[serde(default)]
    pub spotify_auth: SpotifyAuthState,
    #[serde(default)]
    pub spotify_playlists: Vec<SpotifyImportedPlaylist>,
    #[serde(default)]
    pub spotify_liked_tracks: Vec<SpotifyTrackItem>,
    #[serde(default)]
    pub last_youtube_theme: Option<ThemeMode>,
    pub scrobbles: Vec<ScrobbleEntry>,
    pub artist_counts: HashMap<String, u64>,
    pub genre_counts: HashMap<String, u64>,
    #[serde(default)]
    pub search_history: Vec<SearchHistoryEntry>,
    #[serde(default)]
    pub taste_seeds: Vec<String>,
    #[serde(default)]
    pub disliked_video_ids: Vec<String>,
    #[serde(default)]
    pub suppressed_artists: Vec<String>,
    #[serde(default)]
    pub cached_buffet: CachedBuffet,
    #[serde(default)]
    pub taste_onboarding_done: bool,
    #[serde(default)]
    pub last_seen_version: String,
    #[serde(default)]
    pub playlist_import_onboarding_done: bool,
    #[serde(default)]
    pub pending_import_batches: Vec<PendingPlaylistBatch>,
    #[serde(default)]
    pub artist_graphs: HashMap<String, CachedArtistGraph>,
    #[serde(default)]
    pub unlocked_achievements: HashMap<String, u64>,
    #[serde(default)]
    pub playlists_created_count: u32,
    #[serde(default)]
    pub lyrics_stage_opens: u32,
    #[serde(default)]
    pub cabin_visits_triggered: u32,
    #[serde(default)]
    pub playlist_folders: Vec<PlaylistFolder>,
}

impl Default for FreqProfileStore {
    fn default() -> Self {
        Self {
            default_platform: Some(Platform::YouTubeMusic),
            theme_mode: ThemeMode::Ambient,
            stage_effect: StageEffect::Blur,
            lyric_glow: true,
            lyric_font_size: 26.0,
            volume: 0.75,
            debug_logging: false,
            onboarding_dismissed: false,
            show_stage_player: false,
            ui_skin: UiSkin::Glass,
            lyric_font: LyricFont::Sans,
            ui_font: String::new(),
            weather_region: String::new(),
            display_name: String::new(),
            fps_cap: FpsCap::Fps60,
            word_highlight: true,
            show_stage_playback_bar: true,
            show_stage_queue_history: true,
            remember_platform: false,
            github_token: String::new(),
            yt_auth: YouTubeAuthState::default(),
            spotify_auth: SpotifyAuthState::default(),
            spotify_playlists: Vec::new(),
            spotify_liked_tracks: Vec::new(),
            last_youtube_theme: None,
            scrobbles: Vec::new(),
            artist_counts: HashMap::new(),
            genre_counts: HashMap::new(),
            search_history: Vec::new(),
            taste_seeds: Vec::new(),
            disliked_video_ids: Vec::new(),
            suppressed_artists: Vec::new(),
            cached_buffet: CachedBuffet::default(),
            taste_onboarding_done: false,
            last_seen_version: String::new(),
            playlist_import_onboarding_done: false,
            pending_import_batches: Vec::new(),
            artist_graphs: HashMap::new(),
            unlocked_achievements: HashMap::new(),
            playlists_created_count: 0,
            lyrics_stage_opens: 0,
            cabin_visits_triggered: 0,
            playlist_folders: Vec::new(),
        }
    }
}

impl FreqProfileStore {
    pub fn store_path() -> Result<PathBuf, String> {
        let proj = ProjectDirs::from("io", "FREQ", "FREQ")
            .ok_or_else(|| "Unable to locate application data directory".to_string())?;
        let dir = proj.data_dir();
        fs::create_dir_all(dir).map_err(|e| e.to_string())?;
        Ok(dir.join("freq-profile.json"))
    }

    pub fn is_garbage_genre(raw: &str) -> bool {
        let low = raw.trim().to_lowercase();
        if low.len() < 2 {
            return true;
        }
        matches!(
            low.as_str(),
            "youtube music"
                | "youtube"
                | "yt music"
                | "ytm"
                | "spotify"
                | "apple music"
                | "music"
                | "general"
                | "unknown"
                | "all"
                | "other"
                | "misc"
                | "liked music"
                | "queue"
                | "official audio"
                | "official video"
                | "audio"
                | "video"
                | "single"
                | "album"
                | "song"
                | "songs"
                | "track"
        )
    }

    pub fn sanitize_genres(genres: Vec<String>) -> Vec<String> {
        let mut out: Vec<String> = Vec::new();
        let mut seen: std::collections::HashSet<String> = std::collections::HashSet::new();
        for g in genres {
            let trimmed = g.trim();
            if Self::is_garbage_genre(trimmed) {
                continue;
            }
            let key = trimmed.to_lowercase();
            if seen.insert(key) {
                out.push(trimmed.to_string());
            }
        }
        out
    }

    pub fn rebuild_genre_counts(&mut self) {
        self.genre_counts.clear();
        for sc in &self.scrobbles {
            for g in &sc.genres {
                let trimmed = g.trim();
                if !Self::is_garbage_genre(trimmed) {
                    *self.genre_counts.entry(trimmed.to_string()).or_insert(0) += 1;
                }
            }
        }
    }

    pub fn load() -> Self {
        let mut store: Self = Self::store_path()
            .ok()
            .and_then(|p| fs::read_to_string(p).ok())
            .and_then(|s| serde_json::from_str(&s).ok())
            .unwrap_or_default();

        if store.yt_auth.client_id.trim().is_empty() {
            store.yt_auth.client_id = env_or_empty("FREQ_YT_CLIENT_ID");
        }
        if store.yt_auth.client_secret.trim().is_empty() {
            store.yt_auth.client_secret = env_or_empty("FREQ_YT_CLIENT_SECRET");
        }

        // Clean any legacy "YouTube Music" / placeholder genres from saved scrobbles & taste seeds
        let mut cleaned_any = false;
        for sc in &mut store.scrobbles {
            let cleaned = Self::sanitize_genres(sc.genres.clone());
            if cleaned != sc.genres {
                sc.genres = cleaned;
                cleaned_any = true;
            }
        }
        let cleaned_seeds = Self::sanitize_genres(store.taste_seeds.clone());
        if cleaned_seeds != store.taste_seeds {
            store.taste_seeds = cleaned_seeds;
            cleaned_any = true;
        }
        store.rebuild_genre_counts();
        if cleaned_any {
            let _ = store.save();
        }

        store
    }

    pub fn save(&self) -> Result<(), String> {
        let path = Self::store_path()?;
        let data = serde_json::to_string(self).map_err(|e| e.to_string())?;
        let tmp_path = path.with_extension("json.tmp");
        if fs::write(&tmp_path, &data).is_ok() {
            if fs::rename(&tmp_path, &path).is_ok() {
                return Ok(());
            }
            let _ = fs::remove_file(&tmp_path);
        }
        fs::write(path, data).map_err(|e| e.to_string())
    }

    pub fn record_play(
        &mut self,
        platform: Platform,
        title: String,
        artist: String,
        album: String,
        genres: Vec<String>,
        video_id: String,
        thumbnail_url: String,
        duration_sec: u32,
    ) -> Result<(), String> {
        let timestamp = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|d| d.as_secs())
            .unwrap_or(0);

        let clean_genres = Self::sanitize_genres(genres);
        let safe_duration = if (20..=7200).contains(&duration_sec) {
            duration_sec
        } else {
            default_scrobble_duration()
        };

        if !artist.trim().is_empty() {
            *self.artist_counts.entry(artist.trim().to_string()).or_insert(0) += 1;
        }
        for genre in &clean_genres {
            *self.genre_counts.entry(genre.clone()).or_insert(0) += 1;
        }

        self.scrobbles.push(ScrobbleEntry {
            platform,
            title,
            artist,
            album,
            genres: clean_genres,
            timestamp,
            video_id,
            thumbnail_url,
            duration_sec: safe_duration,
        });

        self.save()
    }

    pub fn record_search(&mut self, query: &str, now_unix: u64) {
        let q = query.trim();
        if q.len() < 2 {
            return;
        }
        self.search_history.retain(|e| !e.query.eq_ignore_ascii_case(q));
        self.search_history.push(SearchHistoryEntry {
            query: q.to_string(),
            timestamp: now_unix,
        });
        if self.search_history.len() > 60 {
            let drain_n = self.search_history.len() - 60;
            self.search_history.drain(0..drain_n);
        }
    }

    pub fn record_dislike(&mut self, video_id: &str, artist: &str) {
        let vid = video_id.trim();
        if !vid.is_empty() && !self.disliked_video_ids.iter().any(|x| x.eq_ignore_ascii_case(vid)) {
            self.disliked_video_ids.push(vid.to_string());
        }
        let a = artist.trim();
        if !a.is_empty() && !a.eq_ignore_ascii_case("YouTube Music") {
            let count = self.disliked_video_ids.len();
            if count > 200 {
                self.disliked_video_ids.drain(0..(count - 200));
            }
        }
    }
}
