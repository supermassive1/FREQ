use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::BTreeMap;
use std::time::Duration;

const LASTFM_API_URL: &str = "https://ws.audioscrobbler.com/2.0/";

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
pub struct PendingLastfmScrobble {
    pub artist: String,
    pub track: String,
    #[serde(default)]
    pub album: String,
    pub timestamp: u64,
    #[serde(default)]
    pub duration_sec: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LastfmSessionInfo {
    pub username: String,
    pub session_key: String,
    pub subscriber: bool,
}

pub fn embedded_api_key() -> &'static str {
    match option_env!("FREQ_LASTFM_API_KEY") {
        Some(v) => v.trim(),
        None => "",
    }
}

pub fn embedded_api_secret() -> &'static str {
    match option_env!("FREQ_LASTFM_API_SECRET") {
        Some(v) => v.trim(),
        None => "",
    }
}

pub fn has_embedded_credentials() -> bool {
    !embedded_api_key().is_empty() && !embedded_api_secret().is_empty()
}

pub fn resolve_credentials(custom_key: &str, custom_secret: &str) -> Option<(String, String)> {
    let ck = custom_key.trim();
    let cs = custom_secret.trim();
    if !ck.is_empty() && !cs.is_empty() {
        return Some((ck.to_string(), cs.to_string()));
    }
    let ek = embedded_api_key();
    let es = embedded_api_secret();
    if !ek.is_empty() && !es.is_empty() {
        return Some((ek.to_string(), es.to_string()));
    }
    if let (Ok(env_k), Ok(env_s)) = (
        std::env::var("FREQ_LASTFM_API_KEY"),
        std::env::var("FREQ_LASTFM_API_SECRET"),
    ) {
        let tk = env_k.trim();
        let ts = env_s.trim();
        if !tk.is_empty() && !ts.is_empty() {
            return Some((tk.to_string(), ts.to_string()));
        }
    }
    None
}

pub fn resolve_api_key_only(custom_key: &str) -> Option<String> {
    let ck = custom_key.trim();
    if !ck.is_empty() {
        return Some(ck.to_string());
    }
    let ek = embedded_api_key();
    if !ek.is_empty() {
        return Some(ek.to_string());
    }
    if let Ok(env_k) = std::env::var("FREQ_LASTFM_API_KEY") {
        let tk = env_k.trim();
        if !tk.is_empty() {
            return Some(tk.to_string());
        }
    }
    None
}

fn lastfm_agent() -> &'static ureq::Agent {
    static AGENT: std::sync::OnceLock<ureq::Agent> = std::sync::OnceLock::new();
    AGENT.get_or_init(|| {
        let ua = format!(
            "FREQ/{} (https://github.com/supermassive1/FREQ)",
            env!("CARGO_PKG_VERSION")
        );
        ureq::AgentBuilder::new()
            .timeout(Duration::from_secs(8))
            .user_agent(&ua)
            .build()
    })
}

