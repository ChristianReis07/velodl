import { useEffect, useState } from "react";
import {
  ActionIcon,
  Box,
  Button,
  Divider,
  Group,
  Modal,
  NumberInput,
  Progress,
  Stack,
  Switch,
  Text,
  TextInput,
} from "@mantine/core";
import { IconDownload, IconFolder, IconRefresh } from "@tabler/icons-react";
import type {
  AppSettings,
  EngineDownloadProgress,
  EngineStatus,
} from "../types";

interface SettingsModalProps {
  opened: boolean;
  onClose: () => void;
  settings: AppSettings;
  engineStatus: EngineStatus | null;
  engineProgress: EngineDownloadProgress | null;
  onSaveSettings: (next: AppSettings) => Promise<void>;
  onBrowseOutputDir: () => Promise<string | null>;
  onDownloadYtdlp: () => Promise<void>;
  onDownloadFfmpeg: () => Promise<void>;
  onRefreshEngine: () => Promise<void>;
}

const TEMPLATE_PRESETS = [
  { label: "Título padrão", value: "%(title)s.%(ext)s" },
  { label: "Canal e título", value: "%(uploader)s - %(title)s.%(ext)s" },
  { label: "Com resolução", value: "%(title)s [%(height)sp].%(ext)s" },
];

