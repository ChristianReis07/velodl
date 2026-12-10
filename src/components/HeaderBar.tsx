import {
  ActionIcon,
  Box,
  Button,
  Group,
  Text,
  Tooltip,
  UnstyledButton,
  useComputedColorScheme,
  useMantineColorScheme,
} from "@mantine/core";
import { IconFolder, IconMoon, IconSettings, IconSun } from "@tabler/icons-react";
import type { EngineStatus } from "../types";
import { pathBasename } from "../utils/format";

interface HeaderBarProps {
  outputDir: string;
  engineStatus: EngineStatus | null;
  onSelectOutputDir: () => void;
  onOpenSettings: () => void;
}

export function HeaderBar({
  outputDir,
  engineStatus,
  onSelectOutputDir,
  onOpenSettings,
}: HeaderBarProps) {
  const { setColorScheme } = useMantineColorScheme();
  const computedColorScheme = useComputedColorScheme("dark", {
    getInitialValueInEffect: true,
  });

  const isDark = computedColorScheme === "dark";
  const engineReady = engineStatus?.ready ?? false;
  const engineKnown = engineStatus !== null;

  const statusTooltip = !engineKnown
    ? "Verificando motor de download"
    : engineReady
      ? `yt-dlp ${engineStatus.ytdlp_version ?? "pronto"} e FFmpeg disponíveis`
      : "Clique para baixar ou verificar yt-dlp e FFmpeg";

  return (
    <Group justify="space-between" align="center" wrap="nowrap" gap="sm">
      <Group gap={10} wrap="nowrap">
        <Box
          w={28}
          h={28}
          aria-hidden="true"
          style={{
            borderRadius: "7px",
            backgroundColor: "var(--velo-accent)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            flexShrink: 0,
          }}
        >
          <svg
            width="16"
            height="16"
            viewBox="0 0 16 16"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
          >
            <path
              d="M8 2.25V10.25M8 10.25L4.75 7M8 10.25L11.25 7M3 13H13"
              stroke="#FFFFFF"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </Box>
        <Text
          fw={700}
          fz={20}
          lh={1}
          style={{ letterSpacing: "-0.03em", color: "var(--velo-ink)" }}
        >
          VeloDL
        </Text>
      </Group>

      <Group gap="xs" wrap="nowrap">
        <Tooltip label={statusTooltip} withArrow>
          <UnstyledButton
            onClick={onOpenSettings}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 7,
              height: 30,
              padding: "0 10px",
              borderRadius: 8,
              border: "1px solid var(--velo-border)",
              backgroundColor: "var(--velo-surface)",
              color: "var(--velo-ink)",
              fontSize: 12.5,
              fontWeight: 500,
            }}
          >
            <Box
              w={7}
              h={7}
              style={{
                borderRadius: "50%",
                backgroundColor: !engineKnown
                  ? "#8B95A3"
                  : engineReady
                    ? "#16A34A"
                    : "#D97706",
              }}
            />
            <span>
              {!engineKnown
                ? "Verificando"
                : engineReady
                  ? "yt-dlp pronto"
                  : "Instalar ferramentas"}
            </span>
          </UnstyledButton>
        </Tooltip>

        <Tooltip
          label={
            outputDir
              ? `Pasta de destino: ${outputDir}`
              : "Escolher pasta de destino"
          }
          withArrow
        >
          <Button
            variant="default"
            size="xs"
            h={30}
            leftSection={<IconFolder size={14} />}
            onClick={onSelectOutputDir}
            styles={{
              root: {
                backgroundColor: "var(--velo-surface)",
                borderColor: "var(--velo-border)",
                color: "var(--velo-ink)",
                fontWeight: 500,
              },
            }}
          >
            Salvar em: {pathBasename(outputDir || "Downloads")}
          </Button>
        </Tooltip>

        <Tooltip
          label={isDark ? "Mudar para tema claro" : "Mudar para tema escuro"}
          withArrow
        >
          <ActionIcon
            variant="default"
            size={30}
            onClick={() => setColorScheme(isDark ? "light" : "dark")}
            aria-label="Alternar tema"
            styles={{
              root: {
                backgroundColor: "var(--velo-surface)",
                borderColor: "var(--velo-border)",
                color: "var(--velo-ink)",
              },
            }}
          >
            {isDark ? <IconSun size={16} /> : <IconMoon size={16} />}
          </ActionIcon>
        </Tooltip>

        <Tooltip label="Configurações" withArrow>
          <ActionIcon
            variant="default"
            size={30}
            onClick={onOpenSettings}
            aria-label="Abrir configurações"
            styles={{
              root: {
                backgroundColor: "var(--velo-surface)",
                borderColor: "var(--velo-border)",
                color: "var(--velo-ink)",
              },
            }}
          >
            <IconSettings size={16} />
          </ActionIcon>
        </Tooltip>
      </Group>
    </Group>
  );
}
