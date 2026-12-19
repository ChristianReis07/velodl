import { memo } from "react";
import { Box, Group, Image, Skeleton, Stack, Text } from "@mantine/core";
import { IconBrandYoutube } from "@tabler/icons-react";
import type { VideoInfo } from "../types";
import { formatDuration } from "../utils/format";

interface VideoPreviewCardProps {
  info: VideoInfo | null;
  loading: boolean;
}

export const VideoPreviewCard = memo(function VideoPreviewCard({
  info,
  loading,
}: VideoPreviewCardProps) {
  if (!loading && !info) {
    return null;
  }

  if (loading) {
    return (
      <Box className="velo-deck-preview">
        <Group gap={16} wrap="nowrap" align="center">
          <Skeleton height={54} width={96} radius={0} />
          <Stack gap={8} style={{ flex: 1 }}>
            <Skeleton height={16} width="60%" radius={0} />
            <Skeleton height={12} width="28%" radius={0} />
          </Stack>
        </Group>
      </Box>
    );
  }

  if (!info) return null;

  const durationText = formatDuration(info.duration);

  return (
    <Box className="velo-deck-preview">
      <Group gap={16} wrap="nowrap" align="center">
        <Box className="velo-thumb">
          {info.thumbnail ? (
            <Image
              src={info.thumbnail}
              alt={info.title}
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
          <Text
            fw={500}
            fz={14}
            lh={1.35}
            lineClamp={2}
            c="var(--velo-text-primary)"
          >
            {info.title}
          </Text>
          <Group gap={12} wrap="wrap">
            {info.uploader && (
              <Text fz={13} c="var(--velo-text-secondary)" truncate>
                {info.uploader}
              </Text>
            )}
            {info.max_height && (
              <Text
                fz={12}
                c="var(--velo-text-muted)"
                className="velo-mono velo-tabular"
              >
                Até {info.max_height}p
              </Text>
            )}
          </Group>
        </Stack>
      </Group>
    </Box>
  );
});
