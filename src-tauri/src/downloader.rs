use std::collections::{HashMap, HashSet};
use std::path::Path;
use std::process::Stdio;
use std::sync::Arc;
use std::time::{Duration, Instant};

use chrono::Utc;
use tauri::{AppHandle, Emitter};
use tokio::io::{AsyncBufReadExt, BufReader};
use tokio::process::Command;
use tokio::sync::{Mutex, Semaphore};
use uuid::Uuid;

use crate::binaries::{apply_no_window, apply_no_window_std, resolve_binary};
use crate::models::{AppSettings, DownloadStatus, DownloadTask, EnqueueRequest, VideoInfo};

pub fn is_valid_url(raw: &str) -> bool {
    let trimmed = raw.trim();
    if trimmed.is_empty() || trimmed.contains(char::is_whitespace) {
        return false;
    }
    trimmed.starts_with("http://") || trimmed.starts_with("https://")
}

fn clean_field(val: &str) -> Option<String> {
    let trimmed = val.trim();
    if trimmed.is_empty()
        || trimmed.eq_ignore_ascii_case("NA")
        || trimmed.eq_ignore_ascii_case("N/A")
        || trimmed.eq_ignore_ascii_case("Unknown")
    {
        None
    } else {
        Some(trimmed.to_string())
    }
}

pub fn parse_progress_line(
    line: &str,
) -> Option<(f64, Option<String>, Option<String>, Option<String>)> {
    let trimmed = line.trim();
    let rest = trimmed.strip_prefix("VELODL|")?;
    let parts: Vec<&str> = rest.split('|').collect();
    if parts.len() < 5 {
        return None;
    }

    let pct_str = parts[0].trim().trim_end_matches('%').trim();
    let progress = pct_str.parse::<f64>().unwrap_or(0.0).clamp(0.0, 100.0);
    let speed = clean_field(parts[1]);
    let eta = clean_field(parts[2]);
    let total = clean_field(parts[3]).or_else(|| parts.get(4).and_then(|s| clean_field(s)));

    Some((progress, speed, eta, total))
}

pub fn parse_final_file_line(line: &str) -> Option<String> {
    let trimmed = line.trim();
    let path = trimmed.strip_prefix("VELODL_FILE:")?;
    let cleaned = path.trim();
    if cleaned.is_empty() {
        None
    } else {
        Some(cleaned.to_string())
    }
}

fn parse_meta_line(line: &str) -> Option<(Option<String>, Option<String>, Option<String>, Option<u64>)> {
    let trimmed = line.trim();
    let rest = trimmed.strip_prefix("VELODL_META:")?;
    let parts: Vec<&str> = rest.split("|||").collect();
    if parts.len() < 4 {
        return None;
    }
    let title = clean_field(parts[0]);
    let uploader = clean_field(parts[1]);
    let thumbnail = clean_field(parts[2]);
    let duration = parts[3].trim().parse::<f64>().ok().map(|d| d.round() as u64);
    Some((title, uploader, thumbnail, duration))
}

fn is_processing_line(line: &str) -> bool {
    line.contains("[Merger]")
        || line.contains("[ExtractAudio]")
        || line.contains("[Fixup")
        || line.contains("[Metadata]")
        || line.contains("[EmbedThumbnail]")
}

const CP1252_80_TO_9F: [char; 32] = [
    '\u{20AC}', '\u{FFFD}', '\u{201A}', '\u{0192}', '\u{201E}', '\u{2026}', '\u{2020}', '\u{2021}',
    '\u{02C6}', '\u{2030}', '\u{0160}', '\u{2039}', '\u{0152}', '\u{FFFD}', '\u{017D}', '\u{FFFD}',
    '\u{FFFD}', '\u{2018}', '\u{2019}', '\u{201C}', '\u{201D}', '\u{2022}', '\u{2013}', '\u{2014}',
    '\u{02DC}', '\u{2122}', '\u{0161}', '\u{203A}', '\u{0153}', '\u{FFFD}', '\u{017E}', '\u{0178}',
];

