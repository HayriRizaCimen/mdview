# mdview

Markdown'ı her yerde aynı görünümle açan viewer: masaüstü (Tauri), VS Code / AGV eklentisi ve Chrome eklentisi. Render motoru tek bir yerde, `packages/core` içinde.

Plan ve fazlar: [PLAN.md](./PLAN.md)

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
```

`preview/` klasörü ES module kullandığı için `file://` ile değil, bir HTTP sunucusuyla açılmalı:

```bash
npx serve packages/core/preview
```
