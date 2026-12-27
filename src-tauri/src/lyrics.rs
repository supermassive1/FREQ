use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize)]
pub struct LyricsResult {
    pub cache_key: String,
    pub is_synced: bool,
    pub lines: Vec<(f32, String)>,
    pub status: String,
}

#[derive(Deserialize)]
struct LrclibSearchItem {
    #[serde(rename = "trackName")]
    track_name: Option<String>,
    #[serde(rename = "artistName")]
    artist_name: Option<String>,
    duration: Option<f32>,
    #[serde(rename = "syncedLyrics")]
    synced_lyrics: Option<String>,
    #[serde(rename = "plainLyrics")]
    plain_lyrics: Option<String>,
}

fn strip_bracketed_tags(input: &str) -> String {
    let mut out = String::with_capacity(input.len());
    let mut depth_paren = 0usize;
    let mut depth_brack = 0usize;
    for ch in input.chars() {
        match ch {
            '(' => depth_paren += 1,
            ')' => depth_paren = depth_paren.saturating_sub(1),
            '[' => depth_brack += 1,
            ']' => depth_brack = depth_brack.saturating_sub(1),
            _ if depth_paren == 0 && depth_brack == 0 => out.push(ch),
            _ => {}
        }
    }
    out.split_whitespace().collect::<Vec<_>>().join(" ")
}

fn clean_youtube_metadata(artist: &str, title: &str) -> (String, String) {
    let mut clean_artist = artist
        .replace(" - Topic", "")
        .replace("VEVO", "")
        .replace("Vevo", "")
        .trim()
        .to_string();

    let mut clean_title = strip_bracketed_tags(title);
    for noise in [
        "Official Music Video",
        "Official Video",
        "Official Audio",
        "Official Lyric Video",
        "Lyric Video",
        "HD",
        "4K",
    ] {
        clean_title = clean_title.replace(noise, "");
    }
    clean_title = clean_title.trim().trim_matches('-').trim().to_string();

    if let Some((left, right)) = clean_title.split_once(" - ") {
        let l = left.trim();
        let r = right.trim();
        if !l.is_empty() && !r.is_empty() {
            clean_artist = l.to_string();
            clean_title = r.to_string();
        }
    }

    (clean_artist, clean_title)
}

fn parse_lrc_lines(synced: &str) -> Vec<(f32, String)> {
    let mut parsed: Vec<(f32, String)> = Vec::new();
    for raw_line in synced.lines() {
        let mut rest = raw_line.trim();
        let mut timestamps: Vec<f32> = Vec::new();
        while rest.starts_with('[') {
            if let Some(close_idx) = rest.find(']') {
                let tag = &rest[1..close_idx];
                if let Some((mm_str, ss_str)) = tag.split_once(':') {
                    if let (Ok(mm), Ok(ss)) = (mm_str.trim().parse::<f32>(), ss_str.trim().parse::<f32>()) {
                        timestamps.push(mm * 60.0 + ss);
                    }
                }
                rest = rest[close_idx + 1..].trim();
            } else {
                break;
            }
        }
        if !timestamps.is_empty() && !rest.is_empty() {
            for ts in timestamps {
                parsed.push((ts, rest.to_string()));
            }
        }
    }
    parsed.sort_by(|a, b| a.0.partial_cmp(&b.0).unwrap_or(std::cmp::Ordering::Equal));
    parsed
}

fn lyrics_agent() -> &'static ureq::Agent {
    static AGENT: std::sync::OnceLock<ureq::Agent> = std::sync::OnceLock::new();
    AGENT.get_or_init(|| {
        let ua = format!("FREQ/{} (Windows)", env!("CARGO_PKG_VERSION"));
        ureq::AgentBuilder::new()
            .timeout(std::time::Duration::from_secs(10))
            .user_agent(&ua)
            .build()
    })
}

pub fn fetch_lrclib_lyrics(artist: &str, title: &str, duration_sec: u32) -> Result<(bool, Vec<(f32, String)>), String> {
    let (clean_artist, clean_title) = clean_youtube_metadata(artist, title);
    let agent = lyrics_agent();

    let queries = if !clean_artist.is_empty() && clean_artist.to_lowercase() != "youtube music" {
        vec![
            format!("{clean_artist} {clean_title}"),
            clean_title.clone(),
        ]
    } else {
        vec![clean_title.clone()]
    };

    for q in queries {
        let trimmed = q.trim();
        if trimmed.is_empty() {
            continue;
        }
        let url = format!(
            "https://lrclib.net/api/search?q={}",
            urlencoding::encode(trimmed)
        );
        let resp = match agent.get(&url).call() {
            Ok(r) => r,
            Err(_) => continue,
        };
        let mut items: Vec<LrclibSearchItem> = match resp.into_json() {
            Ok(v) => v,
            Err(_) => continue,
        };
        if items.is_empty() {
            continue;
        }

        let target_dur = duration_sec as f32;
        items.sort_by(|a, b| {
            let a_sync = a.synced_lyrics.as_deref().map(|s| !s.trim().is_empty()).unwrap_or(false);
            let b_sync = b.synced_lyrics.as_deref().map(|s| !s.trim().is_empty()).unwrap_or(false);
            let a_diff = a.duration.map(|d| (d - target_dur).abs()).unwrap_or(999.0);
            let b_diff = b.duration.map(|d| (d - target_dur).abs()).unwrap_or(999.0);
            b_sync
                .cmp(&a_sync)
                .then_with(|| a_diff.partial_cmp(&b_diff).unwrap_or(std::cmp::Ordering::Equal))
        });

        for item in items {
            let _ = (&item.track_name, &item.artist_name);
            if let Some(synced) = item.synced_lyrics.filter(|s| !s.trim().is_empty()) {
                let lines = parse_lrc_lines(&synced);
                if !lines.is_empty() {
                    return Ok((true, lines));
                }
            }
            if let Some(plain) = item.plain_lyrics.filter(|s| !s.trim().is_empty()) {
                let raw_lines: Vec<String> = plain
                    .lines()
                    .map(|l| l.trim().to_string())
                    .filter(|l| !l.is_empty())
                    .collect();
                if !raw_lines.is_empty() {
                    let total = (duration_sec.max(60)) as f32;
                    let step = total / (raw_lines.len() as f32).max(1.0);
                    let lines = raw_lines
                        .into_iter()
                        .enumerate()
                        .map(|(i, l)| (i as f32 * step, l))
                        .collect();
                    return Ok((false, lines));
                }
            }
        }
    }

    Err(format!("No lyrics found on LRCLIB for '{} — {}'.", clean_artist, clean_title))
}
