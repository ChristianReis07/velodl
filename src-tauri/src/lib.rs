mod binaries;
mod downloader;
mod models;
mod settings;
mod updater;

use std::sync::Arc;
use tauri::{AppHandle, Manager, State};
use tokio::sync::Mutex;

use crate::downloader::DownloadManager;
use crate::models::{AppSettings, DownloadTask, EngineStatus, EnqueueRequest, VideoInfo};

pub struct AppState {
    pub manager: DownloadManager,
    pub settings: Arc<Mutex<AppSettings>>,
}

#[tauri::command]
async fn get_engine_status(app: AppHandle) -> Result<EngineStatus, String> {
    Ok(binaries::get_engine_status(&app).await)
}

#[tauri::command]
async fn download_ytdlp(app: AppHandle) -> Result<EngineStatus, String> {
    binaries::download_ytdlp(&app).await
}

#[tauri::command]
async fn download_ffmpeg(app: AppHandle) -> Result<EngineStatus, String> {
    binaries::download_ffmpeg(&app).await
}

#[tauri::command]
async fn get_settings(state: State<'_, AppState>) -> Result<AppSettings, String> {
    Ok(state.settings.lock().await.clone())
}

#[tauri::command]
async fn save_settings(
    app: AppHandle,
    state: State<'_, AppState>,
    settings: AppSettings,
) -> Result<AppSettings, String> {
    let saved = settings::save_settings(&app, settings)?;
    state.manager.update_concurrency(saved.max_concurrent).await;
    *state.settings.lock().await = saved.clone();
    Ok(saved)
}

#[tauri::command]
async fn fetch_video_info(
    app: AppHandle,
    state: State<'_, AppState>,
    url: String,
) -> Result<VideoInfo, String> {
    let current_settings = state.settings.lock().await.clone();
    state
        .manager
        .fetch_video_info(&app, &current_settings, &url)
        .await
}

#[tauri::command]
async fn enqueue_download(
    app: AppHandle,
    state: State<'_, AppState>,
    req: EnqueueRequest,
) -> Result<DownloadTask, String> {
    let current_settings = state.settings.lock().await.clone();
    state
        .manager
        .enqueue_download(app, current_settings, req)
        .await
}

#[tauri::command]
async fn list_downloads(state: State<'_, AppState>) -> Result<Vec<DownloadTask>, String> {
    Ok(state.manager.list_tasks().await)
}

#[tauri::command]
async fn cancel_download(
    app: AppHandle,
    state: State<'_, AppState>,
    id: String,
) -> Result<(), String> {
    state.manager.cancel_download(&app, &id).await
}

#[tauri::command]
async fn remove_download(state: State<'_, AppState>, id: String) -> Result<Vec<DownloadTask>, String> {
    state.manager.remove_task(&id).await
}

#[tauri::command]
async fn clear_completed(state: State<'_, AppState>) -> Result<Vec<DownloadTask>, String> {
    Ok(state.manager.clear_completed().await)
}

#[tauri::command]
async fn open_folder(state: State<'_, AppState>, path: String) -> Result<(), String> {
    state.manager.open_folder(&path)
}

#[tauri::command]
async fn check_github_release(
    app: AppHandle,
) -> Result<Option<updater::GitHubReleaseUpdate>, String> {
    updater::check_github_release(&app).await
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_process::init())
        .setup(|app| {
            #[cfg(desktop)]
            app.handle()
                .plugin(tauri_plugin_updater::Builder::new().build())?;
            let loaded_settings = settings::load_settings(app.handle());
            let manager = DownloadManager::new(loaded_settings.max_concurrent);
            app.manage(AppState {
                manager,
                settings: Arc::new(Mutex::new(loaded_settings)),
            });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            get_engine_status,
            download_ytdlp,
            download_ffmpeg,
            get_settings,
            save_settings,
            fetch_video_info,
            enqueue_download,
            list_downloads,
            cancel_download,
            remove_download,
            clear_completed,
            open_folder,
            check_github_release,
        ])
        .run(tauri::generate_context!())
        .expect("erro ao executar aplicativo VeloDL");
}
