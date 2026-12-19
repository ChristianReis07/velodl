import { memo, useEffect, useState } from "react";
import {
  Box,
  Button,
  Divider,
  Group,
  Modal,
  NumberInput,
  Progress,
  Select,
  Stack,
  Switch,
  Text,
  TextInput,
} from "@mantine/core";
import {
  IconArrowUpCircle,
  IconDownload,
  IconExternalLink,
  IconFileText,
  IconFolder,
  IconRefresh,
  IconX,
} from "@tabler/icons-react";
import type { AppUpdaterState } from "../hooks/useAppUpdater";
import type {
  AppSettings,
  CookieBrowser,
  CookieMode,
  EngineDownloadProgress,
  EngineStatus,
} from "../types";
import { formatPercent } from "../utils/format";

interface SettingsModalProps {
  opened: boolean;
  onClose: () => void;
  settings: AppSettings;
  engineStatus: EngineStatus | null;
  engineProgress: EngineDownloadProgress | null;
  onSaveSettings: (next: AppSettings) => Promise<void>;
  onBrowseOutputDir: () => Promise<string | null>;
  onBrowseCookieFile: () => Promise<string | null>;
  onDownloadYtdlp: () => Promise<void>;
  onDownloadFfmpeg: () => Promise<void>;
  onRefreshEngine: () => Promise<void>;
  updater: AppUpdaterState;
  hasActiveDownloads: boolean;
}

const TEMPLATE_PRESETS = [
  { label: "Título padrão", value: "%(title)s.%(ext)s" },
  { label: "Canal e título", value: "%(uploader)s - %(title)s.%(ext)s" },
  { label: "Com resolução", value: "%(title)s [%(height)sp].%(ext)s" },
];

const COOKIE_MODES: { value: CookieMode; label: string }[] = [
  { value: "none", label: "Nenhum" },
  { value: "file", label: "Arquivo cookies.txt" },
  { value: "browser", label: "Navegador local" },
];

const COOKIE_BROWSERS: { value: CookieBrowser; label: string }[] = [
  { value: "firefox", label: "Firefox (Recomendado no Windows)" },
  { value: "chrome", label: "Google Chrome" },
  { value: "edge", label: "Microsoft Edge" },
  { value: "brave", label: "Brave" },
  { value: "safari", label: "Safari" },
];

