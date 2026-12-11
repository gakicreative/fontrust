# FontRust

Gerenciador de fontes desktop inspirado no **FontBase**, construído em **Rust + Tauri v2** com interface em **React + TypeScript + Tailwind CSS**.

## Recursos

- **Pastas vigiadas em tempo real (`notify-debouncer-mini`)**: adicione diretórios locais sem copiar arquivos; criações, edições, renomeações e remoções sincronizam instantaneamente via evento `library:delta`.
- **Google Fonts com ativação 1-clique (Fase 1)**: catálogo completo via Fontsource API (sem API key), preview `.woff2` sob demanda em cache via protocolo `fontrust://`, download concorrente de `.ttf` e ativação temporária no Windows (`AddFontResourceW`).
- **System & Adobe Creative Cloud em tempo real (Fase 2)**: enumeração via Windows GDI (`EnumFontFamiliesExW`) com classificação de origem (`Windows`, `User`, `Creative Cloud / Session`) e listener nativo `WM_FONTCHANGE` para refletir fontes ativadas no Creative Cloud Desktop.
- **Adobe Fonts Web Projects / Kits (Fase 3)**: conexão segura com sua conta Adobe via API Token pessoal armazenado no **Windows Credential Manager** (`keyring`), listagem, preview ao vivo, adição/remoção de famílias e publicação de kits (`https://typekit.com/api/v1/json`).
- **Favoritos, Coleções e Playground Tipográfico (Fase 4)**: organize fontes de qualquer origem (Local, Google, System/CC, Adobe Kits) em coleções personalizadas e teste combinações **H1 / H2 / Body** com exportação de CSS e tags `<link>`.
- **Compatível com Figma, CapCut e apps DirectWrite**: ativação per-user no Windows (`%LOCALAPPDATA%\Microsoft\Windows\Fonts` + registro `HKCU`) sem exigir privilégios de Administrador, com limpeza automática ao desativar ou encerrar.
- **Ponte automática para Agentes de IA (`%LOCALAPPDATA%\FontRust\bridge`)**: mantém sempre atualizados `active-fonts.json`, `active-fonts.css` (`@font-face` pronto para Chromium/HyperFrames) e `active-fonts.md` para qualquer agente de IA consultar e usar suas fontes ativas.
- **Segundo plano na Bandeja (System Tray)**: feche ou minimize o FontRust mantendo as fontes e o file watcher ativos; clique duas vezes no ícone da bandeja para reabrir rapidamente.
- **Instalador Windows + Atualização Online**: empacotado com **NSIS (`.exe`)**, single-instance e verificador automático assinado (`tauri-plugin-updater` via GitHub Releases).

## Pré-requisitos (Windows)

1. **Rust toolchain** (`x86_64-pc-windows-msvc`) via [rustup](https://rustup.rs/).
2. **Visual Studio 2022 Build Tools** com o workload **Desktop development with C++** (`VCTools`).
3. **Node.js + pnpm** e **WebView2** (nativo no Windows 10/11).

## Comandos locais

```powershell
# Instalar dependências JS
pnpm.cmd install --dangerously-allow-all-builds

# Executar em modo desenvolvimento (Tauri + Vite HMR)
pnpm.cmd tauri dev

# Rodar testes do backend Rust
cd src-tauri
cargo test

# Gerar instalador NSIS local (sem assinatura de release)
pnpm.cmd tauri build

# Gerar instalador NSIS assinado localmente usando sua chave Ed25519
$env:TAURI_SIGNING_PRIVATE_KEY = (Get-Content -Raw "$env:USERPROFILE\.tauri\fontrust.key")
$env:TAURI_SIGNING_PRIVATE_KEY_PASSWORD = ""
pnpm.cmd tauri build
```

## Como lançar uma nova versão online (Auto-Update)

O aplicativo instalado nos PCs dos usuários verifica automaticamente `https://github.com/gakicreative/fontrust/releases/latest/download/latest.json` (e também manualmente em **Settings → General & Updates**).

Para publicar uma atualização:

1. **Atualize o número de versão** (ex: `0.1.1`) em:
   - `package.json` (`"version"`)
   - `src-tauri/tauri.conf.json` (`"version"`)
   - `src-tauri/Cargo.toml` (`version`)
2. **Faça commit e crie a tag correspondente**:
   ```powershell
   git add package.json src-tauri/tauri.conf.json src-tauri/Cargo.toml src-tauri/Cargo.lock
   git commit -m "chore: release v0.1.1"
   git tag v0.1.1
   git push origin main --tags
   ```
3. **Aguarde o GitHub Actions (`.github/workflows/release.yml`)**: o workflow compila o instalador NSIS no Windows, assina os artefatos com o secret `TAURI_SIGNING_PRIVATE_KEY`, cria a Release pública e publica o `latest.json` automaticamente.
