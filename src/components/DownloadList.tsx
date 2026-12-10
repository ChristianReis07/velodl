import { useMemo, useState } from "react";
import {
  Box,
  Button,
  Group,
  SegmentedControl,
  Stack,
  Text,
} from "@mantine/core";
import { IconCheck, IconDownload, IconTrash } from "@tabler/icons-react";
import type { DownloadTask } from "../types";
import { DownloadCard } from "./DownloadCard";

type FilterTab = "all" | "active" | "completed";

interface DownloadListProps {
  tasks: DownloadTask[];
  onCancel: (id: string) => void;
  onRetry: (task: DownloadTask) => void;
  onRemove: (id: string) => void;
  onClearCompleted: () => void;
  onOpenFolder: (path: string) => void;
  onOpenFile: (path: string) => void;
}

export function DownloadList({
  tasks,
  onCancel,
  onRetry,
  onRemove,
  onClearCompleted,
  onOpenFolder,
  onOpenFile,
}: DownloadListProps) {
  const [filter, setFilter] = useState<FilterTab>("all");

  const activeCount = useMemo(
    () =>
      tasks.filter(
        (t) =>
          t.status === "queued" ||
          t.status === "preparing" ||
          t.status === "downloading" ||
          t.status === "processing"
      ).length,
    [tasks]
  );

  const completedCount = useMemo(
    () => tasks.filter((t) => t.status === "completed").length,
    [tasks]
  );

  const finishableCount = useMemo(
    () =>
      tasks.filter(
        (t) =>
          t.status === "completed" ||
          t.status === "cancelled" ||
          t.status === "error"
      ).length,
    [tasks]
  );

  const filteredTasks = useMemo(() => {
    if (filter === "active") {
      return tasks.filter(
        (t) =>
          t.status === "queued" ||
          t.status === "preparing" ||
          t.status === "downloading" ||
          t.status === "processing"
      );
    }
    if (filter === "completed") {
      return tasks.filter((t) => t.status === "completed");
    }
    return tasks;
  }, [tasks, filter]);

  return (
    <Stack gap="xs">
      <Group justify="space-between" align="center" wrap="wrap" gap="sm">
        <Group gap="md" align="center" wrap="wrap">
          <Text fw={600} fz={14} c="var(--velo-ink)">
            Transferências
          </Text>

          <SegmentedControl
            size="xs"
            className="velo-tabular"
            value={filter}
            onChange={(v) => setFilter(v as FilterTab)}
            data={[
              { value: "all", label: `Todos (${tasks.length})` },
              { value: "active", label: `Ativos (${activeCount})` },
              { value: "completed", label: `Concluídos (${completedCount})` },
            ]}
          />
        </Group>

        {finishableCount > 0 && (
          <Button
            variant="subtle"
            color="gray"
            size="xs"
            leftSection={<IconTrash size={14} />}
            onClick={onClearCompleted}
          >
            Limpar finalizados
          </Button>
        )}
      </Group>

      <Box className="velo-ledger">
        {filteredTasks.length === 0 ? (
          <Box py={36} px="lg">
            <Stack align="flex-start" gap={6} maw={480}>
              <Group gap="xs" align="center">
                {filter === "completed" ? (
                  <IconCheck size={17} color="var(--velo-muted)" />
                ) : (
                  <IconDownload size={17} color="var(--velo-muted)" />
                )}
                <Text fw={600} fz={14} c="var(--velo-ink)">
                  {tasks.length === 0
                    ? "Nenhum download ainda"
                    : "Nenhum item neste filtro"}
                </Text>
              </Group>
              <Text fz={13} c="var(--velo-muted)" lh={1.5}>
                {tasks.length === 0
                  ? "Cole o endereço de um vídeo no campo acima, escolha entre vídeo (1080p, 720p ou 420p) ou áudio e inicie o download."
                  : "Altere o filtro ao lado para ver as outras transferências da fila."}
              </Text>
            </Stack>
          </Box>
        ) : (
          filteredTasks.map((task) => (
            <DownloadCard
              key={task.id}
              task={task}
              onCancel={onCancel}
              onRetry={onRetry}
              onRemove={onRemove}
              onOpenFolder={onOpenFolder}
              onOpenFile={onOpenFile}
            />
          ))
        )}
      </Box>
    </Stack>
  );
}
