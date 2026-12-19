use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum DownloadFormat {
    #[serde(rename = "video_1080p")]
    Video1080p,
    #[serde(rename = "video_720p")]
    Video720p,
    #[serde(rename = "video_420p")]
    Video420p,
    #[serde(rename = "audio_mp3_320")]
    AudioMp3320,
    #[serde(rename = "audio_mp3_192")]
    AudioMp3192,
    #[serde(rename = "audio_m4a")]
    AudioM4a,
    #[serde(rename = "audio_opus")]
    AudioOpus,
    #[serde(rename = "audio_flac")]
    AudioFlac,
    #[serde(rename = "audio_wav")]
    AudioWav,
}

impl DownloadFormat {
    pub fn is_audio(&self) -> bool {
        !matches!(
            self,
            DownloadFormat::Video1080p | DownloadFormat::Video720p | DownloadFormat::Video420p
        )
    }

    pub fn label(&self) -> &'static str {
        match self {
            DownloadFormat::Video1080p => "1080p MP4",
            DownloadFormat::Video720p => "720p MP4",
            DownloadFormat::Video420p => "420p MP4",
            DownloadFormat::AudioMp3320 => "MP3 320k",
            DownloadFormat::AudioMp3192 => "MP3 192k",
            DownloadFormat::AudioM4a => "M4A",
            DownloadFormat::AudioOpus => "OPUS",
            DownloadFormat::AudioFlac => "FLAC",
            DownloadFormat::AudioWav => "WAV",
        }
    }

    pub fn build_ytdlp_args(&self, embed_metadata: bool, embed_thumbnail: bool) -> Vec<String> {
        let mut args: Vec<String> = match self {
            DownloadFormat::Video1080p => vec![
                "-f".into(),
                "bv*[height<=1080][ext=mp4]+ba[ext=m4a]/bv*[height<=1080]+ba/b[height<=1080]/bv*+ba/b".into(),
                "--merge-output-format".into(),
                "mp4".into(),
            ],
            DownloadFormat::Video720p => vec![
                "-f".into(),
                "bv*[height<=720][ext=mp4]+ba[ext=m4a]/bv*[height<=720]+ba/b[height<=720]/bv*+ba/b".into(),
                "--merge-output-format".into(),
                "mp4".into(),
            ],
            DownloadFormat::Video420p => vec![
                "-f".into(),
                "bv*[height<=420][ext=mp4]+ba[ext=m4a]/bv*[height<=420]+ba/b[height<=420]/b[height<=480]/bv*+ba/b".into(),
                "--merge-output-format".into(),
                "mp4".into(),
            ],
            DownloadFormat::AudioMp3320 => vec![
                "-f".into(),
                "bestaudio/best".into(),
                "-x".into(),
                "--audio-format".into(),
                "mp3".into(),
                "--audio-quality".into(),
                "0".into(),
            ],
            DownloadFormat::AudioMp3192 => vec![
                "-f".into(),
                "bestaudio/best".into(),
                "-x".into(),
                "--audio-format".into(),
                "mp3".into(),
                "--audio-quality".into(),
                "192K".into(),
            ],
            DownloadFormat::AudioM4a => vec![
                "-f".into(),
                "bestaudio/best".into(),
                "-x".into(),
                "--audio-format".into(),
                "m4a".into(),
                "--audio-quality".into(),
                "0".into(),
            ],
            DownloadFormat::AudioOpus => vec![
                "-f".into(),
                "bestaudio/best".into(),
                "-x".into(),
                "--audio-format".into(),
                "opus".into(),
                "--audio-quality".into(),
                "0".into(),
            ],
            DownloadFormat::AudioFlac => vec![
                "-f".into(),
                "bestaudio/best".into(),
                "-x".into(),
                "--audio-format".into(),
                "flac".into(),
            ],
            DownloadFormat::AudioWav => vec![
                "-f".into(),
                "bestaudio/best".into(),
                "-x".into(),
                "--audio-format".into(),
                "wav".into(),
            ],
        };

        if self.is_audio() {
            if embed_metadata {
                args.push("--embed-metadata".into());
            }
            if embed_thumbnail && !matches!(self, DownloadFormat::AudioWav) {
                args.push("--embed-thumbnail".into());
            }
        }

        args
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum DownloadStatus {
    Queued,
    Preparing,
    Downloading,
    Processing,
    Completed,
    Cancelled,
    Error,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DownloadTask {
    pub id: String,
    pub url: String,
    pub title: String,
    pub uploader: Option<String>,
    pub thumbnail: Option<String>,
    pub duration: Option<u64>,
    pub format: DownloadFormat,
    pub status: DownloadStatus,
    pub progress: f64,
    pub speed: Option<String>,
    pub eta: Option<String>,
    pub total_size: Option<String>,
    pub output_dir: String,
    pub output_path: Option<String>,
    pub error: Option<String>,
    pub logs: Vec<String>,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct VideoInfo {
    pub id: String,
    pub url: String,
    pub title: String,
    pub uploader: Option<String>,
    pub thumbnail: Option<String>,
    pub duration: Option<u64>,
    pub view_count: Option<u64>,
    pub max_height: Option<u32>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct EnqueueRequest {
    pub url: String,
    pub format: DownloadFormat,
    pub title: Option<String>,
    pub uploader: Option<String>,
    pub thumbnail: Option<String>,
    pub duration: Option<u64>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "snake_case")]
pub enum CookieMode {
    #[default]
    None,
    File,
    Browser,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Default)]
#[serde(rename_all = "lowercase")]
pub enum CookieBrowser {
    #[default]
    Firefox,
    Chrome,
    Edge,
    Brave,
    Safari,
}

impl CookieBrowser {
    pub fn as_ytdlp_arg(&self) -> &'static str {
        match self {
            CookieBrowser::Firefox => "firefox",
            CookieBrowser::Chrome => "chrome",
            CookieBrowser::Edge => "edge",
            CookieBrowser::Brave => "brave",
            CookieBrowser::Safari => "safari",
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AppSettings {
    pub output_dir: String,
    pub filename_template: String,
    pub max_concurrent: usize,
    pub embed_metadata: bool,
    pub embed_thumbnail: bool,
    pub no_playlist: bool,
    #[serde(default)]
    pub cookie_mode: CookieMode,
    #[serde(default)]
    pub cookie_file_path: String,
    #[serde(default)]
    pub cookie_browser: CookieBrowser,
    #[serde(default)]
    pub cookies_fallback_only: bool,
}

impl Default for AppSettings {
    fn default() -> Self {
        let base_downloads = dirs::download_dir()
            .or_else(|| dirs::home_dir().map(|h| h.join("Downloads")))
            .unwrap_or_else(|| std::path::PathBuf::from("."));
        let default_dir = base_downloads.join("VeloDL");
        Self {
            output_dir: default_dir.to_string_lossy().to_string(),
            filename_template: "%(title)s.%(ext)s".to_string(),
            max_concurrent: 2,
            embed_metadata: true,
            embed_thumbnail: true,
            no_playlist: true,
            cookie_mode: CookieMode::None,
            cookie_file_path: String::new(),
            cookie_browser: CookieBrowser::Firefox,
            cookies_fallback_only: false,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct EngineStatus {
    pub ytdlp_path: Option<String>,
    pub ytdlp_version: Option<String>,
    pub ffmpeg_path: Option<String>,
    pub ffmpeg_version: Option<String>,
    pub ready: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct EngineDownloadProgress {
    pub component: String,
    pub stage: String,
    pub progress: f64,
}