/// Compact, zero-dependency RFC 1321 MD5 implementation strictly for Last.fm `api_sig` signing.
fn md5_hex(input: &[u8]) -> String {
    const S: [u32; 64] = [
        7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22,
        5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20,
        4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23,
        6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21,
    ];
    const K: [u32; 64] = [
        0xd76aa478, 0xe8c7b756, 0x242070db, 0xc1bdceee, 0xf57c0faf, 0x4787c62a, 0xa8304613, 0xfd469501,
        0x698098d8, 0x8b44f7af, 0xffff5bb1, 0x895cd7be, 0x6b901122, 0xfd987193, 0xa679438e, 0x49b40821,
        0xf61e2562, 0xc040b340, 0x265e5a51, 0xe9b6c7aa, 0xd62f105d, 0x02441453, 0xd8a1e681, 0xe7d3fbc8,
        0x21e1cde6, 0xc33707d6, 0xf4d50d87, 0x455a14ed, 0xa9e3e905, 0xfcefa3f8, 0x676f02d9, 0x8d2a4c8a,
        0xfffa3942, 0x8771f681, 0x6d9d6122, 0xfde5380c, 0xa4beea44, 0x4bdecfa9, 0xf6bb4b60, 0xbebfbc70,
        0x289b7ec6, 0xeaa127fa, 0xd4ef3085, 0x04881d05, 0xd9d4d039, 0xe6db99e5, 0x1fa27cf8, 0xc4ac5665,
        0xf4292244, 0x432aff97, 0xab9423a7, 0xfc93a039, 0x655b59c3, 0x8f0ccc92, 0xffeff47d, 0x85845dd1,
        0x6fa87e4f, 0xfe2ce6e0, 0xa3014314, 0x4e0811a1, 0xf7537e82, 0xbd3af235, 0x2ad7d2bb, 0xeb86d391,
    ];

    let mut a0: u32 = 0x67452301;
    let mut b0: u32 = 0xefcdab89;
    let mut c0: u32 = 0x98badcfe;
    let mut d0: u32 = 0x10325476;

    let bit_len = (input.len() as u64).wrapping_mul(8);
    let mut msg = Vec::with_capacity(input.len() + 72);
    msg.extend_from_slice(input);
    msg.push(0x80);
    while (msg.len() % 64) != 56 {
        msg.push(0);
    }
    msg.extend_from_slice(&bit_len.to_le_bytes());

    for chunk in msg.chunks_exact(64) {
        let mut m = [0u32; 16];
        for (i, word) in m.iter_mut().enumerate() {
            let base = i * 4;
            *word = u32::from_le_bytes([chunk[base], chunk[base + 1], chunk[base + 2], chunk[base + 3]]);
        }
        let (mut a, mut b, mut c, mut d) = (a0, b0, c0, d0);
        for i in 0..64 {
            let (f, g) = match i {
                0..=15 => ((b & c) | ((!b) & d), i),
                16..=31 => ((d & b) | ((!d) & c), (5 * i + 1) % 16),
                32..=47 => (b ^ c ^ d, (3 * i + 5) % 16),
                _ => (c ^ (b | (!d)), (7 * i) % 16),
            };
            let temp = d;
            d = c;
            c = b;
            let sum = a.wrapping_add(f).wrapping_add(K[i]).wrapping_add(m[g]);
            b = b.wrapping_add(sum.rotate_left(S[i]));
            a = temp;
        }
        a0 = a0.wrapping_add(a);
        b0 = b0.wrapping_add(b);
        c0 = c0.wrapping_add(c);
        d0 = d0.wrapping_add(d);
    }

    let mut digest = [0u8; 16];
    digest[0..4].copy_from_slice(&a0.to_le_bytes());
    digest[4..8].copy_from_slice(&b0.to_le_bytes());
    digest[8..12].copy_from_slice(&c0.to_le_bytes());
    digest[12..16].copy_from_slice(&d0.to_le_bytes());

    let mut hex = String::with_capacity(32);
    for byte in digest {
        use std::fmt::Write;
        let _ = write!(&mut hex, "{byte:02x}");
    }
    hex
}

fn sign_params(params: &BTreeMap<String, String>, secret: &str) -> String {
    let mut raw = String::new();
    for (k, v) in params {
        if k == "format" || k == "callback" {
            continue;
        }
        raw.push_str(k);
        raw.push_str(v);
    }
    raw.push_str(secret);
    md5_hex(raw.as_bytes())
}

fn parse_lastfm_error(val: &Value) -> Option<String> {
    if let Some(err_code) = val.get("error").and_then(|v| v.as_i64()) {
        let msg = val
            .get("message")
            .and_then(|v| v.as_str())
            .unwrap_or("Last.fm API error");
        return Some(format!("Last.fm error {err_code}: {msg}"));
    }
    None
}

fn post_signed(mut params: BTreeMap<String, String>, secret: &str) -> Result<Value, String> {
    let sig = sign_params(&params, secret);
    params.insert("api_sig".to_string(), sig);
    params.insert("format".to_string(), "json".to_string());

    let body = params
        .iter()
        .map(|(k, v)| format!("{}={}", urlencoding::encode(k), urlencoding::encode(v)))
        .collect::<Vec<_>>()
        .join("&");

    let resp = match lastfm_agent()
        .post(LASTFM_API_URL)
        .set("Content-Type", "application/x-www-form-urlencoded")
        .send_string(&body)
    {
        Ok(r) => r,
        Err(ureq::Error::Status(code, r)) => {
            if let Ok(v) = r.into_json::<Value>() {
                if let Some(msg) = parse_lastfm_error(&v) {
                    return Err(msg);
                }
            }
            return Err(format!("Last.fm HTTP {code}"));
        }
        Err(e) => return Err(format!("Last.fm network error: {e}")),
    };

    let val: Value = resp
        .into_json()
        .map_err(|e| format!("Failed to parse Last.fm JSON: {e}"))?;
    if let Some(err) = parse_lastfm_error(&val) {
        return Err(err);
    }
    Ok(val)
}

