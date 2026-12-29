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