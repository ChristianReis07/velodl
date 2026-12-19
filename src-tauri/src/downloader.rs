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
use crate::models::{
    AppSettings, CookieMode, DownloadStatus, DownloadTask, EnqueueRequest, VideoInfo,
};

pub fn build_cookie_args(settings: &AppSettings) -> Result<Vec<String>, String> {
    match settings.cookie_mode {
        CookieMode::None => Ok(Vec::new()),
        CookieMode::File => {
            let trimmed = settings.cookie_file_path.trim();
            if trimmed.is_empty() {
                return Err(
                    "Nenhum arquivo cookies.txt configurado. Selecione o arquivo nas Configurações."
                        .into(),
                );
            }
            if !Path::new(trimmed).is_file() {
                return Err(format!(
                    "Arquivo cookies.txt não encontrado em \"{}\". Ele pode ter sido movido ou apagado — selecione-o novamente nas Configurações.",
                    trimmed
                ));
            }
            Ok(vec!["--cookies".into(), trimmed.to_string()])
        }
        CookieMode::Browser => Ok(vec![
            "--cookies-from-browser".into(),
            settings.cookie_browser.as_ytdlp_arg().to_string(),
        ]),
    }
}

fn find_ascii_ci(haystack: &str, needle: &str) -> Option<usize> {
    let h = haystack.as_bytes();
    let n = needle.as_bytes();
    if n.is_empty() || n.len() > h.len() {
        return None;
    }
    h.windows(n.len())
        .position(|w| w.eq_ignore_ascii_case(n))
}

fn is_token_delimiter(c: char) -> bool {
    c == ';' || c == '&' || c.is_whitespace() || c == '"' || c == '\'' || c == ',' || c == '}'
}

pub fn sanitize_log_line(line: &str) -> String {
    // Redact entire Cookie: / Set-Cookie: header values
    for header in ["set-cookie:", "cookie:"] {
        if let Some(pos) = find_ascii_ci(line, header) {
            let before_ok = pos == 0
                || line[..pos]
                    .chars()
                    .next_back()
                    .map(|c| !c.is_alphanumeric() && c != '_' && c != '-')
                    .unwrap_or(true);
            if before_ok {
                let prefix_end = pos + header.len();
                return format!("{} [REDACTED]", &line[..prefix_end]);
            }
        }
    }

    const SENSITIVE_KEYS: &[&str] = &[
        "sessionid",
        "csrftoken",
        "ds_user_id",
        "ig_did",
        "rur",
        "c_user",
        "xs",
        "datr",
    ];

    let mut result = line.to_string();
    for key in SENSITIVE_KEYS {
        let mut search_from = 0usize;
        while search_from < result.len() {
            let Some(rel_pos) = find_ascii_ci(&result[search_from..], key) else {
                break;
            };
            let pos = search_from + rel_pos;
            let key_end = pos + key.len();

            // Ensure key is on a word boundary so e.g. "xs" doesn't match inside "exists" or "0xs"
            let left_ok = pos == 0
                || result[..pos]
                    .chars()
                    .next_back()
                    .map(|c| !c.is_alphanumeric() && c != '_')
                    .unwrap_or(true);

            if !left_ok {
                search_from = key_end;
                continue;
            }

            let after_key = &result[key_end..];
            let sep_len = if after_key.starts_with('=') {
                Some(1)
            } else if after_key.starts_with("\":") {
                // JSON style: "sessionid": "val" or "sessionid":"val"
                let mut offset = 2;
                while offset < after_key.len()
                    && after_key.as_bytes()[offset].is_ascii_whitespace()
                {
                    offset += 1;
                }
                if offset < after_key.len()
                    && (after_key.as_bytes()[offset] == b'"'
                        || after_key.as_bytes()[offset] == b'\'')
                {
                    offset += 1;
                }
                Some(offset)
            } else if after_key.starts_with(':') {
                let mut offset = 1;
                while offset < after_key.len()
                    && after_key.as_bytes()[offset].is_ascii_whitespace()
                {
                    offset += 1;
                }
                if offset < after_key.len()
                    && (after_key.as_bytes()[offset] == b'"'
                        || after_key.as_bytes()[offset] == b'\'')
                {
                    offset += 1;
                }
                Some(offset)
            } else {
                None
            };

            let Some(sep_len) = sep_len else {
                search_from = key_end;
                continue;
            };

            let val_start = key_end + sep_len;
            if val_start >= result.len() {
                break;
            }
            let val_end_rel = result[val_start..]
                .find(is_token_delimiter)
                .unwrap_or(result.len() - val_start);
            let val_end = val_start + val_end_rel;

            let replacement = "[REDACTED]";
            if &result[val_start..val_end] != replacement {
                result.replace_range(val_start..val_end, replacement);
                search_from = val_start + replacement.len();
            } else {
                search_from = val_end;
            }
        }
    }

    result
}