pub fn request_auth_token(api_key: &str, api_secret: &str) -> Result<(String, String), String> {
    let mut params = BTreeMap::new();
    params.insert("method".to_string(), "auth.getToken".to_string());
    params.insert("api_key".to_string(), api_key.trim().to_string());

    let val = post_signed(params, api_secret.trim())?;
    let token = val
        .get("token")
        .and_then(|v| v.as_str())
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .ok_or_else(|| "Last.fm did not return an auth token.".to_string())?;

    let auth_url = format!(
        "https://www.last.fm/api/auth/?api_key={}&token={}",
        urlencoding::encode(api_key.trim()),
        urlencoding::encode(&token)
    );
    Ok((token, auth_url))
}

pub fn exchange_token_for_session(
    api_key: &str,
    api_secret: &str,
    token: &str,
) -> Result<LastfmSessionInfo, String> {
    let clean_tok = token.trim();
    if clean_tok.is_empty() {
        return Err("No pending Last.fm auth token found. Click Connect Last.fm first.".to_string());
    }
    let mut params = BTreeMap::new();
    params.insert("method".to_string(), "auth.getSession".to_string());
    params.insert("api_key".to_string(), api_key.trim().to_string());
    params.insert("token".to_string(), clean_tok.to_string());

    let val = post_signed(params, api_secret.trim())?;
    let sess = val
        .get("session")
        .ok_or_else(|| "Last.fm session missing from response. Make sure you clicked 'Yes, allow access' in your browser.".to_string())?;
    let username = sess
        .get("name")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .trim()
        .to_string();
    let session_key = sess
        .get("key")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .trim()
        .to_string();
    let subscriber = sess
        .get("subscriber")
        .and_then(|v| v.as_i64().or_else(|| v.as_str().and_then(|s| s.parse::<i64>().ok())))
        .unwrap_or(0)
        > 0;

    if session_key.is_empty() {
        return Err("Last.fm returned an empty session key.".to_string());
    }
    Ok(LastfmSessionInfo {
        username,
        session_key,
        subscriber,
    })
}

pub fn update_now_playing(
    api_key: &str,
    api_secret: &str,
    session_key: &str,
    artist: &str,
    track: &str,
    album: &str,
    duration_sec: u32,
) -> Result<(), String> {
    let a = artist.trim();
    let t = track.trim();
    if a.is_empty() || t.is_empty() || session_key.trim().is_empty() {
        return Ok(());
    }
    let mut params = BTreeMap::new();
    params.insert("method".to_string(), "track.updateNowPlaying".to_string());
    params.insert("api_key".to_string(), api_key.trim().to_string());
    params.insert("sk".to_string(), session_key.trim().to_string());
    params.insert("artist".to_string(), a.to_string());
    params.insert("track".to_string(), t.to_string());
    let alb = album.trim();
    if !alb.is_empty()
        && !alb.eq_ignore_ascii_case("YouTube Music")
        && !alb.starts_with("Suggested")
        && !alb.starts_with("Discover")
        && !alb.starts_with("Scene Radio")
    {
        params.insert("album".to_string(), alb.to_string());
    }
    if duration_sec >= 20 {
        params.insert("duration".to_string(), duration_sec.to_string());
    }
    let _ = post_signed(params, api_secret.trim())?;
    Ok(())
}