/// Decodes a line from yt-dlp stdout/stderr, accepting UTF-8 or falling back
/// to Windows-1252 so non-UTF-8 bytes (e.g. accented uploader/title names)
/// never cause `BufReader::lines()` to fail and drop the pipe.
pub fn decode_output_line(raw: &[u8]) -> String {
    let trimmed = raw
        .strip_suffix(b"\n")
        .unwrap_or(raw);
    let trimmed = trimmed
        .strip_suffix(b"\r")
        .unwrap_or(trimmed);

    if let Ok(utf8) = std::str::from_utf8(trimmed) {
        return utf8.to_string();
    }

    let mut out = String::with_capacity(trimmed.len());
    for &b in trimmed {
        match b {
            0x00..=0x7F => out.push(b as char),
            0x80..=0x9F => out.push(CP1252_80_TO_9F[(b - 0x80) as usize]),
            0xA0..=0xFF => out.push(char::from(b)),
        }
    }
    out
}

async fn read_raw_line<R: tokio::io::AsyncBufRead + Unpin>(
    reader: &mut R,
    buf: &mut Vec<u8>,
) -> std::io::Result<Option<String>> {
    buf.clear();
    let n = reader.read_until(b'\n', buf).await?;
    if n == 0 {
        return Ok(None);
    }
    Ok(Some(decode_output_line(buf)))
}

pub struct DownloadManager {
    tasks: Arc<Mutex<Vec<DownloadTask>>>,
    active_pids: Arc<Mutex<HashMap<String, u32>>>,
    cancelled_ids: Arc<Mutex<HashSet<String>>>,
    semaphore: Arc<Mutex<Arc<Semaphore>>>,
    semaphore_capacity: Arc<Mutex<usize>>,
}

impl DownloadManager {
    pub fn new(max_concurrent: usize) -> Self {
        let cap = max_concurrent.clamp(1, 4);
        Self {
            tasks: Arc::new(Mutex::new(Vec::new())),
            active_pids: Arc::new(Mutex::new(HashMap::new())),
            cancelled_ids: Arc::new(Mutex::new(HashSet::new())),
            semaphore: Arc::new(Mutex::new(Arc::new(Semaphore::new(cap)))),
            semaphore_capacity: Arc::new(Mutex::new(cap)),
        }
    }

    pub async fn update_concurrency(&self, max_concurrent: usize) {
        let cap = max_concurrent.clamp(1, 4);
        let mut current_cap = self.semaphore_capacity.lock().await;
        if *current_cap != cap {
            *current_cap = cap;
            let mut sem = self.semaphore.lock().await;
            *sem = Arc::new(Semaphore::new(cap));
        }
    }

    pub async fn list_tasks(&self) -> Vec<DownloadTask> {
        self.tasks.lock().await.clone()
    }

    pub async fn clear_completed(&self) -> Vec<DownloadTask> {
        let mut tasks = self.tasks.lock().await;
        tasks.retain(|t| {
            !matches!(
                t.status,
                DownloadStatus::Completed | DownloadStatus::Cancelled | DownloadStatus::Error
            )
        });
        tasks.clone()
    }

    pub async fn remove_task(&self, id: &str) -> Result<Vec<DownloadTask>, String> {
        let is_active = {
            let tasks = self.tasks.lock().await;
            tasks.iter().any(|t| {
                t.id == id
                    && matches!(
                        t.status,
                        DownloadStatus::Queued
                            | DownloadStatus::Preparing
                            | DownloadStatus::Downloading
                            | DownloadStatus::Processing
                    )
            })
        };

        if is_active {
            let _ = self.cancel_download_internal(id, None).await;
        }

        let mut tasks = self.tasks.lock().await;
        tasks.retain(|t| t.id != id);
        Ok(tasks.clone())
    }

    pub async fn cancel_download(&self, app: &AppHandle, id: &str) -> Result<(), String> {
        self.cancel_download_internal(id, Some(app)).await
    }

