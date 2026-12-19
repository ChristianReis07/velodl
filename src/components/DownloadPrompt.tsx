import { memo } from "react";
import {
  Box,
  Button,
  Group,
  Loader,
  Select,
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

export const DownloadPrompt = memo(function DownloadPrompt({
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
      <Box className="velo-deck-url-row">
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
          placeholder="Cole o link do vídeo (YouTube, Instagram...)"
          aria-label="Link do vídeo"
          leftSection={
            inspecting ? (
              <Loader size={16} color="signal" />
            ) : (
              <IconLink size={16} stroke={1.5} color="var(--velo-text-muted)" />
            )
          }
          rightSectionWidth={url ? 156 : 124}
          rightSection={
            <Group gap={4} wrap="nowrap" pr={8}>
              {url && (
                <Tooltip label="Limpar link" withArrow>
                  <button
                    type="button"
                    className="velo-icon-btn"
                    onClick={onClear}
                    aria-label="Limpar link"
                  >
                    <IconX size={16} stroke={1.5} />
                  </button>
                </Tooltip>
              )}
              <button
                type="button"
                className="velo-paste-btn"
                onClick={onPaste}
              >
                <IconClipboard size={16} stroke={1.5} />
                <span>Colar</span>
                <kbd className="velo-keycap">Ctrl V</kbd>
              </button>
            </Group>
          }
        />
      </Box>

      <Box className="velo-deck-controls">
        <Group justify="space-between" align="center" gap={12} wrap="wrap">
          <Group gap={12} wrap="wrap" style={{ flex: 1 }}>
            <div
              className="velo-mode-rail"
              role="radiogroup"
              aria-label="Modo de download"
            >
              <button
                type="button"
                role="radio"
                aria-checked={mode === "video"}
                className={
                  mode === "video"
                    ? "velo-mode-btn velo-mode-btn--active"
                    : "velo-mode-btn"
                }
                onClick={() => onModeChange("video")}
              >
                <IconMovie size={16} stroke={1.5} />
                <span>Vídeo</span>
              </button>
              <button
                type="button"
                role="radio"
                aria-checked={mode === "audio"}
                className={
                  mode === "audio"
                    ? "velo-mode-btn velo-mode-btn--active"
                    : "velo-mode-btn"
                }
                onClick={() => onModeChange("audio")}
              >
                <IconHeadphones size={16} stroke={1.5} />
                <span>Áudio</span>
              </button>
            </div>

            {mode === "video" ? (
              <div
                className="velo-preset-group"
                role="radiogroup"
                aria-label="Resolução de vídeo"
              >
                {VIDEO_FORMATS.map((fmt) => {
                  const active = videoFormat === fmt.value;
                  return (
                    <button
                      key={fmt.value}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      className={
                        active
                          ? "velo-preset-btn velo-preset-btn--active"
                          : "velo-preset-btn"
                      }
                      onClick={() => onVideoFormatChange(fmt.value)}
                    >
                      {active && (
                        <span
                          className="velo-led"
                          style={{ backgroundColor: "var(--velo-accent)" }}
                          aria-hidden="true"
                        />
                      )}
                      <span>{fmt.label}</span>
                    </button>
                  );
                })}
              </div>
            ) : (
              <Select
                className="velo-select"
                size="sm"
                w={176}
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
            className="velo-btn-primary"
            size="sm"
            h={36}
            px={16}
            fw={500}
            loading={submitting}
            leftSection={<IconDownload size={16} stroke={1.5} />}
            onClick={onSubmit}
          >
            {mode === "video" ? "Baixar vídeo" : "Baixar áudio"}
          </Button>
        </Group>
      </Box>

      <VideoPreviewCard info={videoInfo} loading={inspecting} />
    </Box>
  );
});
