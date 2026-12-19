use std::fs;
use std::path::{Path, PathBuf};
use tauri::{AppHandle, Manager};

use crate::models::{AppSettings, CookieMode};

fn settings_file_path(app: &AppHandle) -> PathBuf {
    let base = app
        .path()
        .app_config_dir()
        .ok()
        .or_else(|| dirs::data_local_dir().map(|d| d.join("VeloDL")))
        .unwrap_or_else(|| PathBuf::from("."));
    base.join("settings.json")
}

pub fn load_settings(app: &AppHandle) -> AppSettings {
    let path = settings_file_path(app);
    let mut settings = if let Ok(raw) = fs::read_to_string(&path) {
        serde_json::from_str::<AppSettings>(&raw).unwrap_or_default()
    } else {
        AppSettings::default()
    };

    if settings.output_dir.trim().is_empty() {
        settings.output_dir = AppSettings::default().output_dir;
    }
    if settings.filename_template.trim().is_empty() {
        settings.filename_template = "%(title)s.%(ext)s".to_string();
    }
    settings.max_concurrent = settings.max_concurrent.clamp(1, 4);
    settings.cookie_file_path = settings.cookie_file_path.trim().to_string();

    let _ = fs::create_dir_all(&settings.output_dir);
    settings
}

pub fn save_settings(app: &AppHandle, mut settings: AppSettings) -> Result<AppSettings, String> {
    if settings.output_dir.trim().is_empty() {
        settings.output_dir = AppSettings::default().output_dir;
    }
    if settings.filename_template.trim().is_empty() {
        settings.filename_template = "%(title)s.%(ext)s".to_string();
    }
    settings.max_concurrent = settings.max_concurrent.clamp(1, 4);
    settings.cookie_file_path = settings.cookie_file_path.trim().to_string();

    if settings.cookie_mode == CookieMode::File {
        if settings.cookie_file_path.is_empty() {
            return Err("Selecione um arquivo cookies.txt válido antes de salvar.".into());
        }
        if !Path::new(&settings.cookie_file_path).is_file() {
            return Err(format!(
                "Arquivo cookies.txt não encontrado em \"{}\". Verifique se o arquivo existe.",
                settings.cookie_file_path
            ));
        }
    }

    fs::create_dir_all(&settings.output_dir)
        .map_err(|e| format!("Não foi possível criar a pasta de saída: {}", e))?;

    let path = settings_file_path(app);
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent)
            .map_err(|e| format!("Não foi possível criar pasta de configuração: {}", e))?;
    }

    let json = serde_json::to_string_pretty(&settings)
        .map_err(|e| format!("Erro ao serializar configurações: {}", e))?;
    fs::write(&path, json).map_err(|e| format!("Erro ao salvar configurações: {}", e))?;

    Ok(settings)
}
