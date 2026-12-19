import { memo } from "react";
import { Box, Button, Group, Progress, Stack, Text } from "@mantine/core";
import {
  IconArrowUpCircle,
  IconDownload,
  IconExternalLink,
} from "@tabler/icons-react";
import type { AppUpdaterState } from "../hooks/useAppUpdater";
import { formatPercent } from "../utils/format";

interface UpdateBannerProps {
  updater: AppUpdaterState;
  hasActiveDownloads: boolean;
}

function formatMegabytes(bytes: number): string {
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export const UpdateBanner = memo(function UpdateBanner({
  updater,
  hasActiveDownloads,
}: UpdateBannerProps) {
  const {
    availableUpdate,
    status,
    progress,
    dismissed,
    installUpdate,
    openReleasePage,
    dismissBanner,
    openModal,
  } = updater;

  const isDownloading = status === "downloading";
  const isInstalling = status === "installing";
  const busy = isDownloading || isInstalling;

  if (!availableUpdate || (dismissed && !busy)) {
    return null;
  }

  const trimmedBody = availableUpdate.body?.trim() ?? "";

  return (
    <Box className="velo-update-banner" role="status" aria-live="polite">
      <Stack gap={10}>
        <Group justify="space-between" align="flex-start" gap={12} wrap="nowrap">
          <Group gap={10} align="flex-start" wrap="nowrap" style={{ minWidth: 0, flex: 1 }}>
            <Box
              mt={2}
              style={{
                color: "var(--velo-accent)",
                display: "flex",
                flexShrink: 0,
              }}
              aria-hidden="true"
            >
              <IconArrowUpCircle size={18} stroke={1.6} />
            </Box>

            <Stack gap={4} style={{ minWidth: 0, flex: 1 }}>
              <Group gap={8} wrap="wrap" align="center">
                <Text fw={500} fz={13} c="var(--velo-text-primary)">
                  Nova versão disponível
                </Text>
                <span className="velo-keycap velo-tabular">
                  v{availableUpdate.currentVersion} → v{availableUpdate.version}
                </span>
              </Group>

              {trimmedBody && (
                <Text
                  fz={12}
                  c="var(--velo-text-secondary)"
                  lh={1.45}
                  lineClamp={2}
                >
                  {trimmedBody}
                </Text>
              )}

              {hasActiveDownloads && !busy && availableUpdate.canAutoInstall && (
                <Text fz={12} c="var(--velo-warning)" lh={1.4}>
                  Há downloads em andamento — eles serão interrompidos ao reiniciar.
                </Text>
              )}
            </Stack>
          </Group>

          <Group gap={6} wrap="nowrap" style={{ flexShrink: 0 }}>
            {!busy && (
              <>
                <button
                  type="button"
                  className="velo-btn-ghost"
                  onClick={openModal}
                >
                  Detalhes
                </button>
                <button
                  type="button"
                  className="velo-btn-ghost"
                  onClick={dismissBanner}
                >
                  Depois
                </button>
              </>
            )}
            {availableUpdate.canAutoInstall ? (
              <Button
                className="velo-btn-primary"
                size="xs"
                h={32}
                loading={busy}
                leftSection={<IconDownload size={15} stroke={1.6} />}
                onClick={installUpdate}
              >
                {isInstalling
                  ? "Instalando..."
                  : isDownloading
                    ? "Baixando..."
                    : "Atualizar agora"}
              </Button>
            ) : (
              <Button
                className="velo-btn-primary"
                size="xs"
                h={32}
                leftSection={<IconExternalLink size={15} stroke={1.6} />}
                onClick={openReleasePage}
              >
                Baixar no GitHub
              </Button>
            )}
          </Group>
        </Group>

        {busy && (
          <Stack gap={4}>
            <Group justify="space-between" align="center" gap={8}>
              <Text
                fz={12}
                c="var(--velo-text-secondary)"
                className="velo-mono velo-tabular"
              >
                {isInstalling
                  ? "Instalando atualização e reiniciando..."
                  : progress?.total
                    ? `Baixando atualização... ${formatMegabytes(progress.downloaded)} / ${formatMegabytes(progress.total)}`
                    : `Baixando atualização... ${formatMegabytes(progress?.downloaded ?? 0)}`}
              </Text>
              {progress?.percent !== null && progress?.percent !== undefined && (
                <Text
                  fz={12}
                  c="var(--velo-text-secondary)"
                  className="velo-mono velo-tabular"
                >
                  {formatPercent(progress.percent)}
                </Text>
              )}
            </Group>
            <Progress
              value={isInstalling ? 100 : (progress?.percent ?? 100)}
              animated={progress?.percent === null && isDownloading}
              color="signal"
              size="xs"
            />
          </Stack>
        )}
      </Stack>
    </Box>
  );
});