export const SettingsModal = memo(function SettingsModal({
  opened,
  onClose,
  settings,
  engineStatus,
  engineProgress,
  onSaveSettings,
  onBrowseOutputDir,
  onBrowseCookieFile,
  onDownloadYtdlp,
  onDownloadFfmpeg,
  onRefreshEngine,
  updater,
  hasActiveDownloads,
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
    } catch {
      // Erro já exibido via notificação; mantém o modal aberto para correção.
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

  const handleBrowseCookies = async () => {
    const picked = await onBrowseCookieFile();
    if (picked) {
      setDraft((prev) => ({ ...prev, cookie_file_path: picked }));
    }
  };

  const isChromiumBrowser =
    draft.cookie_browser === "chrome" ||
    draft.cookie_browser === "edge" ||
    draft.cookie_browser === "brave";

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

  const updateBusy =
    updater.status === "downloading" || updater.status === "installing";
  const updateLedColor = updater.availableUpdate
    ? "var(--velo-accent)"
    : updater.status === "error"
      ? "var(--velo-negative)"
      : updater.status === "up-to-date"
        ? "var(--velo-positive)"
        : "var(--velo-text-muted)";
  const updateSubtitle =
    updater.status === "checking"
      ? "Verificando atualizações no GitHub Releases..."
      : updater.status === "installing"
        ? "Instalando atualização e reiniciando..."
        : updater.status === "downloading"
          ? updater.progress?.total
            ? `Baixando atualização (${(updater.progress.downloaded / (1024 * 1024)).toFixed(1)} / ${(updater.progress.total / (1024 * 1024)).toFixed(1)} MB)`
            : `Baixando atualização (${((updater.progress?.downloaded ?? 0) / (1024 * 1024)).toFixed(1)} MB)`
          : updater.availableUpdate
            ? updater.availableUpdate.canAutoInstall
              ? `Versão v${updater.availableUpdate.version} disponível para instalação`
              : `Versão v${updater.availableUpdate.version} disponível no GitHub Releases (download manual).`
            : updater.status === "error"
              ? updater.error || "Não foi possível verificar atualizações"
              : updater.status === "up-to-date"
                ? "Você está usando a versão mais recente"
                : "Atualização automática via GitHub Releases";

  return (
    <Modal
      opened={opened}
      onClose={onClose}
      title={
        <Text fw={500} fz={16} c="var(--velo-text-primary)">
          Configurações
        </Text>
      }
      size="lg"
      centered
      closeButtonProps={{ "aria-label": "Fechar configurações" }}
      classNames={{
        content: "velo-modal-content",
        header: "velo-modal-header",
        body: "velo-modal-body",
      }}
    >
      <Stack gap={12}>
        <Stack gap={8}>
          <Group gap={12} align="flex-end" wrap="nowrap">
            <TextInput
              style={{ flex: 1 }}
              label="Pasta de destino"
              value={draft.output_dir}
              onChange={(e) => {
                const value = e.currentTarget.value;
                setDraft((prev) => ({ ...prev, output_dir: value }));
              }}
              rightSection={
                <button
                  type="button"
                  className="velo-icon-btn"
                  onClick={handleBrowse}
                  aria-label="Escolher pasta"
                >
                  <IconFolder size={16} stroke={1.5} />
                </button>
              }
            />

            <NumberInput
              w={164}
              label="Simultâneos"
              min={1}
              max={4}
              value={draft.max_concurrent}
              classNames={{ input: "velo-mono velo-tabular" }}
              onChange={(val) =>
                setDraft((prev) => ({
                  ...prev,
                  max_concurrent: Number(val) || 2,
                }))
              }
            />
          </Group>

          <TextInput
            label="Nome dos arquivos salvos"
            description="Variáveis: %(title)s, %(uploader)s, %(height)s, %(ext)s"
            classNames={{ input: "velo-mono" }}
            value={draft.filename_template}
            onChange={(e) => {
              const value = e.currentTarget.value;
              setDraft((prev) => ({ ...prev, filename_template: value }));
            }}
          />

          <Group gap={0}>
            <div className="velo-filter-tabs" role="radiogroup" aria-label="Modelos de nome">
              {TEMPLATE_PRESETS.map((preset) => {
                const active = draft.filename_template === preset.value;
                return (
                  <button
                    key={preset.value}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    className={
                      active
                        ? "velo-filter-tab velo-filter-tab--active"
                        : "velo-filter-tab"
                    }
                    onClick={() =>
                      setDraft((prev) => ({
                        ...prev,
                        filename_template: preset.value,
                      }))
                    }
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>
          </Group>
        </Stack>

        <Stack gap={8}>
          <Switch
            size="sm"
            color="signal"
            label="Incluir título e artista nos arquivos de áudio"
            checked={draft.embed_metadata}
            onChange={(e) => {
              const checked = e.currentTarget.checked;
              setDraft((prev) => ({ ...prev, embed_metadata: checked }));
            }}
          />
          <Switch
            size="sm"
            color="signal"
            label="Incluir capa do vídeo nos arquivos de áudio compatíveis"
            checked={draft.embed_thumbnail}
            onChange={(e) => {
              const checked = e.currentTarget.checked;
              setDraft((prev) => ({ ...prev, embed_thumbnail: checked }));
            }}
          />
          <Switch
            size="sm"
            color="signal"
            label="Baixar apenas o vídeo do link quando for uma playlist"
            checked={draft.no_playlist}
            onChange={(e) => {
              const checked = e.currentTarget.checked;
              setDraft((prev) => ({ ...prev, no_playlist: checked }));
            }}
          />
        </Stack>

        <Divider
          label="Autenticação e Cookies"
          labelPosition="left"
          color="var(--velo-border)"
        />

        <Box className="velo-engine-panel">
          <Stack gap={10}>
            <Group gap={0}>
              <div
                className="velo-filter-tabs"
                role="radiogroup"
                aria-label="Modo de autenticação por cookies"
              >
                {COOKIE_MODES.map((modeOption) => {
                  const active = draft.cookie_mode === modeOption.value;
                  return (
                    <button
                      key={modeOption.value}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      className={
                        active
                          ? "velo-filter-tab velo-filter-tab--active"
                          : "velo-filter-tab"
                      }
                      onClick={() =>
                        setDraft((prev) => ({
                          ...prev,
                          cookie_mode: modeOption.value,
                        }))
                      }
                    >
                      {modeOption.label}
                    </button>
                  );
                })}
              </div>
            </Group>

            {draft.cookie_mode === "none" && (
              <Text fz={12} c="var(--velo-text-muted)" lh={1.45}>
                Downloads executados sem cookies (anônimo). Para Instagram ou
                conteúdos que exigem login, selecione um arquivo cookies.txt ou
                um navegador local.
              </Text>
            )}

            {draft.cookie_mode === "file" && (
              <Stack gap={6}>
                <TextInput
                  label="Arquivo cookies.txt (Recomendado — formato Netscape)"
                  placeholder="C:\caminho\para\cookies.txt"
                  classNames={{ input: "velo-mono" }}
                  value={draft.cookie_file_path}
                  onChange={(e) => {
                    const value = e.currentTarget.value;
                    setDraft((prev) => ({ ...prev, cookie_file_path: value }));
                  }}
                  rightSectionWidth={draft.cookie_file_path ? 64 : 36}
                  rightSection={
                    <Group gap={2} wrap="nowrap" pr={4}>
                      {draft.cookie_file_path && (
                        <button
                          type="button"
                          className="velo-icon-btn"
                          onClick={() =>
                            setDraft((prev) => ({
                              ...prev,
                              cookie_file_path: "",
                            }))
                          }
                          aria-label="Limpar caminho do arquivo cookies.txt"
                        >
                          <IconX size={14} stroke={1.5} />
                        </button>
                      )}
                      <button
                        type="button"
                        className="velo-icon-btn"
                        onClick={handleBrowseCookies}
                        aria-label="Selecionar arquivo cookies.txt"
                      >
                        <IconFileText size={16} stroke={1.5} />
                      </button>
                    </Group>
                  }
                />
                <Text fz={12} c="var(--velo-text-muted)" lh={1.45}>
                  O VeloDL nunca registra o conteúdo do arquivo nos logs. O
                  próprio yt-dlp atualiza o arquivo automaticamente quando o
                  servidor renova os cookies.
                </Text>
              </Stack>
            )}

            {draft.cookie_mode === "browser" && (
              <Stack gap={6}>
                <Select
                  className="velo-select"
                  label="Navegador instalado"
                  allowDeselect={false}
                  value={draft.cookie_browser}
                  onChange={(val) => {
                    if (val) {
                      setDraft((prev) => ({
                        ...prev,
                        cookie_browser: val as CookieBrowser,
                      }));
                    }
                  }}
                  data={COOKIE_BROWSERS}
                  aria-label="Selecionar navegador para cookies"
                />
                {isChromiumBrowser && (
                  <Text fz={12} c="var(--velo-warning)" lh={1.45}>
                    Aviso (Windows): navegadores Chromium podem bloquear o banco
                    de cookies enquanto estiverem abertos ou usar criptografia
                    v20. Se ocorrer erro, feche o navegador, use o Firefox ou
                    exporte um arquivo cookies.txt.
                  </Text>
                )}
              </Stack>
            )}

            {draft.cookie_mode !== "none" && (
              <Switch
                size="sm"
                color="signal"
                label="Usar cookies apenas como fallback quando o download anônimo falhar"
                checked={draft.cookies_fallback_only}
                onChange={(e) => {
                  const checked = e.currentTarget.checked;
                  setDraft((prev) => ({
                    ...prev,
                    cookies_fallback_only: checked,
                  }));
                }}
              />
            )}
          </Stack>
        </Box>

        <Divider
          label="Ferramentas de download"
          labelPosition="left"
          color="var(--velo-border)"
        />

        <Box className="velo-engine-panel">
          <Stack gap={8}>
            <Group justify="space-between" align="center" wrap="nowrap" gap={12}>
              <Stack gap={4} style={{ flex: 1, minWidth: 0 }}>
                <Group gap={8} wrap="nowrap">
                  <span
                    className="velo-led"
                    style={{
                      backgroundColor: engineStatus?.ytdlp_path
                        ? "var(--velo-positive)"
                        : "var(--velo-warning)",
                    }}
                    aria-hidden="true"
                  />
                  <Text fw={500} fz={14} c="var(--velo-text-primary)">
                    yt-dlp
                  </Text>
                  <Text
                    fz={12}
                    c="var(--velo-text-muted)"
                    className="velo-mono velo-tabular"
                  >
                    {engineStatus?.ytdlp_version || "Não encontrado"}
                  </Text>
                </Group>
                <Text
                  fz={12}
                  c="var(--velo-text-muted)"
                  className="velo-mono"
                  truncate
                >
                  {engineStatus?.ytdlp_path ||
                    "Baixe o yt-dlp para iniciar transferências"}
                </Text>
              </Stack>

              <Button
                className="velo-btn-secondary"
                size="xs"
                h={32}
                loading={updatingYtdlp}
                leftSection={<IconDownload size={16} stroke={1.5} />}
                onClick={handleYtdlp}
              >
                {engineStatus?.ytdlp_path ? "Atualizar" : "Baixar"}
              </Button>
            </Group>

            <Divider color="var(--velo-border)" />

            <Group justify="space-between" align="center" wrap="nowrap" gap={12}>
              <Stack gap={4} style={{ flex: 1, minWidth: 0 }}>
                <Group gap={8} wrap="nowrap">
                  <span
                    className="velo-led"
                    style={{
                      backgroundColor: engineStatus?.ffmpeg_path
                        ? "var(--velo-positive)"
                        : "var(--velo-warning)",
                    }}
                    aria-hidden="true"
                  />
                  <Text fw={500} fz={14} c="var(--velo-text-primary)">
                    FFmpeg
                  </Text>
                  <Text
                    fz={12}
                    c="var(--velo-text-muted)"
                    className="velo-mono velo-tabular"
                  >
                    {engineStatus?.ffmpeg_version || "Não encontrado"}
                  </Text>
                </Group>
                <Text
                  fz={12}
                  c="var(--velo-text-muted)"
                  className="velo-mono"
                  truncate
                >
                  {engineStatus?.ffmpeg_path ||
                    "Necessário para combinar vídeo 1080p e converter áudio"}
                </Text>
              </Stack>

              <Button
                className="velo-btn-secondary"
                size="xs"
                h={32}
                loading={updatingFfmpeg}
                leftSection={<IconDownload size={16} stroke={1.5} />}
                onClick={handleFfmpeg}
              >
                {engineStatus?.ffmpeg_path ? "Reinstalar" : "Baixar"}
              </Button>
            </Group>

            {engineProgress && engineProgress.progress < 100 && (
              <Stack gap={4}>
                <Text
                  fz={12}
                  c="var(--velo-text-secondary)"
                  className="velo-mono velo-tabular"
                >
                  {engineProgress.stage} {formatPercent(engineProgress.progress)}
                </Text>
                <Progress
                  value={engineProgress.progress}
                  color="signal"
                  size="xs"
                />
              </Stack>
            )}

            <Group justify="flex-end">
              <button
                type="button"
                className="velo-btn-ghost"
                onClick={onRefreshEngine}
              >
                <IconRefresh size={16} stroke={1.5} />
                <span>Verificar ferramentas</span>
              </button>
            </Group>
          </Stack>
        </Box>

        <Divider
          label="Atualizações do VeloDL"
          labelPosition="left"
          color="var(--velo-border)"
        />

        <Box className="velo-engine-panel">
          <Stack gap={10}>
            <Group justify="space-between" align="center" wrap="nowrap" gap={12}>
              <Stack gap={4} style={{ flex: 1, minWidth: 0 }}>
                <Group gap={8} wrap="nowrap">
                  <span
                    className="velo-led"
                    style={{ backgroundColor: updateLedColor }}
                    aria-hidden="true"
                  />
                  <Text fw={500} fz={14} c="var(--velo-text-primary)">
                    VeloDL
                  </Text>
                  <Text
                    fz={12}
                    c="var(--velo-text-muted)"
                    className="velo-mono velo-tabular"
                  >
                    v{updater.appVersion}
                  </Text>
                </Group>
                <Text
                  fz={12}
                  c={
                    updater.status === "error"
                      ? "var(--velo-negative)"
                      : "var(--velo-text-muted)"
                  }
                  lh={1.4}
                >
                  {updateSubtitle}
                </Text>
              </Stack>

              <Group gap={8} wrap="nowrap">
                <Button
                  className="velo-btn-secondary"
                  size="xs"
                  h={32}
                  loading={updater.status === "checking"}
                  disabled={updateBusy}
                  leftSection={<IconRefresh size={15} stroke={1.5} />}
                  onClick={() => updater.checkForUpdates()}
                >
                  Verificar
                </Button>
                {updater.availableUpdate &&
                  (updater.availableUpdate.canAutoInstall ? (
                    <Button
                      className="velo-btn-primary"
                      size="xs"
                      h={32}
                      loading={updateBusy}
                      leftSection={<IconArrowUpCircle size={15} stroke={1.6} />}
                      onClick={updater.installUpdate}
                    >
                      {updateBusy
                        ? updater.status === "installing"
                          ? "Instalando..."
                          : "Baixando..."
                        : `Atualizar para v${updater.availableUpdate.version}`}
                    </Button>
                  ) : (
                    <Button
                      className="velo-btn-primary"
                      size="xs"
                      h={32}
                      leftSection={<IconExternalLink size={15} stroke={1.6} />}
                      onClick={updater.openReleasePage}
                    >
                      Baixar v{updater.availableUpdate.version} no GitHub
                    </Button>
                  ))}
              </Group>
            </Group>

            {updater.availableUpdate?.body?.trim() && (
              <div className="velo-update-notes">
                {updater.availableUpdate.body.trim()}
              </div>
            )}

            {hasActiveDownloads && updater.availableUpdate && !updateBusy && (
              <Text fz={12} c="var(--velo-warning)" lh={1.4}>
                Há downloads em andamento — eles serão interrompidos ao reiniciar.
              </Text>
            )}

            {updateBusy && (
              <Stack gap={4}>
                <Text
                  fz={12}
                  c="var(--velo-text-secondary)"
                  className="velo-mono velo-tabular"
                >
                  {updater.status === "installing"
                    ? "Instalando atualização... 100%"
                    : updater.progress?.percent !== null &&
                        updater.progress?.percent !== undefined
                      ? `Baixando... ${formatPercent(updater.progress.percent)}`
                      : "Baixando atualização..."}
                </Text>
                <Progress
                  value={
                    updater.status === "installing"
                      ? 100
                      : (updater.progress?.percent ?? 100)
                  }
                  animated={
                    updater.progress?.percent === null &&
                    updater.status === "downloading"
                  }
                  color="signal"
                  size="xs"
                />
              </Stack>
            )}
          </Stack>
        </Box>

        <Group justify="flex-end" gap={8}>
          <Button
            className="velo-btn-secondary"
            h={36}
            px={16}
            onClick={onClose}
          >
            Cancelar
          </Button>
          <Button
            className="velo-btn-primary"
            h={36}
            px={16}
            loading={saving}
            onClick={handleSave}
          >
            Salvar alterações
          </Button>
        </Group>
      </Stack>
    </Modal>
  );
});