    async fn cancel_download_internal(
        &self,
        id: &str,
        app: Option<&AppHandle>,
    ) -> Result<(), String> {
        {
            let mut cancelled = self.cancelled_ids.lock().await;
            cancelled.insert(id.to_string());
        }

        let pid_opt = {
            let mut pids = self.active_pids.lock().await;
            pids.remove(id)
        };

        if let Some(pid) = pid_opt {
            #[cfg(target_os = "windows")]
            {
                let mut cmd = std::process::Command::new("taskkill");
                cmd.args(["/PID", &pid.to_string(), "/T", "/F"]);
                apply_no_window_std(&mut cmd);
                let _ = cmd.output();
            }
            #[cfg(not(target_os = "windows"))]
            {
                let _ = std::process::Command::new("kill")
                    .args(["-9", &pid.to_string()])
                    .output();
            }
        }

        let updated = {
            let mut tasks = self.tasks.lock().await;
            if let Some(task) = tasks.iter_mut().find(|t| t.id == id) {
                task.status = DownloadStatus::Cancelled;
                task.speed = None;
                task.eta = None;
                task.logs.push("Download cancelado pelo usuário.".into());
                Some(task.clone())
            } else {
                None
            }
        };

        if let (Some(app_handle), Some(task)) = (app, updated) {
            let _ = app_handle.emit("download-updated", task);
        }

        Ok(())
    }

    pub async fn fetch_video_info(&self, app: &AppHandle, url: &str) -> Result<VideoInfo, String> {
        let trimmed = url.trim();
        if !is_valid_url(trimmed) {
            return Err("Cole uma URL válida começando com http:// ou https://".into());
        }

        let ytdlp_name = if cfg!(windows) { "yt-dlp.exe" } else { "yt-dlp" };
        let ytdlp = resolve_binary(app, ytdlp_name)
            .ok_or_else(|| "yt-dlp não encontrado. Instale ou baixe o motor nas Configurações.".to_string())?;

        let mut cmd = Command::new(ytdlp);
        cmd.args([
            "--encoding",
            "utf-8",
            "--dump-single-json",
            "--no-playlist",
            "--skip-download",
            "--no-warnings",
            trimmed,
        ])
        .stdin(Stdio::null());
        apply_no_window(&mut cmd);

        let output = cmd
            .output()
            .await
            .map_err(|e| format!("Falha ao executar yt-dlp: {}", e))?;

        if !output.status.success() {
            let stderr = String::from_utf8_lossy(&output.stderr);
            let msg = stderr
                .lines()
                .rev()
                .find(|l| !l.trim().is_empty())
                .unwrap_or("Não foi possível obter informações do vídeo.");
            return Err(msg.to_string());
        }

        let json: serde_json::Value = serde_json::from_slice(&output.stdout)
            .map_err(|e| format!("Erro ao ler metadados JSON do yt-dlp: {}", e))?;

        let id = json
            .get("id")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .to_string();
        let title = json
            .get("title")
            .and_then(|v| v.as_str())
            .unwrap_or("Vídeo sem título")
            .to_string();
        let uploader = json
            .get("uploader")
            .or_else(|| json.get("channel"))
            .and_then(|v| v.as_str())
            .map(|s| s.to_string());
        let thumbnail = json
            .get("thumbnail")
            .and_then(|v| v.as_str())
            .map(|s| s.to_string());
        let duration = json
            .get("duration")
            .and_then(|v| v.as_f64())
            .map(|d| d.round() as u64);
        let view_count = json.get("view_count").and_then(|v| v.as_u64());

        let max_height = json
            .get("formats")
            .and_then(|v| v.as_array())
            .and_then(|arr| {
                arr.iter()
                    .filter_map(|f| {
                        let vcodec = f.get("vcodec").and_then(|v| v.as_str()).unwrap_or("none");
                        if vcodec == "none" {
                            return None;
                        }
                        f.get("height").and_then(|h| h.as_u64()).map(|h| h as u32)
                    })
                    .max()
            });

        Ok(VideoInfo {
            id,
            url: trimmed.to_string(),
            title,
            uploader,
            thumbnail,
            duration,
            view_count,
            max_height,
        })
    }