pub fn scrobble_single(
    api_key: &str,
    api_secret: &str,
    session_key: &str,
    entry: &PendingLastfmScrobble,
) -> Result<(), String> {
    let a = entry.artist.trim();
    let t = entry.track.trim();
    if a.is_empty() || t.is_empty() || session_key.trim().is_empty() {
        return Ok(());
    }
    let mut params = BTreeMap::new();
    params.insert("method".to_string(), "track.scrobble".to_string());
    params.insert("api_key".to_string(), api_key.trim().to_string());
    params.insert("sk".to_string(), session_key.trim().to_string());
    params.insert("artist".to_string(), a.to_string());
    params.insert("track".to_string(), t.to_string());
    params.insert("timestamp".to_string(), entry.timestamp.to_string());
    let alb = entry.album.trim();
    if !alb.is_empty()
        && !alb.eq_ignore_ascii_case("YouTube Music")
        && !alb.starts_with("Suggested")
        && !alb.starts_with("Discover")
        && !alb.starts_with("Scene Radio")
    {
        params.insert("album".to_string(), alb.to_string());
    }
    if entry.duration_sec >= 20 {
        params.insert("duration".to_string(), entry.duration_sec.to_string());
    }
    let _ = post_signed(params, api_secret.trim())?;
    Ok(())
}

/// Queries Last.fm `artist.getSimilar` for listener-overlap peer artists and match scores (`0.0..=1.0`).
/// Replaces the brittle Music-Map HTML scraper with structured JSON when a Last.fm API key is available.
pub fn fetch_similar_artists_with_scores(
    custom_api_key: &str,
    artist: &str,
    limit: usize,
) -> Vec<(String, f32)> {
    let clean = artist.trim();
    if clean.len() < 2 {
        return Vec::new();
    }
    let Some(api_key) = resolve_api_key_only(custom_api_key) else {
        return Vec::new();
    };
    let lim = limit.clamp(4, 100);
    let url = format!(
        "{LASTFM_API_URL}?method=artist.getsimilar&artist={}&api_key={}&limit={lim}&autocorrect=1&format=json",
        urlencoding::encode(clean),
        urlencoding::encode(&api_key)
    );
    let Ok(resp) = lastfm_agent().get(&url).call() else {
        return Vec::new();
    };
    let Ok(val) = resp.into_json::<Value>() else {
        return Vec::new();
    };
    let Some(arr) = val
        .get("similarartists")
        .and_then(|s| s.get("artist"))
        .and_then(|a| a.as_array())
    else {
        return Vec::new();
    };
    let mut out = Vec::with_capacity(arr.len());
    for item in arr {
        let name = item
            .get("name")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .trim()
            .to_string();
        if name.len() < 2 {
            continue;
        }
        let score = item
            .get("match")
            .and_then(|v| {
                v.as_f64()
                    .map(|f| f as f32)
                    .or_else(|| v.as_str().and_then(|s| s.parse::<f32>().ok()))
            })
            .unwrap_or(0.5);
        out.push((name, score.clamp(0.0, 1.0)));
    }
    out
}
// ============================================================================
// v0.5.2: Artist Orbit & Genre Iceberg (Last.fm Graph + Depth Strata)
// ============================================================================

#[derive(Debug, Clone, serde::Serialize)]
pub struct OrbitNode {
    pub name: String,
    pub similarity: f32,
    pub ring: u8,
    pub url: String,
}

#[derive(Debug, Clone, serde::Serialize)]
pub struct ArtistOrbitResult {
    pub center: String,
    pub center_tags: Vec<String>,
    pub nodes: Vec<OrbitNode>,
}

#[derive(Debug, Clone, serde::Serialize)]
pub struct IcebergArtist {
    pub name: String,
    pub rank: usize,
    pub depth_score: u8,
    pub url: String,
}

#[derive(Debug, Clone, serde::Serialize)]
pub struct IcebergTier {
    pub tier: u8,
    pub label: String,
    pub subtitle: String,
    pub artists: Vec<IcebergArtist>,
}

#[derive(Debug, Clone, serde::Serialize)]
pub struct GenreIcebergResult {
    pub genre: String,
    pub total_scanned: usize,
    pub tiers: Vec<IcebergTier>,
}

fn orbit_cache() -> &'static std::sync::Mutex<std::collections::HashMap<String, (std::time::Instant, ArtistOrbitResult)>> {
    static CACHE: std::sync::OnceLock<std::sync::Mutex<std::collections::HashMap<String, (std::time::Instant, ArtistOrbitResult)>>> = std::sync::OnceLock::new();
    CACHE.get_or_init(|| std::sync::Mutex::new(std::collections::HashMap::new()))
}

