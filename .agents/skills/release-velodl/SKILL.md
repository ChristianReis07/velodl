---
name: release-velodl
description: >-
  Automatiza a criação e publicação de novas versões (releases) do VeloDL (Delo)
  com suporte ao auto-updater do Tauri v2 no Windows (NSIS + latest.json).
  Use esta skill sempre que o usuário pedir para publicar nova versão, lançar
  release, subir atualização, atualizar versão do VeloDL/Delo, fazer bump de
  versão ou gerar instalador assinado.
---

# Release do VeloDL (Auto-Updater Tauri v2)

Procedimento padrão para incrementar a versão, validar o build e publicar uma nova release assinada do VeloDL para o GitHub Releases (`ChristianReis07/velodl`), compatível com o auto-updater integrado (`tauri-plugin-updater` + `tauri-plugin-process`).

## Pré-checagem e escolha da versão

1. Leia a versão atual nos 3 arquivos que devem permanecer sempre sincronizados:
   - [package.json](../../../package.json) (`"version"`)
   - [tauri.conf.json](../../../src-tauri/tauri.conf.json) (`"version"`)
   - [Cargo.toml](../../../src-tauri/Cargo.toml) (`[package]` → `version`)
2. Inspecione o estado do repositório e as tags existentes:
   ```powershell
   git status --short
   git tag --sort=-v:refname
   ```
3. Defina a nova versão semver (`X.Y.Z`, sem prefixo `v`):
   - Se o usuário informou uma versão, use-a.
   - Caso contrário, aplique bump **patch** (`0.1.0` → `0.1.1`) para correções ou **minor** (`0.1.0` → `0.2.0`) para novos recursos/melhorias relevantes.
4. Confirme que a tag `v<X.Y.Z>` ainda **não** existe.

## Passo 1: Sincronizar a versão nos 3 arquivos

Atualize a versão para `<X.Y.Z>` (UTF-8 **sem BOM**):

- `package.json`: campo `"version"`
- `src-tauri/tauri.conf.json`: campo `"version"`
- `src-tauri/Cargo.toml`: **apenas** o `version = "..."` dentro da seção `[package]` (nunca altere versões de dependências)

## Passo 2: Validar o build antes do push

1. Valide o frontend (no Windows PowerShell use `npm.cmd`, pois a ExecutionPolicy pode bloquear `npm.ps1`):
   ```powershell
   npm.cmd run build
   ```
2. Valide o backend Rust (também atualiza `src-tauri/Cargo.lock` com a nova versão do pacote):
   ```powershell
   cargo check --manifest-path src-tauri/Cargo.toml
   ```
3. Confirme que [tauri.conf.json](../../../src-tauri/tauri.conf.json) mantém:
   - `bundle.createUpdaterArtifacts: true`
   - `plugins.updater.pubkey` preenchida (chave pública)
   - `plugins.updater.endpoints` apontando para `https://github.com/ChristianReis07/velodl/releases/latest/download/latest.json`
4. Verifique `git status --short` para garantir que nenhum arquivo `*.key` ou segredo será commitado.

## Passo 3: Publicar via GitHub Actions (padrão)

1. Adicione apenas os arquivos desejados ao stage, faça commit e envie para `main`:
   ```powershell
   git add <arquivos>
   git commit -m "Release v<X.Y.Z>"
   git push origin main
   ```
2. Crie e envie a tag correspondente:
   ```powershell
   git tag v<X.Y.Z>
   git push origin v<X.Y.Z>
   ```
3. O workflow [release.yml](../../../.github/workflows/release.yml) executará automaticamente em `windows-latest`:
   - `npm ci` + `scripts/fetch-binaries.ps1` (`yt-dlp.exe` e `ffmpeg.exe`)
   - Build NSIS assinado com o secret `TAURI_SIGNING_PRIVATE_KEY`
   - Geração e upload de `VeloDL_<X.Y.Z>_x64-setup.exe`, `.exe.sig` e `latest.json`
4. Informe ao usuário os links para acompanhar a publicação:
   - Actions: https://github.com/ChristianReis07/velodl/actions
   - Releases: https://github.com/ChristianReis07/velodl/releases

## Alternativa: Build assinado local

Quando o usuário pedir para gerar os artefatos localmente (sem depender do GitHub Actions), use [build-release.ps1](../../../scripts/build-release.ps1):

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\build-release.ps1 -Version <X.Y.Z> -Notes "<resumo das mudanças>"
```

O script sincroniza a versão, garante os binários em `src-tauri/resources/bin/`, assina com `%USERPROFILE%\.tauri\velodl.key` (ou `$env:TAURI_SIGNING_PRIVATE_KEY`) e gera os 3 arquivos prontos para upload em `src-tauri/target/release/bundle/nsis/`:

- `VeloDL_<X.Y.Z>_x64-setup.exe`
- `VeloDL_<X.Y.Z>_x64-setup.exe.sig`
- `latest.json` (UTF-8 sem BOM)

Valide `latest.json` após o build (JSON válido, sem BOM, `version` correta, `signature` não vazia e URL do GitHub Releases correta).

## Regras de segurança e armadilhas

- **Nunca leia, imprima ou faça commit** de `%USERPROFILE%\.tauri\velodl.key` ou qualquer arquivo `*.key`.
- **Nunca reutilize ou sobrescreva** uma tag de release existente sem confirmação explícita do usuário — o updater do Tauri só dispara atualização quando a versão remota (semver) é **estritamente maior** que a instalada.
- No Windows PowerShell 5.1, use sempre `npm.cmd` / `npx.cmd` e grave JSON/TOML em UTF-8 **sem BOM** (`[System.Text.UTF8Encoding]::new($false)`).
- Antes de commitar, verifique se existem alterações não relacionadas no `git status` e preserve ou confirme com o usuário se devem entrar na release.
