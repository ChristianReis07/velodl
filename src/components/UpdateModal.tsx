import { memo } from "react";
import { Box, Button, Group, Modal, Progress, Stack, Text } from "@mantine/core";
import {
  IconArrowUpCircle,
  IconDownload,
  IconExternalLink,
} from "@tabler/icons-react";
import type { AppUpdaterState } from "../hooks/useAppUpdater";
import { formatPercent } from "../utils/format";

interface UpdateModalProps {
  updater: AppUpdaterState;
  hasActiveDownloads: boolean;
}

function formatMegabytes(bytes: number): string {
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatReleaseDate(raw: string | null): string | null {
  if (!raw) return null;
  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toLocaleDateString("pt-BR");
}

export const UpdateModal = memo(function UpdateModal({
  updater,
  hasActiveDownloads,
}: UpdateModalProps) {
  const {
    availableUpdate,
    status,
    progress,
    error,
    modalOpen,
    installUpdate,
    openReleasePage,
    closeModal,
  } = updater;

  const isDownloading = status === "downloading";
  const isInstalling = status === "installing";
  const busy = isDownloading || isInstalling;

  if (!availableUpdate) {
    return null;
  }

  const trimmedBody = availableUpdate.body?.trim() ?? "";
  const formattedDate = formatReleaseDate(availableUpdate.date);

  return (
    <Modal
      opened={modalOpen}
      onClose={closeModal}
      centered
      size="md"
      closeOnClickOutside={!busy}
      closeOnEscape={!busy}
      withCloseButton={!busy}
      closeButtonProps={{ "aria-label": "Fechar aviso de atualização" }}
      title={
        <Group gap={8} wrap="nowrap">
          <Box
            style={{
              color: "var(--velo-accent)",
              display: "flex",
              flexShrink: 0,
            }}
            aria-hidden="true"
          >
            <IconArrowUpCircle size={18} stroke={1.6} />
          </Box>
          <Text fw={500} fz={16} c="var(--velo-text-primary)">
            Atualização disponível
          </Text>
        </Group>
      }
      classNames={{
        content: "velo-modal-content",
        header: "velo-modal-header",
        body: "velo-modal-body",
      }}
    >
      <Stack gap={12}>
        <Stack gap={6}>
          <Group gap={8} wrap="wrap" align="center">
            <span className="velo-keycap velo-tabular">
              v{availableUpdate.currentVersion} → v{availableUpdate.version}
            </span>
            {formattedDate && (
              <Text
                fz={12}
                c="var(--velo-text-muted)"
                className="velo-mono velo-tabular"
              >
                {formattedDate}
              </Text>
            )}
          </Group>
          <Text fz={13} c="var(--velo-text-secondary)" lh={1.45}>
            Uma nova versão do VeloDL foi publicada no repositório do GitHub.
          </Text>
        </Stack>

        {trimmedBody && (
          <Stack gap={4}>
            <Text fz={12} fw={500} c="var(--velo-text-secondary)">
              Notas da versão
            </Text>
            <div className="velo-update-notes">{trimmedBody}</div>
          </Stack>
        )}

        {!availableUpdate.canAutoInstall && (
          <Text fz={12} c="var(--velo-text-muted)" lh={1.45}>
            O manifesto de atualização automática (latest.json) não está
            disponível nesta release. Você pode baixar o instalador diretamente
            na página do GitHub.
          </Text>
        )}

        {hasActiveDownloads && !busy && availableUpdate.canAutoInstall && (
          <Text fz={12} c="var(--velo-warning)" lh={1.4}>
            Há downloads em andamento — eles serão interrompidos ao reiniciar.
          </Text>
        )}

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

        {status === "error" && error && (
          <Text fz={12} c="var(--velo-negative)" lh={1.4}>
            {error}
          </Text>
        )}

        <Group justify="space-between" align="center" gap={8} pt={4}>
          {availableUpdate.canAutoInstall ? (
            <button
              type="button"
              className="velo-btn-ghost"
              onClick={openReleasePage}
              disabled={busy}
            >
              <IconExternalLink size={15} stroke={1.5} />
              <span>Ver no GitHub</span>
            </button>
          ) : (
            <span />
          )}

          <Group gap={8} wrap="nowrap">
            {!busy && (
              <Button
                className="velo-btn-secondary"
                h={36}
                px={16}
                onClick={closeModal}
              >
                Depois
              </Button>
            )}
            {availableUpdate.canAutoInstall ? (
              <Button
                className="velo-btn-primary"
                h={36}
                px={16}
                loading={busy}
                leftSection={<IconDownload size={16} stroke={1.6} />}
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
                h={36}
                px={16}
                leftSection={<IconExternalLink size={16} stroke={1.6} />}
                onClick={openReleasePage}
              >
                Baixar no GitHub
              </Button>
            )}
          </Group>
        </Group>
      </Stack>
    </Modal>
  );
});
