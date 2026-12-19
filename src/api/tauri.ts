import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import type {
  AppSettings,
  DownloadTask,
  EngineDownloadProgress,
  EngineStatus,
  EnqueueRequest,
  GitHubReleaseUpdate,
  VideoInfo,
} from "../types";

export const api = {
  getEngineStatus: () => invoke<EngineStatus>("get_engine_status"),
  downloadYtdlp: () => invoke<EngineStatus>("download_ytdlp"),
  downloadFfmpeg: () => invoke<EngineStatus>("download_ffmpeg"),

  getSettings: () => invoke<AppSettings>("get_settings"),
  saveSettings: (settings: AppSettings) =>
    invoke<AppSettings>("save_settings", { settings }),

  fetchVideoInfo: (url: string) =>
    invoke<VideoInfo>("fetch_video_info", { url }),
  enqueueDownload: (req: EnqueueRequest) =>
    invoke<DownloadTask>("enqueue_download", { req }),
  listDownloads: () => invoke<DownloadTask[]>("list_downloads"),
  cancelDownload: (id: string) => invoke<void>("cancel_download", { id }),
  removeDownload: (id: string) =>
    invoke<DownloadTask[]>("remove_download", { id }),
  clearCompleted: () => invoke<DownloadTask[]>("clear_completed"),
  openFolder: (path: string) => invoke<void>("open_folder", { path }),
  checkGitHubRelease: () =>
    invoke<GitHubReleaseUpdate | null>("check_github_release"),

  onDownloadUpdated: (cb: (task: DownloadTask) => void): Promise<UnlistenFn> =>
    listen<DownloadTask>("download-updated", (event) => cb(event.payload)),

  onEngineDownloadProgress: (
    cb: (progress: EngineDownloadProgress) => void
  ): Promise<UnlistenFn> =>
    listen<EngineDownloadProgress>("engine-download-progress", (event) =>
      cb(event.payload)
    ),
};
