use crate::storage::{TrackItem, YouTubeAuthState};
use serde::{Deserialize, Serialize};
use std::process::Command;
use std::time::{SystemTime, UNIX_EPOCH};

#[derive(Debug, Clone, Serialize)]
pub struct YouTubePlaylistSummary {
    pub id: String,
    pub title: String,
    pub item_count: u32,
}

#[derive(Debug, Clone, Serialize)]
pub struct SubscribedArtist {
    pub name: String,
    pub channel_id: String,
    pub thumbnail_url: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct FreshRelease {
    pub artist: String,
    pub release_name: String,
    pub release_date: String,
    pub release_type: String,
    pub thumbnail_url: String,
    pub matched_taste: bool,
}

pub fn decode_html_entities(input: &str) -> String {
    input
        .replace("&amp;", "&")
        .replace("&#39;", "'")
        .replace("&apos;", "'")
        .replace("&quot;", "\"")
        .replace("&lt;", "<")
        .replace("&gt;", ">")
        .trim()
        .to_string()
}

pub fn clean_artist_name(raw: &str) -> String {
    let decoded = decode_html_entities(raw);
    let cleaned = decoded
        .trim_end_matches(" - Topic")
        .trim_end_matches(" - topic")
        .trim();
    if cleaned.is_empty() {
        "YouTube Music".to_string()
    } else {
        cleaned.to_string()
    }
}

pub fn upgrade_artwork_url(url: &str, video_id: &str) -> String {
    let trimmed = url.trim();
    if !trimmed.is_empty() {
        if trimmed.contains("ytimg.com/vi/")
            && (trimmed.ends_with("/default.jpg") || trimmed.ends_with("/mqdefault.jpg"))
        {
            if let Some(pos) = trimmed.rfind('/') {
                return format!("{}/hqdefault.jpg", &trimmed[..pos]);
            }
        }
        return trimmed.to_string();
    }
    let vid = video_id.trim();
    if !vid.is_empty() {
        return format!("https://i.ytimg.com/vi/{vid}/hqdefault.jpg");
    }
    String::new()
}

#[derive(Deserialize)]
struct TokenResponse {
    access_token: String,
    expires_in: Option<u64>,
    refresh_token: Option<String>,
}

#[derive(Deserialize)]
struct PlaylistListResponse {
    items: Option<Vec<PlaylistResource>>,
}

#[derive(Deserialize)]
struct PlaylistResource {
    id: String,
    snippet: PlaylistSnippet,
    #[serde(rename = "contentDetails")]
    content_details: Option<PlaylistContentDetails>,
}

#[derive(Deserialize)]
struct PlaylistSnippet {
    title: String,
    #[serde(rename = "channelTitle")]
    channel_title: Option<String>,
}

#[derive(Deserialize)]
struct PlaylistContentDetails {
    #[serde(rename = "itemCount")]
    item_count: Option<u32>,
}

#[derive(Deserialize)]
struct PlaylistItemsResponse {
    items: Option<Vec<PlaylistItemResource>>,
}

#[derive(Deserialize)]
struct PlaylistItemResource {
    id: String,
    snippet: PlaylistItemSnippet,
}

#[derive(Deserialize)]
struct ThumbnailEntry {
    url: String,
}

#[derive(Deserialize)]
struct ThumbnailsMap {
    high: Option<ThumbnailEntry>,
    medium: Option<ThumbnailEntry>,
    default: Option<ThumbnailEntry>,
}

impl ThumbnailsMap {
    fn best_url(&self) -> String {
        if let Some(t) = &self.high {
            if !t.url.trim().is_empty() {
                return t.url.clone();
            }
        }
        if let Some(t) = &self.medium {
            if !t.url.trim().is_empty() {
                return t.url.clone();
            }
        }
        if let Some(t) = &self.default {
            if !t.url.trim().is_empty() {
                return t.url.clone();
            }
        }
        String::new()
    }
}

#[derive(Deserialize)]
struct PlaylistItemSnippet {
    title: String,
    #[serde(rename = "videoOwnerChannelTitle")]
    video_owner_channel_title: Option<String>,
    #[serde(rename = "resourceId")]
    resource_id: Option<ResourceId>,
    thumbnails: Option<ThumbnailsMap>,
}

#[derive(Deserialize)]
struct ResourceId {
    #[serde(rename = "videoId")]
    video_id: Option<String>,
}

#[derive(Deserialize)]
struct SearchListResponse {
    items: Option<Vec<SearchResultItem>>,
}

#[derive(Deserialize)]
struct SearchResultItem {
    id: SearchResultId,
    snippet: SearchResultSnippet,
}

#[derive(Deserialize)]
struct SearchResultId {
    #[serde(rename = "videoId")]
    video_id: Option<String>,
}

#[derive(Deserialize)]
struct SearchResultSnippet {
    title: String,
    #[serde(rename = "channelTitle")]
    channel_title: Option<String>,
    thumbnails: Option<ThumbnailsMap>,
}

fn http_agent() -> ureq::Agent {
    ureq::AgentBuilder::new()
        .timeout(std::time::Duration::from_secs(12))
        .user_agent(&format!("FREQ/{} (Windows)", env!("CARGO_PKG_VERSION")))
        .build()
}

fn format_ureq_err(context: &str, err: ureq::Error) -> String {
    match err {
        ureq::Error::Status(403, _) => {
            "YouTube write permission required — open Connect Account and click 'Reconnect Google OAuth' once.".to_string()
        }
        ureq::Error::Status(code, resp) => {
            let body = resp.into_string().unwrap_or_default();
            format!("{context} ({code}): {body}")
        }
        ureq::Error::Transport(t) => format!("{context}: {t}"),
    }
}

pub fn now_unix_secs() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

pub fn open_folder_in_file_manager(path: &std::path::Path) -> Result<(), String> {
    #[cfg(target_os = "windows")]
    {
        Command::new("explorer")
            .arg(path)
            .spawn()
            .map_err(|e| format!("Failed to open Explorer: {e}"))?;
        return Ok(());
    }
    #[cfg(target_os = "macos")]
    {
        Command::new("open")
            .arg(path)
            .spawn()
            .map_err(|e| format!("Failed to open Finder: {e}"))?;
        return Ok(());
    }
    #[cfg(all(unix, not(target_os = "macos")))]
    {
        Command::new("xdg-open")
            .arg(path)
            .spawn()
            .map_err(|e| format!("Failed to open file manager: {e}"))?;
        return Ok(());
    }
}

pub fn open_external_url(url: &str) -> Result<(), String> {
    #[cfg(target_os = "windows")]
    let res = Command::new("rundll32")
        .args(["url.dll,FileProtocolHandler", url])
        .spawn();

    #[cfg(target_os = "macos")]
    let res = Command::new("open").arg(url).spawn();

    #[cfg(target_os = "linux")]
    let res = Command::new("xdg-open").arg(url).spawn();

    res.map(|_| ()).map_err(|e| e.to_string())
}

fn extract_query_param(target: &str, key: &str) -> Option<String> {
    let query = target.split('?').nth(1)?;
    for pair in query.split('&') {
        let mut parts = pair.splitn(2, '=');
        let k = parts.next()?;
        let v = parts.next().unwrap_or("");
        if k == key {
            return Some(urlencoding::decode(v).ok()?.into_owned());
        }
    }
    None
}

pub fn run_oauth_loopback_flow(client_id: String, client_secret: String) -> Result<(String, String, u64, String), String> {
    let server = tiny_http::Server::http("127.0.0.1:0").map_err(|e| format!("Local callback server error: {e}"))?;
    let port = server.server_addr().to_ip().map(|a| a.port()).ok_or_else(|| "Unable to read local callback port".to_string())?;
    let redirect_uri = format!("http://127.0.0.1:{port}/callback");

    let scope = "https://www.googleapis.com/auth/youtube";
    let csrf_state = {
        use std::collections::hash_map::DefaultHasher;
        use std::hash::{Hash, Hasher};
        let mut h = DefaultHasher::new();
        now_unix_secs().hash(&mut h);
        std::process::id().hash(&mut h);
        (&redirect_uri as *const String as usize).hash(&mut h);
        format!("freq_{:016x}", h.finish())
    };

    let auth_url = format!(
        "https://accounts.google.com/o/oauth2/v2/auth?client_id={}&redirect_uri={}&response_type=code&scope={}&state={}&access_type=offline&prompt=consent",
        urlencoding::encode(&client_id),
        urlencoding::encode(&redirect_uri),
        urlencoding::encode(scope),
        urlencoding::encode(&csrf_state),
    );

    open_external_url(&auth_url)?;

    let mut auth_code: Option<String> = None;
    for request in server.incoming_requests() {
        let url_str = request.url().to_string();
        if url_str.starts_with("/callback") {
            let returned_state = extract_query_param(&url_str, "state");
            if returned_state.as_deref() == Some(csrf_state.as_str()) {
                auth_code = extract_query_param(&url_str, "code");
            }
            let body = if auth_code.is_some() {
                "<html><body style='background:#08090d;color:#fff;font-family:sans-serif;padding:40px'><h2>FREQ Connected to YouTube Music</h2><p>You can close this browser tab and return to FREQ.</p></body></html>"
            } else {
                "<html><body style='background:#08090d;color:#fff;font-family:sans-serif;padding:40px'><h2>FREQ Sign-In Incomplete</h2><p>No authorization code was received.</p></body></html>"
            };
            let resp = tiny_http::Response::from_string(body)
                .with_header(tiny_http::Header::from_bytes(&b"Content-Type"[..], &b"text/html; charset=utf-8"[..]).unwrap());
            let _ = request.respond(resp);
            break;
        }
    }

    let code = auth_code.ok_or_else(|| "Google sign-in did not return an authorization code".to_string())?;

    let agent = http_agent();
    let mut params: Vec<(&str, &str)> = vec![
        ("code", code.as_str()),
        ("client_id", client_id.as_str()),
        ("redirect_uri", redirect_uri.as_str()),
        ("grant_type", "authorization_code"),
    ];
    if !client_secret.trim().is_empty() {
        params.push(("client_secret", client_secret.as_str()));
    }

    let token_resp = agent
        .post("https://oauth2.googleapis.com/token")
        .send_form(&params)
        .map_err(|e| format_ureq_err("Google token endpoint error", e))?;

    let parsed: TokenResponse = token_resp
        .into_json()
        .map_err(|e| format!("Invalid token JSON: {e}"))?;
    let access_token = parsed.access_token;
    let refresh_token = parsed.refresh_token.unwrap_or_default();
    let expires_in = parsed.expires_in.unwrap_or(3600);

    let mut account_label = "Connected YouTube Account".to_string();
    if let Ok(pl_resp) = agent
        .get("https://www.googleapis.com/youtube/v3/playlists?part=snippet&mine=true&maxResults=1")
        .set("Authorization", &format!("Bearer {access_token}"))
        .call()
    {
        if let Ok(pl_json) = pl_resp.into_json::<PlaylistListResponse>() {
            if let Some(first) = pl_json.items.and_then(|v| v.into_iter().next()) {
                if let Some(ch) = first.snippet.channel_title {
                    if !ch.trim().is_empty() {
                        account_label = decode_html_entities(&ch);
                    }
                }
            }
        }
    }

    Ok((access_token, refresh_token, expires_in, account_label))
}

pub fn ensure_valid_access_token(auth: &mut YouTubeAuthState) -> Result<String, String> {
    let now = now_unix_secs();
    if !auth.access_token.is_empty() && now + 60 < auth.expires_at_unix {
        return Ok(auth.access_token.clone());
    }
    if auth.refresh_token.is_empty() || auth.client_id.is_empty() {
        return Err("Sign in with Google first to authorize YouTube Music account access.".to_string());
    }

    let agent = http_agent();
    let mut params: Vec<(&str, &str)> = vec![
        ("refresh_token", auth.refresh_token.as_str()),
        ("client_id", auth.client_id.as_str()),
        ("grant_type", "refresh_token"),
    ];
    if !auth.client_secret.trim().is_empty() {
        params.push(("client_secret", auth.client_secret.as_str()));
    }

    let resp = agent
        .post("https://oauth2.googleapis.com/token")
        .send_form(&params)
        .map_err(|e| format_ureq_err("Token refresh error", e))?;

    let parsed: TokenResponse = resp
        .into_json()
        .map_err(|e| format!("Refresh JSON error: {e}"))?;
    auth.access_token = parsed.access_token.clone();
    auth.expires_at_unix = now + parsed.expires_in.unwrap_or(3600);
    Ok(auth.access_token.clone())
}

pub fn add_video_to_youtube_playlist(
    access_token: &str,
    playlist_id: &str,
    video_id: &str,
) -> Result<(), String> {
    let payload = serde_json::json!({
        "snippet": {
            "playlistId": playlist_id,
            "resourceId": {
                "kind": "youtube#video",
                "videoId": video_id
            }
        }
    });
    http_agent()
        .post("https://www.googleapis.com/youtube/v3/playlistItems?part=snippet")
        .set("Authorization", &format!("Bearer {access_token}"))
        .send_json(payload)
        .map_err(|e| format_ureq_err("YouTube playlist add failed", e))?;
    Ok(())
}

pub fn rate_youtube_video(access_token: &str, video_id: &str, rating: &str) -> Result<(), String> {
    let url = format!(
        "https://www.googleapis.com/youtube/v3/videos/rate?id={}&rating={}",
        urlencoding::encode(video_id),
        urlencoding::encode(rating)
    );
    http_agent()
        .post(&url)
        .set("Authorization", &format!("Bearer {access_token}"))
        .set("Content-Length", "0")
        .call()
        .map_err(|e| format_ureq_err("YouTube rating failed", e))?;
    Ok(())
}

pub fn fetch_user_playlists(token: &str) -> Result<Vec<YouTubePlaylistSummary>, String> {
    let resp = http_agent()
        .get("https://www.googleapis.com/youtube/v3/playlists?part=snippet,contentDetails&mine=true&maxResults=25")
        .set("Authorization", &format!("Bearer {token}"))
        .call()
        .map_err(|e| format_ureq_err("YouTube playlists API error", e))?;

    let data: PlaylistListResponse = resp.into_json().map_err(|e| format!("Playlists parse error: {e}"))?;
    let items = data.items.unwrap_or_default();
    Ok(items
        .into_iter()
        .map(|p| YouTubePlaylistSummary {
            id: p.id,
            title: decode_html_entities(&p.snippet.title),
            item_count: p.content_details.and_then(|c| c.item_count).unwrap_or(0),
        })
        .collect())
}

pub fn fetch_playlist_tracks(token: &str, playlist_id: &str) -> Result<Vec<TrackItem>, String> {
    let url = format!(
        "https://www.googleapis.com/youtube/v3/playlistItems?part=snippet&playlistId={}&maxResults=25",
        urlencoding::encode(playlist_id)
    );
    let resp = http_agent()
        .get(&url)
        .set("Authorization", &format!("Bearer {token}"))
        .call()
        .map_err(|e| format_ureq_err("YouTube playlistItems API error", e))?;

    let data: PlaylistItemsResponse = resp.into_json().map_err(|e| format!("Playlist items parse error: {e}"))?;
    let items = data.items.unwrap_or_default();

    let tracks: Vec<TrackItem> = items
        .into_iter()
        .filter_map(|it| {
            let title = decode_html_entities(&it.snippet.title);
            if title == "Private video" || title == "Deleted video" {
                return None;
            }
            let artist = it
                .snippet
                .video_owner_channel_title
                .as_deref()
                .map(clean_artist_name)
                .unwrap_or_else(|| "YouTube Music".to_string());
            let video_id = it
                .snippet
                .resource_id
                .and_then(|r| r.video_id)
                .unwrap_or_default();
            let raw_thumb = it
                .snippet
                .thumbnails
                .map(|t| t.best_url())
                .unwrap_or_default();
            let thumbnail_url = upgrade_artwork_url(&raw_thumb, &video_id);
            Some(TrackItem {
                id: it.id,
                video_id,
                title,
                artist,
                album: "YouTube Music Playlist".to_string(),
                genre: "YouTube Music".to_string(),
                thumbnail_url,
                duration_sec: 210,
                lyrics: Vec::new(),
            })
        })
        .collect();

    if tracks.is_empty() {
        return Err("Selected playlist returned no items.".to_string());
    }
    Ok(tracks)
}

#[derive(Deserialize)]
struct SubscriptionListResponse {
    items: Option<Vec<SubscriptionItem>>,
}

#[derive(Deserialize)]
struct SubscriptionItem {
    snippet: SubscriptionSnippet,
}

#[derive(Deserialize)]
struct SubscriptionSnippet {
    title: String,
    #[serde(rename = "resourceId")]
    resource_id: Option<SubResourceId>,
    thumbnails: Option<ThumbnailsMap>,
}

#[derive(Deserialize)]
struct SubResourceId {
    #[serde(rename = "channelId")]
    channel_id: Option<String>,
}

#[derive(Deserialize)]
struct LikedVideosResponse {
    items: Option<Vec<LikedVideoItem>>,
}

#[derive(Deserialize)]
struct LikedVideoItem {
    id: String,
    snippet: LikedVideoSnippet,
}

#[derive(Deserialize)]
struct LikedVideoSnippet {
    title: String,
    #[serde(rename = "channelTitle")]
    channel_title: Option<String>,
    #[serde(rename = "categoryId")]
    category_id: Option<String>,
    thumbnails: Option<ThumbnailsMap>,
}

#[derive(Deserialize)]
struct ListenBrainzFreshResponse {
    payload: Option<ListenBrainzFreshPayload>,
}

#[derive(Deserialize)]
struct ListenBrainzFreshPayload {
    releases: Option<Vec<ListenBrainzReleaseItem>>,
}

#[derive(Deserialize)]
struct ListenBrainzReleaseItem {
    artist_credit_name: Option<String>,
    release_name: Option<String>,
    release_date: Option<String>,
    release_group_primary_type: Option<String>,
    release_mbid: Option<String>,
    caa_release_mbid: Option<String>,
}

pub fn fetch_subscribed_artists(token: &str) -> Result<Vec<SubscribedArtist>, String> {
    let url = "https://www.googleapis.com/youtube/v3/subscriptions?part=snippet&mine=true&maxResults=25";
    let resp = http_agent()
        .get(url)
        .set("Authorization", &format!("Bearer {token}"))
        .call()
        .map_err(|e| format_ureq_err("YouTube subscriptions API error", e))?;

    let data: SubscriptionListResponse = resp
        .into_json()
        .map_err(|e| format!("Subscriptions parse error: {e}"))?;

    let artists = data
        .items
        .unwrap_or_default()
        .into_iter()
        .map(|it| SubscribedArtist {
            name: clean_artist_name(&it.snippet.title),
            channel_id: it
                .snippet
                .resource_id
                .and_then(|r| r.channel_id)
                .unwrap_or_default(),
            thumbnail_url: it
                .snippet
                .thumbnails
                .map(|t| t.best_url())
                .unwrap_or_default(),
        })
        .collect();

    Ok(artists)
}

pub fn fetch_liked_music(token: &str) -> Result<Vec<TrackItem>, String> {
    let url = "https://www.googleapis.com/youtube/v3/videos?part=snippet&myRating=like&maxResults=25";
    let resp = http_agent()
        .get(url)
        .set("Authorization", &format!("Bearer {token}"))
        .call()
        .map_err(|e| format_ureq_err("YouTube liked videos API error", e))?;

    let data: LikedVideosResponse = resp
        .into_json()
        .map_err(|e| format!("Liked videos parse error: {e}"))?;

    let tracks: Vec<TrackItem> = data
        .items
        .unwrap_or_default()
        .into_iter()
        .filter(|it| it.snippet.category_id.as_deref() == Some("10"))
        .map(|it| {
            let artist = it
                .snippet
                .channel_title
                .as_deref()
                .map(clean_artist_name)
                .unwrap_or_else(|| "YouTube Music".to_string());
            let raw_thumb = it
                .snippet
                .thumbnails
                .map(|t| t.best_url())
                .unwrap_or_default();
            let thumbnail_url = upgrade_artwork_url(&raw_thumb, &it.id);
            TrackItem {
                id: it.id.clone(),
                video_id: it.id,
                title: decode_html_entities(&it.snippet.title),
                artist,
                album: "Liked Music".to_string(),
                genre: "YouTube Music".to_string(),
                thumbnail_url,
                duration_sec: 210,
                lyrics: Vec::new(),
            }
        })
        .collect();

    Ok(tracks)
}

pub fn fetch_listenbrainz_fresh_releases(seed_artists: &[String]) -> Result<Vec<FreshRelease>, String> {
    let url = "https://api.listenbrainz.org/1/explore/fresh-releases/?days=30&past=true&future=true&sort=release_date";
    let resp = http_agent()
        .get(url)
        .call()
        .map_err(|e| format_ureq_err("ListenBrainz API error", e))?;

    let data: ListenBrainzFreshResponse = resp
        .into_json()
        .map_err(|e| format!("ListenBrainz parse error: {e}"))?;

    let seeds_lower: Vec<String> = seed_artists
        .iter()
        .map(|s| s.trim().to_lowercase())
        .filter(|s| s.len() >= 3)
        .collect();

    let mut releases: Vec<FreshRelease> = data
        .payload
        .and_then(|p| p.releases)
        .unwrap_or_default()
        .into_iter()
        .filter_map(|r| {
            let artist = r.artist_credit_name?.trim().to_string();
            let release_name = r.release_name?.trim().to_string();
            if artist.is_empty() || release_name.is_empty() {
                return None;
            }
            let artist_low = artist.to_lowercase();
            let matched_taste = seeds_lower
                .iter()
                .any(|seed| artist_low.contains(seed) || seed.contains(&artist_low));
            let mbid = r.caa_release_mbid.or(r.release_mbid).unwrap_or_default();
            let thumbnail_url = if !mbid.trim().is_empty() {
                format!("https://coverartarchive.org/release/{}/front-250", mbid.trim())
            } else {
                String::new()
            };
            Some(FreshRelease {
                artist,
                release_name,
                release_date: r.release_date.unwrap_or_else(|| "Recent".to_string()),
                release_type: r
                    .release_group_primary_type
                    .unwrap_or_else(|| "Release".to_string()),
                thumbnail_url,
                matched_taste,
            })
        })
        .collect();

    releases.sort_by(|a, b| {
        b.matched_taste
            .cmp(&a.matched_taste)
            .then_with(|| b.release_date.cmp(&a.release_date))
    });

    releases.truncate(40);
    Ok(releases)
}

pub fn resolve_video_id_recursive(
    token: &str,
    artist: &str,
    title: &str,
    attempt: u8,
) -> Result<(String, String), String> {
    let clean_artist = artist.trim();
    let clean_title = title.trim();

    let (query, use_music_cat) = match attempt {
        0 => (format!("{clean_artist} {clean_title} official audio"), true),
        1 => (format!("{clean_artist} {clean_title}"), true),
        _ => (clean_title.to_string(), false),
    };

    let q_trimmed = query.trim();
    if q_trimmed.is_empty() {
        return Err("Track has no title or artist to search on YouTube.".to_string());
    }

    let url = if use_music_cat {
        format!(
            "https://www.googleapis.com/youtube/v3/search?part=snippet&type=video&videoCategoryId=10&videoEmbeddable=true&maxResults=1&q={}",
            urlencoding::encode(q_trimmed)
        )
    } else {
        format!(
            "https://www.googleapis.com/youtube/v3/search?part=snippet&type=video&maxResults=1&q={}",
            urlencoding::encode(q_trimmed)
        )
    };

    let resp = http_agent()
        .get(&url)
        .set("Authorization", &format!("Bearer {token}"))
        .call()
        .map_err(|e| format_ureq_err("YouTube ID lookup error", e))?;

    let data: SearchListResponse = resp
        .into_json()
        .map_err(|e| format!("YouTube ID lookup parse error: {e}"))?;

    if let Some(first) = data.items.unwrap_or_default().into_iter().next() {
        if let Some(vid) = first.id.video_id.filter(|s| !s.trim().is_empty()) {
            let raw_thumb = first
                .snippet
                .thumbnails
                .map(|t| t.best_url())
                .unwrap_or_default();
            return Ok((vid.clone(), upgrade_artwork_url(&raw_thumb, &vid)));
        }
    }

    if attempt < 2 {
        return resolve_video_id_recursive(token, artist, title, attempt + 1);
    }

    Err(format!("No playable YouTube ID found for '{clean_artist} — {clean_title}'."))
}

pub fn fetch_suggested_music(token: &str, seed_query: &str) -> Result<Vec<TrackItem>, String> {
    let mut effective_seed = seed_query.trim().to_string();
    if effective_seed.is_empty() {
        effective_seed = "youtube music mix".to_string();
    }

    let low = effective_seed.to_lowercase();
    let is_podcast = low.contains("podcast") || low.contains("episode") || low.contains("interview");
    let cat_param = if is_podcast { "" } else { "&videoCategoryId=10" };

    let url = format!(
        "https://www.googleapis.com/youtube/v3/search?part=snippet&type=video{cat_param}&videoEmbeddable=true&maxResults=15&q={}",
        urlencoding::encode(effective_seed.trim())
    );
    let resp = http_agent()
        .get(&url)
        .set("Authorization", &format!("Bearer {token}"))
        .call()
        .map_err(|e| format_ureq_err("YouTube search API error", e))?;

    let data: SearchListResponse = resp.into_json().map_err(|e| format!("Search parse error: {e}"))?;
    let items = data.items.unwrap_or_default();
    let tracks: Vec<TrackItem> = items
        .into_iter()
        .filter_map(|it| {
            let vid = it.id.video_id.unwrap_or_default();
            if vid.is_empty() {
                return None;
            }
            let artist = it
                .snippet
                .channel_title
                .as_deref()
                .map(clean_artist_name)
                .unwrap_or_else(|| "YouTube Music".to_string());
            let raw_thumb = it
                .snippet
                .thumbnails
                .map(|t| t.best_url())
                .unwrap_or_default();
            let thumbnail_url = upgrade_artwork_url(&raw_thumb, &vid);
            Some(TrackItem {
                id: vid.clone(),
                video_id: vid,
                title: decode_html_entities(&it.snippet.title),
                artist,
                album: format!("Suggested • {}", effective_seed.trim()),
                genre: "YouTube Music".to_string(),
                thumbnail_url,
                duration_sec: 210,
                lyrics: Vec::new(),
            })
        })
        .collect();

    if tracks.is_empty() {
        return Err("No suggested tracks returned.".to_string());
    }
    Ok(tracks)
}

pub fn fetch_channel_tracks(token: &str, channel_id: &str, channel_name: &str) -> Result<Vec<TrackItem>, String> {
    let cid = channel_id.trim();
    if !cid.is_empty() {
        let url = format!(
            "https://www.googleapis.com/youtube/v3/search?part=snippet&type=video&channelId={}&order=viewCount&videoEmbeddable=true&maxResults=15",
            urlencoding::encode(cid)
        );
        if let Ok(resp) = http_agent()
            .get(&url)
            .set("Authorization", &format!("Bearer {token}"))
            .call()
        {
            if let Ok(data) = resp.into_json::<SearchListResponse>() {
                let tracks: Vec<TrackItem> = data
                    .items
                    .unwrap_or_default()
                    .into_iter()
                    .filter_map(|it| {
                        let vid = it.id.video_id.unwrap_or_default();
                        if vid.is_empty() {
                            return None;
                        }
                        let artist = it
                            .snippet
                            .channel_title
                            .as_deref()
                            .map(clean_artist_name)
                            .unwrap_or_else(|| channel_name.to_string());
                        let raw_thumb = it
                            .snippet
                            .thumbnails
                            .map(|t| t.best_url())
                            .unwrap_or_default();
                        let thumbnail_url = upgrade_artwork_url(&raw_thumb, &vid);
                        Some(TrackItem {
                            id: vid.clone(),
                            video_id: vid,
                            title: decode_html_entities(&it.snippet.title),
                            artist,
                            album: format!("Channel • {}", channel_name),
                            genre: "YouTube Music".to_string(),
                            thumbnail_url,
                            duration_sec: 210,
                            lyrics: Vec::new(),
                        })
                    })
                    .collect();
                if !tracks.is_empty() {
                    return Ok(tracks);
                }
            }
        }
    }
    fetch_suggested_music(token, &format!("{} official audio", channel_name))
}


#[derive(Debug, Clone, Serialize)]
pub struct SearchArtistResult {
    pub channel_id: String,
    pub name: String,
    pub thumbnail_url: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct RankedTrackResult {
    pub track: TrackItem,
    pub view_count: u64,
    pub view_label: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct SearchDropdownResult {
    pub query: String,
    pub artists: Vec<SearchArtistResult>,
    pub tracks: Vec<RankedTrackResult>,
}

#[derive(Debug, Clone, Serialize)]
pub struct VideoComment {
    pub author: String,
    pub author_avatar: String,
    pub text: String,
    pub like_count: u64,
    pub published_at: String,
}

fn format_compact_views(n: u64) -> String {
    if n >= 1_000_000_000 {
        format!("{:.1}B views", n as f64 / 1_000_000_000.0)
    } else if n >= 1_000_000 {
        format!("{:.1}M views", n as f64 / 1_000_000.0)
    } else if n >= 1_000 {
        format!("{:.1}K views", n as f64 / 1_000.0)
    } else if n > 0 {
        format!("{n} views")
    } else {
        String::new()
    }
}

pub fn fetch_community_playlists(
    token: &str,
    query: &str,
    seed_label: &str,
) -> Result<Vec<crate::storage::CachedCommunityPlaylist>, String> {
    let encoded = urlencoding::encode(query).into_owned();
    let url = format!(
        "https://www.googleapis.com/youtube/v3/search?part=snippet&type=playlist&maxResults=6&q={encoded}"
    );
    let resp = ureq::get(&url)
        .set("Authorization", &format!("Bearer {token}"))
        .call()
        .map_err(|e| format!("Community playlist search failed: {e}"))?;
    let val: serde_json::Value = resp
        .into_json()
        .map_err(|e| format!("Community playlist JSON error: {e}"))?;

    let mut out = Vec::new();
    if let Some(items) = val.get("items").and_then(|v| v.as_array()) {
        for item in items {
            let pid = item
                .pointer("/id/playlistId")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .trim();
            if pid.is_empty() {
                continue;
            }
            let title = decode_html_entities(
                item.pointer("/snippet/title")
                    .and_then(|v| v.as_str())
                    .unwrap_or("Community Playlist"),
            );
            let channel = clean_artist_name(
                item.pointer("/snippet/channelTitle")
                    .and_then(|v| v.as_str())
                    .unwrap_or("YouTube Community"),
            );
            let thumb = item
                .pointer("/snippet/thumbnails/high/url")
                .or_else(|| item.pointer("/snippet/thumbnails/medium/url"))
                .or_else(|| item.pointer("/snippet/thumbnails/default/url"))
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .to_string();
            out.push(crate::storage::CachedCommunityPlaylist {
                id: pid.to_string(),
                title,
                channel,
                thumbnail_url: thumb,
                seed_label: seed_label.to_string(),
            });
        }
    }
    Ok(out)
}

pub fn search_music_ranked(token: &str, query: &str) -> Result<SearchDropdownResult, String> {
    let trimmed = query.trim();
    if trimmed.is_empty() {
        return Ok(SearchDropdownResult {
            query: String::new(),
            artists: Vec::new(),
            tracks: Vec::new(),
        });
    }
    let encoded_q = urlencoding::encode(trimmed).into_owned();
    let music_query = format!("{trimmed} official audio");
    let encoded_music = urlencoding::encode(&music_query).into_owned();

    // 1. Search top matching artist channels (up to 3)
    let mut artists: Vec<SearchArtistResult> = Vec::new();
    let ch_url = format!(
        "https://www.googleapis.com/youtube/v3/search?part=snippet&type=channel&maxResults=3&q={encoded_q}"
    );
    if let Ok(resp) = ureq::get(&ch_url)
        .set("Authorization", &format!("Bearer {token}"))
        .call()
    {
        if let Ok(val) = resp.into_json::<serde_json::Value>() {
            if let Some(items) = val.get("items").and_then(|v| v.as_array()) {
                for item in items {
                    let cid = item
                        .pointer("/id/channelId")
                        .and_then(|v| v.as_str())
                        .unwrap_or("")
                        .trim();
                    let name = clean_artist_name(
                        item.pointer("/snippet/title")
                            .and_then(|v| v.as_str())
                            .unwrap_or(""),
                    );
                    if cid.is_empty() || name.is_empty() {
                        continue;
                    }
                    let thumb = item
                        .pointer("/snippet/thumbnails/medium/url")
                        .or_else(|| item.pointer("/snippet/thumbnails/default/url"))
                        .and_then(|v| v.as_str())
                        .unwrap_or("")
                        .to_string();
                    artists.push(SearchArtistResult {
                        channel_id: cid.to_string(),
                        name,
                        thumbnail_url: thumb,
                    });
                }
            }
        }
    }

    // 2. Search top music videos (category 10 = Music)
    let vid_url = format!(
        "https://www.googleapis.com/youtube/v3/search?part=snippet&type=video&videoCategoryId=10&maxResults=10&q={encoded_music}"
    );
    let resp = ureq::get(&vid_url)
        .set("Authorization", &format!("Bearer {token}"))
        .call()
        .map_err(|e| format!("Search failed: {e}"))?;
    let val: serde_json::Value = resp
        .into_json()
        .map_err(|e| format!("Search JSON parse failed: {e}"))?;

    let mut raw_tracks: Vec<TrackItem> = Vec::new();
    let mut video_ids: Vec<String> = Vec::new();
    if let Some(items) = val.get("items").and_then(|v| v.as_array()) {
        for item in items {
            let vid = item
                .pointer("/id/videoId")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .trim();
            if vid.len() != 11 {
                continue;
            }
            let title = decode_html_entities(
                item.pointer("/snippet/title")
                    .and_then(|v| v.as_str())
                    .unwrap_or("Unknown Track"),
            );
            let artist = clean_artist_name(
                item.pointer("/snippet/channelTitle")
                    .and_then(|v| v.as_str())
                    .unwrap_or("YouTube Music"),
            );
            let thumb_raw = item
                .pointer("/snippet/thumbnails/high/url")
                .or_else(|| item.pointer("/snippet/thumbnails/medium/url"))
                .and_then(|v| v.as_str())
                .unwrap_or("");
            let thumb = upgrade_artwork_url(thumb_raw, vid);
            video_ids.push(vid.to_string());
            raw_tracks.push(TrackItem {
                id: format!("yt-{vid}"),
                video_id: vid.to_string(),
                title,
                artist,
                album: String::new(),
                genre: "YouTube Music".to_string(),
                thumbnail_url: thumb,
                duration_sec: 210,
                lyrics: Vec::new(),
            });
        }
    }

    // 3. Batch-fetch viewCount statistics (costs only 1 quota unit!) to sort descending by popularity
    let mut view_map: std::collections::HashMap<String, u64> = std::collections::HashMap::new();
    if !video_ids.is_empty() {
        let ids_joined = video_ids.join(",");
        let stats_url = format!(
            "https://www.googleapis.com/youtube/v3/videos?part=statistics&id={ids_joined}"
        );
        if let Ok(sresp) = ureq::get(&stats_url)
            .set("Authorization", &format!("Bearer {token}"))
            .call()
        {
            if let Ok(sval) = sresp.into_json::<serde_json::Value>() {
                if let Some(sitems) = sval.get("items").and_then(|v| v.as_array()) {
                    for si in sitems {
                        let id = si.get("id").and_then(|v| v.as_str()).unwrap_or("");
                        let vc = si
                            .pointer("/statistics/viewCount")
                            .and_then(|v| v.as_str())
                            .and_then(|s| s.parse::<u64>().ok())
                            .unwrap_or(0);
                        if !id.is_empty() {
                            view_map.insert(id.to_string(), vc);
                        }
                    }
                }
            }
        }
    }

    let mut ranked: Vec<RankedTrackResult> = raw_tracks
        .into_iter()
        .map(|track| {
            let vc = view_map.get(&track.video_id).copied().unwrap_or(0);
            RankedTrackResult {
                view_label: format_compact_views(vc),
                view_count: vc,
                track,
            }
        })
        .collect();

    ranked.sort_by(|a, b| b.view_count.cmp(&a.view_count));

    Ok(SearchDropdownResult {
        query: trimmed.to_string(),
        artists,
        tracks: ranked,
    })
}

pub fn fetch_video_comments(token: &str, video_id: &str) -> Result<Vec<VideoComment>, String> {
    let vid = video_id.trim();
    if vid.len() != 11 {
        return Ok(Vec::new());
    }
    let url = format!(
        "https://www.googleapis.com/youtube/v3/commentThreads?part=snippet&videoId={vid}&order=relevance&maxResults=15&textFormat=plainText"
    );
    let resp = match ureq::get(&url)
        .set("Authorization", &format!("Bearer {token}"))
        .call()
    {
        Ok(r) => r,
        Err(ureq::Error::Status(403, _)) => {
            return Err("Comments are disabled for this track on YouTube.".to_string());
        }
        Err(e) => return Err(format!("Could not load YouTube comments: {e}")),
    };
    let val: serde_json::Value = resp
        .into_json()
        .map_err(|e| format!("Failed to parse comments JSON: {e}"))?;

    let mut out = Vec::new();
    if let Some(items) = val.get("items").and_then(|v| v.as_array()) {
        for item in items {
            let sn = match item.pointer("/snippet/topLevelComment/snippet") {
                Some(s) => s,
                None => continue,
            };
            let author = sn
                .get("authorDisplayName")
                .and_then(|v| v.as_str())
                .unwrap_or("YouTube Listener")
                .to_string();
            let avatar = sn
                .get("authorProfileImageUrl")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .to_string();
            let text = sn
                .get("textDisplay")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .trim()
                .to_string();
            let like_count = sn
                .get("likeCount")
                .and_then(|v| v.as_u64())
                .unwrap_or(0);
            let published_at = sn
                .get("publishedAt")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .split('T')
                .next()
                .unwrap_or("")
                .to_string();
            if !text.is_empty() {
                out.push(VideoComment {
                    author,
                    author_avatar: avatar,
                    text,
                    like_count,
                    published_at,
                });
            }
        }
    }
    Ok(out)
}
