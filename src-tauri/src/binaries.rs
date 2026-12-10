use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};

use futures_util::StreamExt;
use tauri::{AppHandle, Emitter, Manager};
use tokio::process::Command;

use crate::models::{EngineDownloadProgress, EngineStatus};

#[cfg(target_os = "windows")]
const CREATE_NO_WINDOW: u32 = 0x08000000;

pub fn apply_no_window(cmd: &mut Command) {
    #[cfg(target_os = "windows")]
    {
        cmd.creation_flags(CREATE_NO_WINDOW);
    }
    #[cfg(not(target_os = "windows"))]
    let _ = cmd;
}

pub fn apply_no_window_std(cmd: &mut std::process::Command) {
    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(CREATE_NO_WINDOW);
    }
    #[cfg(not(target_os = "windows"))]
    let _ = cmd;
}

pub fn local_bin_dir() -> PathBuf {
    dirs::data_local_dir()
        .unwrap_or_else(|| PathBuf::from("."))
        .join("VeloDL")
        .join("bin")
}

fn find_in_path(binary_name: &str) -> Option<PathBuf> {
    let path_var = std::env::var_os("PATH")?;
    for dir in std::env::split_paths(&path_var) {
        let candidate = dir.join(binary_name);
        if candidate.is_file() {
            return Some(candidate);
        }
    }
    None
}

pub fn resolve_binary(app: &AppHandle, binary_name: &str) -> Option<PathBuf> {
    let local = local_bin_dir().join(binary_name);
    if local.is_file() {
        return Some(local);
    }

    if let Ok(res_dir) = app.path().resource_dir() {
        let candidates = [
            res_dir.join("resources").join("bin").join(binary_name),
            res_dir.join("bin").join(binary_name),
            res_dir.join(binary_name),
        ];
        for c in candidates {
            if c.is_file() {
                return Some(c);
            }
        }
    }

    if let Ok(cwd) = std::env::current_dir() {
        let dev_candidates = [
            cwd.join("resources").join("bin").join(binary_name),
            cwd.join("src-tauri").join("resources").join("bin").join(binary_name),
        ];
        for c in dev_candidates {
            if c.is_file() {
                return Some(c);
            }
        }
    }

    find_in_path(binary_name)
}

async fn read_first_line_version(bin_path: &Path, arg: &str) -> Option<String> {
    let mut cmd = Command::new(bin_path);
    cmd.arg(arg);
    apply_no_window(&mut cmd);
    let output = cmd.output().await.ok()?;
    if !output.status.success() {
        return None;
    }
    let text = String::from_utf8_lossy(&output.stdout);
    text.lines()
        .next()
        .map(|l| l.trim().to_string())
        .filter(|l| !l.is_empty())
}

pub async fn get_engine_status(app: &AppHandle) -> EngineStatus {
    let ytdlp_name = if cfg!(windows) { "yt-dlp.exe" } else { "yt-dlp" };
    let ffmpeg_name = if cfg!(windows) { "ffmpeg.exe" } else { "ffmpeg" };

    let ytdlp = resolve_binary(app, ytdlp_name);
    let ffmpeg = resolve_binary(app, ffmpeg_name);

    let ytdlp_version = match &ytdlp {
        Some(p) => read_first_line_version(p, "--version").await,
        None => None,
    };

    let ffmpeg_version = match &ffmpeg {
        Some(p) => read_first_line_version(p, "-version").await.map(|line| {
            line.split_whitespace()
                .take(3)
                .collect::<Vec<_>>()
                .join(" ")
        }),
        None => None,
    };

    let ready = ytdlp.is_some() && ffmpeg.is_some();

    EngineStatus {
        ytdlp_path: ytdlp.map(|p| p.to_string_lossy().to_string()),
        ytdlp_version,
        ffmpeg_path: ffmpeg.map(|p| p.to_string_lossy().to_string()),
        ffmpeg_version,
        ready,
    }
}

fn emit_engine_progress(app: &AppHandle, component: &str, stage: &str, progress: f64) {
    let _ = app.emit(
        "engine-download-progress",
        EngineDownloadProgress {
            component: component.to_string(),
            stage: stage.to_string(),
            progress,
        },
    );
}

