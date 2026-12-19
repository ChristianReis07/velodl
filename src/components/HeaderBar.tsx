import { memo, useCallback, useEffect, useState } from "react";
import {
  Box,
  Group,
  Text,
  Tooltip,
  useComputedColorScheme,
  useMantineColorScheme,
} from "@mantine/core";
import {
  IconCopy,
  IconDownload,
  IconFolder,
  IconMinus,
  IconMoon,
  IconSettings,
  IconSquare,
  IconSun,
  IconX,
} from "@tabler/icons-react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import type { EngineStatus } from "../types";
import { pathBasename } from "../utils/format";

function hasTauriRuntime(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

interface HeaderBarProps {
  outputDir: string;
  engineStatus: EngineStatus | null;
  updateVersion?: string | null;
  onShowUpdate?: () => void;
  onSelectOutputDir: () => void;
  onOpenSettings: () => void;
}

export const HeaderBar = memo(function HeaderBar({
  outputDir,
  engineStatus,
  updateVersion,
  onShowUpdate,
  onSelectOutputDir,
  onOpenSettings,
}: HeaderBarProps) {
  const { setColorScheme } = useMantineColorScheme();
  const computedColorScheme = useComputedColorScheme("dark", {
    getInitialValueInEffect: true,
  });
  const [isMaximized, setIsMaximized] = useState(false);

  useEffect(() => {
    if (!hasTauriRuntime()) return;
    const win = getCurrentWindow();
    let mounted = true;
    let unlisten: (() => void) | undefined;

    const syncMaximized = () => {
      win
        .isMaximized()
        .then((max) => {
          if (mounted) setIsMaximized(max);
        })
        .catch(() => {});
    };

    syncMaximized();
    win
      .onResized(syncMaximized)
      .then((fn) => {
        if (mounted) {
          unlisten = fn;
        } else {
          fn();
        }
      })
      .catch(() => {});

    return () => {
      mounted = false;
      if (unlisten) unlisten();
    };
  }, []);

  const handleMinimize = useCallback(() => {
    if (!hasTauriRuntime()) return;
    getCurrentWindow().minimize().catch(() => {});
  }, []);

  const handleToggleMaximize = useCallback(() => {
    if (!hasTauriRuntime()) return;
    getCurrentWindow().toggleMaximize().catch(() => {});
  }, []);

  const handleClose = useCallback(() => {
    if (!hasTauriRuntime()) return;
    getCurrentWindow().close().catch(() => {});
  }, []);

  const isDark = computedColorScheme === "dark";
  const engineReady = engineStatus?.ready ?? false;
  const engineKnown = engineStatus !== null;

  const statusTooltip = !engineKnown
    ? "Verificando motor de download"
    : engineReady
      ? `yt-dlp ${engineStatus.ytdlp_version ?? "pronto"} e FFmpeg disponíveis`
      : "Baixar ou verificar yt-dlp e FFmpeg";

  const ledColor = !engineKnown
    ? "var(--velo-text-muted)"
    : engineReady
      ? "var(--velo-positive)"
      : "var(--velo-warning)";

  return (
    <Box
      component="header"
      className="velo-header"
      data-tauri-drag-region
    >
      <Group
        gap={10}
        wrap="nowrap"
        className="velo-header-brand"
        data-tauri-drag-region
        onDoubleClick={handleToggleMaximize}
      >
        <Box className="velo-logo-mark" aria-hidden="true" data-tauri-drag-region>
          <IconDownload size={14} stroke={1.75} style={{ pointerEvents: "none" }} />
        </Box>
        <Text
          fw={600}
          fz={14}
          lh={1}
          data-tauri-drag-region
          style={{ letterSpacing: 0, color: "var(--velo-text-primary)" }}
        >
          VeloDL
        </Text>
      </Group>

      <div
        className="velo-header-drag"
        data-tauri-drag-region
        onDoubleClick={handleToggleMaximize}
        aria-hidden="true"
      />

      <Group gap={6} wrap="nowrap">
        <Tooltip label={statusTooltip} withArrow>
          <button
            type="button"
            className="velo-btn-ghost"
            onClick={onOpenSettings}
          >
            <span
              className="velo-led"
              style={{ backgroundColor: ledColor }}
              aria-hidden="true"
            />
            <span className="velo-mono" style={{ fontSize: 12 }}>
              {!engineKnown
                ? "Verificando"
                : engineReady
                  ? "yt-dlp pronto"
                  : "Instalar ferramentas"}
            </span>
          </button>
        </Tooltip>

        {updateVersion && onShowUpdate && (
          <Tooltip label={`Atualização v${updateVersion} disponível`} withArrow>
            <button
              type="button"
              className="velo-btn-ghost"
              onClick={onShowUpdate}
              aria-label={`Atualização v${updateVersion} disponível`}
            >
              <span
                className="velo-led"
                style={{ backgroundColor: "var(--velo-accent)" }}
                aria-hidden="true"
              />
              <span className="velo-mono velo-tabular" style={{ fontSize: 12 }}>
                v{updateVersion}
              </span>
            </button>
          </Tooltip>
        )}

        <span className="velo-header-sep" aria-hidden="true" />

        <Tooltip
          label={outputDir ? `Pasta: ${outputDir}` : "Escolher pasta de destino"}
          withArrow
        >
          <button
            type="button"
            className="velo-btn-ghost"
            onClick={onSelectOutputDir}
          >
            <IconFolder size={16} stroke={1.5} />
            <span>{pathBasename(outputDir || "Downloads")}</span>
          </button>
        </Tooltip>

        {updateVersion && onShowUpdate && (
          <Tooltip label={`Atualização v${updateVersion} disponível`} withArrow>
            <button
              type="button"
              className="velo-btn-ghost"
              onClick={onShowUpdate}
              aria-label={`Atualização v${updateVersion} disponível`}
            >
              <span
                className="velo-led"
                style={{ backgroundColor: "var(--velo-accent)" }}
                aria-hidden="true"
              />
              <span className="velo-mono velo-tabular" style={{ fontSize: 12 }}>
                v{updateVersion}
              </span>
            </button>
          </Tooltip>
        )}

        <span className="velo-header-sep" aria-hidden="true" />

        <Group gap={2} wrap="nowrap">
          <Tooltip label={isDark ? "Tema claro" : "Tema escuro"} withArrow>
            <button
              type="button"
              className="velo-btn-ghost velo-btn-ghost--icon"
              onClick={() => setColorScheme(isDark ? "light" : "dark")}
              aria-label="Alternar tema"
            >
              {isDark ? (
                <IconSun size={16} stroke={1.5} />
              ) : (
                <IconMoon size={16} stroke={1.5} />
              )}
            </button>
          </Tooltip>

          <Tooltip label="Configurações" withArrow>
            <button
              type="button"
              className="velo-btn-ghost velo-btn-ghost--icon"
              onClick={onOpenSettings}
              aria-label="Abrir configurações"
            >
              <IconSettings size={16} stroke={1.5} />
            </button>
          </Tooltip>
        </Group>

        <span className="velo-header-sep--strong" aria-hidden="true" />

        <div className="velo-win-controls" aria-label="Controles da janela">
          <Tooltip label="Minimizar" withArrow>
            <button
              type="button"
              className="velo-win-btn"
              onClick={handleMinimize}
              aria-label="Minimizar janela"
            >
              <IconMinus size={15} stroke={1.5} />
            </button>
          </Tooltip>
          <Tooltip label={isMaximized ? "Restaurar" : "Maximizar"} withArrow>
            <button
              type="button"
              className="velo-win-btn"
              onClick={handleToggleMaximize}
              aria-label={isMaximized ? "Restaurar janela" : "Maximizar janela"}
            >
              {isMaximized ? (
                <IconCopy size={13} stroke={1.5} />
              ) : (
                <IconSquare size={13} stroke={1.5} />
              )}
            </button>
          </Tooltip>
          <Tooltip label="Fechar" withArrow>
            <button
              type="button"
              className="velo-win-btn velo-win-btn--close"
              onClick={handleClose}
              aria-label="Fechar janela"
            >
              <IconX size={15} stroke={1.5} />
            </button>
          </Tooltip>
        </div>
      </Group>
    </Box>
  );
});
