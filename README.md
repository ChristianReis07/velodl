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
