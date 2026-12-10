import { useState } from "react";
import {
  ActionIcon,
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
import { formatBadgeLabel, formatDuration, statusInfo } from "../utils/format";

interface DownloadCardProps {
  task: DownloadTask;
  onCancel: (id: string) => void;
  onRetry: (task: DownloadTask) => void;
  onRemove: (id: string) => void;
  onOpenFolder: (path: string) => void;
  onOpenFile: (path: string) => void;
}

export function DownloadCard({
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

  return (
    <Box className="velo-row">
      <Group gap="md" wrap="nowrap" align="center">
        <Box
          pos="relative"
          w={104}
          h={58}
          style={{
            flexShrink: 0,
            borderRadius: "6px",
            overflow: "hidden",
            backgroundColor: "var(--velo-thumb-bg)",
          }}
        >
          {task.thumbnail ? (
            <Image
              src={task.thumbnail}
              alt={task.title}
              w={104}
              h={58}
              fit="cover"
            />
          ) : (
            <Box
              w={104}
              h={58}
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <IconBrandYoutube size={22} color="var(--velo-muted)" />
            </Box>
          )}
          {durationText && (
            <Box
              className="velo-tabular"
              pos="absolute"
              bottom={4}
              right={4}
              px={5}
              py={1}
              style={{
                borderRadius: 4,
                backgroundColor: "rgba(17, 20, 24, 0.88)",
                color: "#EEF2F6",
                fontSize: 10.5,
                fontWeight: 500,
                lineHeight: 1.3,
              }}
            >
              {durationText}
            </Box>
          )}
        </Box>

        <Stack gap={6} style={{ flex: 1, minWidth: 0 }}>
          <Group justify="space-between" align="center" wrap="nowrap" gap="sm">
            <Tooltip label={task.title} openDelay={450} withArrow>
              <Text fw={600} fz={14} lh={1.3} truncate c="var(--velo-ink)">
                {task.title}
              </Text>
            </Tooltip>

            <Group gap={10} wrap="nowrap" style={{ flexShrink: 0 }}>
              <Box component="span" className="velo-tag">
                {formatBadgeLabel(task.format)}
              </Box>
              <Group gap={6} wrap="nowrap">
                <Box
                  w={7}
                  h={7}
                  style={{
                    borderRadius: "50%",
                    backgroundColor: statusMeta.hex,
                  }}
                />
                <Text fz={12} fw={500} c="var(--velo-muted)">
                  {statusMeta.label}
                </Text>
              </Group>
            </Group>
          </Group>

          <Group justify="space-between" align="center" wrap="nowrap" gap="md">
            {task.error ? (
              <Text fz={12.5} c="#EF4444" truncate style={{ flex: 1 }}>
                {task.error}
              </Text>
            ) : (
              <Text fz={12.5} c="var(--velo-muted)" truncate style={{ flex: 1 }}>
                {task.uploader ||
                  (task.status === "queued"
                    ? "Aguardando vaga na fila"
                    : task.status === "preparing"
                      ? "Preparando transferência"
                      : task.status === "cancelled"
                        ? "Transferência cancelada"
                        : "YouTube")}
              </Text>
            )}

            <Group
              gap="md"
              wrap="nowrap"
              className="velo-tabular"
              style={{ flexShrink: 0 }}
            >
              {(task.status === "downloading" ||
                task.status === "processing") && (
                <Text fz={12.5} fw={500} c="var(--velo-ink)">
                  {pct.toFixed(1)}%
                </Text>
              )}
              {isCompleted && (
                <Text fz={12.5} fw={500} c="var(--velo-muted)">
                  100%
                </Text>
              )}
              {task.speed && (
                <Text fz={12.5} c="var(--velo-muted)">
                  {task.speed}
                </Text>
              )}
              {task.eta && (
                <Text fz={12.5} c="var(--velo-muted)">
                  Restam {task.eta}
                </Text>
              )}
              {task.total_size && (
                <Text fz={12.5} c="var(--velo-muted)">
                  {task.total_size}
                </Text>
              )}
            </Group>
          </Group>

          <Group gap="sm" wrap="nowrap" align="center">
            <Box className="velo-row-progress-track" style={{ flex: 1 }}>
              <Box
                className={
                  isIndeterminate
                    ? "velo-row-progress-fill velo-progress-indeterminate"
                    : "velo-row-progress-fill"
                }
                style={{
                  width: isIndeterminate ? undefined : `${pct}%`,
                  backgroundColor: statusMeta.hex,
                }}
              />
            </Box>

            <Group gap={4} wrap="nowrap" style={{ flexShrink: 0 }}>
              {isRunning && (
                <Tooltip label="Cancelar" withArrow>
                  <ActionIcon
                    variant="subtle"
                    color="orange"
                    size="sm"
                    onClick={() => onCancel(task.id)}
                    aria-label="Cancelar"
                  >
                    <IconPlayerStop size={15} />
                  </ActionIcon>
                </Tooltip>
              )}

              {isCompleted && task.output_path && (
                <Tooltip label="Abrir arquivo" withArrow>
                  <ActionIcon
                    variant="subtle"
                    color="teal"
                    size="sm"
                    onClick={() => onOpenFile(task.output_path!)}
                    aria-label="Abrir arquivo"
                  >
                    <IconPlayerPlay size={15} />
                  </ActionIcon>
                </Tooltip>
              )}

              {isCompleted && (
                <Tooltip label="Abrir pasta" withArrow>
                  <ActionIcon
                    variant="subtle"
                    color="cobalt"
                    size="sm"
                    onClick={() =>
                      onOpenFolder(task.output_path || task.output_dir)
                    }
                    aria-label="Abrir pasta"
                  >
                    <IconFolderOpen size={15} />
                  </ActionIcon>
                </Tooltip>
              )}

              {canRetry && (
                <Tooltip label="Tentar novamente" withArrow>
                  <ActionIcon
                    variant="subtle"
                    color="cobalt"
                    size="sm"
                    onClick={() => onRetry(task)}
                    aria-label="Tentar novamente"
                  >
                    <IconRefresh size={15} />
                  </ActionIcon>
                </Tooltip>
              )}

              <Tooltip label="Ver saída do yt-dlp" withArrow>
                <ActionIcon
                  variant={logsOpen ? "light" : "subtle"}
                  color="gray"
                  size="sm"
                  onClick={() => setLogsOpen((o) => !o)}
                  aria-label="Logs"
                >
                  <IconTerminal2 size={15} />
                </ActionIcon>
              </Tooltip>

              <Tooltip label="Remover da lista" withArrow>
                <ActionIcon
                  variant="subtle"
                  color="red"
                  size="sm"
                  onClick={() => onRemove(task.id)}
                  aria-label="Remover"
                >
                  <IconTrash size={15} />
                </ActionIcon>
              </Tooltip>
            </Group>
          </Group>
        </Stack>
      </Group>

      <Collapse in={logsOpen}>
        <Box className="velo-log-box" ml={120}>
          <ScrollArea h={132} type="auto" offsetScrollbars>
            <pre className="velo-log-code">
              {task.logs.length > 0
                ? task.logs.join("\n")
                : "Nenhuma saída registrada."}
            </pre>
          </ScrollArea>
        </Box>
      </Collapse>
    </Box>
  );
}
