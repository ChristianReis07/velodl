import type { DownloadFormat, DownloadStatus } from "../types";

export const VIDEO_FORMATS: { value: DownloadFormat; label: string }[] = [
  { value: "video_1080p", label: "1080p" },
  { value: "video_720p", label: "720p" },
  { value: "video_420p", label: "420p" },
];

export const AUDIO_FORMATS: { value: DownloadFormat; label: string }[] = [
  { value: "audio_mp3_320", label: "MP3 320k" },
  { value: "audio_mp3_192", label: "MP3 192k" },
  { value: "audio_m4a", label: "M4A (AAC)" },
  { value: "audio_opus", label: "OPUS" },
  { value: "audio_flac", label: "FLAC" },
  { value: "audio_wav", label: "WAV" },
];

export function formatBadgeLabel(format: DownloadFormat): string {
  switch (format) {
    case "video_1080p":
      return "1080p MP4";
    case "video_720p":
      return "720p MP4";
    case "video_420p":
      return "420p MP4";
    case "audio_mp3_320":
      return "MP3 320k";
    case "audio_mp3_192":
      return "MP3 192k";
    case "audio_m4a":
      return "M4A";
    case "audio_opus":
      return "OPUS";
    case "audio_flac":
      return "FLAC";
    case "audio_wav":
      return "WAV";
  }
}

export function formatDuration(seconds?: number | null): string | null {
  if (seconds == null || Number.isNaN(seconds) || seconds <= 0) return null;
  const total = Math.round(seconds);
  const hrs = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  }
  return `${mins}:${String(secs).padStart(2, "0")}`;
}

export function formatPercent(value: number): string {
  const clamped = Math.max(0, Math.min(100, value));
  return `${Math.round(clamped)}%`;
}

export function statusInfo(status: DownloadStatus): {
  label: string;
  colorVar: string;
} {
  switch (status) {
    case "queued":
      return { label: "Na fila", colorVar: "var(--velo-text-muted)" };
    case "preparing":
      return { label: "Preparando", colorVar: "var(--velo-accent)" };
    case "downloading":
      return { label: "Baixando", colorVar: "var(--velo-accent)" };
    case "processing":
      return { label: "Convertendo", colorVar: "var(--velo-warning)" };
    case "completed":
      return { label: "Concluído", colorVar: "var(--velo-positive)" };
    case "cancelled":
      return { label: "Cancelado", colorVar: "var(--velo-warning)" };
    case "error":
      return { label: "Falhou", colorVar: "var(--velo-negative)" };
  }
}

export function pathBasename(fullPath: string): string {
  const parts = fullPath.replace(/[\\/]+$/, "").split(/[\\/]/);
  return parts[parts.length - 1] || fullPath;
}

export function looksLikeUrl(input: string): boolean {
  const trimmed = input.trim();
  return /^https?:\/\/\S+$/i.test(trimmed);
}
