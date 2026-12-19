import { useCallback, useEffect, useRef, useState } from "react";
import { notifications } from "@mantine/notifications";
import { getVersion } from "@tauri-apps/api/app";
import { relaunch } from "@tauri-apps/plugin-process";
import { check, type DownloadEvent, type Update } from "@tauri-apps/plugin-updater";

export type AppUpdateStatus =
  | "idle"
  | "checking"
  | "available"
  | "up-to-date"
  | "downloading"
  | "installing"
  | "error";

export interface AppUpdateInfo {
  version: string;
  currentVersion: string;
  date: string | null;
  body: string | null;
}

export interface AppUpdateProgress {
  downloaded: number;
  total: number | null;
  percent: number | null;
}

export interface AppUpdaterState {
  appVersion: string;
  status: AppUpdateStatus;
  availableUpdate: AppUpdateInfo | null;
  progress: AppUpdateProgress | null;
  error: string | null;
  dismissed: boolean;
  checkForUpdates: (options?: { silent?: boolean }) => Promise<void>;
  installUpdate: () => Promise<void>;
  dismissBanner: () => void;
  showBanner: () => void;
}

function hasTauriRuntime(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

function formatUpdateError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);
  const lower = raw.toLowerCase();
  if (
    lower.includes("404") ||
    lower.includes("release json") ||
    lower.includes("could not fetch a valid release")
  ) {
    return "Nenhuma atualização publicada ainda ou manifesto indisponível no GitHub Releases.";
  }
  return raw;
}

function toUpdateInfo(update: Update): AppUpdateInfo {
  return {
    version: update.version,
    currentVersion: update.currentVersion,
    date: update.date ?? null,
    body: update.body ?? null,
  };
}

export function useAppUpdater(): AppUpdaterState {
  const [appVersion, setAppVersion] = useState("0.1.0");
  const [status, setStatus] = useState<AppUpdateStatus>("idle");
  const [availableUpdate, setAvailableUpdate] = useState<AppUpdateInfo | null>(
    null
  );
  const [progress, setProgress] = useState<AppUpdateProgress | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [dismissed, setDismissed] = useState(false);

  const updateRef = useRef<Update | null>(null);
  const statusRef = useRef<AppUpdateStatus>("idle");
  const appVersionRef = useRef("0.1.0");

  useEffect(() => {
    statusRef.current = status;
  }, [status]);

  useEffect(() => {
    appVersionRef.current = appVersion;
  }, [appVersion]);

  const setStoredUpdate = useCallback((next: Update | null) => {
    const prev = updateRef.current;
    if (prev && prev !== next) {
      prev.close().catch(() => {});
    }
    updateRef.current = next;
  }, []);

  useEffect(() => {
    if (!hasTauriRuntime()) return;
    let active = true;
    getVersion()
      .then((ver) => {
        if (active && ver) {
          setAppVersion(ver);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    return () => {
      const current = updateRef.current;
      updateRef.current = null;
      if (current) {
        current.close().catch(() => {});
      }
    };
  }, []);

  const checkForUpdates = useCallback(
    async (options?: { silent?: boolean }) => {
      const silent = options?.silent ?? false;
      const currentStatus = statusRef.current;
      if (
        currentStatus === "checking" ||
        currentStatus === "downloading" ||
        currentStatus === "installing"
      ) {
        return;
      }

      if (!hasTauriRuntime()) {
        if (silent) return;
        setStatus("up-to-date");
        setError(null);
        notifications.show({
          title: "VeloDL atualizado",
          message: `Você já está na versão mais recente (v${appVersionRef.current}).`,
          color: "teal",
        });
        return;
      }

      setStatus("checking");
      setError(null);

      try {
        const update = await check();
        if (update) {
          setStoredUpdate(update);
          setAvailableUpdate(toUpdateInfo(update));
          setDismissed(false);
          setStatus("available");
        } else {
          setStoredUpdate(null);
          setAvailableUpdate(null);
          setStatus("up-to-date");
          if (!silent) {
            notifications.show({
              title: "VeloDL atualizado",
              message: `Você já está na versão mais recente (v${appVersionRef.current}).`,
              color: "teal",
            });
          }
        }
      } catch (err) {
        if (silent) {
          console.warn("Falha na verificação automática de atualizações:", err);
          setStatus("idle");
          return;
        }
        const message = formatUpdateError(err);
        setStatus("error");
        setError(message);
        notifications.show({
          title: "Falha ao verificar atualizações",
          message,
          color: "red",
        });
      }
    },
    [setStoredUpdate]
  );

  const installUpdate = useCallback(async () => {
    const currentStatus = statusRef.current;
    if (currentStatus === "downloading" || currentStatus === "installing") {
      return;
    }

    if (!hasTauriRuntime()) return;

    setDismissed(false);
    setError(null);

    try {
      let update = updateRef.current;
      if (!update) {
        setStatus("checking");
        update = await check();
        if (!update) {
          setAvailableUpdate(null);
          setStatus("up-to-date");
          return;
        }
        setStoredUpdate(update);
        setAvailableUpdate(toUpdateInfo(update));
      }

      setStatus("downloading");
      let downloaded = 0;
      let total: number | null = null;
      setProgress({ downloaded: 0, total: null, percent: 0 });

      await update.downloadAndInstall((event: DownloadEvent) => {
        switch (event.event) {
          case "Started":
            total = event.data.contentLength ?? null;
            downloaded = 0;
            setProgress({
              downloaded: 0,
              total,
              percent: total ? 0 : null,
            });
            break;
          case "Progress":
            downloaded += event.data.chunkLength;
            setProgress({
              downloaded,
              total,
              percent: total ? Math.min(100, (downloaded / total) * 100) : null,
            });
            break;
          case "Finished":
            setStatus("installing");
            setProgress({
              downloaded: total ?? downloaded,
              total,
              percent: 100,
            });
            break;
        }
      });

      setStatus("installing");
      await relaunch();
    } catch (err) {
      const message = formatUpdateError(err);
      setStatus("error");
      setError(message);
      setProgress(null);
      notifications.show({
        title: "Falha ao instalar atualização",
        message,
        color: "red",
      });
    }
  }, [setStoredUpdate]);

  const dismissBanner = useCallback(() => {
    setDismissed(true);
  }, []);

  const showBanner = useCallback(() => {
    setDismissed(false);
  }, []);

  useEffect(() => {
    if (!hasTauriRuntime()) return;
    const timer = window.setTimeout(() => {
      checkForUpdates({ silent: true });
    }, 2500);
    return () => {
      window.clearTimeout(timer);
    };
  }, [checkForUpdates]);

  return {
    appVersion,
    status,
    availableUpdate,
    progress,
    error,
    dismissed,
    checkForUpdates,
    installUpdate,
    dismissBanner,
    showBanner,
  };
}
