import { useCallback, useEffect, useRef, useState } from "react";
import { Alert, Box, Stack } from "@mantine/core";
import { notifications } from "@mantine/notifications";
import { IconAlertTriangle } from "@tabler/icons-react";
import { open as openDialog } from "@tauri-apps/plugin-dialog";
import { openPath } from "@tauri-apps/plugin-opener";
import { api } from "./api/tauri";
import { DownloadList } from "./components/DownloadList";
import { DownloadPrompt, type DownloadMode } from "./components/DownloadPrompt";
import { HeaderBar } from "./components/HeaderBar";
import { SettingsModal } from "./components/SettingsModal";
import { UpdateBanner } from "./components/UpdateBanner";
import { UpdateModal } from "./components/UpdateModal";
import { useAppUpdater } from "./hooks/useAppUpdater";
import type {
  AppSettings,
  DownloadFormat,
  DownloadTask,
  EngineDownloadProgress,
  EngineStatus,
  VideoInfo,
} from "./types";
import { looksLikeUrl } from "./utils/format";

const DEFAULT_SETTINGS: AppSettings = {
  output_dir: "Downloads/VeloDL",
  filename_template: "%(title)s.%(ext)s",
  max_concurrent: 2,
  embed_metadata: true,
  embed_thumbnail: true,
  no_playlist: true,
  cookie_mode: "none",
  cookie_file_path: "",
  cookie_browser: "firefox",
  cookies_fallback_only: false,
};