pub async fn download_ytdlp(app: &AppHandle) -> Result<EngineStatus, String> {
    let bin_dir = local_bin_dir();
    fs::create_dir_all(&bin_dir)
        .map_err(|e| format!("Não foi possível criar diretório de binários: {}", e))?;

    let target = bin_dir.join(if cfg!(windows) { "yt-dlp.exe" } else { "yt-dlp" });
    let tmp_target = bin_dir.join("yt-dlp.tmp");

    emit_engine_progress(app, "yt-dlp", "Conectando ao GitHub...", 5.0);

    let client = reqwest::Client::builder()
        .user_agent("VeloDL/0.1.0")
        .build()
        .map_err(|e| format!("Erro ao criar cliente HTTP: {}", e))?;

    let url = if cfg!(windows) {
        "https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp.exe"
    } else {
        "https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp"
    };

    let resp = client
        .get(url)
        .send()
        .await
        .map_err(|e| format!("Falha ao baixar yt-dlp: {}", e))?;

    if !resp.status().is_success() {
        return Err(format!("Resposta HTTP inesperada: {}", resp.status()));
    }

    let total = resp.content_length().unwrap_or(0);
    let mut downloaded: u64 = 0;
    let mut file = fs::File::create(&tmp_target)
        .map_err(|e| format!("Não foi possível criar arquivo temporário: {}", e))?;
    let mut stream = resp.bytes_stream();

    while let Some(chunk) = stream.next().await {
        let bytes = chunk.map_err(|e| format!("Erro durante download do yt-dlp: {}", e))?;
        file.write_all(&bytes)
            .map_err(|e| format!("Erro ao gravar yt-dlp: {}", e))?;
        downloaded += bytes.len() as u64;
        if total > 0 {
            let pct = (downloaded as f64 / total as f64) * 95.0;
            emit_engine_progress(app, "yt-dlp", "Baixando yt-dlp...", pct);
        }
    }
    drop(file);

    if target.exists() {
        let _ = fs::remove_file(&target);
    }
    fs::rename(&tmp_target, &target)
        .map_err(|e| format!("Erro ao instalar yt-dlp: {}", e))?;

    emit_engine_progress(app, "yt-dlp", "yt-dlp instalado!", 100.0);
    Ok(get_engine_status(app).await)
}

pub async fn download_ffmpeg(app: &AppHandle) -> Result<EngineStatus, String> {
    let bin_dir = local_bin_dir();
    fs::create_dir_all(&bin_dir)
        .map_err(|e| format!("Não foi possível criar diretório de binários: {}", e))?;

    let target = bin_dir.join("ffmpeg.exe");
    let zip_path = bin_dir.join("ffmpeg-essentials.zip");

    emit_engine_progress(app, "ffmpeg", "Conectando para baixar FFmpeg...", 5.0);

    let client = reqwest::Client::builder()
        .user_agent("VeloDL/0.1.0")
        .build()
        .map_err(|e| format!("Erro ao criar cliente HTTP: {}", e))?;

    let resp = client
        .get("https://www.gyan.dev/ffmpeg/builds/ffmpeg-release-essentials.zip")
        .send()
        .await
        .map_err(|e| format!("Falha ao baixar FFmpeg: {}", e))?;

    if !resp.status().is_success() {
        return Err(format!("Resposta HTTP inesperada: {}", resp.status()));
    }

    let total = resp.content_length().unwrap_or(0);
    let mut downloaded: u64 = 0;
    let mut file = fs::File::create(&zip_path)
        .map_err(|e| format!("Erro ao criar arquivo zip temporário: {}", e))?;
    let mut stream = resp.bytes_stream();

    while let Some(chunk) = stream.next().await {
        let bytes = chunk.map_err(|e| format!("Erro durante download do FFmpeg: {}", e))?;
        file.write_all(&bytes)
            .map_err(|e| format!("Erro ao gravar arquivo zip: {}", e))?;
        downloaded += bytes.len() as u64;
        if total > 0 {
            let pct = (downloaded as f64 / total as f64) * 80.0;
            emit_engine_progress(app, "ffmpeg", "Baixando FFmpeg...", pct);
        }
    }
    drop(file);

    emit_engine_progress(app, "ffmpeg", "Extraindo ffmpeg.exe...", 85.0);

    let zip_path_clone = zip_path.clone();
    let target_clone = target.clone();
    tokio::task::spawn_blocking(move || -> Result<(), String> {
        let zip_file = fs::File::open(&zip_path_clone)
            .map_err(|e| format!("Erro ao abrir zip do FFmpeg: {}", e))?;
        let mut archive = zip::ZipArchive::new(zip_file)
            .map_err(|e| format!("Arquivo zip inválido do FFmpeg: {}", e))?;

        let mut extracted = false;
        for i in 0..archive.len() {
            let mut entry = archive
                .by_index(i)
                .map_err(|e| format!("Erro ao ler entrada do zip: {}", e))?;
            let name = entry.name().replace('\\', "/");
            if name.ends_with("/bin/ffmpeg.exe") || name == "ffmpeg.exe" {
                let tmp_out = target_clone.with_extension("tmp");
                let mut out_file = fs::File::create(&tmp_out)
                    .map_err(|e| format!("Erro ao criar ffmpeg.exe: {}", e))?;
                std::io::copy(&mut entry, &mut out_file)
                    .map_err(|e| format!("Erro ao extrair ffmpeg.exe: {}", e))?;
                drop(out_file);
                if target_clone.exists() {
                    let _ = fs::remove_file(&target_clone);
                }
                fs::rename(&tmp_out, &target_clone)
                    .map_err(|e| format!("Erro ao mover ffmpeg.exe: {}", e))?;
                extracted = true;
                break;
            }
        }
        let _ = fs::remove_file(&zip_path_clone);

        if !extracted {
            return Err("ffmpeg.exe não encontrado dentro do pacote baixado".into());
        }
        Ok(())
    })
    .await
    .map_err(|e| format!("Falha na tarefa de extração: {}", e))??;

    emit_engine_progress(app, "ffmpeg", "FFmpeg instalado!", 100.0);
    Ok(get_engine_status(app).await)
}