pub fn is_chromium_cookie_db_error(stderr_joined_lower: &str) -> bool {
    let lower = stderr_joined_lower;
    (lower.contains("could not copy") && lower.contains("cookie"))
        || (lower.contains("cookie")
            && (lower.contains("database is locked")
                || lower.contains("sqlite3.operationalerror")
                || lower.contains("permission denied")
                || lower.contains("permissionerror")
                || lower.contains("could not find")))
        || lower.contains("failed to decrypt")
        || lower.contains("dpapi")
        || lower.contains("app-bound")
        || (lower.contains("v20") && (lower.contains("cookie") || lower.contains("decrypt")))
        || lower.contains("cannot decrypt")
}

pub fn is_auth_or_rate_limit_error(stderr_joined_lower: &str) -> bool {
    const PATTERNS: &[&str] = &[
        "login required",
        "sign in to confirm",
        "please sign in",
        "you need to log in",
        "must be logged in",
        "use --cookies",
        "--cookies-from-browser",
        "rate-limit",
        "rate limit",
        "http error 401",
        "http error 403",
        "http error 429",
        "cookies are no longer valid",
        "session expired",
        "checkpoint_required",
        "challenge_required",
        "requested content is not available",
        "age-restricted",
        "confirm your age",
    ];
    PATTERNS.iter().any(|p| stderr_joined_lower.contains(p))
}

pub fn classify_ytdlp_error(
    stderr_lines: &[String],
    used_cookie_mode: CookieMode,
    fallback_exit_code: Option<i32>,
) -> String {
    let sanitized: Vec<String> = stderr_lines.iter().map(|l| sanitize_log_line(l)).collect();
    let lower = sanitized.join("\n").to_lowercase();

    if is_chromium_cookie_db_error(&lower) {
        return "Não foi possível ler os cookies do navegador (banco SQLite bloqueado ou criptografia v20 no Windows). Feche completamente o navegador antes de baixar, ou use o Firefox / exporte um arquivo cookies.txt nas Configurações.".into();
    }

    if is_auth_or_rate_limit_error(&lower) {
        return match used_cookie_mode {
            CookieMode::File => "Sessão expirada ou login necessário (Login required / limite de requisições). Exporte um novo arquivo cookies.txt atualizado nas Configurações e tente novamente.".into(),
            CookieMode::Browser => "Sessão expirada ou acesso restrito. Verifique se você está logado no navegador selecionado ou exporte um arquivo cookies.txt nas Configurações.".into(),
            CookieMode::None => "Este conteúdo exige autenticação ou atingiu limite de requisições. Configure cookies (arquivo cookies.txt ou navegador local) nas Configurações.".into(),
        };
    }

    sanitized
        .iter()
        .rev()
        .find(|l| l.trim().starts_with("ERROR:"))
        .or_else(|| sanitized.iter().rev().find(|l| !l.trim().is_empty()))
        .map(|s| s.trim().to_string())
        .unwrap_or_else(|| {
            format!(
                "yt-dlp encerrou com código {}",
                fallback_exit_code.unwrap_or(-1)
            )
        })
}

enum AttemptOutcome {
    Completed,
    Cancelled,
    Failed {
        exit_code: Option<i32>,
        stderr_lines: Vec<String>,
        spawn_err: Option<String>,
    },
}

