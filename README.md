# mdview

Markdown'ı her yerde aynı görünümle açan viewer: masaüstü (Tauri), VS Code / AGV eklentisi ve Chrome eklentisi. Render motoru tek bir yerde, `packages/core` içinde.

Plan ve fazlar: [PLAN.md](./PLAN.md). Altı fazın hepsi tamamlandı.

## Nereden indirilir

| | Nerede |
|---|---|
| Windows `.exe` / `.msi`, macOS `.dmg`, Linux `.deb` / `.AppImage` | Actions → **Desktop build** → Run workflow → Artifacts |
| VS Code / AGV `.vsix` | Actions → **CI** → son çalıştırma → Artifacts → `mdview-vsix` |
| Chrome / Edge eklentisi | Actions → **CI** → Artifacts → `mdview-chrome` (zip'i açıp "Paketlenmemiş öğe yükle") |

## Paketler

| Paket | Durum |
|---|---|
| [`packages/core`](./packages/core) | ✅ Faz 1: render, tema, client JS, testler |
| [`packages/desktop`](./packages/desktop) | ✅ Faz 2: Tauri v2 uygulaması. Windows installer: Actions → Desktop build |
| [`packages/vscode-ext`](./packages/vscode-ext) | ✅ Faz 3: VS Code / AGV eklentisi. `.vsix`: Actions → CI → Artifacts |
| [`packages/chrome-ext`](./packages/chrome-ext) | ✅ Faz 4: Chrome/Edge eklentisi (MV3). Paket: Actions → CI → Artifacts |

## Komutlar

```bash
pnpm install
pnpm test        # tüm paketlerin testleri
pnpm typecheck
pnpm build
pnpm preview     # test/fixtures/kitchen-sink.md → packages/core/preview/index.html
pnpm dev:web     # masaüstü arayüzü tarayıcıda: http://localhost:1420/?demo
pnpm dev         # gerçek Tauri penceresi (Rust gerekir)
pnpm --filter @mdview/desktop test:e2e    # uçtan uca testler (Playwright + Chromium)
pnpm --filter mdview-vscode test:e2e
xvfb-run -a pnpm --filter @mdview/chrome-ext test:e2e   # Linux'ta; Windows/Mac'te xvfb-run olmadan
```

`preview/` klasörü ES module kullandığı için `file://` ile değil, bir HTTP sunucusuyla açılmalı:

```bash
npx serve packages/core/preview
```
