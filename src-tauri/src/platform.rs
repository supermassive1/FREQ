use serde::{Deserialize, Serialize};
use std::fmt;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum Platform {
    YouTubeMusic,
}

impl Platform {
    pub fn display_name(&self) -> &'static str {
        match self {
            Self::YouTubeMusic => "YouTube Music",
        }
    }

    #[allow(dead_code)]
    pub fn web_url(&self) -> &'static str {
        match self {
            Self::YouTubeMusic => "https://music.youtube.com",
        }
    }

    #[allow(dead_code)]
    pub fn accent_rgb(&self) -> (u8, u8, u8) {
        match self {
            Self::YouTubeMusic => (255, 0, 51),
        }
    }
}

impl fmt::Display for Platform {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "{}", self.display_name())
    }
}