export function SettingsModal({
  opened,
  onClose,
  settings,
  engineStatus,
  engineProgress,
  onSaveSettings,
  onBrowseOutputDir,
  onDownloadYtdlp,
  onDownloadFfmpeg,
  onRefreshEngine,
}: SettingsModalProps) {
  const [draft, setDraft] = useState<AppSettings>(settings);
  const [saving, setSaving] = useState(false);
  const [updatingYtdlp, setUpdatingYtdlp] = useState(false);
  const [updatingFfmpeg, setUpdatingFfmpeg] = useState(false);

  useEffect(() => {
    if (opened) {
      setDraft(settings);
    }
  }, [opened, settings]);

  const handleSave = async () => {
    setSaving(true);
    try {
      await onSaveSettings(draft);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const handleBrowse = async () => {
    const picked = await onBrowseOutputDir();
    if (picked) {
      setDraft((prev) => ({ ...prev, output_dir: picked }));
    }
  };

  const handleYtdlp = async () => {
    setUpdatingYtdlp(true);
    try {
      await onDownloadYtdlp();
    } finally {
      setUpdatingYtdlp(false);
    }
  };

  const handleFfmpeg = async () => {
    setUpdatingFfmpeg(true);
    try {
      await onDownloadFfmpeg();
    } finally {
      setUpdatingFfmpeg(false);
    }
  };

  return (
    <Modal
      opened={opened}
      onClose={onClose}
      title={
        <Text fw={600} fz={16}>
          Configurações
        </Text>
      }
      size="lg"
      centered
      closeButtonProps={{ "aria-label": "Fechar configurações" }}
      styles={{
        content: {
          backgroundColor: "var(--velo-surface)",
          border: "1px solid var(--velo-border)",
        },
        header: {
          backgroundColor: "var(--velo-surface)",
          borderBottom: "1px solid var(--velo-border-subtle)",
        },
      }}
    >
      <Stack gap="md" pt="xs">
        <Stack gap="xs">
          <TextInput
            label="Pasta de destino"
            value={draft.output_dir}
            onChange={(e) => {
              const value = e.currentTarget.value;
              setDraft((prev) => ({ ...prev, output_dir: value }));
            }}
            rightSection={
              <ActionIcon
                variant="subtle"
                onClick={handleBrowse}
                aria-label="Escolher pasta"
              >
                <IconFolder size={17} />
              </ActionIcon>
            }
          />

          <TextInput
            label="Nome dos arquivos salvos"
            description="Variáveis aceitas: %(title)s, %(uploader)s, %(height)s, %(ext)s"
            classNames={{ input: "velo-mono" }}
            value={draft.filename_template}
            onChange={(e) => {
              const value = e.currentTarget.value;
              setDraft((prev) => ({ ...prev, filename_template: value }));
            }}
          />

          <Group gap={6}>
            {TEMPLATE_PRESETS.map((preset) => (
              <Button
                key={preset.value}
                size="compact-xs"
                variant={
                  draft.filename_template === preset.value ? "light" : "default"
                }
                color="cobalt"
                onClick={() =>
                  setDraft((prev) => ({
                    ...prev,
                    filename_template: preset.value,
                  }))
                }
              >
                {preset.label}
              </Button>
            ))}
          </Group>

          <NumberInput
            label="Downloads simultâneos"
            min={1}
            max={4}
            value={draft.max_concurrent}
            onChange={(val) =>
              setDraft((prev) => ({
                ...prev,
                max_concurrent: Number(val) || 2,
              }))
            }
          />
        </Stack>

        <Stack gap="xs">
          <Switch
            label="Incluir título e artista nos arquivos de áudio"
            checked={draft.embed_metadata}
            onChange={(e) => {
              const checked = e.currentTarget.checked;
              setDraft((prev) => ({ ...prev, embed_metadata: checked }));
            }}
          />
          <Switch
            label="Incluir capa do vídeo nos arquivos de áudio compatíveis"
            checked={draft.embed_thumbnail}
            onChange={(e) => {
              const checked = e.currentTarget.checked;
              setDraft((prev) => ({ ...prev, embed_thumbnail: checked }));
            }}
          />
          <Switch
            label="Baixar apenas o vídeo do link quando for uma playlist"
            checked={draft.no_playlist}
            onChange={(e) => {
              const checked = e.currentTarget.checked;
              setDraft((prev) => ({ ...prev, no_playlist: checked }));
            }}
          />
        </Stack>

        <Divider
          label="Ferramentas de download"
          labelPosition="left"
          color="var(--velo-border-subtle)"
        />

        <Box
          p="sm"
          style={{
            borderRadius: 10,
            border: "1px solid var(--velo-border-subtle)",
            backgroundColor: "var(--velo-well)",
          }}
        >
          <Stack gap="sm">
            <Group justify="space-between" align="center" wrap="nowrap">
              <Stack gap={2} style={{ flex: 1, minWidth: 0 }}>
                <Group gap={8}>
                  <Text fw={600} fz={13.5}>
                    yt-dlp
                  </Text>
                  <Box component="span" className="velo-tag velo-tabular">
                    {engineStatus?.ytdlp_version || "Não encontrado"}
                  </Box>
                </Group>
                <Text fz={11.5} c="var(--velo-muted)" className="velo-mono" truncate>
                  {engineStatus?.ytdlp_path ||
                    "Baixe o yt-dlp para iniciar transferências"}
                </Text>
              </Stack>

              <Button
                size="xs"
                variant="default"
                loading={updatingYtdlp}
                leftSection={<IconDownload size={14} />}
                onClick={handleYtdlp}
              >
                {engineStatus?.ytdlp_path ? "Atualizar yt-dlp" : "Baixar yt-dlp"}
              </Button>
            </Group>

            <Group justify="space-between" align="center" wrap="nowrap">
              <Stack gap={2} style={{ flex: 1, minWidth: 0 }}>
                <Group gap={8}>
                  <Text fw={600} fz={13.5}>
                    FFmpeg
                  </Text>
                  <Box component="span" className="velo-tag velo-tabular">
                    {engineStatus?.ffmpeg_version || "Não encontrado"}
                  </Box>
                </Group>
                <Text fz={11.5} c="var(--velo-muted)" className="velo-mono" truncate>
                  {engineStatus?.ffmpeg_path ||
                    "Necessário para combinar vídeo 1080p e converter áudio"}
                </Text>
              </Stack>

              <Button
                size="xs"
                variant="default"
                loading={updatingFfmpeg}
                leftSection={<IconDownload size={14} />}
                onClick={handleFfmpeg}
              >
                {engineStatus?.ffmpeg_path
                  ? "Reinstalar FFmpeg"
                  : "Baixar FFmpeg"}
              </Button>
            </Group>

            {engineProgress && engineProgress.progress < 100 && (
              <Stack gap={4}>
                <Text fz={12} c="var(--velo-muted)" className="velo-tabular">
                  {engineProgress.stage} ({engineProgress.progress.toFixed(0)}%)
                </Text>
                <Progress value={engineProgress.progress} color="cobalt" size="sm" />
              </Stack>
            )}

            <Group justify="flex-end">
              <Button
                size="compact-xs"
                variant="subtle"
                color="gray"
                leftSection={<IconRefresh size={13} />}
                onClick={onRefreshEngine}
              >
                Verificar ferramentas
              </Button>
            </Group>
          </Stack>
        </Box>

        <Group justify="flex-end" gap="xs">
          <Button variant="default" onClick={onClose}>
            Cancelar
          </Button>
          <Button
            loading={saving}
            onClick={handleSave}
            styles={{
              root: {
                backgroundColor: "var(--velo-accent)",
                color: "#FFFFFF",
              },
            }}
          >
            Salvar alterações
          </Button>
        </Group>
      </Stack>
    </Modal>
  );
}
