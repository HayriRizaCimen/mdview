# @mdview/core

Ortak render motoru. Üç host da (desktop, VS Code, Chrome) aynı fonksiyonu, aynı CSS'i ve aynı client JS'i kullanır.

## API

```ts
import { render } from '@mdview/core';
import { enhance, buildToc, setTheme } from '@mdview/core/client';
import '@mdview/core/styles.css';
// Belgede formül varsa (result.hasMath): import 'katex/dist/katex.min.css';

const result = await render(markdownText, {
  baseUri: 'file:///C:/notes/README.md',   // göreli resim/link yolları buna göre çözülür
  // resolveUrl: (url, kind) => webview.asWebviewUri(...).toString(),  // VS Code / Tauri için
});

article.className = 'markdown-body';
article.innerHTML = result.html;           // DOMPurify'dan geçmiş, güvenli
sidebar.append(buildToc(result.toc));
await enhance(article);                    // kopyala butonları + Mermaid (lazy)
```

Dışa aktarma ve frontmatter:

```ts
import { buildFrontmatterTable, prepareForExport } from '@mdview/core/client';
import { standaloneHtml } from '@mdview/core/export'; // DOM gerektirmez (VS Code host'unda da çalışır)

if (result.frontmatter) article.prepend(buildFrontmatterTable(result.frontmatter));
const html = standaloneHtml({ title, body: prepareForExport(article), css, theme: 'auto', math: result.hasMath });
```

`RenderResult`:

| Alan | Açıklama |
|---|---|
| `html` | Temizlenmiş HTML |
| `toc` | `{ level, title, slug }[]`. Slug'lar GitHub uyumlu, Türkçe harfler korunur |
| `frontmatter` | YAML frontmatter objesi veya `null` |
| `hasMermaid` | `true` ise client Mermaid'i yükler |
| `hasMath` | `true` ise host KaTeX CSS'ini yüklemeli |

## Neler destekleniyor

- GFM: tablo, task list, autolink, strikethrough, footnote
- GitHub alert'leri: `> [!NOTE]`, `[!TIP]`, `[!IMPORTANT]`, `[!WARNING]`, `[!CAUTION]`
- Shiki ile renklendirme, açık/koyu çift tema (CSS değişkenleri). Diller: ts, tsx, js, jsx, py, sql, json, jsonc, bash/sh, powershell, cs, yaml, html, css, diff, md. Bilinmeyen dil düz koda düşer.
- KaTeX: `$…$`, `$$…$$`, ```` ```math ````
- Mermaid: ```` ```mermaid ```` blokları client tarafında, `securityLevel: 'strict'` ile çizilir
- YAML frontmatter (CRLF dahil)

## Performans: lazy-load

- **Shiki** sadece belgede dili belirtilmiş bir kod bloğu varsa yüklenir. İlk yüklemeden sonra cache'lenir. WASM yerine JS regex motoru kullanılıyor, yani Chrome MV3 CSP'sinde de çalışır.
- **KaTeX** sadece belgede formül varsa yüklenir. `$5 and $10` gibi fiyatlar formül sayılmaz.
- **Mermaid** sadece sayfada diyagram varsa `import('mermaid')` ile yüklenir. Bundler ayrı bir chunk'a böler.

Ölçüm (bu container, kitchen-sink.md): ilk render ~340 ms (Shiki + KaTeX yükleme dahil), sonraki render'lar ~50 ms.

## Güvenlik

Ham HTML'e izin veriliyor (`<details>`, `<kbd>` vb.), ama çıktı DOMPurify'dan geçiyor: `script`, `style`, `iframe`, `form`, `on*` attribute'ları ve `javascript:` URL'leri siliniyor. Testlerde 10 XSS vakası var. Host tarafında ayrıca sıkı bir CSP kullanılmalı.

## Testler

```bash
pnpm test         # vitest
pnpm preview      # görsel kontrol için preview/index.html
```

`test/__snapshots__/kitchen-sink.html` tüm özellikleri içeren fixture'ın HTML snapshot'ı. Render çıktısı bilerek değiştirildiyse `pnpm vitest run -u` ile güncellenir.

## Not: TypeScript 7

TS 7 compiler API'si içermediği için tsup'ın `dts` seçeneği çalışmıyor. JS'i tsup üretiyor, `.d.ts` dosyalarını `tsc -p tsconfig.build.json` üretiyor.
