import {
  ActionIcon,
  Box,
  Button,
  Group,
  Loader,
  SegmentedControl,
  Select,
  Stack,
  TextInput,
  Tooltip,
} from "@mantine/core";
import {
  IconClipboard,
  IconDownload,
  IconHeadphones,
  IconLink,
  IconMovie,
  IconX,
} from "@tabler/icons-react";
import type { DownloadFormat, VideoInfo } from "../types";
import { AUDIO_FORMATS, VIDEO_FORMATS } from "../utils/format";
import { VideoPreviewCard } from "./VideoPreviewCard";

export type DownloadMode = "video" | "audio";

interface DownloadPromptProps {
  url: string;
  onUrlChange: (value: string) => void;
  mode: DownloadMode;
  onModeChange: (mode: DownloadMode) => void;
  videoFormat: DownloadFormat;
  onVideoFormatChange: (fmt: DownloadFormat) => void;
  audioFormat: DownloadFormat;
  onAudioFormatChange: (fmt: DownloadFormat) => void;
  videoInfo: VideoInfo | null;
  inspecting: boolean;
  submitting: boolean;
  onSubmit: () => void;
  onPaste: () => void;
  onClear: () => void;
}

export function DownloadPrompt({
  url,
  onUrlChange,
  mode,
  onModeChange,
  videoFormat,
  onVideoFormatChange,
  audioFormat,
  onAudioFormatChange,
  videoInfo,
  inspecting,
  submitting,
  onSubmit,
  onPaste,
  onClear,
}: DownloadPromptProps) {
  return (
    <Box className="velo-deck">
      <Box className="velo-deck-body">
        <Stack gap="sm">
          <TextInput
            className="velo-deck-input"
            value={url}
            onChange={(e) => onUrlChange(e.currentTarget.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                onSubmit();
              }
            }}
            placeholder="Cole um link do YouTube para baixar"
            aria-label="Link do vídeo do YouTube"
            leftSection={
              inspecting ? (
                <Loader size={16} color="cobalt" />
              ) : (
                <IconLink size={17} color="var(--velo-muted)" />
              )
            }
            rightSectionWidth={url ? 116 : 82}
            rightSection={
              <Group gap={4} wrap="nowrap" pr={6}>
                {url && (
                  <Tooltip label="Limpar campo" withArrow>
                    <ActionIcon
                      variant="subtle"
                      color="gray"
                      size="sm"
                      onClick={onClear}
                      aria-label="Limpar link"
                    >
                      <IconX size={15} />
                    </ActionIcon>
                  </Tooltip>
                )}
                <Button
                  variant="default"
                  size="xs"
                  h={30}
                  px={10}
                  leftSection={<IconClipboard size={13} />}
                  onClick={onPaste}
                  styles={{
                    root: {
                      backgroundColor: "var(--velo-surface)",
                      borderColor: "var(--velo-border)",
                      color: "var(--velo-ink)",
                      fontWeight: 500,
                    },
                  }}
                >
                  Colar
                </Button>
              </Group>
            }
          />

          <Group justify="space-between" align="center" gap="sm" wrap="wrap">
            <Group gap="sm" wrap="wrap" style={{ flex: 1 }}>
              <SegmentedControl
                size="sm"
                value={mode}
                onChange={(val) => onModeChange(val as DownloadMode)}
                data={[
                  {
                    value: "video",
                    label: (
                      <Group gap={6} wrap="nowrap" justify="center">
                        <IconMovie size={15} />
                        <span>Vídeo</span>
                      </Group>
                    ),
                  },
                  {
                    value: "audio",
                    label: (
                      <Group gap={6} wrap="nowrap" justify="center">
                        <IconHeadphones size={15} />
                        <span>Áudio</span>
                      </Group>
                    ),
                  },
                ]}
              />

              {mode === "video" ? (
                <SegmentedControl
                  size="sm"
                  color="cobalt"
                  value={videoFormat}
                  onChange={(val) => onVideoFormatChange(val as DownloadFormat)}
                  data={VIDEO_FORMATS}
                />
              ) : (
                <Select
                  size="sm"
                  w={188}
                  allowDeselect={false}
                  value={audioFormat}
                  onChange={(val) => {
                    if (val) onAudioFormatChange(val as DownloadFormat);
                  }}
                  data={AUDIO_FORMATS}
                  aria-label="Formato de áudio"
                />
              )}
            </Group>

            <Button
              size="sm"
              h={36}
              px={18}
              fw={600}
              loading={submitting}
              leftSection={<IconDownload size={16} />}
              onClick={onSubmit}
              styles={{
                root: {
                  backgroundColor: "var(--velo-accent)",
                  color: "#FFFFFF",
                },
              }}
            >
              {mode === "video" ? "Baixar vídeo" : "Baixar áudio"}
            </Button>
          </Group>
        </Stack>
      </Box>

      <VideoPreviewCard info={videoInfo} loading={inspecting} />
    </Box>
  );
}
