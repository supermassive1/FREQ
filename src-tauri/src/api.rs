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
        ureq::Error::Status(429, _) => {
            "YouTube daily search quota reached — FREQ switched to local/zero-quota mode automatically.".to_string()
        }
        ureq::Error::Status(code, resp) => {
            let body = resp.into_string().unwrap_or_default();
            if body.contains("RATE_LIMIT_EXCEEDED") || body.contains("quotaExceeded") {
                "YouTube daily quota reached — FREQ is using cached/zero-quota mode until midnight PT.".to_string()
            } else {
                format!("{context} ({code}): {body}")
            }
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

    let scope = "https://www.googleapis.com/auth/youtube https://www.googleapis.com/auth/youtube.force-ssl";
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

pub fn create_youtube_playlist(
    access_token: &str,
    title: &str,
    description: &str,
    privacy_status: &str,
) -> Result<String, String> {
    let clean_title = if title.trim().is_empty() {
        "FREQ Imported Playlist"
    } else {
        title.trim()
    };
    let privacy = match privacy_status.trim().to_lowercase().as_str() {
        "public" => "public",
        "unlisted" => "unlisted",
        _ => "private",
    };
    let payload = serde_json::json!({
        "snippet": {
            "title": clean_title,
            "description": description
        },
        "status": {
            "privacyStatus": privacy
        }
    });
    let resp = http_agent()
        .post("https://www.googleapis.com/youtube/v3/playlists?part=snippet,status")
        .set("Authorization", &format!("Bearer {access_token}"))
        .send_json(payload)
        .map_err(|e| format_ureq_err("YouTube create playlist failed", e))?;

    let val: serde_json::Value = resp
        .into_json()
        .map_err(|e| format!("Invalid create playlist response JSON: {e}"))?;
    val.get("id")
        .and_then(|v| v.as_str())
        .map(|s| s.to_string())
        .filter(|s| !s.is_empty())
        .ok_or_else(|| "YouTube did not return a playlist ID.".to_string())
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

pub fn resolve_video_id_zero_quota(artist: &str, title: &str) -> Option<String> {
    let clean_artist = artist.trim();
    let clean_title = title.trim();
    let query = if clean_artist.is_empty() {
        format!("{clean_title} official audio")
    } else {
        format!("{clean_artist} {clean_title} official audio")
    };
    let q_trimmed = query.trim();
    if q_trimmed.is_empty() {
        return None;
    }

    let url = format!(
        "https://www.youtube.com/results?search_query={}",
        urlencoding::encode(q_trimmed)
    );
    let html = ureq::AgentBuilder::new()
        .timeout(std::time::Duration::from_secs(12))
        .user_agent("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36")
        .build()
        .get(&url)
        .set("Accept-Language", "en-US,en;q=0.9")
        .call()
        .ok()?
        .into_string()
        .ok()?;

    // Extract the first videoRenderer videoId from YouTube's embedded ytInitialData JSON
    let marker = "\"videoRenderer\":{\"videoId\":\"";
    if let Some(pos) = html.find(marker) {
        let rest = &html[pos + marker.len()..];
        let vid: String = rest.chars().take_while(|c| *c != '"').collect();
        if vid.len() == 11 {
            return Some(vid);
        }
    }
    None
}

fn extract_yt_initial_data(html: &str) -> Option<serde_json::Value> {
    let markers = [
        "var ytInitialData = ",
        "window[\"ytInitialData\"] = ",
        "ytInitialData = ",
    ];
    for marker in markers {
        if let Some(pos) = html.find(marker) {
            let rest = &html[pos + marker.len()..];
            if let Some(end) = rest.find(";</script>") {
                if let Ok(val) = serde_json::from_str::<serde_json::Value>(rest[..end].trim()) {
                    return Some(val);
                }
            }
        }
    }
    None
}

fn yt_text_field(val: &serde_json::Value) -> String {
    if let Some(s) = val.get("simpleText").and_then(|v| v.as_str()) {
        return decode_html_entities(s.trim());
    }
    if let Some(runs) = val.get("runs").and_then(|v| v.as_array()) {
        let joined: String = runs
            .iter()
            .filter_map(|r| r.get("text").and_then(|t| t.as_str()))
            .collect();
        return decode_html_entities(joined.trim());
    }
    String::new()
}

fn yt_parse_duration_str(s: &str) -> u32 {
    let parts: Vec<u32> = s
        .trim()
        .split(':')
        .filter_map(|p| p.trim().parse::<u32>().ok())
        .collect();
    match parts.as_slice() {
        [m, sec] => m * 60 + sec,
        [h, m, sec] => h * 3600 + m * 60 + sec,
        _ => 210,
    }
}

fn collect_yt_search_renderers(
    val: &serde_json::Value,
    artists: &mut Vec<SearchArtistResult>,
    playlists: &mut Vec<SearchPlaylistResult>,
    tracks: &mut Vec<RankedTrackResult>,
    seen_vids: &mut std::collections::HashSet<String>,
    seen_pls: &mut std::collections::HashSet<String>,
    seen_chs: &mut std::collections::HashSet<String>,
) {
    match val {
        serde_json::Value::Object(map) => {
            if let Some(vr) = map.get("videoRenderer") {
                if tracks.len() < 18 {
                    let vid = vr
                        .get("videoId")
                        .and_then(|v| v.as_str())
                        .unwrap_or("")
                        .trim();
                    if vid.len() == 11 && seen_vids.insert(vid.to_string()) {
                        let title = vr.get("title").map(yt_text_field).unwrap_or_default();
                        let raw_ch = vr
                            .get("ownerText")
                            .or_else(|| vr.get("longBylineText"))
                            .map(yt_text_field)
                            .unwrap_or_default();
                        let artist = clean_artist_name(&raw_ch);
                        let dur_str = vr.get("lengthText").map(yt_text_field).unwrap_or_default();
                        let duration_sec = yt_parse_duration_str(&dur_str);
                        let view_label = vr
                            .get("shortViewCountText")
                            .or_else(|| vr.get("viewCountText"))
                            .map(yt_text_field)
                            .unwrap_or_default();
                        let thumb = upgrade_artwork_url("", vid);
                        if !title.is_empty() {
                            tracks.push(RankedTrackResult {
                                track: TrackItem {
                                    id: vid.to_string(),
                                    video_id: vid.to_string(),
                                    title,
                                    artist: if artist.is_empty() {
                                        "YouTube Music".to_string()
                                    } else {
                                        artist
                                    },
                                    album: "YouTube Music".to_string(),
                                    genre: "YouTube Music".to_string(),
                                    thumbnail_url: thumb,
                                    duration_sec,
                                    lyrics: Vec::new(),
                                },
                                view_count: 0,
                                view_label,
                            });
                        }
                    }
                }
            }
            if let Some(pr) = map.get("playlistRenderer") {
                if playlists.len() < 6 {
                    let pid = pr
                        .get("playlistId")
                        .and_then(|v| v.as_str())
                        .unwrap_or("")
                        .trim();
                    if !pid.is_empty() && seen_pls.insert(pid.to_string()) {
                        let title = pr.get("title").map(yt_text_field).unwrap_or_default();
                        let channel = pr
                            .get("shortBylineText")
                            .or_else(|| pr.get("longBylineText"))
                            .map(yt_text_field)
                            .unwrap_or_else(|| "YouTube".to_string());
                        let thumb = pr
                            .pointer("/thumbnails/0/thumbnails/0/url")
                            .and_then(|v| v.as_str())
                            .unwrap_or("")
                            .to_string();
                        if !title.is_empty() {
                            playlists.push(SearchPlaylistResult {
                                playlist_id: pid.to_string(),
                                title,
                                channel,
                                thumbnail_url: thumb,
                                is_album_match: false,
                            });
                        }
                    }
                }
            }
            if let Some(cr) = map.get("channelRenderer") {
                if artists.len() < 3 {
                    let cid = cr
                        .get("channelId")
                        .and_then(|v| v.as_str())
                        .unwrap_or("")
                        .trim();
                    if !cid.is_empty() && seen_chs.insert(cid.to_string()) {
                        let name = cr.get("title").map(yt_text_field).unwrap_or_default();
                        let mut thumb = cr
                            .pointer("/thumbnail/thumbnails/0/url")
                            .and_then(|v| v.as_str())
                            .unwrap_or("")
                            .to_string();
                        if thumb.starts_with("//") {
                            thumb = format!("https:{thumb}");
                        }
                        if !name.is_empty() {
                            artists.push(SearchArtistResult {
                                channel_id: cid.to_string(),
                                name,
                                thumbnail_url: thumb,
                            });
                        }
                    }
                }
            }
            for v in map.values() {
                collect_yt_search_renderers(
                    v, artists, playlists, tracks, seen_vids, seen_pls, seen_chs,
                );
            }
        }
        serde_json::Value::Array(arr) => {
            for v in arr {
                collect_yt_search_renderers(
                    v, artists, playlists, tracks, seen_vids, seen_pls, seen_chs,
                );
            }
        }
        _ => {}
    }
}

pub fn search_music_ranked_zero_quota(query: &str) -> Result<SearchDropdownResult, String> {
    let trimmed = query.trim();
    if trimmed.is_empty() {
        return Ok(SearchDropdownResult {
            query: String::new(),
            album_intent: false,
            artists: Vec::new(),
            playlists: Vec::new(),
            tracks: Vec::new(),
        });
    }
    let url = format!(
        "https://www.youtube.com/results?search_query={}",
        urlencoding::encode(trimmed)
    );
    let html = ureq::AgentBuilder::new()
        .timeout(std::time::Duration::from_secs(12))
        .user_agent("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36")
        .build()
        .get(&url)
        .set("Accept-Language", "en-US,en;q=0.9")
        .call()
        .map_err(|e| format!("Zero-quota search failed: {e}"))?
        .into_string()
        .map_err(|e| format!("Failed reading search page: {e}"))?;

    let mut artists = Vec::new();
    let mut playlists = Vec::new();
    let mut tracks = Vec::new();
    let mut seen_vids = std::collections::HashSet::new();
    let mut seen_pls = std::collections::HashSet::new();
    let mut seen_chs = std::collections::HashSet::new();

    if let Some(data) = extract_yt_initial_data(&html) {
        collect_yt_search_renderers(
            &data,
            &mut artists,
            &mut playlists,
            &mut tracks,
            &mut seen_vids,
            &mut seen_pls,
            &mut seen_chs,
        );
    }

    tracks.truncate(10);
    let album_intent =
        trimmed.to_lowercase().contains("album") || trimmed.split_whitespace().count() >= 3;
    Ok(SearchDropdownResult {
        query: trimmed.to_string(),
        album_intent,
        artists,
        playlists,
        tracks,
    })
}

pub fn search_tracks_zero_quota(query: &str, max_items: usize) -> Vec<TrackItem> {
    match search_music_ranked_zero_quota(query) {
        Ok(res) => res
            .tracks
            .into_iter()
            .take(max_items)
            .map(|r| r.track)
            .collect(),
        Err(_) => Vec::new(),
    }
}

pub fn fetch_vibe_radio_tracks(
    artist: &str,
    title: &str,
    mood_context: &str,
    exclude_ids: &std::collections::HashSet<String>,
    max_items: usize,
) -> Vec<TrackItem> {
    let clean_artist = clean_artist_name(artist);
    let clean_title = title.trim();
    let clean_mood = mood_context.trim();

    let mut queries: Vec<String> = Vec::new();
    if !clean_mood.is_empty() && !clean_artist.is_empty() && !clean_artist.eq_ignore_ascii_case("YouTube Music") {
        queries.push(format!("{clean_mood} {clean_artist} mix official audio"));
    }
    if !clean_mood.is_empty() {
        queries.push(format!("{clean_mood} playlist mix official audio"));
    }
    if !clean_artist.is_empty() && !clean_artist.eq_ignore_ascii_case("YouTube Music") {
        queries.push(format!("similar artists to {clean_artist} radio mix"));
        queries.push(format!("{clean_artist} {clean_title} radio mix"));
    } else if !clean_title.is_empty() {
        queries.push(format!("{clean_title} similar songs mix"));
    }

    let mut out: Vec<TrackItem> = Vec::new();
    let mut seen: std::collections::HashSet<String> = exclude_ids.clone();

    for q in queries {
        if out.len() >= max_items {
            break;
        }
        let found = search_tracks_zero_quota(&q, 12);
        for mut tr in found {
            let vid = tr.video_id.trim().to_string();
            if vid.len() != 11 || !seen.insert(vid) {
                continue;
            }
            if tr.duration_sec > 900 {
                continue;
            }
            if !clean_mood.is_empty() {
                tr.album = format!("Vibe Radio • {clean_mood}");
                tr.genre = clean_mood.to_string();
            } else if !clean_artist.is_empty() {
                tr.album = format!("Vibe Radio • {clean_artist}");
            }
            out.push(tr);
            if out.len() >= max_items {
                break;
            }
        }
    }
    out
}

#[derive(Debug, Clone, Serialize)]
pub struct LocalWeather {
    pub city: String,
    pub temp_f: i32,
    pub condition: String,
    pub wind_mph: f32,
    pub is_snowing: bool,
    pub is_day: bool,
}

fn wmo_code_to_condition(code: i64) -> (&'static str, bool) {
    match code {
        0 => ("Clear", false),
        1 | 2 => ("Partly Cloudy", false),
        3 => ("Overcast", false),
        45 | 48 => ("Foggy", false),
        51 | 53 | 55 | 56 | 57 => ("Drizzle", false),
        61 | 63 | 65 | 66 | 67 | 80 | 81 | 82 => ("Rain", false),
        71 | 73 | 75 | 77 | 85 | 86 => ("Snowing", true),
        95 | 96 | 99 => ("Storm", false),
        _ => ("Winter Sky", false),
    }
}

pub fn fetch_local_weather() -> Result<LocalWeather, String> {
    let agent = ureq::AgentBuilder::new()
        .timeout(std::time::Duration::from_secs(8))
        .user_agent("FREQ-Desktop/0.4.35")
        .build();

    let (city, lat, lon) = match agent
        .get("http://ip-api.com/json/?fields=status,city,regionName,lat,lon")
        .call()
        .ok()
        .and_then(|r| r.into_json::<serde_json::Value>().ok())
    {
        Some(v) if v.get("status").and_then(|s| s.as_str()) == Some("success") => {
            let c = v.get("city").and_then(|s| s.as_str()).unwrap_or("Local").to_string();
            let la = v.get("lat").and_then(|n| n.as_f64()).unwrap_or(43.6591);
            let lo = v.get("lon").and_then(|n| n.as_f64()).unwrap_or(-70.2568);
            (c, la, lo)
        }
        _ => ("Local".to_string(), 43.6591, -70.2568),
    };

    let wx_url = format!(
        "https://api.open-meteo.com/v1/forecast?latitude={lat:.4}&longitude={lon:.4}&current=temperature_2m,weather_code,wind_speed_10m,is_day&temperature_unit=fahrenheit&wind_speed_unit=mph"
    );
    let resp = agent
        .get(&wx_url)
        .call()
        .map_err(|e| format!("Weather fetch failed: {e}"))?;
    let val: serde_json::Value = resp
        .into_json()
        .map_err(|e| format!("Weather JSON error: {e}"))?;

    let cur = val
        .get("current")
        .ok_or_else(|| "Weather payload missing current block".to_string())?;
    let temp_f = cur
        .get("temperature_2m")
        .and_then(|v| v.as_f64())
        .unwrap_or(28.0)
        .round() as i32;
    let code = cur
        .get("weather_code")
        .and_then(|v| v.as_i64())
        .unwrap_or(0);
    let wind_mph = cur
        .get("wind_speed_10m")
        .and_then(|v| v.as_f64())
        .unwrap_or(5.0) as f32;
    let is_day = cur.get("is_day").and_then(|v| v.as_i64()).unwrap_or(0) == 1;
    let (cond_str, is_snowing) = wmo_code_to_condition(code);

    Ok(LocalWeather {
        city,
        temp_f,
        condition: cond_str.to_string(),
        wind_mph,
        is_snowing,
        is_day,
    })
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
    let zq = search_tracks_zero_quota(&effective_seed, 15);
    if !zq.is_empty() {
        return Ok(zq);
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
        // 1 unit from 10,000-unit pool, 0 calls from the 100/day search.list bucket
        let ch_url = format!(
            "https://www.googleapis.com/youtube/v3/channels?part=contentDetails&id={}",
            urlencoding::encode(cid)
        );
        if let Ok(resp) = http_agent()
            .get(&ch_url)
            .set("Authorization", &format!("Bearer {token}"))
            .call()
        {
            if let Ok(val) = resp.into_json::<serde_json::Value>() {
                if let Some(uploads_id) = val
                    .pointer("/items/0/contentDetails/relatedPlaylists/uploads")
                    .and_then(|v| v.as_str())
                    .filter(|s| !s.is_empty())
                {
                    if let Ok(tracks) = fetch_playlist_tracks(token, uploads_id) {
                        if !tracks.is_empty() {
                            return Ok(tracks);
                        }
                    }
                }
            }
        }
    }
    let zq = search_tracks_zero_quota(&format!("{channel_name} official audio"), 15);
    if !zq.is_empty() {
        return Ok(zq);
    }
    fetch_suggested_music(token, &format!("{channel_name} official audio"))
}

#[derive(Debug, Clone, Serialize)]
pub struct SearchArtistResult {
    pub channel_id: String,
    pub name: String,
    pub thumbnail_url: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct SearchPlaylistResult {
    pub playlist_id: String,
    pub title: String,
    pub channel: String,
    pub thumbnail_url: String,
    pub is_album_match: bool,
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
    pub album_intent: bool,
    pub artists: Vec<SearchArtistResult>,
    pub playlists: Vec<SearchPlaylistResult>,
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

#[derive(Debug, Clone, Serialize)]
pub struct TrackCommentsResponse {
    pub comments: Vec<VideoComment>,
    pub source_note: String,
    pub needs_reauth: bool,
    pub error: Option<String>,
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

fn tokenize_keywords(input: &str) -> Vec<String> {
    const STOP: &[&str] = &["the", "and", "for", "with", "from", "album", "full", "playlist", "official", "audio", "video"];
    let raw: Vec<String> = input
        .to_lowercase()
        .split(|c: char| !c.is_alphanumeric())
        .filter(|s| s.len() >= 2)
        .map(|s| s.to_string())
        .collect();
    let filtered: Vec<String> = raw
        .iter()
        .filter(|w| !STOP.contains(&w.as_str()))
        .cloned()
        .collect();
    if filtered.is_empty() {
        raw
    } else {
        filtered
    }
}

fn keyword_hit_count(haystack: &str, tokens: &[String]) -> usize {
    let lower = haystack.to_lowercase();
    tokens.iter().filter(|tok| lower.contains(tok.as_str())).count()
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
            album_intent: false,
            artists: Vec::new(),
            playlists: Vec::new(),
            tracks: Vec::new(),
        });
    }

    // Single combined search.list call (down from 3 calls per search!)
    let encoded_q = urlencoding::encode(trimmed);
    let url = format!(
        "https://www.googleapis.com/youtube/v3/search?part=snippet&type=video,playlist,channel&maxResults=18&q={encoded_q}"
    );

    let resp = match http_agent()
        .get(&url)
        .set("Authorization", &format!("Bearer {token}"))
        .call()
    {
        Ok(r) => r,
        Err(_) => {
            // Quota (429) or network hiccup -> seamless zero-quota YouTube search fallback
            return search_music_ranked_zero_quota(trimmed);
        }
    };

    let val: serde_json::Value = match resp.into_json() {
        Ok(v) => v,
        Err(_) => return search_music_ranked_zero_quota(trimmed),
    };

    let mut artists: Vec<SearchArtistResult> = Vec::new();
    let mut playlists: Vec<SearchPlaylistResult> = Vec::new();
    let mut tracks: Vec<RankedTrackResult> = Vec::new();
    let mut seen_vids: std::collections::HashSet<String> = std::collections::HashSet::new();

    if let Some(items) = val.get("items").and_then(|v| v.as_array()) {
        for item in items {
            let kind = item
                .pointer("/id/kind")
                .and_then(|v| v.as_str())
                .unwrap_or("");
            let title = decode_html_entities(
                item.pointer("/snippet/title")
                    .and_then(|v| v.as_str())
                    .unwrap_or(""),
            );
            let ch_title = decode_html_entities(
                item.pointer("/snippet/channelTitle")
                    .and_then(|v| v.as_str())
                    .unwrap_or(""),
            );
            let thumb = item
                .pointer("/snippet/thumbnails/high/url")
                .or_else(|| item.pointer("/snippet/thumbnails/medium/url"))
                .or_else(|| item.pointer("/snippet/thumbnails/default/url"))
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .to_string();

            if kind == "youtube#channel" && artists.len() < 3 {
                let cid = item
                    .pointer("/id/channelId")
                    .and_then(|v| v.as_str())
                    .unwrap_or("")
                    .trim();
                if !cid.is_empty() {
                    artists.push(SearchArtistResult {
                        channel_id: cid.to_string(),
                        name: if title.is_empty() { ch_title } else { title },
                        thumbnail_url: thumb,
                    });
                }
            } else if kind == "youtube#playlist" && playlists.len() < 6 {
                let pid = item
                    .pointer("/id/playlistId")
                    .and_then(|v| v.as_str())
                    .unwrap_or("")
                    .trim();
                if !pid.is_empty() {
                    playlists.push(SearchPlaylistResult {
                        playlist_id: pid.to_string(),
                        title,
                        channel: ch_title,
                        thumbnail_url: thumb,
                        is_album_match: false,
                    });
                }
            } else if kind == "youtube#video" && tracks.len() < 10 {
                let vid = item
                    .pointer("/id/videoId")
                    .and_then(|v| v.as_str())
                    .unwrap_or("")
                    .trim();
                if !vid.is_empty() && seen_vids.insert(vid.to_string()) {
                    let artist = clean_artist_name(&ch_title);
                    tracks.push(RankedTrackResult {
                        track: TrackItem {
                            id: vid.to_string(),
                            video_id: vid.to_string(),
                            title,
                            artist: if artist.is_empty() {
                                "YouTube Music".to_string()
                            } else {
                                artist
                            },
                            album: "YouTube Music".to_string(),
                            genre: "YouTube Music".to_string(),
                            thumbnail_url: upgrade_artwork_url(&thumb, vid),
                            duration_sec: 210,
                            lyrics: Vec::new(),
                        },
                        view_count: 0,
                        view_label: String::new(),
                    });
                }
            }
        }
    }

    if tracks.is_empty() && playlists.is_empty() && artists.is_empty() {
        if let Ok(zq) = search_music_ranked_zero_quota(trimmed) {
            return Ok(zq);
        }
    }

    let album_intent =
        trimmed.to_lowercase().contains("album") || trimmed.split_whitespace().count() >= 3;
    Ok(SearchDropdownResult {
        query: trimmed.to_string(),
        album_intent,
        artists,
        playlists,
        tracks,
    })
}

enum CommentFetchOutcome {
    Ok(Vec<VideoComment>),
    CommentsDisabled,
    NeedsReauth,
    Err(String),
}

fn fetch_comments_raw(token: &str, video_id: &str) -> CommentFetchOutcome {
    let vid = video_id.trim();
    if vid.len() != 11 {
        return CommentFetchOutcome::Ok(Vec::new());
    }
    let url = format!(
        "https://www.googleapis.com/youtube/v3/commentThreads?part=snippet&videoId={vid}&order=relevance&maxResults=15&textFormat=plainText"
    );
    let resp = match ureq::get(&url)
        .set("Authorization", &format!("Bearer {token}"))
        .call()
    {
        Ok(r) => r,
        Err(ureq::Error::Status(403, err_resp)) => {
            let body = err_resp.into_string().unwrap_or_default();
            let lower = body.to_lowercase();
            if lower.contains("insufficient") || lower.contains("scope") || lower.contains("forbidden") && !lower.contains("commentsdisabled") {
                return CommentFetchOutcome::NeedsReauth;
            }
            if lower.contains("commentsdisabled") {
                return CommentFetchOutcome::CommentsDisabled;
            }
            if lower.contains("quota") {
                return CommentFetchOutcome::Err("YouTube API daily quota exceeded.".to_string());
            }
            return CommentFetchOutcome::CommentsDisabled;
        }
        Err(e) => return CommentFetchOutcome::Err(format!("Could not load YouTube comments: {e}")),
    };
    let val: serde_json::Value = match resp.into_json() {
        Ok(v) => v,
        Err(e) => return CommentFetchOutcome::Err(format!("Failed to parse comments JSON: {e}")),
    };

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
    CommentFetchOutcome::Ok(out)
}

pub fn fetch_video_comments_with_fallback(
    token: &str,
    video_id: &str,
    artist: &str,
    title: &str,
) -> TrackCommentsResponse {
    match fetch_comments_raw(token, video_id) {
        CommentFetchOutcome::Ok(comments) => TrackCommentsResponse {
            comments,
            source_note: String::new(),
            needs_reauth: false,
            error: None,
        },
        CommentFetchOutcome::NeedsReauth => TrackCommentsResponse {
            comments: Vec::new(),
            source_note: String::new(),
            needs_reauth: true,
            error: Some(
                "YouTube comments require the youtube.force-ssl permission. Reconnect your Google account once to enable comments."
                    .to_string(),
            ),
        },
        CommentFetchOutcome::CommentsDisabled => {
            // Auto-generated YouTube Music Art Tracks often disable comments; try the official music video
            let clean_a = clean_artist_name(artist);
            let fallback_query = format!("{clean_a} {title} official video");
            let encoded = urlencoding::encode(&fallback_query).into_owned();
            let search_url = format!(
                "https://www.googleapis.com/youtube/v3/search?part=snippet&type=video&videoCategoryId=10&maxResults=3&q={encoded}"
            );
            if let Ok(resp) = ureq::get(&search_url)
                .set("Authorization", &format!("Bearer {token}"))
                .call()
            {
                if let Ok(val) = resp.into_json::<serde_json::Value>() {
                    if let Some(items) = val.get("items").and_then(|v| v.as_array()) {
                        for item in items {
                            let alt_vid = item
                                .pointer("/id/videoId")
                                .and_then(|v| v.as_str())
                                .unwrap_or("")
                                .trim();
                            if alt_vid.len() == 11 && alt_vid != video_id.trim() {
                                if let CommentFetchOutcome::Ok(comments) = fetch_comments_raw(token, alt_vid) {
                                    if !comments.is_empty() {
                                        return TrackCommentsResponse {
                                            comments,
                                            source_note: "Comments from official YouTube video".to_string(),
                                            needs_reauth: false,
                                            error: None,
                                        };
                                    }
                                }
                            }
                        }
                    }
                }
            }
            TrackCommentsResponse {
                comments: Vec::new(),
                source_note: String::new(),
                needs_reauth: false,
                error: Some("Comments are disabled for this track on YouTube.".to_string()),
            }
        }
        CommentFetchOutcome::Err(e) => TrackCommentsResponse {
            comments: Vec::new(),
            source_note: String::new(),
            needs_reauth: false,
            error: Some(e),
        },
    }
}