fn iceberg_cache() -> &'static std::sync::Mutex<std::collections::HashMap<String, (std::time::Instant, GenreIcebergResult)>> {
    static CACHE: std::sync::OnceLock<std::sync::Mutex<std::collections::HashMap<String, (std::time::Instant, GenreIcebergResult)>>> = std::sync::OnceLock::new();
    CACHE.get_or_init(|| std::sync::Mutex::new(std::collections::HashMap::new()))
}

fn is_noise_tag(tag: &str) -> bool {
    let t = tag.trim().to_ascii_lowercase();
    t.len() < 2
        || t == "seen live"
        || t == "favorites"
        || t == "favourites"
        || t == "my favorite"
        || t == "awesome"
        || t == "albums i own"
        || t == "spotify"
        || t == "under 2000 listeners"
}

fn fetch_artist_top_tags(api_key: &str, artist: &str, limit: usize) -> Vec<String> {
    let url = format!(
        "{LASTFM_API_URL}?method=artist.gettoptags&artist={}&api_key={}&autocorrect=1&format=json",
        urlencoding::encode(artist),
        urlencoding::encode(api_key)
    );
    let Ok(resp) = lastfm_agent().get(&url).call() else {
        return Vec::new();
    };
    let Ok(val) = resp.into_json::<Value>() else {
        return Vec::new();
    };
    let Some(arr) = val
        .get("toptags")
        .and_then(|t| t.get("tag"))
        .and_then(|a| a.as_array())
    else {
        return Vec::new();
    };
    let mut out = Vec::new();
    for item in arr {
        let name = item
            .get("name")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .trim();
        if name.is_empty() || is_noise_tag(name) {
            continue;
        }
        if !out.iter().any(|x: &String| x.eq_ignore_ascii_case(name)) {
            out.push(name.to_string());
        }
        if out.len() >= limit {
            break;
        }
    }
    out
}

pub fn fetch_artist_orbit(custom_api_key: &str, artist: &str) -> Result<ArtistOrbitResult, String> {
    let clean = artist.trim();
    if clean.len() < 2 {
        return Err("Enter an artist name to map their orbit.".to_string());
    }
    let cache_key = clean.to_ascii_lowercase();
    if let Ok(guard) = orbit_cache().lock() {
        if let Some((ts, cached)) = guard.get(&cache_key) {
            if ts.elapsed().as_secs() < 1800 {
                return Ok(cached.clone());
            }
        }
    }
    let api_key = resolve_api_key_only(custom_api_key)
        .ok_or_else(|| "Last.fm API key is not configured.".to_string())?;

    let center_tags = fetch_artist_top_tags(&api_key, clean, 6);
    let peers = fetch_similar_artists_with_scores(custom_api_key, clean, 24);
    if peers.is_empty() {
        return Err(format!("No similar artists found for '{clean}'."));
    }

    let mut nodes = Vec::with_capacity(peers.len());
    for (idx, (name, sim)) in peers.into_iter().enumerate() {
        let ring = if idx < 6 {
            1
        } else if idx < 14 {
            2
        } else {
            3
        };
        let url = format!("https://www.last.fm/music/{}", urlencoding::encode(&name));
        nodes.push(OrbitNode {
            name,
            similarity: sim,
            ring,
            url,
        });
    }

    let result = ArtistOrbitResult {
        center: clean.to_string(),
        center_tags,
        nodes,
    };

    if let Ok(mut guard) = orbit_cache().lock() {
        if guard.len() > 64 {
            guard.clear();
        }
        guard.insert(cache_key, (std::time::Instant::now(), result.clone()));
    }
    Ok(result)
}