#[allow(clippy::too_many_arguments)]
async fn run_download_attempt(
    app: &AppHandle,
    tasks_ref: &Arc<Mutex<Vec<DownloadTask>>>,
    pids_ref: &Arc<Mutex<HashMap<String, u32>>>,
    cancelled_ref: &Arc<Mutex<HashSet<String>>>,
    task_id: &str,
    ytdlp: &Path,
    ffmpeg: Option<&Path>,
    settings: &AppSettings,
    format: crate::models::DownloadFormat,
    cookie_args: &[String],
    task_url: &str,
) -> AttemptOutcome {
    let mut args: Vec<String> = Vec::new();
    args.extend(format.build_ytdlp_args(settings.embed_metadata, settings.embed_thumbnail));

    if let Some(ffmpeg_path) = ffmpeg {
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
    args.extend(cookie_args.iter().cloned());
    args.push(task_url.to_string());

    let mut cmd = Command::new(ytdlp);
    cmd.args(&args)
        .env("PYTHONUTF8", "1")
        .env("PYTHONIOENCODING", "utf-8")
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    apply_no_window(&mut cmd);

    let mut child = match cmd.spawn() {
        Ok(c) => c,
        Err(e) => {
            return AttemptOutcome::Failed {
                exit_code: None,
                stderr_lines: Vec::new(),
                spawn_err: Some(format!("Falha ao iniciar yt-dlp: {}", e)),
            };
        }
    };

    if let Some(pid) = child.id() {
        pids_ref.lock().await.insert(task_id.to_string(), pid);
    }

    let stdout = child.stdout.take();
    let stderr = child.stderr.take();

    let stderr_lines_buf = Arc::new(Mutex::new(Vec::<String>::new()));

    let app_out = app.clone();
    let tasks_out = Arc::clone(tasks_ref);
    let id_out = task_id.to_string();

    let stdout_handle = tokio::spawn(async move {
        if let Some(out) = stdout {
            let mut reader = BufReader::new(out);
            let mut buf = Vec::new();
            let mut last_emit = Instant::now() - Duration::from_millis(200);
            let mut has_authoritative_path = false;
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
                    has_authoritative_path = true;
                    update_and_emit(&app_out, &tasks_out, &id_out, |t| {
                        t.output_path = Some(file_path);
                    })
                    .await;
                    continue;
                }

                if let Some((pct, speed, eta, total)) = parse_progress_line(&line) {
                    let should_emit =
                        last_emit.elapsed() >= Duration::from_millis(100) || pct >= 99.5;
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

                let fallback_path = if !has_authoritative_path {
                    parse_fallback_file_line(&line)
                } else {
                    None
                };
                let processing = is_processing_line(&line);
                let safe_line = sanitize_log_line(&line);
                let mut tasks = tasks_out.lock().await;
                if let Some(t) = tasks.iter_mut().find(|x| x.id == id_out) {
                    let mut path_updated = false;
                    if let Some(fp) = fallback_path {
                        t.output_path = Some(fp);
                        path_updated = true;
                    }
                    if processing && t.status != DownloadStatus::Cancelled {
                        t.status = DownloadStatus::Processing;
                        t.progress = t.progress.max(99.0);
                        t.speed = None;
                        t.eta = None;
                    }
                    push_log(&mut t.logs, safe_line);
                    if processing || path_updated {
                        let _ = app_out.emit("download-updated", t.clone());
                    }
                }
            }
        }
    });

    let app_err = app.clone();
    let tasks_err = Arc::clone(tasks_ref);
    let id_err = task_id.to_string();
    let stderr_buf_clone = Arc::clone(&stderr_lines_buf);

    let stderr_handle = tokio::spawn(async move {
        if let Some(err) = stderr {
            let mut reader = BufReader::new(err);
            let mut buf = Vec::new();
            while let Ok(Some(line)) = read_raw_line(&mut reader, &mut buf).await {
                let trimmed = line.trim();
                if trimmed.is_empty() {
                    continue;
                }
                let safe_line = sanitize_log_line(trimmed);
                {
                    let mut err_buf = stderr_buf_clone.lock().await;
                    if err_buf.len() >= 100 {
                        err_buf.remove(0);
                    }
                    err_buf.push(safe_line.clone());
                }
                let mut tasks = tasks_err.lock().await;
                if let Some(t) = tasks.iter_mut().find(|x| x.id == id_err) {
                    push_log(&mut t.logs, safe_line);
                    let _ = app_err.emit("download-updated", t.clone());
                }
            }
        }
    });

    let status_res = child.wait().await;
    let _ = stdout_handle.await;
    let _ = stderr_handle.await;

    pids_ref.lock().await.remove(task_id);
    let was_cancelled = cancelled_ref.lock().await.contains(task_id);
    let task_cancelled = {
        let tasks = tasks_ref.lock().await;
        tasks
            .iter()
            .find(|t| t.id == task_id)
            .map(|t| t.status == DownloadStatus::Cancelled)
            .unwrap_or(false)
    };

    if was_cancelled || task_cancelled {
        return AttemptOutcome::Cancelled;
    }

    let stderr_lines = stderr_lines_buf.lock().await.clone();
    match status_res {
        Ok(exit) if exit.success() => AttemptOutcome::Completed,
        Ok(exit) => AttemptOutcome::Failed {
            exit_code: exit.code(),
            stderr_lines,
            spawn_err: None,
        },
        Err(e) => AttemptOutcome::Failed {
            exit_code: None,
            stderr_lines,
            spawn_err: Some(format!("Erro ao aguardar yt-dlp: {}", e)),
        },
    }
}

