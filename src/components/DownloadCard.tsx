import { memo, useState } from "react";
import {
  Box,
  Collapse,
  Group,
  Image,
  ScrollArea,
  Stack,
  Text,
  Tooltip,
} from "@mantine/core";
import {
  IconBrandYoutube,
  IconFolderOpen,
  IconPlayerPlay,
  IconPlayerStop,
  IconRefresh,
  IconTerminal2,
  IconTrash,
} from "@tabler/icons-react";
import type { DownloadTask } from "../types";
import {
  formatBadgeLabel,
  formatDuration,
  formatPercent,
  statusInfo,
} from "../utils/format";

interface DownloadCardProps {
  task: DownloadTask;
  onCancel: (id: string) => void;
  onRetry: (task: DownloadTask) => void;
  onRemove: (id: string) => void;
  onOpenFolder: (path: string) => void;
  onOpenFile: (path: string) => void;
}

export const DownloadCard = memo(function DownloadCard({
  task,
  onCancel,
  onRetry,
  onRemove,
  onOpenFolder,
  onOpenFile,
}: DownloadCardProps) {
  const [logsOpen, setLogsOpen] = useState(false);

  const isRunning =
    task.status === "queued" ||
    task.status === "preparing" ||
    task.status === "downloading" ||
    task.status === "processing";

  const isCompleted = task.status === "completed";
  const canRetry = task.status === "error" || task.status === "cancelled";
  const isIndeterminate =
    task.status === "preparing" || task.status === "processing";

  const statusMeta = statusInfo(task.status);
  const durationText = formatDuration(task.duration);
  const pct = isCompleted ? 100 : Math.max(0, Math.min(100, task.progress));

  const subtitle =
    task.uploader ||
    (task.status === "queued"
      ? "Aguardando vaga na fila"
      : task.status === "preparing"
        ? "Preparando transferência"
        : task.status === "cancelled"
          ? "Transferência cancelada"
          : "Link de mídia");

  const showPercent =
    task.status === "downloading" ||
    task.status === "processing" ||
    isCompleted;

  return (
    <Box
      className="velo-row"
      style={{
        borderLeftColor:
          isRunning || task.status === "error"
            ? statusMeta.colorVar
            : "transparent",
      }}
    >
      <Group gap={16} wrap="nowrap" align="center">
        <Box className="velo-thumb">
          {task.thumbnail ? (
            <Image
              src={task.thumbnail}
              alt={task.title}
              w={96}
              h={54}
              fit="cover"
            />
          ) : (
            <Box className="velo-thumb-fallback">
              <IconBrandYoutube size={20} stroke={1.5} />
            </Box>
          )}
          {durationText && (
            <span className="velo-thumb-duration">{durationText}</span>
          )}
        </Box>

        <Stack gap={4} style={{ flex: 1, minWidth: 0 }}>
          <Group justify="space-between" align="center" wrap="nowrap" gap={12}>
            <Tooltip label={task.title} openDelay={450} withArrow>
              <Text
                fw={500}
                fz={14}
                lh={1.35}
                truncate
                c="var(--velo-text-primary)"
              >
                {task.title}
              </Text>
            </Tooltip>

            <Group gap={12} wrap="nowrap" style={{ flexShrink: 0 }}>
              <Text
                fz={12}
                c="var(--velo-text-muted)"
                className="velo-mono velo-tabular"
              >
                {formatBadgeLabel(task.format)}
              </Text>
              <Group gap={8} wrap="nowrap">
                <span
                  className="velo-led"
                  style={{ backgroundColor: statusMeta.colorVar }}
                  aria-hidden="true"
                />
                <Text fz={12} fw={500} c="var(--velo-text-secondary)">
                  {statusMeta.label}
                </Text>
              </Group>
            </Group>
          </Group>

          <Group justify="space-between" align="flex-start" wrap="nowrap" gap={16}>
            {task.error ? (
              <Text
                fz={12}
                lh={1.4}
                c="var(--velo-negative)"
                style={{ flex: 1, minWidth: 0, whiteSpace: "normal", overflowWrap: "anywhere" }}
              >
                {task.error}
              </Text>
            ) : (
              <Text
                fz={12}
                c="var(--velo-text-secondary)"
                truncate
                style={{ flex: 1 }}
              >
                {subtitle}
              </Text>
            )}

            <Group
              gap={12}
              wrap="nowrap"
              className="velo-mono velo-tabular"
              style={{ flexShrink: 0 }}
            >
              {showPercent && (
                <Text
                  fz={12}
                  fw={500}
                  c={
                    isCompleted
                      ? "var(--velo-text-muted)"
                      : "var(--velo-text-primary)"
                  }
                >
                  {formatPercent(pct)}
                </Text>
              )}
              {task.speed && (
                <Text fz={12} c="var(--velo-text-muted)">
                  {task.speed}
                </Text>
              )}
              {task.eta && (
                <Text fz={12} c="var(--velo-text-muted)">
                  Restam {task.eta}
                </Text>
              )}
              {task.total_size && (
                <Text fz={12} c="var(--velo-text-muted)">
                  {task.total_size}
                </Text>
              )}
            </Group>
          </Group>

          <Box className="velo-row-progress-track" mt={4}>
            <Box
              className={
                isIndeterminate
                  ? "velo-row-progress-fill velo-progress-indeterminate"
                  : "velo-row-progress-fill"
              }
              style={{
                transform: isIndeterminate ? undefined : `scaleX(${pct / 100})`,
                backgroundColor: statusMeta.colorVar,
              }}
            />
          </Box>
        </Stack>

        <Group gap={4} wrap="nowrap" style={{ flexShrink: 0 }}>
          {isRunning && (
            <Tooltip label="Cancelar" withArrow>
              <button
                type="button"
                className="velo-icon-btn"
                onClick={() => onCancel(task.id)}
                aria-label="Cancelar"
              >
                <IconPlayerStop size={16} stroke={1.5} />
              </button>
            </Tooltip>
          )}

          {isCompleted && task.output_path && (
            <Tooltip label="Abrir arquivo" withArrow>
              <button
                type="button"
                className="velo-icon-btn"
                onClick={() => onOpenFile(task.output_path!)}
                aria-label="Abrir arquivo"
              >
                <IconPlayerPlay size={16} stroke={1.5} />
              </button>
            </Tooltip>
          )}

          {isCompleted && (
            <Tooltip
              label={task.output_path ? "Mostrar na pasta" : "Abrir pasta"}
              withArrow
            >
              <button
                type="button"
                className="velo-icon-btn"
                onClick={() => onOpenFolder(task.output_path || task.output_dir)}
                aria-label={task.output_path ? "Mostrar na pasta" : "Abrir pasta"}
              >
                <IconFolderOpen size={16} stroke={1.5} />
              </button>
            </Tooltip>
          )}

          {canRetry && (
            <Tooltip label="Tentar novamente" withArrow>
              <button
                type="button"
                className="velo-icon-btn"
                onClick={() => onRetry(task)}
                aria-label="Tentar novamente"
              >
                <IconRefresh size={16} stroke={1.5} />
              </button>
            </Tooltip>
          )}

          <Tooltip label="Saída do yt-dlp" withArrow>
            <button
              type="button"
              className={
                logsOpen
                  ? "velo-icon-btn velo-icon-btn--active"
                  : "velo-icon-btn"
              }
              onClick={() => setLogsOpen((o) => !o)}
              aria-label="Logs"
              aria-expanded={logsOpen}
            >
              <IconTerminal2 size={16} stroke={1.5} />
            </button>
          </Tooltip>

          <Tooltip label="Remover da lista" withArrow>
            <button
              type="button"
              className="velo-icon-btn velo-icon-btn--danger"
              onClick={() => onRemove(task.id)}
              aria-label="Remover"
            >
              <IconTrash size={16} stroke={1.5} />
            </button>
          </Tooltip>
        </Group>
      </Group>

      <Collapse in={logsOpen}>
        <Box className="velo-log-box">
          <ScrollArea h={128} type="auto" offsetScrollbars>
            <pre className="velo-log-code">
              {task.logs.length > 0
                ? task.logs.join("\n")
                : "Nenhuma saída registrada"}
            </pre>
          </ScrollArea>
        </Box>
      </Collapse>
    </Box>
  );
});
