import { Box, Group, Image, Skeleton, Stack, Text } from "@mantine/core";
import { IconBrandYoutube } from "@tabler/icons-react";
import type { VideoInfo } from "../types";
import { formatDuration } from "../utils/format";

interface VideoPreviewCardProps {
  info: VideoInfo | null;
  loading: boolean;
}

export function VideoPreviewCard({ info, loading }: VideoPreviewCardProps) {
  if (!loading && !info) {
    return null;
  }

  if (loading) {
    return (
      <Box className="velo-deck-preview">
        <Group gap="md" wrap="nowrap" align="center">
          <Skeleton height={54} width={96} radius={6} />
          <Stack gap={6} style={{ flex: 1 }}>
            <Skeleton height={14} width="64%" />
            <Skeleton height={11} width="32%" />
          </Stack>
        </Group>
      </Box>
    );
  }

  if (!info) return null;

  const durationText = formatDuration(info.duration);

  return (
    <Box className="velo-deck-preview">
      <Group gap="md" wrap="nowrap" align="center">
        <Box
          pos="relative"
          w={96}
          h={54}
          style={{
            flexShrink: 0,
            borderRadius: "6px",
            overflow: "hidden",
            backgroundColor: "var(--velo-thumb-bg)",
          }}
        >
          {info.thumbnail ? (
            <Image
              src={info.thumbnail}
              alt={info.title}
              w={96}
              h={54}
              fit="cover"
            />
          ) : (
            <Box
              w={96}
              h={54}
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
                fontSize: 11,
                fontWeight: 500,
                lineHeight: 1.3,
              }}
            >
              {durationText}
            </Box>
          )}
        </Box>

        <Stack gap={3} style={{ flex: 1, minWidth: 0 }}>
          <Text fw={600} fz={14} lh={1.3} lineClamp={2} c="var(--velo-ink)">
            {info.title}
          </Text>
          <Group gap="md" wrap="wrap" className="velo-tabular">
            {info.uploader && (
              <Text fz={12.5} c="var(--velo-muted)" truncate>
                {info.uploader}
              </Text>
            )}
            {durationText && (
              <Text fz={12.5} c="var(--velo-muted)">
                Duração {durationText}
              </Text>
            )}
            {info.max_height && (
              <Box component="span" className="velo-tag">
                Até {info.max_height}p
              </Box>
            )}
          </Group>
        </Stack>
      </Group>
    </Box>
  );
}