async fn run_fetch_info_cmd(
    ytdlp: &Path,
    cookie_args: &[String],
    url: &str,
) -> Result<Vec<u8>, (Vec<String>, Option<i32>)> {
    let mut cmd = Command::new(ytdlp);
    let mut args: Vec<String> = vec![
        "--encoding".into(),
        "utf-8".into(),
        "--dump-single-json".into(),
        "--no-playlist".into(),
        "--skip-download".into(),
        "--no-warnings".into(),
    ];
    args.extend(cookie_args.iter().cloned());
    args.push(url.to_string());

    cmd.args(&args)
        .env("PYTHONUTF8", "1")
        .env("PYTHONIOENCODING", "utf-8")
        .stdin(Stdio::null());
    apply_no_window(&mut cmd);

    let output = cmd
        .output()
        .await
        .map_err(|e| (vec![format!("Falha ao executar yt-dlp: {}", e)], None))?;

    if output.status.success() {
        Ok(output.stdout)
    } else {
        let stderr_raw = String::from_utf8_lossy(&output.stderr);
        let stderr_lines: Vec<String> = stderr_raw
            .lines()
            .filter(|l| !l.trim().is_empty())
            .map(sanitize_log_line)
            .collect();
        Err((stderr_lines, output.status.code()))
    }
}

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
    let cleaned = path.trim().trim_matches('"').trim();
    if cleaned.is_empty() {
        None
    } else {
        Some(cleaned.to_string())
    }
}

pub fn parse_fallback_file_line(line: &str) -> Option<String> {
    let trimmed = line.trim();
    if let Some(rest) = trimmed.strip_prefix("[Merger] Merging formats into ") {
        let cleaned = rest.trim().trim_matches('"').trim();
        if !cleaned.is_empty() {
            return Some(cleaned.to_string());
        }
    }
    if let Some(rest) = trimmed.strip_prefix("[ExtractAudio] Destination: ") {
        let cleaned = rest.trim().trim_matches('"').trim();
        if !cleaned.is_empty() {
            return Some(cleaned.to_string());
        }
    }
    if let Some(rest) = trimmed.strip_prefix("[download] Destination: ") {
        let cleaned = rest.trim().trim_matches('"').trim();
        if !cleaned.is_empty() {
            return Some(cleaned.to_string());
        }
    }
    if let Some(rest) = trimmed.strip_prefix("[download] ") {
        if let Some(path) = rest.strip_suffix(" has already been downloaded") {
            let cleaned = path.trim().trim_matches('"').trim();
            if !cleaned.is_empty() {
                return Some(cleaned.to_string());
            }
        }
    }
    None
}

