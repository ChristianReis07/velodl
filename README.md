# VeloDL

Downloader desktop para vídeos e áudios do YouTube, construído em **Rust + Tauri v2** com interface em **React + TypeScript + Mantine v7**, utilizando **yt-dlp** e **FFmpeg**.

## Recursos

- **Vídeo (MP4):** download rápido em **1080p Full HD**, **720p HD** e **420p SD**.
- **Áudio:** extração e conversão para **MP3 320k**, **MP3 192k**, **M4A (AAC)**, **OPUS**, **FLAC** e **WAV**, com incorporação opcional de metadados e capa.
- **Fila assíncrona:** downloads simultâneos configuráveis, barra de progresso, velocidade, ETA, cancelamento, logs do `yt-dlp` e abertura direta do arquivo/pasta.
- **Temas:** modo escuro e modo claro.
- **Instalador Windows:** pacote NSIS para usuário final (`VeloDL_0.1.0_x64-setup.exe`) disponível na aba **Releases**.

## Desenvolvimento local

### Pré-requisitos

- [Rust](https://rustup.rs/) (`stable`)
- [Node.js](https://nodejs.org/) (v20+)

### Passos

```powershell
# 1. Instalar dependências do frontend
npm install

# 2. Baixar yt-dlp.exe e ffmpeg.exe para src-tauri/resources/bin/
powershell -ExecutionPolicy Bypass -File .\scripts\fetch-binaries.ps1

# 3. Rodar em modo desenvolvimento
npm run tauri dev

# 4. Gerar build de produção e instalador NSIS
npm run tauri build -- --bundles nsis
```

## Atualizações automáticas e Releases

O VeloDL inclui atualizador integrado via `tauri-plugin-updater` + `tauri-plugin-process`, atualizando o aplicativo no Windows diretamente sobre a instalação NSIS existente sem precisar desinstalar e reinstalar manualmente.

- **Verificação automática:** o app consulta `https://github.com/ChristianReis07/velodl/releases/latest/download/latest.json` de forma silenciosa após abrir.
- **Verificação manual:** também disponível em **Configurações → Atualizações do VeloDL**.
- **Assinatura:** todas as atualizações são validadas pela chave pública configurada em `src-tauri/tauri.conf.json`.

### Configurar assinatura no GitHub Actions

1. Adicione o conteúdo da sua chave privada local (`%USERPROFILE%\.tauri\velodl.key`) como secret do repositório no GitHub com o nome `TAURI_SIGNING_PRIVATE_KEY` (nunca commite arquivos `*.key`).
2. Se a chave tiver senha, adicione também o secret `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`.

### Publicar nova versão

**Via GitHub Actions (recomendado):**

1. Atualize a versão em `package.json`, `src-tauri/tauri.conf.json` e `src-tauri/Cargo.toml` (ex: `0.2.0`).
2. Faça commit e envie a tag correspondente:

```powershell
git tag v0.2.0
git push origin main --tags
```

O workflow `.github/workflows/release.yml` gera o instalador NSIS assinado e publica o release com `latest.json`.

**Build assinado local:**

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\build-release.ps1 -Version 0.2.0 -Notes "Melhorias e correções"
```

Os arquivos `VeloDL_<versão>_x64-setup.exe`, `.sig` e `latest.json` serão gerados em `src-tauri/target/release/bundle/nsis/` prontos para upload na aba **Releases**.