fn fetch_tag_artists_page(api_key: &str, genre: &str, page: usize, limit: usize) -> Vec<(String, usize, String)> {
    let url = format!(
        "{LASTFM_API_URL}?method=tag.gettopartists&tag={}&api_key={}&page={page}&limit={limit}&format=json",
        urlencoding::encode(genre),
        urlencoding::encode(api_key)
    );
    let Ok(resp) = lastfm_agent().get(&url).call() else {
        return Vec::new();
    };
    let Ok(val) = resp.into_json::<Value>() else {
        return Vec::new();
    };
    let Some(arr) = val
        .get("topartists")
        .and_then(|t| t.get("artist"))
        .and_then(|a| a.as_array())
    else {
        return Vec::new();
    };
    let base_rank = (page.saturating_sub(1)) * limit;
    let mut out = Vec::with_capacity(arr.len());
    for (i, item) in arr.iter().enumerate() {
        let name = item
            .get("name")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .trim()
            .to_string();
        let lower = name.to_ascii_lowercase();
        if name.len() < 2 || lower == "[unknown]" || lower == "various artists" {
            continue;
        }
        let url = item
            .get("url")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .trim()
            .to_string();
        out.push((name, base_rank + i + 1, url));
    }
    out
}

pub fn fetch_genre_iceberg(custom_api_key: &str, genre: &str) -> Result<GenreIcebergResult, String> {
    let clean = genre.trim();
    if clean.len() < 2 {
        return Err("Enter a genre name to dive into its iceberg.".to_string());
    }
    let cache_key = clean.to_ascii_lowercase();
    if let Ok(guard) = iceberg_cache().lock() {
        if let Some((ts, cached)) = guard.get(&cache_key) {
            if ts.elapsed().as_secs() < 1800 {
                return Ok(cached.clone());
            }
        }
    }
    let api_key = resolve_api_key_only(custom_api_key)
        .ok_or_else(|| "Last.fm API key is not configured.".to_string())?;

    // Sample 4 depth strata: Page 1 (1-30), Page 4 (91-120), Page 10 (271-300), Page 22 (631-660)
    let p1 = fetch_tag_artists_page(&api_key, clean, 1, 30);
    if p1.is_empty() {
        return Err(format!("No artists found for genre '{clean}'."));
    }
    let p4 = fetch_tag_artists_page(&api_key, clean, 4, 24);
    let p10 = fetch_tag_artists_page(&api_key, clean, 10, 24);
    let p22 = fetch_tag_artists_page(&api_key, clean, 22, 24);

    let mut seen = std::collections::HashSet::<String>::new();
    let mut take_unique = |src: &[(String, usize, String)], max_n: usize, depth_base: u8| -> Vec<IcebergArtist> {
        let mut res = Vec::new();
        for (idx, (name, rank, url)) in src.iter().enumerate() {
            let key = name.to_ascii_lowercase();
            if !seen.insert(key) {
                continue;
            }
            let score = depth_base.saturating_add((idx as u8).min(15)).min(100);
            res.push(IcebergArtist {
                name: name.clone(),
                rank: *rank,
                depth_score: score,
                url: url.clone(),
            });
            if res.len() >= max_n {
                break;
            }
        }
        res
    };

    let t1 = take_unique(&p1[..p1.len().min(10)], 8, 5);
    let t2 = take_unique(if p1.len() > 10 { &p1[10..] } else { &[] }, 8, 25);
    let t3 = take_unique(&p4, 8, 48);
    let t4 = take_unique(&p10, 8, 70);
    let t5 = take_unique(&p22, 8, 86);

    let total_scanned = p1.len() + p4.len() + p10.len() + p22.len();
    let mut tiers = Vec::new();
    let specs = [
        (1u8, "Surface", "Mainstream icons & genre gateways", t1),
        (2u8, "Sunlight", "Core scene staples & festival regulars", t2),
        (3u8, "Twilight", "Critically acclaimed & touring mainstays", t3),
        (4u8, "Midnight", "Cult discographies & dedicated followings", t4),
        (5u8, "Abyssal", "Deep underground & purist hidden gems", t5),
    ];
    for (tier, label, subtitle, artists) in specs {
        if !artists.is_empty() {
            tiers.push(IcebergTier {
                tier,
                label: label.to_string(),
                subtitle: subtitle.to_string(),
                artists,
            });
        }
    }

    let result = GenreIcebergResult {
        genre: clean.to_string(),
        total_scanned,
        tiers,
    };

    if let Ok(mut guard) = iceberg_cache().lock() {
        if guard.len() > 64 {
            guard.clear();
        }
        guard.insert(cache_key, (std::time::Instant::now(), result.clone()));
    }
    Ok(result)
}