    pub async fn enqueue_download(
        &self,
        app: AppHandle,
        settings: AppSettings,
        req: EnqueueRequest,
    ) -> Result<DownloadTask, String> {
        let trimmed = req.url.trim().to_string();
        if !is_valid_url(&trimmed) {
            return Err("Cole uma URL válida começando com http:// ou https://".into());
        }

        let ytdlp_name = if cfg!(windows) { "yt-dlp.exe" } else { "yt-dlp" };
        let ytdlp = resolve_binary(&app, ytdlp_name)
            .ok_or_else(|| "yt-dlp não encontrado. Baixe o motor nas Configurações.".to_string())?;

        let ffmpeg_name = if cfg!(windows) { "ffmpeg.exe" } else { "ffmpeg" };
        let ffmpeg = resolve_binary(&app, ffmpeg_name);

        let task = DownloadTask {
            id: Uuid::new_v4().to_string(),
            url: trimmed,
            title: req
                .title
                .filter(|t| !t.trim().is_empty())
                .unwrap_or_else(|| "Obtendo informações do vídeo...".into()),
            uploader: req.uploader,
            thumbnail: req.thumbnail,
            duration: req.duration,
            format: req.format,
            status: DownloadStatus::Queued,
            progress: 0.0,
            speed: None,
            eta: None,
            total_size: None,
            output_dir: settings.output_dir.clone(),
            output_path: None,
            error: None,
            logs: vec![format!("Adicionado à fila ({})", req.format.label())],
            created_at: Utc::now().to_rfc3339(),
        };

        {
            let mut tasks = self.tasks.lock().await;
            tasks.insert(0, task.clone());
        }
        let _ = app.emit("download-updated", task.clone());

        let sem_arc = { self.semaphore.lock().await.clone() };
        let tasks_ref = Arc::clone(&self.tasks);
        let pids_ref = Arc::clone(&self.active_pids);
        let cancelled_ref = Arc::clone(&self.cancelled_ids);
        let task_id = task.id.clone();
        let task_url = task.url.clone();

        tokio::spawn(async move {
            let _permit = match sem_arc.acquire_owned().await {
                Ok(p) => p,
                Err(_) => return,
            };

            // Check if cancelled while waiting in queue
            if cancelled_ref.lock().await.contains(&task_id) {
                return;
            }

            // Transition to Preparing
            update_and_emit(&app, &tasks_ref, &task_id, |t| {
                t.status = DownloadStatus::Preparing;
                t.logs.push("Iniciando processo de download...".into());
            })
            .await;

            if let Err(e) = std::fs::create_dir_all(&settings.output_dir) {
                update_and_emit(&app, &tasks_ref, &task_id, |t| {
                    t.status = DownloadStatus::Error;
                    t.error = Some(format!("Erro ao criar pasta de destino: {}", e));
                })
                .await;
                return;
            }

            let mut args: Vec<String> = Vec::new();
            args.extend(
                req.format
                    .build_ytdlp_args(settings.embed_metadata, settings.embed_thumbnail),
            );

            if let Some(ffmpeg_path) = ffmpeg.as_ref() {
                if let Some(parent) = ffmpeg_path.parent() {
                    args.push("--ffmpeg-location".into());
                    args.push(parent.to_string_lossy().to_string());
                }
            }

            args.push("--encoding".into());
            args.push("utf-8".into());
            args.push("--windows-filenames".into());
            args.push("--newline".into());
            args.push("--progress".into());
            args.push("--progress-template".into());
            args.push(
                "download:VELODL|%(progress._percent_str)s|%(progress._speed_str)s|%(progress._eta_str)s|%(progress._total_bytes_str)s|%(progress._total_bytes_estimate_str)s".into(),
            );
            args.push("--print".into());
            args.push(
                "before_dl:VELODL_META:%(title)s|||%(uploader)s|||%(thumbnail)s|||%(duration)s".into(),
            );
            args.push("--print".into());
            args.push("after_move:VELODL_FILE:%(filepath)s".into());
            args.push("-P".into());
            args.push(settings.output_dir.clone());
            args.push("-o".into());
            args.push(settings.filename_template.clone());

            if settings.no_playlist {
                args.push("--no-playlist".into());
            }
            args.push(task_url);

            let mut cmd = Command::new(&ytdlp);
            cmd.args(&args)
                .stdin(Stdio::null())
                .stdout(Stdio::piped())
                .stderr(Stdio::piped());
            apply_no_window(&mut cmd);

            let mut child = match cmd.spawn() {
                Ok(c) => c,
                Err(e) => {
                    update_and_emit(&app, &tasks_ref, &task_id, |t| {
                        t.status = DownloadStatus::Error;
                        t.error = Some(format!("Falha ao iniciar yt-dlp: {}", e));
                    })
                    .await;
                    return;
                }
            };

            if let Some(pid) = child.id() {
                pids_ref.lock().await.insert(task_id.clone(), pid);
            }

            let stdout = child.stdout.take();
            let stderr = child.stderr.take();

            let last_stderr_err = Arc::new(Mutex::new(Option::<String>::None));

            let app_out = app.clone();
            let tasks_out = Arc::clone(&tasks_ref);
            let id_out = task_id.clone();

            let stdout_handle = tokio::spawn(async move {
                if let Some(out) = stdout {
                    let mut reader = BufReader::new(out);
                    let mut buf = Vec::new();
                    let mut last_emit = Instant::now() - Duration::from_millis(200);
                    while let Ok(Some(line)) = read_raw_line(&mut reader, &mut buf).await {
                        if let Some((title, uploader, thumbnail, duration)) = parse_meta_line(&line) {
                            update_and_emit(&app_out, &tasks_out, &id_out, |t| {
                                if let Some(ttl) = title {
                                    t.title = ttl;
                                }
                                if uploader.is_some() {
                                    t.uploader = uploader;
                                }
                                if thumbnail.is_some() {
                                    t.thumbnail = thumbnail;
                                }
                                if duration.is_some() {
                                    t.duration = duration;
                                }
                            })
                            .await;
                            continue;
                        }

                        if let Some(file_path) = parse_final_file_line(&line) {
                            update_and_emit(&app_out, &tasks_out, &id_out, |t| {
                                t.output_path = Some(file_path);
                            })
                            .await;
                            continue;
                        }

                        if let Some((pct, speed, eta, total)) = parse_progress_line(&line) {
                            let should_emit = last_emit.elapsed() >= Duration::from_millis(100) || pct >= 99.5;
                            let mut tasks = tasks_out.lock().await;
                            if let Some(t) = tasks.iter_mut().find(|x| x.id == id_out) {
                                if t.status != DownloadStatus::Cancelled {
                                    t.status = DownloadStatus::Downloading;
                                    t.progress = pct;
                                    t.speed = speed;
                                    t.eta = eta;
                                    if total.is_some() {
                                        t.total_size = total;
                                    }
                                    if should_emit {
                                        last_emit = Instant::now();
                                        let _ = app_out.emit("download-updated", t.clone());
                                    }
                                }
                            }
                            continue;
                        }

                        let processing = is_processing_line(&line);
                        let mut tasks = tasks_out.lock().await;
                        if let Some(t) = tasks.iter_mut().find(|x| x.id == id_out) {
                            if processing && t.status != DownloadStatus::Cancelled {
                                t.status = DownloadStatus::Processing;
                                t.progress = t.progress.max(99.0);
                                t.speed = None;
                                t.eta = None;
                            }
                            push_log(&mut t.logs, line);
                            if processing {
                                let _ = app_out.emit("download-updated", t.clone());
                            }
                        }
                    }
                }
            });

            let app_err = app.clone();
            let tasks_err = Arc::clone(&tasks_ref);
            let id_err = task_id.clone();
            let last_err_clone = Arc::clone(&last_stderr_err);

            let stderr_handle = tokio::spawn(async move {
                if let Some(err) = stderr {
                    let mut reader = BufReader::new(err);
                    let mut buf = Vec::new();
                    while let Ok(Some(line)) = read_raw_line(&mut reader, &mut buf).await {
                        let trimmed = line.trim().to_string();
                        if trimmed.is_empty() {
                            continue;
                        }
                        if trimmed.starts_with("ERROR:") {
                            *last_err_clone.lock().await = Some(trimmed.clone());
                        }
                        let mut tasks = tasks_err.lock().await;
                        if let Some(t) = tasks.iter_mut().find(|x| x.id == id_err) {
                            push_log(&mut t.logs, trimmed);
                            let _ = app_err.emit("download-updated", t.clone());
                        }
                    }
                }
            });

            let status_res = child.wait().await;
            let _ = stdout_handle.await;
            let _ = stderr_handle.await;

            pids_ref.lock().await.remove(&task_id);
            let was_cancelled = cancelled_ref.lock().await.remove(&task_id);
            let err_msg = last_stderr_err.lock().await.clone();

            update_and_emit(&app, &tasks_ref, &task_id, |t| {
                t.speed = None;
                t.eta = None;
                if was_cancelled || t.status == DownloadStatus::Cancelled {
                    t.status = DownloadStatus::Cancelled;
                } else {
                    match &status_res {
                        Ok(exit) if exit.success() => {
                            t.status = DownloadStatus::Completed;
                            t.progress = 100.0;
                            t.error = None;
                            push_log(&mut t.logs, "Download concluído com sucesso.".into());
                        }
                        Ok(exit) => {
                            t.status = DownloadStatus::Error;
                            t.error = Some(err_msg.unwrap_or_else(|| {
                                format!("yt-dlp encerrou com código {}", exit.code().unwrap_or(-1))
                            }));
                        }
                        Err(e) => {
                            t.status = DownloadStatus::Error;
                            t.error = Some(format!("Erro ao aguardar yt-dlp: {}", e));
                        }
                    }
                }
            })
            .await;
        });

        Ok(task)
    }

