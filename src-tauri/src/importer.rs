use crate::api::decode_html_entities;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::HashSet;
use std::time::Duration;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ImportedTrack {
    pub artist: String,
    pub title: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ImportPreview {
    pub source: String,
    pub suggested_title: String,
    pub tracks: Vec<ImportedTrack>,
    pub note: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct ImportProgressEvent {
    pub phase: String,
    pub current: usize,
    pub total: usize,
    pub matched: usize,
    pub failed: usize,
    pub message: String,
    pub playlist_title: String,
    pub playlist_id: String,
    pub done: bool,
    pub error: Option<String>,
}

fn web_agent() -> ureq::Agent {
    ureq::AgentBuilder::new()
        .timeout(Duration::from_secs(18))
        .user_agent("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36")
        .build()
}

fn dedupe_tracks(raw: Vec<ImportedTrack>, max_count: usize) -> Vec<ImportedTrack> {
    let mut seen: HashSet<String> = HashSet::new();
    let mut out: Vec<ImportedTrack> = Vec::new();
    for t in raw {
        let artist = decode_html_entities(t.artist.trim()).trim().to_string();
        let title = decode_html_entities(t.title.trim()).trim().to_string();
        if title.is_empty() {
            continue;
        }
        let key = format!("{}::{}", artist.to_lowercase(), title.to_lowercase());
        if seen.insert(key) {
            out.push(ImportedTrack { artist, title });
            if out.len() >= max_count {
                break;
            }
        }
    }
    out
}

fn parse_csv_line(line: &str) -> Vec<String> {
    let mut cols = Vec::new();
    let mut cur = String::new();
    let mut in_quotes = false;
    let mut chars = line.chars().peekable();
    while let Some(c) = chars.next() {
        if c == '"' {
            if in_quotes && chars.peek() == Some(&'"') {
                cur.push('"');
                chars.next();
            } else {
                in_quotes = !in_quotes;
            }
        } else if c == ',' && !in_quotes {
            cols.push(cur.trim().to_string());
            cur.clear();
        } else {
            cur.push(c);
        }
    }
    cols.push(cur.trim().to_string());
    cols
}

pub fn parse_raw_tracklist(raw_text: &str) -> Vec<ImportedTrack> {
    let lines: Vec<&str> = raw_text
        .lines()
        .map(|l| l.trim())
        .filter(|l| !l.is_empty())
        .collect();
    if lines.is_empty() {
        return Vec::new();
    }

    // Detect CSV header (Exportify / Spotify / Apple Music CSV)
    let first_cols = parse_csv_line(lines[0]);
    if first_cols.len() >= 2 {
        let lower_cols: Vec<String> = first_cols.iter().map(|c| c.to_lowercase()).collect();
        let title_idx = lower_cols.iter().position(|c| {
            c == "track name" || c == "track" || c == "title" || c == "song" || c == "name"
        });
        let artist_idx = lower_cols.iter().position(|c| {
            c.contains("artist")
        });
        if let (Some(ti), Some(ai)) = (title_idx, artist_idx) {
            let mut out = Vec::new();
            for line in lines.iter().skip(1) {
                let cols = parse_csv_line(line);
                let title = cols.get(ti).cloned().unwrap_or_default();
                let artist = cols.get(ai).cloned().unwrap_or_default();
                if !title.trim().is_empty() {
                    out.push(ImportedTrack {
                        artist: artist.replace(';', ", "),
                        title,
                    });
                }
            }
            if !out.is_empty() {
                return dedupe_tracks(out, 100);
            }
        }
    }

    // Fallback: plain "Artist - Title" or tab-separated lines
    let mut out = Vec::new();
    for line in lines {
        let cleaned = line
            .trim_start_matches(|c: char| c.is_ascii_digit() || c == '.' || c == ')' || c == ' ');
        if let Some((a, t)) = cleaned.split_once('\t') {
            out.push(ImportedTrack {
                artist: a.trim().to_string(),
                title: t.trim().to_string(),
            });
        } else if let Some((a, t)) = cleaned.split_once(" - ") {
            out.push(ImportedTrack {
                artist: a.trim().to_string(),
                title: t.trim().to_string(),
            });
        } else if let Some((a, t)) = cleaned.split_once(" — ") {
            out.push(ImportedTrack {
                artist: a.trim().to_string(),
                title: t.trim().to_string(),
            });
        } else if !cleaned.is_empty() {
            out.push(ImportedTrack {
                artist: String::new(),
                title: cleaned.to_string(),
            });
        }
    }
    dedupe_tracks(out, 100)
}

fn extract_spotify_playlist_id(input: &str) -> Option<String> {
    let trimmed = input.trim();
    if let Some(idx) = trimmed.find("playlist/") {
        let rest = &trimmed[idx + "playlist/".len()..];
        let id: String = rest
            .chars()
            .take_while(|c| c.is_ascii_alphanumeric())
            .collect();
        if id.len() >= 10 {
            return Some(id);
        }
    }
    if let Some(idx) = trimmed.find("spotify:playlist:") {
        let rest = &trimmed[idx + "spotify:playlist:".len()..];
        let id: String = rest
            .chars()
            .take_while(|c| c.is_ascii_alphanumeric())
            .collect();
        if id.len() >= 10 {
            return Some(id);
        }
    }
    None
}

fn fetch_spotify_playlist(url_or_id: &str) -> Result<ImportPreview, String> {
    let pid = extract_spotify_playlist_id(url_or_id)
        .ok_or_else(|| "Paste a valid public Spotify playlist URL (open.spotify.com/playlist/...) or upload a CSV export.".to_string())?;

    let embed_url = format!("https://open.spotify.com/embed/playlist/{pid}");
    let html = web_agent()
        .get(&embed_url)
        .call()
        .map_err(|e| format!("Could not reach Spotify embed page: {e}"))?
        .into_string()
        .map_err(|e| format!("Failed reading Spotify response: {e}"))?;

    let marker = "id=\"__NEXT_DATA__\"";
    let script_start = html
        .find(marker)
        .ok_or_else(|| "Spotify playlist is private or unavailable. Make it public or import an Exportify CSV instead.".to_string())?;
    let after_tag = &html[script_start..];
    let json_start = after_tag
        .find('>')
        .ok_or_else(|| "Could not parse Spotify playlist payload.".to_string())?
        + 1;
    let json_end = after_tag[json_start..]
        .find("</script>")
        .ok_or_else(|| "Could not locate end of Spotify playlist data.".to_string())?;
    let json_str = &after_tag[json_start..json_start + json_end];

    let val: Value = serde_json::from_str(json_str)
        .map_err(|e| format!("Failed to parse Spotify playlist JSON: {e}"))?;

    let entity = val
        .pointer("/props/pageProps/state/data/entity")
        .ok_or_else(|| "Spotify playlist metadata was empty. Ensure the playlist is public or use CSV import.".to_string())?;

    let title = entity
        .get("name")
        .and_then(|v| v.as_str())
        .or_else(|| entity.get("title").and_then(|v| v.as_str()))
        .unwrap_or("Spotify Import")
        .trim()
        .to_string();

    let mut raw_tracks = Vec::new();
    if let Some(arr) = entity.get("trackList").and_then(|v| v.as_array()) {
        for item in arr {
            let t_title = item
                .get("title")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .trim()
                .to_string();
            let t_artist = item
                .get("subtitle")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .replace('\u{00a0}', " ")
                .trim()
                .to_string();
            if !t_title.is_empty() {
                raw_tracks.push(ImportedTrack {
                    artist: t_artist,
                    title: t_title,
                });
            }
        }
    }

    let tracks = dedupe_tracks(raw_tracks, 100);
    if tracks.is_empty() {
        return Err("No tracks found in that Spotify link. Make sure the playlist is public, or drop in an Exportify CSV.".to_string());
    }

    Ok(ImportPreview {
        source: "Spotify".to_string(),
        suggested_title: title,
        note: format!("Loaded {} tracks from Spotify public playlist.", tracks.len()),
        tracks,
    })
}

fn collect_apple_jsonld_tracks(val: &Value, out: &mut Vec<ImportedTrack>) {
    match val {
        Value::Object(map) => {
            if let Some(t_arr) = map.get("track").and_then(|v| v.as_array()) {
                for item in t_arr {
                    let title = item
                        .get("name")
                        .and_then(|v| v.as_str())
                        .unwrap_or("")
                        .trim()
                        .to_string();
                    let mut artist = String::new();
                    if let Some(by) = item.get("byArtist") {
                        if let Some(arr) = by.as_array() {
                            let names: Vec<&str> = arr
                                .iter()
                                .filter_map(|a| a.get("name").and_then(|n| n.as_str()))
                                .collect();
                            artist = names.join(", ");
                        } else if let Some(n) = by.get("name").and_then(|n| n.as_str()) {
                            artist = n.to_string();
                        } else if let Some(s) = by.as_str() {
                            artist = s.to_string();
                        }
                    }
                    if !title.is_empty() {
                        out.push(ImportedTrack { artist, title });
                    }
                }
            }
            for v in map.values() {
                collect_apple_jsonld_tracks(v, out);
            }
        }
        Value::Array(arr) => {
            for v in arr {
                collect_apple_jsonld_tracks(v, out);
            }
        }
        _ => {}
    }
}

fn fetch_apple_music_playlist(url: &str) -> Result<ImportPreview, String> {
    let clean_url = url.trim();
    if !clean_url.contains("music.apple.com") {
        return Err("Paste a valid public Apple Music playlist link (music.apple.com/...) or paste/upload a tracklist.".to_string());
    }

    let html = web_agent()
        .get(clean_url)
        .call()
        .map_err(|e| format!("Could not fetch Apple Music playlist page: {e}"))?
        .into_string()
        .map_err(|e| format!("Failed reading Apple Music response: {e}"))?;

    let mut playlist_title = "Apple Music Import".to_string();
    let mut raw_tracks: Vec<ImportedTrack> = Vec::new();

    // Parse all JSON-LD blocks (Apple Music embeds schema.org MusicPlaylist JSON-LD)
    let mut search_from = 0usize;
    let ld_marker = "application/ld+json";
    while let Some(pos) = html[search_from..].find(ld_marker) {
        let abs = search_from + pos;
        let rest = &html[abs..];
        if let Some(gt) = rest.find('>') {
            let body = &rest[gt + 1..];
            if let Some(end) = body.find("</script>") {
                let block = body[..end].trim();
                if let Ok(val) = serde_json::from_str::<Value>(block) {
                    if let Some(name) = val.get("name").and_then(|v| v.as_str()) {
                        if !name.trim().is_empty() && playlist_title == "Apple Music Import" {
                            playlist_title = decode_html_entities(name.trim());
                        }
                    }
                    collect_apple_jsonld_tracks(&val, &mut raw_tracks);
                }
                search_from = abs + gt + 1 + end;
                continue;
            }
        }
        break;
    }

    let tracks = dedupe_tracks(raw_tracks, 100);
    if tracks.is_empty() {
        return Err("Apple Music did not expose public tracks for that URL. Ensure the playlist is shared publicly, or paste/upload a CSV or tracklist below.".to_string());
    }

    Ok(ImportPreview {
        source: "Apple Music".to_string(),
        suggested_title: playlist_title,
        note: format!("Loaded {} tracks from Apple Music playlist.", tracks.len()),
        tracks,
    })
}

fn extract_lastfm_username(input: &str) -> Option<String> {
    let trimmed = input.trim().trim_end_matches('/');
    if trimmed.is_empty() {
        return None;
    }
    if let Some(idx) = trimmed.find("last.fm/user/") {
        let rest = &trimmed[idx + "last.fm/user/".len()..];
        let user = rest.split('/').next().unwrap_or("").trim();
        if !user.is_empty() {
            return Some(user.to_string());
        }
    }
    let clean = trimmed.trim_start_matches('@');
    if clean.chars().all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '-') {
        return Some(clean.to_string());
    }
    None
}

fn extract_html_attr(fragment: &str, attr_name: &str) -> Option<String> {
    let needle = format!("{attr_name}=\"");
    let start = fragment.find(&needle)? + needle.len();
    let rest = &fragment[start..];
    let end = rest.find('"')?;
    Some(decode_html_entities(&rest[..end]))
}

fn fetch_lastfm_profile(username_or_url: &str, mode: &str) -> Result<ImportPreview, String> {
    let user = extract_lastfm_username(username_or_url)
        .ok_or_else(|| "Enter a valid Last.fm username or profile URL (e.g. last.fm/user/yourname).".to_string())?;

    let enc_user = urlencoding::encode(&user);
    let (url, label) = match mode {
        "loved" => (
            format!("https://www.last.fm/user/{enc_user}/loved"),
            format!("{user}'s Last.fm Loved Tracks"),
        ),
        "recent" => (
            format!("https://www.last.fm/user/{enc_user}/library"),
            format!("{user}'s Last.fm Recent Tracks"),
        ),
        "top_7day" => (
            format!("https://www.last.fm/user/{enc_user}/library/tracks?date_preset=LAST_7_DAYS"),
            format!("{user}'s Last.fm Top Tracks (7 Days)"),
        ),
        "top_1month" => (
            format!("https://www.last.fm/user/{enc_user}/library/tracks?date_preset=LAST_30_DAYS"),
            format!("{user}'s Last.fm Top Tracks (30 Days)"),
        ),
        "top_12month" => (
            format!("https://www.last.fm/user/{enc_user}/library/tracks?date_preset=LAST_365_DAYS"),
            format!("{user}'s Last.fm Top Tracks (12 Months)"),
        ),
        _ => (
            format!("https://www.last.fm/user/{enc_user}/library/tracks?date_preset=ALL"),
            format!("{user}'s Last.fm Top Tracks (All Time)"),
        ),
    };

    let html = web_agent()
        .get(&url)
        .call()
        .map_err(|e| format!("Could not load Last.fm profile '{user}': {e}"))?
        .into_string()
        .map_err(|e| format!("Failed reading Last.fm response: {e}"))?;

    let mut raw_tracks: Vec<ImportedTrack> = Vec::new();
    let mut pos = 0usize;
    while let Some(found) = html[pos..].find("data-track-name=\"") {
        let abs = pos + found;
        let window_end = (abs + 1200).min(html.len());
        let chunk = &html[abs..window_end];
        if let Some(title) = extract_html_attr(chunk, "data-track-name") {
            let artist = extract_html_attr(chunk, "data-artist-name").unwrap_or_default();
            if !title.trim().is_empty() {
                raw_tracks.push(ImportedTrack { artist, title });
            }
        }
        pos = abs + 17;
    }

    let tracks = dedupe_tracks(raw_tracks, 50);
    if tracks.is_empty() {
        return Err(format!(
            "No public tracks found for Last.fm user '{user}'. Make sure your Last.fm listening history is public or try another timeframe."
        ));
    }

    Ok(ImportPreview {
        source: "Last.fm".to_string(),
        suggested_title: label,
        note: format!("Loaded {} tracks from Last.fm profile '{user}'.", tracks.len()),
        tracks,
    })
}

pub fn preview_import(
    source: &str,
    input: &str,
    mode: &str,
    raw_text: &str,
) -> Result<ImportPreview, String> {
    if !raw_text.trim().is_empty() {
        let tracks = parse_raw_tracklist(raw_text);
        if tracks.is_empty() {
            return Err("Could not detect any tracks in the pasted/uploaded text. Use CSV or 'Artist - Title' lines.".to_string());
        }
        let clean_src = match source.to_lowercase().as_str() {
            "spotify" => "Spotify",
            "applemusic" | "apple" => "Apple Music",
            "lastfm" => "Last.fm",
            _ => "Custom",
        };
        return Ok(ImportPreview {
            source: clean_src.to_string(),
            suggested_title: format!("{clean_src} Imported Playlist"),
            note: format!("Parsed {} tracks from your tracklist / CSV.", tracks.len()),
            tracks,
        });
    }

    match source.to_lowercase().as_str() {
        "spotify" => fetch_spotify_playlist(input),
        "applemusic" | "apple" => fetch_apple_music_playlist(input),
        "lastfm" => fetch_lastfm_profile(input, mode),
        _ => Err("Unsupported import source. Choose Spotify, Apple Music, or Last.fm.".to_string()),
    }
}