pub fn format_windows_select_raw_arg(path: &Path) -> String {
    let raw = path.to_string_lossy();
    let without_verbatim = raw.strip_prefix(r"\\?\").unwrap_or(&raw);
    let normalized = without_verbatim.replace('/', r"\");
    format!("/select,\"{}\"", normalized)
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

    pub async fn fetch_video_info(
        &self,
        app: &AppHandle,
        settings: &AppSettings,
        url: &str,
    ) -> Result<VideoInfo, String> {
        let trimmed = url.trim();
        if !is_valid_url(trimmed) {
            return Err("Cole uma URL válida começando com http:// ou https://".into());
        }

        let ytdlp_name = if cfg!(windows) { "yt-dlp.exe" } else { "yt-dlp" };
        let ytdlp = resolve_binary(app, ytdlp_name)
            .ok_or_else(|| "yt-dlp não encontrado. Instale ou baixe o motor nas Configurações.".to_string())?;

        let use_cookies_upfront =
            settings.cookie_mode != CookieMode::None && !settings.cookies_fallback_only;

        let stdout = if use_cookies_upfront {
            let cookie_args = build_cookie_args(settings)?;
            match run_fetch_info_cmd(&ytdlp, &cookie_args, trimmed).await {
                Ok(out) => out,
                Err((stderr_lines, exit_code)) => {
                    return Err(classify_ytdlp_error(
                        &stderr_lines,
                        settings.cookie_mode,
                        exit_code,
                    ));
                }
            }
        } else {
            match run_fetch_info_cmd(&ytdlp, &[], trimmed).await {
                Ok(out) => out,
                Err((stderr_lines, exit_code)) => {
                    let lower = stderr_lines.join("\n").to_lowercase();
                    let can_fallback = settings.cookie_mode != CookieMode::None
                        && settings.cookies_fallback_only
                        && is_auth_or_rate_limit_error(&lower);

                    if can_fallback {
                        let cookie_args = build_cookie_args(settings)?;
                        match run_fetch_info_cmd(&ytdlp, &cookie_args, trimmed).await {
                            Ok(out) => out,
                            Err((retry_stderr, retry_exit)) => {
                                return Err(classify_ytdlp_error(
                                    &retry_stderr,
                                    settings.cookie_mode,
                                    retry_exit,
                                ));
                            }
                        }
                    } else {
                        return Err(classify_ytdlp_error(
                            &stderr_lines,
                            CookieMode::None,
                            exit_code,
                        ));
                    }
                }
            }
        };

        let json: serde_json::Value = serde_json::from_slice(&stdout)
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

        let use_cookies_upfront =
            settings.cookie_mode != CookieMode::None && !settings.cookies_fallback_only;
        if use_cookies_upfront {
            build_cookie_args(&settings)?;
        }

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

            let (mut used_cookie_mode, initial_cookie_args) = if use_cookies_upfront {
                match build_cookie_args(&settings) {
                    Ok(cargs) => {
                        let note = match settings.cookie_mode {
                            CookieMode::File => "Autenticação: arquivo cookies.txt configurado".into(),
                            CookieMode::Browser => format!(
                                "Autenticação: cookies do navegador ({})",
                                settings.cookie_browser.as_ytdlp_arg()
                            ),
                            CookieMode::None => String::new(),
                        };
                        if !note.is_empty() {
                            update_and_emit(&app, &tasks_ref, &task_id, |t| {
                                push_log(&mut t.logs, note);
                            })
                            .await;
                        }
                        (settings.cookie_mode, cargs)
                    }
                    Err(msg) => {
                        update_and_emit(&app, &tasks_ref, &task_id, |t| {
                            t.status = DownloadStatus::Error;
                            t.error = Some(msg.clone());
                            push_log(&mut t.logs, msg);
                        })
                        .await;
                        return;
                    }
                }
            } else {
                (CookieMode::None, Vec::new())
            };

            let mut outcome = run_download_attempt(
                &app,
                &tasks_ref,
                &pids_ref,
                &cancelled_ref,
                &task_id,
                &ytdlp,
                ffmpeg.as_deref(),
                &settings,
                req.format,
                &initial_cookie_args,
                &task_url,
            )
            .await;

            if let AttemptOutcome::Failed {
                ref stderr_lines, ..
            } = outcome
            {
                let lower = stderr_lines.join("\n").to_lowercase();
                let should_fallback = settings.cookie_mode != CookieMode::None
                    && settings.cookies_fallback_only
                    && is_auth_or_rate_limit_error(&lower);

                if should_fallback {
                    let is_cancelled = cancelled_ref.lock().await.contains(&task_id);
                    if !is_cancelled {
                        match build_cookie_args(&settings) {
                            Ok(cookie_args) => {
                                used_cookie_mode = settings.cookie_mode;
                                update_and_emit(&app, &tasks_ref, &task_id, |t| {
                                    t.status = DownloadStatus::Preparing;
                                    t.progress = 0.0;
                                    t.speed = None;
                                    t.eta = None;
                                    t.error = None;
                                    push_log(
                                        &mut t.logs,
                                        "Falha de autenticação/limite sem cookies. Retentando automaticamente com cookies configurados..."
                                            .into(),
                                    );
                                })
                                .await;

                                outcome = run_download_attempt(
                                    &app,
                                    &tasks_ref,
                                    &pids_ref,
                                    &cancelled_ref,
                                    &task_id,
                                    &ytdlp,
                                    ffmpeg.as_deref(),
                                    &settings,
                                    req.format,
                                    &cookie_args,
                                    &task_url,
                                )
                                .await;
                            }
                            Err(msg) => {
                                cancelled_ref.lock().await.remove(&task_id);
                                update_and_emit(&app, &tasks_ref, &task_id, |t| {
                                    t.speed = None;
                                    t.eta = None;
                                    t.status = DownloadStatus::Error;
                                    t.error = Some(msg.clone());
                                    push_log(&mut t.logs, msg);
                                })
                                .await;
                                return;
                            }
                        }
                    }
                }
            }

            let was_cancelled = cancelled_ref.lock().await.remove(&task_id);

            update_and_emit(&app, &tasks_ref, &task_id, |t| {
                t.speed = None;
                t.eta = None;
                if was_cancelled || t.status == DownloadStatus::Cancelled {
                    t.status = DownloadStatus::Cancelled;
                    return;
                }
                match outcome {
                    AttemptOutcome::Completed => {
                        t.status = DownloadStatus::Completed;
                        t.progress = 100.0;
                        t.error = None;
                        push_log(&mut t.logs, "Download concluído com sucesso.".into());
                    }
                    AttemptOutcome::Cancelled => {
                        t.status = DownloadStatus::Cancelled;
                    }
                    AttemptOutcome::Failed {
                        exit_code,
                        stderr_lines,
                        spawn_err,
                    } => {
                        t.status = DownloadStatus::Error;
                        let friendly = spawn_err.unwrap_or_else(|| {
                            classify_ytdlp_error(&stderr_lines, used_cookie_mode, exit_code)
                        });
                        t.error = Some(friendly.clone());
                        push_log(&mut t.logs, friendly);
                    }
                }
            })
            .await;
        });

        Ok(task)
    }

    pub fn open_folder(&self, path: &str) -> Result<(), String> {
        let cleaned = path.trim().trim_matches('"');
        #[cfg(target_os = "windows")]
        let target = std::path::PathBuf::from(cleaned.replace('/', r"\"));
        #[cfg(not(target_os = "windows"))]
        let target = std::path::PathBuf::from(cleaned);

        if target.is_file() {
            let reveal_target = target.clone();
            let reveal_res = std::thread::spawn(move || {
                tauri_plugin_opener::reveal_item_in_dir(&reveal_target)
                    .map_err(|e| e.to_string())
            })
            .join()
            .unwrap_or_else(|_| Err("Thread de abertura do gerenciador falhou".into()));

            if reveal_res.is_ok() {
                return Ok(());
            }

            #[cfg(target_os = "windows")]
            {
                use std::os::windows::process::CommandExt;
                let mut cmd = std::process::Command::new("explorer");
                cmd.raw_arg(format_windows_select_raw_arg(&target));
                cmd.spawn()
                    .map_err(|e| format!("Não foi possível abrir o Explorer: {}", e))?;
                return Ok(());
            }

            #[cfg(not(target_os = "windows"))]
            {
                let dir = target.parent().unwrap_or(&target);
                let _ = tauri_plugin_opener::open_path(dir.to_string_lossy().as_ref(), None::<&str>)
                    .or_else(|_| std::process::Command::new("xdg-open").arg(dir).spawn().map(|_| ()));
                return Ok(());
            }
        }

        let dir = if target.is_dir() {
            target.as_path()
        } else if let Some(parent) = target.parent().filter(|p| p.is_dir()) {
            parent
        } else {
            target.as_path()
        };

        if tauri_plugin_opener::open_path(dir.to_string_lossy().as_ref(), None::<&str>).is_ok() {
            return Ok(());
        }

        #[cfg(target_os = "windows")]
        {
            std::process::Command::new("explorer")
                .arg(dir)
                .spawn()
                .map_err(|e| format!("Não foi possível abrir o Explorer: {}", e))?;
            Ok(())
        }
        #[cfg(not(target_os = "windows"))]
        {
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
        let quoted = parse_final_file_line(
            "VELODL_FILE: \"C:\\Users\\Test\\Downloads\\Video, Part 1.mp4\" ",
        );
        assert_eq!(
            quoted.as_deref(),
            Some("C:\\Users\\Test\\Downloads\\Video, Part 1.mp4")
        );
        assert_eq!(parse_final_file_line("VELODL_FILE:   "), None);

        assert!(is_valid_url("https://www.youtube.com/watch?v=jNQXAC9IVRw"));
        assert!(is_valid_url("http://youtu.be/jNQXAC9IVRw"));
        assert!(!is_valid_url("not a url"));
        assert!(!is_valid_url("   "));
    }

    #[test]
    fn test_parse_fallback_file_line() {
        assert_eq!(
            parse_fallback_file_line(
                "[Merger] Merging formats into \"C:\\Users\\Test\\Video Name.mp4\""
            )
            .as_deref(),
            Some("C:\\Users\\Test\\Video Name.mp4")
        );
        assert_eq!(
            parse_fallback_file_line(
                "[ExtractAudio] Destination: C:\\Users\\Test\\Track 01.mp3"
            )
            .as_deref(),
            Some("C:\\Users\\Test\\Track 01.mp3")
        );
        assert_eq!(
            parse_fallback_file_line(
                "[download] Destination: C:\\Users\\Test\\Clip.f137.mp4"
            )
            .as_deref(),
            Some("C:\\Users\\Test\\Clip.f137.mp4")
        );
        assert_eq!(
            parse_fallback_file_line(
                "[download] C:\\Users\\Test\\Already There.mp4 has already been downloaded"
            )
            .as_deref(),
            Some("C:\\Users\\Test\\Already There.mp4")
        );
        assert_eq!(parse_fallback_file_line("[download] 50.0% of 10MiB"), None);
    }

    #[test]
    fn test_format_windows_select_raw_arg() {
        assert_eq!(
            format_windows_select_raw_arg(Path::new(r"\\?\C:/Users/Test/My Video, 1.mp4")),
            r#"/select,"C:\Users\Test\My Video, 1.mp4""#
        );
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

    #[test]
    fn test_app_settings_backward_compat_deserialization() {
        let legacy_json = r#"{
            "output_dir": "C:\\Downloads\\VeloDL",
            "filename_template": "%(title)s.%(ext)s",
            "max_concurrent": 3,
            "embed_metadata": true,
            "embed_thumbnail": false,
            "no_playlist": true
        }"#;
        let parsed: AppSettings =
            serde_json::from_str(legacy_json).expect("legacy settings.json should deserialize");
        assert_eq!(parsed.output_dir, r"C:\Downloads\VeloDL");
        assert_eq!(parsed.max_concurrent, 3);
        assert_eq!(parsed.cookie_mode, CookieMode::None);
        assert_eq!(parsed.cookie_browser, crate::models::CookieBrowser::Firefox);
        assert!(parsed.cookie_file_path.is_empty());
        assert!(!parsed.cookies_fallback_only);
    }

    #[test]
    fn test_build_cookie_args() {
        use crate::models::CookieBrowser;

        let mut settings = AppSettings::default();
        settings.cookie_mode = CookieMode::None;
        assert_eq!(build_cookie_args(&settings).unwrap(), Vec::<String>::new());

        settings.cookie_mode = CookieMode::Browser;
        for (browser, expected) in [
            (CookieBrowser::Firefox, "firefox"),
            (CookieBrowser::Chrome, "chrome"),
            (CookieBrowser::Edge, "edge"),
            (CookieBrowser::Brave, "brave"),
            (CookieBrowser::Safari, "safari"),
        ] {
            settings.cookie_browser = browser;
            assert_eq!(
                build_cookie_args(&settings).unwrap(),
                vec!["--cookies-from-browser".to_string(), expected.to_string()]
            );
        }

        // File mode with empty path -> error
        settings.cookie_mode = CookieMode::File;
        settings.cookie_file_path = "   ".to_string();
        assert!(build_cookie_args(&settings).is_err());

        // File mode with non-existent path -> error
        let missing = std::env::temp_dir().join(format!("velodl_missing_{}.txt", Uuid::new_v4()));
        settings.cookie_file_path = missing.to_string_lossy().to_string();
        assert!(build_cookie_args(&settings).is_err());

        // File mode with real temp file -> ok and no exclusive lock held
        let temp_file = std::env::temp_dir().join(format!("velodl_cookies_{}.txt", Uuid::new_v4()));
        std::fs::write(&temp_file, "# Netscape HTTP Cookie File\n").expect("write temp file");
        settings.cookie_file_path = temp_file.to_string_lossy().to_string();
        assert_eq!(
            build_cookie_args(&settings).unwrap(),
            vec![
                "--cookies".to_string(),
                temp_file.to_string_lossy().to_string()
            ]
        );
        // Ensure yt-dlp would be able to update the file in place
        std::fs::OpenOptions::new()
            .append(true)
            .open(&temp_file)
            .expect("file must remain writable");
        std::fs::remove_file(&temp_file).expect("cleanup temp file");
    }

    #[test]
    fn test_sanitize_log_line() {
        assert_eq!(
            sanitize_log_line("Header Cookie: sessionid=abc123; csrftoken=xyz"),
            "Header Cookie: [REDACTED]"
        );
        assert_eq!(
            sanitize_log_line("set-cookie: sessionid=supersecret; Path=/"),
            "set-cookie: [REDACTED]"
        );
        assert_eq!(
            sanitize_log_line("debug sessionid=123456%3Aabcd&csrftoken=tok_99 ok"),
            "debug sessionid=[REDACTED]&csrftoken=[REDACTED] ok"
        );
        assert_eq!(
            sanitize_log_line(r#"{"ds_user_id": "999", "rur": "FTW"}"#),
            r#"{"ds_user_id": "[REDACTED]", "rur": "[REDACTED]"}"#
        );
        let clean = "[download] 50.0% of 10.00MiB at 2.50MiB/s ETA 00:02";
        assert_eq!(sanitize_log_line(clean), clean);
        let exists_word = "File already exists: video.mp4";
        assert_eq!(sanitize_log_line(exists_word), exists_word);
    }

    #[test]
    fn test_classify_ytdlp_error_and_auth_detection() {
        let chrome_lock = vec!["ERROR: Could not copy Chrome cookie database. See https://github.com/yt-dlp/yt-dlp/issues/7271".to_string()];
        let msg_lock = classify_ytdlp_error(&chrome_lock, CookieMode::Browser, Some(1));
        assert!(msg_lock.contains("SQLite"));
        assert!(msg_lock.contains("Firefox"));
        assert!(msg_lock.contains("cookies.txt"));

        let v20_err = vec!["ERROR: Failed to decrypt with DPAPI (v20 cookie)".to_string()];
        let msg_v20 = classify_ytdlp_error(&v20_err, CookieMode::Browser, Some(1));
        assert!(msg_v20.contains("v20"));
        assert!(msg_v20.contains("cookies.txt"));

        let ig_err = vec![
            "ERROR: [Instagram] ABC123: Requested content is not available, rate-limit reached or login required. Use --cookies, --cookies-from-browser, --username and --password".to_string(),
        ];
        assert!(is_auth_or_rate_limit_error(&ig_err[0].to_lowercase()));
        assert!(classify_ytdlp_error(&ig_err, CookieMode::None, Some(1)).contains("Configure cookies"));
        assert!(classify_ytdlp_error(&ig_err, CookieMode::File, Some(1)).contains("Exporte um novo arquivo cookies.txt"));
        assert!(classify_ytdlp_error(&ig_err, CookieMode::Browser, Some(1)).contains("logado no navegador"));

        for err_text in [
            "ERROR: Sign in to confirm you're not a bot",
            "ERROR: HTTP Error 401: Unauthorized",
            "ERROR: HTTP Error 403: Forbidden",
            "ERROR: HTTP Error 429: Too Many Requests",
        ] {
            assert!(
                is_auth_or_rate_limit_error(&err_text.to_lowercase()),
                "expected auth/rate-limit detection for: {}",
                err_text
            );
        }

        let unrelated = vec!["ERROR: [generic] Unable to download webpage: Connection timed out".to_string()];
        assert!(!is_auth_or_rate_limit_error(&unrelated[0].to_lowercase()));
        assert_eq!(
            classify_ytdlp_error(&unrelated, CookieMode::None, Some(1)),
            unrelated[0]
        );
    }
}
