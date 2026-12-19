export type DownloadFormat =
  | "video_1080p"
  | "video_720p"
  | "video_420p"
  | "audio_mp3_320"
  | "audio_mp3_192"
  | "audio_m4a"
  | "audio_opus"
  | "audio_flac"
  | "audio_wav";

export type DownloadStatus =
  | "queued"
  | "preparing"
  | "downloading"
  | "processing"
  | "completed"
  | "cancelled"
  | "error";

export interface DownloadTask {
  id: string;
  url: string;
  title: string;
  uploader?: string | null;
  thumbnail?: string | null;
  duration?: number | null;
  format: DownloadFormat;
  status: DownloadStatus;
  progress: number;
  speed?: string | null;
  eta?: string | null;
  total_size?: string | null;
  output_dir: string;
  output_path?: string | null;
  error?: string | null;
  logs: string[];
  created_at: string;
}

export interface VideoInfo {
  id: string;
  url: string;
  title: string;
  uploader?: string | null;
  thumbnail?: string | null;
  duration?: number | null;
  view_count?: number | null;
  max_height?: number | null;
}

export interface EnqueueRequest {
  url: string;
  format: DownloadFormat;
  title?: string | null;
  uploader?: string | null;
  thumbnail?: string | null;
  duration?: number | null;
}

export type CookieMode = "none" | "file" | "browser";

export type CookieBrowser = "firefox" | "chrome" | "edge" | "brave" | "safari";

export interface AppSettings {
  output_dir: string;
  filename_template: string;
  max_concurrent: number;
  embed_metadata: boolean;
  embed_thumbnail: boolean;
  no_playlist: boolean;
  cookie_mode: CookieMode;
  cookie_file_path: string;
  cookie_browser: CookieBrowser;
  cookies_fallback_only: boolean;
}

export interface EngineStatus {
  ytdlp_path?: string | null;
  ytdlp_version?: string | null;
  ffmpeg_path?: string | null;
  ffmpeg_version?: string | null;
  ready: boolean;
}

export interface EngineDownloadProgress {
  component: string;
  stage: string;
  progress: number;
}

export interface GitHubReleaseUpdate {
  version: string;
  current_version: string;
  date?: string | null;
  body?: string | null;
  release_url: string;
}