function hasTauriRuntime(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

export default function App() {
  const [url, setUrl] = useState("");
  const [mode, setMode] = useState<DownloadMode>("video");
  const [videoFormat, setVideoFormat] = useState<DownloadFormat>("video_1080p");
  const [audioFormat, setAudioFormat] =
    useState<DownloadFormat>("audio_mp3_320");

  const [videoInfo, setVideoInfo] = useState<VideoInfo | null>(null);
  const [inspecting, setInspecting] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const [tasks, setTasks] = useState<DownloadTask[]>([]);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [engineStatus, setEngineStatus] = useState<EngineStatus | null>(null);
  const [engineProgress, setEngineProgress] =
    useState<EngineDownloadProgress | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);

  const updater = useAppUpdater();
  const hasActiveDownloads = tasks.some(
    (t) =>
      t.status === "queued" ||
      t.status === "preparing" ||
      t.status === "downloading" ||
      t.status === "processing"
  );

  const inspectTimerRef = useRef<number | null>(null);
  const lastInspectedUrlRef = useRef<string>("");

  const loadInitialData = useCallback(async () => {
    if (!hasTauriRuntime()) {
      setEngineStatus({
        ytdlp_path: "resources/bin/yt-dlp.exe",
        ytdlp_version: "2026.12.06",
        ffmpeg_path: "resources/bin/ffmpeg.exe",
        ffmpeg_version: "ffmpeg 9.1",
        ready: true,
      });
      return;
    }

    try {
      const [loadedSettings, loadedTasks, loadedEngine] = await Promise.all([
        api.getSettings(),
        api.listDownloads(),
        api.getEngineStatus(),
      ]);
      setSettings(loadedSettings);
      setTasks(loadedTasks);
      setEngineStatus(loadedEngine);
    } catch (err) {
      notifications.show({
        title: "Erro ao carregar configurações",
        message: String(err),
        color: "red",
      });
    }
  }, []);

  useEffect(() => {
    loadInitialData();

    if (!hasTauriRuntime()) {
      return;
    }

    let unlistenDownload: (() => void) | undefined;
    let unlistenEngine: (() => void) | undefined;

    api
      .onDownloadUpdated((updatedTask) => {
        setTasks((prev) => {
          const idx = prev.findIndex((t) => t.id === updatedTask.id);
          if (idx === -1) {
            return [updatedTask, ...prev];
          }
          const next = [...prev];
          next[idx] = updatedTask;
          return next;
        });
      })
      .then((fn) => {
        unlistenDownload = fn;
      });

    api
      .onEngineDownloadProgress((prog) => {
        setEngineProgress(prog);
      })
      .then((fn) => {
        unlistenEngine = fn;
      });

    return () => {
      if (unlistenDownload) unlistenDownload();
      if (unlistenEngine) unlistenEngine();
    };
  }, [loadInitialData]);

  // Debounced metadata lookup when a valid URL is entered
  useEffect(() => {
    if (inspectTimerRef.current) {
      window.clearTimeout(inspectTimerRef.current);
      inspectTimerRef.current = null;
    }

    const trimmed = url.trim();
    if (!looksLikeUrl(trimmed)) {
      setVideoInfo(null);
      setInspecting(false);
      lastInspectedUrlRef.current = "";
      return;
    }

    if (trimmed === lastInspectedUrlRef.current || !hasTauriRuntime()) {
      return;
    }

    inspectTimerRef.current = window.setTimeout(async () => {
      setInspecting(true);
      try {
        const info = await api.fetchVideoInfo(trimmed);
        lastInspectedUrlRef.current = trimmed;
        setVideoInfo(info);
      } catch {
        setVideoInfo(null);
      } finally {
        setInspecting(false);
      }
    }, 550);

    return () => {
      if (inspectTimerRef.current) {
        window.clearTimeout(inspectTimerRef.current);
      }
    };
  }, [url]);

  const handleBrowseOutputDir = useCallback(async (): Promise<string | null> => {
    try {
      const selected = await openDialog({
        directory: true,
        multiple: false,
        defaultPath: settings.output_dir || undefined,
        title: "Escolher pasta de destino",
      });
      if (typeof selected === "string" && selected.trim()) {
        return selected;
      }
      return null;
    } catch (err) {
      notifications.show({
        title: "Não foi possível escolher a pasta",
        message: String(err),
        color: "red",
      });
      return null;
    }
  }, [settings.output_dir]);

  const handleBrowseCookieFile = useCallback(async (): Promise<string | null> => {
    try {
      const selected = await openDialog({
        directory: false,
        multiple: false,
        defaultPath: settings.cookie_file_path || undefined,
        title: "Selecionar arquivo cookies.txt",
        filters: [{ name: "Cookies Netscape (*.txt)", extensions: ["txt"] }],
      });
      if (typeof selected === "string" && selected.trim()) {
        return selected;
      }
      return null;
    } catch (err) {
      notifications.show({
        title: "Não foi possível selecionar o arquivo",
        message: String(err),
        color: "red",
      });
      return null;
    }
  }, [settings.cookie_file_path]);

  const handleQuickSelectOutputDir = useCallback(async () => {
    const picked = await handleBrowseOutputDir();
    if (!picked) return;
    try {
      const saved = await api.saveSettings({ ...settings, output_dir: picked });
      setSettings(saved);
      notifications.show({
        title: "Pasta atualizada",
        message: saved.output_dir,
        color: "teal",
      });
    } catch (err) {
      notifications.show({
        title: "Não foi possível salvar a pasta",
        message: String(err),
        color: "red",
      });
    }
  }, [handleBrowseOutputDir, settings]);

  const handlePaste = useCallback(async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text.trim()) {
        setUrl(text.trim());
      }
    } catch {
      notifications.show({
        title: "Área de transferência indisponível",
        message: "Use Ctrl+V no campo de link para colar o endereço",
        color: "gray",
      });
    }
  }, []);

  const handleClear = useCallback(() => {
    setUrl("");
    setVideoInfo(null);
    lastInspectedUrlRef.current = "";
  }, []);

  const handleSubmit = useCallback(async () => {
    const trimmed = url.trim();
    if (!looksLikeUrl(trimmed)) {
      notifications.show({
        title: "Link inválido",
        message: "Cole um link completo começando com http:// ou https://",
        color: "orange",
      });
      return;
    }

    const chosenFormat = mode === "video" ? videoFormat : audioFormat;
    const matchedInfo =
      videoInfo && videoInfo.url === trimmed ? videoInfo : null;

    setSubmitting(true);
    try {
      const task = await api.enqueueDownload({
        url: trimmed,
        format: chosenFormat,
        title: matchedInfo?.title ?? null,
        uploader: matchedInfo?.uploader ?? null,
        thumbnail: matchedInfo?.thumbnail ?? null,
        duration: matchedInfo?.duration ?? null,
      });

      setTasks((prev) => [task, ...prev.filter((t) => t.id !== task.id)]);
      setUrl("");
      setVideoInfo(null);
      lastInspectedUrlRef.current = "";
    } catch (err) {
      notifications.show({
        title: "Não foi possível iniciar o download",
        message: String(err),
        color: "red",
      });
    } finally {
      setSubmitting(false);
    }
  }, [url, mode, videoFormat, audioFormat, videoInfo]);

  const handleCancel = useCallback(async (id: string) => {
    try {
      await api.cancelDownload(id);
    } catch (err) {
      notifications.show({
        title: "Não foi possível cancelar",
        message: String(err),
        color: "red",
      });
    }
  }, []);

  const handleRetry = useCallback(async (task: DownloadTask) => {
    try {
      const newTask = await api.enqueueDownload({
        url: task.url,
        format: task.format,
        title: task.title,
        uploader: task.uploader ?? null,
        thumbnail: task.thumbnail ?? null,
        duration: task.duration ?? null,
      });
      setTasks((prev) => [newTask, ...prev.filter((t) => t.id !== newTask.id)]);
    } catch (err) {
      notifications.show({
        title: "Não foi possível reiniciar o download",
        message: String(err),
        color: "red",
      });
    }
  }, []);

  const handleRemove = useCallback(async (id: string) => {
    try {
      const next = await api.removeDownload(id);
      setTasks(next);
    } catch (err) {
      notifications.show({
        title: "Não foi possível remover o item",
        message: String(err),
        color: "red",
      });
    }
  }, []);

  const handleClearCompleted = useCallback(async () => {
    try {
      const next = await api.clearCompleted();
      setTasks(next);
    } catch (err) {
      notifications.show({
        title: "Não foi possível limpar a lista",
        message: String(err),
        color: "red",
      });
    }
  }, []);

  const handleOpenFolder = useCallback(async (path: string) => {
    try {
      await api.openFolder(path);
    } catch (err) {
      notifications.show({
        title: "Não foi possível abrir a pasta",
        message: String(err),
        color: "red",
      });
    }
  }, []);

  const handleOpenFile = useCallback(async (path: string) => {
    try {
      await openPath(path);
    } catch (err) {
      notifications.show({
        title: "Não foi possível abrir o arquivo",
        message: String(err),
        color: "red",
      });
    }
  }, []);

  const handleSaveSettings = useCallback(async (next: AppSettings) => {
    try {
      const saved = await api.saveSettings(next);
      setSettings(saved);
      lastInspectedUrlRef.current = "";
      notifications.show({
        title: "Alterações salvas",
        message: "Preferências atualizadas",
        color: "teal",
      });
    } catch (err) {
      notifications.show({
        title: "Não foi possível salvar as configurações",
        message: String(err),
        color: "red",
      });
      throw err;
    }
  }, []);

  const handleDownloadYtdlp = useCallback(async () => {
    try {
      const status = await api.downloadYtdlp();
      setEngineStatus(status);
      notifications.show({
        title: "yt-dlp atualizado",
        message: `Versão ${status.ytdlp_version ?? "mais recente"} instalada`,
        color: "teal",
      });
    } catch (err) {
      notifications.show({
        title: "Falha ao baixar yt-dlp",
        message: String(err),
        color: "red",
      });
    }
  }, []);

  const handleDownloadFfmpeg = useCallback(async () => {
    try {
      const status = await api.downloadFfmpeg();
      setEngineStatus(status);
      notifications.show({
        title: "FFmpeg instalado",
        message: "Conversor pronto para vídeos 1080p e áudio",
        color: "teal",
      });
    } catch (err) {
      notifications.show({
        title: "Falha ao baixar FFmpeg",
        message: String(err),
        color: "red",
      });
    }
  }, []);

  const handleRefreshEngine = useCallback(async () => {
    const status = await api.getEngineStatus();
    setEngineStatus(status);
  }, []);

  const handleOpenSettings = useCallback(() => {
    setSettingsOpen(true);
  }, []);

  const handleCloseSettings = useCallback(() => {
    setSettingsOpen(false);
  }, []);

  return (
    <Box className="velo-shell">
      <HeaderBar
        outputDir={settings.output_dir}
        engineStatus={engineStatus}
        updateVersion={updater.availableUpdate?.version ?? null}
        onShowUpdate={updater.openModal}
        onSelectOutputDir={handleQuickSelectOutputDir}
        onOpenSettings={handleOpenSettings}
      />

      <Box className="velo-main">
        <Box className="velo-container">
          <Stack gap={20}>
            <UpdateBanner
              updater={updater}
              hasActiveDownloads={hasActiveDownloads}
            />

            {engineStatus && !engineStatus.ready && (
              <Alert
                className="velo-alert"
                icon={<IconAlertTriangle size={16} stroke={1.5} />}
                title="Ferramentas de download ausentes"
                onClick={handleOpenSettings}
              >
                Abra as Configurações para baixar yt-dlp e FFmpeg
              </Alert>
            )}

            <DownloadPrompt
              url={url}
              onUrlChange={setUrl}
              mode={mode}
              onModeChange={setMode}
              videoFormat={videoFormat}
              onVideoFormatChange={setVideoFormat}
              audioFormat={audioFormat}
              onAudioFormatChange={setAudioFormat}
              videoInfo={videoInfo}
              inspecting={inspecting}
              submitting={submitting}
              onSubmit={handleSubmit}
              onPaste={handlePaste}
              onClear={handleClear}
            />

            <DownloadList
              tasks={tasks}
              onCancel={handleCancel}
              onRetry={handleRetry}
              onRemove={handleRemove}
              onClearCompleted={handleClearCompleted}
              onOpenFolder={handleOpenFolder}
              onOpenFile={handleOpenFile}
            />
          </Stack>
        </Box>
      </Box>

      <SettingsModal
        opened={settingsOpen}
        onClose={handleCloseSettings}
        settings={settings}
        engineStatus={engineStatus}
        engineProgress={engineProgress}
        onSaveSettings={handleSaveSettings}
        onBrowseOutputDir={handleBrowseOutputDir}
        onBrowseCookieFile={handleBrowseCookieFile}
        onDownloadYtdlp={handleDownloadYtdlp}
        onDownloadFfmpeg={handleDownloadFfmpeg}
        onRefreshEngine={handleRefreshEngine}
        updater={updater}
        hasActiveDownloads={hasActiveDownloads}
      />

      <UpdateModal
        updater={updater}
        hasActiveDownloads={hasActiveDownloads}
      />
    </Box>
  );
}