    pub fn open_folder(&self, path: &str) -> Result<(), String> {
        let target = Path::new(path);
        #[cfg(target_os = "windows")]
        {
            let mut cmd = std::process::Command::new("explorer");
            if target.is_file() {
                cmd.arg(format!("/select,{}", target.display()));
            } else {
                cmd.arg(target);
            }
            cmd.spawn()
                .map_err(|e| format!("Não foi possível abrir o Explorer: {}", e))?;
            return Ok(());
        }
        #[cfg(not(target_os = "windows"))]
        {
            let dir = if target.is_file() {
                target.parent().unwrap_or(target)
            } else {
                target
            };
            let _ = std::process::Command::new("xdg-open").arg(dir).spawn();
            Ok(())
        }
    }
}

fn push_log(logs: &mut Vec<String>, line: String) {
    logs.push(line);
    if logs.len() > 80 {
        let excess = logs.len() - 80;
        logs.drain(0..excess);
    }
}

async fn update_and_emit<F>(
    app: &AppHandle,
    tasks_ref: &Arc<Mutex<Vec<DownloadTask>>>,
    task_id: &str,
    mutate: F,
) where
    F: FnOnce(&mut DownloadTask),
{
    let snapshot = {
        let mut tasks = tasks_ref.lock().await;
        if let Some(task) = tasks.iter_mut().find(|t| t.id == task_id) {
            mutate(task);
            Some(task.clone())
        } else {
            None
        }
    };
    if let Some(t) = snapshot {
        let _ = app.emit("download-updated", t);
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::models::DownloadFormat;

    #[test]
    fn test_video_format_args() {
        let args_1080 = DownloadFormat::Video1080p.build_ytdlp_args(true, true);
        assert!(args_1080.iter().any(|a| a.contains("height<=1080")));
        assert!(args_1080.contains(&"--merge-output-format".to_string()));
        assert!(args_1080.contains(&"mp4".to_string()));
        assert!(!args_1080.contains(&"--embed-thumbnail".to_string()));

        let args_720 = DownloadFormat::Video720p.build_ytdlp_args(true, true);
        assert!(args_720.iter().any(|a| a.contains("height<=720")));

        let args_420 = DownloadFormat::Video420p.build_ytdlp_args(true, true);
        assert!(args_420.iter().any(|a| a.contains("height<=420")));
    }

    #[test]
    fn test_audio_format_args() {
        let mp3_320 = DownloadFormat::AudioMp3320.build_ytdlp_args(true, true);
        assert!(mp3_320.contains(&"mp3".to_string()));
        assert!(mp3_320.contains(&"0".to_string()));
        assert!(mp3_320.contains(&"--embed-metadata".to_string()));
        assert!(mp3_320.contains(&"--embed-thumbnail".to_string()));

        let mp3_192 = DownloadFormat::AudioMp3192.build_ytdlp_args(false, true);
        assert!(mp3_192.contains(&"192K".to_string()));
        assert!(!mp3_192.contains(&"--embed-metadata".to_string()));
        assert!(mp3_192.contains(&"--embed-thumbnail".to_string()));

        let m4a = DownloadFormat::AudioM4a.build_ytdlp_args(true, true);
        assert!(m4a.contains(&"m4a".to_string()));

        let opus = DownloadFormat::AudioOpus.build_ytdlp_args(true, true);
        assert!(opus.contains(&"opus".to_string()));

        let flac = DownloadFormat::AudioFlac.build_ytdlp_args(true, true);
        assert!(flac.contains(&"flac".to_string()));

        let wav = DownloadFormat::AudioWav.build_ytdlp_args(true, true);
        assert!(wav.contains(&"wav".to_string()));
        assert!(!wav.contains(&"--embed-thumbnail".to_string()));
    }

    #[test]
    fn test_parse_progress_line() {
        let line = "VELODL| 45.2%| 3.45MiB/s| 00:12| NA| 82.10MiB";
        let parsed = parse_progress_line(line).expect("should parse progress");
        assert!((parsed.0 - 45.2).abs() < 0.01);
        assert_eq!(parsed.1.as_deref(), Some("3.45MiB/s"));
        assert_eq!(parsed.2.as_deref(), Some("00:12"));
        assert_eq!(parsed.3.as_deref(), Some("82.10MiB"));

        let line2 = "VELODL|100.0%|N/A|00:00|50.00MiB|N/A";
        let parsed2 = parse_progress_line(line2).expect("should parse 100%");
        assert!((parsed2.0 - 100.0).abs() < 0.01);
        assert_eq!(parsed2.1, None);
        assert_eq!(parsed2.3.as_deref(), Some("50.00MiB"));
    }

    #[test]
    fn test_parse_final_file_and_url_validation() {
        let file = parse_final_file_line("VELODL_FILE:C:\\Users\\Test\\Downloads\\Video.mp4");
        assert_eq!(file.as_deref(), Some("C:\\Users\\Test\\Downloads\\Video.mp4"));
        assert_eq!(parse_final_file_line("VELODL_FILE:   "), None);

        assert!(is_valid_url("https://www.youtube.com/watch?v=jNQXAC9IVRw"));
        assert!(is_valid_url("http://youtu.be/jNQXAC9IVRw"));
        assert!(!is_valid_url("not a url"));
        assert!(!is_valid_url("   "));
    }

    #[test]
    fn test_decode_output_line() {
        assert_eq!(
            decode_output_line("VELODL_META:Davy Jones|||João de Senzi\r\n".as_bytes()),
            "VELODL_META:Davy Jones|||João de Senzi"
        );
        // Raw Windows-1252 byte 0xE3 ('ã') and 0x80 ('€') / 0x93 ('“')
        assert_eq!(
            decode_output_line(b"VELODL_META:Davy Jones|||Jo\xe3o de Senzi\r\n"),
            "VELODL_META:Davy Jones|||João de Senzi"
        );
        assert_eq!(decode_output_line(b"\x80 \x93ok\x94\n"), "€ “ok”");
        assert_eq!(decode_output_line(b"\r\n"), "");
    }
}
