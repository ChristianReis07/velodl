import { memo, useMemo, useState } from "react";
import { Box, Group, Stack, Text } from "@mantine/core";
import { IconTrash } from "@tabler/icons-react";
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

export const DownloadList = memo(function DownloadList({
  tasks,
  onCancel,
  onRetry,
  onRemove,
  onClearCompleted,
  onOpenFolder,
  onOpenFile,
}: DownloadListProps) {
  const [filter, setFilter] = useState<FilterTab>("all");

  const { activeCount, completedCount, finishableCount, filteredTasks } =
    useMemo(() => {
      let active = 0;
      let completed = 0;
      let finishable = 0;
      const filtered: DownloadTask[] = [];

      for (const task of tasks) {
        const isActive =
          task.status === "queued" ||
          task.status === "preparing" ||
          task.status === "downloading" ||
          task.status === "processing";

        if (isActive) {
          active += 1;
        } else {
          finishable += 1;
          if (task.status === "completed") {
            completed += 1;
          }
        }

        if (
          filter === "all" ||
          (filter === "active" && isActive) ||
          (filter === "completed" && task.status === "completed")
        ) {
          filtered.push(task);
        }
      }

      return {
        activeCount: active,
        completedCount: completed,
        finishableCount: finishable,
        filteredTasks: filtered,
      };
    }, [tasks, filter]);

  const filterOptions: { value: FilterTab; label: string; count: number }[] = [
    { value: "all", label: "Todos", count: tasks.length },
    { value: "active", label: "Ativos", count: activeCount },
    { value: "completed", label: "Concluídos", count: completedCount },
  ];

  return (
    <Stack gap={12}>
      <Group justify="space-between" align="center" wrap="wrap" gap={12}>
        <Group gap={16} align="center" wrap="wrap">
          <Text fw={500} fz={14} c="var(--velo-text-primary)">
            Transferências
          </Text>

          <div
            className="velo-filter-tabs"
            role="tablist"
            aria-label="Filtrar transferências"
          >
            {filterOptions.map((opt) => {
              const active = filter === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  className={
                    active
                      ? "velo-filter-tab velo-filter-tab--active"
                      : "velo-filter-tab"
                  }
                  onClick={() => setFilter(opt.value)}
                >
                  <span>{opt.label}</span>
                  <span className="velo-filter-count">{opt.count}</span>
                </button>
              );
            })}
          </div>
        </Group>

        {finishableCount > 0 && (
          <button
            type="button"
            className="velo-btn-ghost"
            onClick={onClearCompleted}
          >
            <IconTrash size={16} stroke={1.5} />
            <span>Limpar finalizados</span>
          </button>
        )}
      </Group>

      <Box className="velo-ledger">
        {filteredTasks.length === 0 ? (
          <>
            <Box py={32} px={20}>
              <Stack align="flex-start" gap={4} maw={480}>
                <Text fw={500} fz={14} c="var(--velo-text-primary)">
                  {tasks.length === 0
                    ? "Nenhum download na fila"
                    : "Nenhum item neste filtro"}
                </Text>
                <Text fz={13} c="var(--velo-text-muted)" lh={1.5}>
                  {tasks.length === 0
                    ? "Cole um link acima, escolha o formato e pressione Enter"
                    : "Altere o filtro acima para ver as outras transferências"}
                </Text>
              </Stack>
            </Box>
            {tasks.length === 0 && (
              <Box className="velo-empty-footer">
                <Group gap={20} wrap="wrap">
                  <Group gap={8} wrap="nowrap">
                    <kbd className="velo-keycap">Ctrl V</kbd>
                    <Text fz={12} c="var(--velo-text-secondary)">
                      Colar link
                    </Text>
                  </Group>
                  <Group gap={8} wrap="nowrap">
                    <kbd className="velo-keycap">1080p / MP3</kbd>
                    <Text fz={12} c="var(--velo-text-secondary)">
                      Escolher formato
                    </Text>
                  </Group>
                  <Group gap={8} wrap="nowrap">
                    <kbd className="velo-keycap">Enter</kbd>
                    <Text fz={12} c="var(--velo-text-secondary)">
                      Iniciar captura
                    </Text>
                  </Group>
                </Group>
              </Box>
            )}
          </>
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
});
