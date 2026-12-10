# Markdown Viewer: Plan

Render motorunu **bir kere** yazıp üç yerde kullanıyoruz: masaüstü uygulaması, IDE eklentisi, Chrome eklentisi. Böylece md dosyası her yerde aynı görünür, bakımı tek yerden yapılır.

## Durum

| Faz | Durum |
|---|---|
| 1. `core` | ✅ Tamam: render, tema CSS, client JS, 45 test, preview sayfası |
| 2. Masaüstü (Tauri) | ✅ Tamam: sekmeler, canlı yenileme, arama, dosya ilişkilendirme, CI ile Windows/macOS/Linux build |
| 3. IDE eklentisi | ✅ Tamam: custom editor, canlı güncelleme, tema takibi, .vsix (CI'da üretiliyor) |
| 4. Chrome eklentisi | ✅ Tamam: file://, raw GitHub, sıkı CSP'li sayfalar, HTML dışa aktarma, popup ayarları |
| 5. macOS | ✅ Kod ve CI hazır (universal .dmg). Gerçek Mac'te henüz denenmedi |
| 6. Ek özellikler | ✅ Tamam: HTML'e aktarma (3 yerde), yazdır/PDF, frontmatter tablosu, son açılanlar, klasör modu |

## 0. Kod yazmadan yapılabilecekler

- **AGV / VS Code'da tıklayınca önizleme açılsın:** `settings.json` dosyasına ekle:
  ```json
  "workbench.editorAssociations": { "*.md": "vscode.markdown.preview.editor" }
  ```
  Kaynağa geçmek için sağ tık → "Reopen Editor With…" → Text Editor.
- **Chrome:** Hazır "Markdown Viewer" eklentisi + "Allow access to file URLs".

## 1. Mimari: monorepo, 4 paket

```
mdview/
├─ packages/
│  ├─ core/          # md → HTML render + tema + JS (ortak)
│  ├─ desktop/       # Tauri app (Win11 + macOS)
│  ├─ vscode-ext/    # AGV/VS Code custom editor
│  └─ chrome-ext/    # Manifest V3 eklenti
├─ pnpm-workspace.yaml
└─ PLAN.md
```

| Katman | Teknoloji | Neden |
|---|---|---|
| Render | **markdown-it** + eklentiler (GFM tablo, task list, footnote, GitHub alert `> [!NOTE]`) | Hızlı, eklentisi bol |
| Kod renklendirme | **Shiki** | VS Code ile aynı temalar |
| Diyagram / formül | **Mermaid** + **KaTeX** (lazy-load) | Sadece sayfada varsa yüklenir |
| Güvenlik | **DOMPurify** + sıkı CSP | md içindeki HTML/script'ler zararsız hale gelir |
| Masaüstü | **Tauri v2** | 5–10 MB, hızlı açılış; WebView2 / WKWebView |
| IDE | VS Code Extension API, **CustomTextEditorProvider** | AGV VS Code tabanlı |
| Tarayıcı | Chrome **Manifest V3** content script | |

## 2. Aşamalar

**Faz 1: `core`** ✅
- `render(mdText, { baseUri, resolveUrl }) → Promise<{ html, toc, frontmatter, hasMermaid, hasMath }>`
- Ortak CSS: GitHub benzeri, açık/koyu tema, sistem temasını takip eder (`data-theme` ile zorlanabilir)
- Ortak JS (`@mdview/core/client`): `buildToc`, `enhance` (kopyala butonu + lazy Mermaid), `setTheme`, `rerenderMermaid`
- Vitest: snapshot + tablo, alert, mermaid, frontmatter, KaTeX, URL çözümleme, 10 XSS vakası
- Plandan farklar:
  - `render` async. Shiki/KaTeX ilk ihtiyaçta yükleniyor, render senkron olamıyordu.
  - Shiki WASM'sız JS motoruyla çalışıyor (Chrome MV3 CSP uyumu).
  - `resolveUrl` seçeneği eklendi. VS Code'da `asWebviewUri`, Tauri'de `convertFileSrc` buradan bağlanacak.

**Faz 2: Masaüstü uygulaması** ✅ (ayrıntılar: `packages/desktop/README.md`)
- Tauri penceresi: solda TOC, ortada içerik, üstte arama (Ctrl+F). Başlangıç noktası: `packages/core/scripts/preview.ts` düzeni.
- **Dosya ilişkilendirme:** `tauri.conf.json` → `bundle.fileAssociations` → `.md`, `.markdown`
- **Tek instance:** `tauri-plugin-single-instance`. İkinci dosya mevcut pencerede yeni sekmede açılır.
- **Canlı yenileme:** `notify` ile dosya izlenir. `enhance()` tekrar çağrılabilir (idempotent).
- Göreli resimler: `resolveUrl` + `convertFileSrc` (`asset:` protokolü)
- Installer: NSIS ve MSI. `.github/workflows/desktop.yml` ile GitHub Actions üzerinde üretiliyor.
- Plana eklenenler: son açılanlar, sürükle-bırak, okunan başlığı TOC'ta vurgulama, `.md` linklerini yeni sekmede açma, `dev:web` (Rust'sız arayüz geliştirme modu).
- Güvenlik: asset protokolü tüm diske değil, sadece açılan dosyanın klasörüne açılıyor. md içindeki yerel dosya linkleri çalıştırılmıyor, sadece klasörde gösteriliyor.

**Faz 3: IDE eklentisi** ✅ (ayrıntılar: `packages/vscode-ext/README.md`)
- `package.json` → `customEditors`, `*.md`, `"priority": "default"`
- Webview içinde `core`. Resim yolları `resolveUrl` → `webview.asWebviewUri`
- `onDidChangeTextDocument` ile yeniden render. "Kaynağı aç" butonu.
- `vsce` ile .vsix. AGV Open VSX kullanıyor: önce elle kurulum, sonra Open VSX.
- Uygulama notları:
  - Render webview'da yapılıyor. Eklenti tarafı sadece metni gönderiyor ve linkleri yönetiyor (5 KB), bu yüzden eklentinin açılışı anlık.
  - Resimler `asWebviewUri(document.uri)` tabanına, linkler belgenin kendi URI'sine göre çözülüyor. Uzak çalışma alanlarında (SSH/WSL) da çalışır.
  - Linkler: `.md` → mdview'da açılır ve bölüme kayar. Diğer dosyalar normal editörde açılır. `command:` / `vscode:` linkleri yok sayılır.
  - Tema: VS Code temasını takip eder (arka plan ve yazı rengi editörden gelir) ya da `mdview.theme` ile sabitlenir.
  - Gerçek VS Code içinde otomatik test yapılamadı (VS Code indirme sunucusu bu ortamda kapalı). Eklenti tarafı sahte `vscode` modülüyle, webview Chromium'da gerçek CSP ile test edildi.

**Faz 4: Chrome eklentisi** ✅ (ayrıntılar: `packages/chrome-ext/README.md`)
- Content script: `file:///*.md`, `*.md` raw URL'ler, `raw.githubusercontent.com`
- Düz metni `core` ile render eder. "Raw göster" toggle'ı.
- Popup: tema ve genişlik ayarı (`--mdv-width` CSS değişkeni)
- Uygulama notları:
  - Sadece düz metin sayfalara dokunur. GitHub'ın HTML `blob` sayfaları olduğu gibi kalır.
  - CSS arka plan servisinden `insertCSS` ile enjekte edilir. KaTeX font yolları mutlak `chrome-extension://` adreslerine çevrilir; yoksa enjekte edilen CSS'teki göreli yollar sayfaya göre çözülüp kırılıyordu.
  - `raw.githubusercontent.com`'un CSP'si (`default-src 'none'; sandbox`) taklit edilerek test edildi: Chrome, içerik betiğinin eklediği öğelere eklentinin CSP'sini uyguladığı için resimler de yükleniyor. Güvenlik ağı: resim engellenirse görünüm eklentinin `viewer.html?url=…` sayfasına taşınır.
  - Araç çubuğu: içindekiler, ham metin, tema, HTML'e aktar, yazdır/PDF.
  - Gerçek Chromium'da 29 uçtan uca kontrol.

**Faz 5: macOS** ✅
- Tauri aynı koddan .dmg üretiyor: `desktop.yml` iş akışında `universal-apple-darwin` (Apple Silicon + Intel).
- `RunEvent::Opened` ile gelen dosyalar, arayüz hazır olana kadar kuyrukta bekliyor (boş pencere sorunu yok).
- Kendi Mac menüsü: Tauri'nin varsayılan menüsünde Cmd+W pencereyi kapatıyordu. Menü kimlikleri ön yüzdeki eylemlerle aynı tablodan çalışıyor; eşleşme testle kontrol ediliyor.
- `fileAssociations` için `rank: Default`, minimum macOS 11.
- Sınırlama: Bu ortamda macOS SDK yok. Mac'e özel kod ilk kez CI'daki macOS derlemesinde derlenecek, gerçek Mac'te denenmedi. Windows hedefi için `cargo check` temiz.

**Faz 6: Ek özellikler** ✅

| Özellik | Masaüstü | VS Code | Chrome |
|---|---|---|---|
| HTML'e aktar (tek dosya, SVG diyagramlar) | Ctrl+Shift+E | Komut: mdview: HTML olarak dışa aktar | Araç çubuğu ↓ |
| Yazdır / PDF | Ctrl+P | Aktarılan HTML üzerinden (webview yazdıramıyor) | Araç çubuğu |
| Frontmatter tablosu | ✓ | ✓ | ✓ |
| Son açılanlar | ✓ | VS Code'un kendi listesi | Tarayıcı geçmişi |
| Klasör modu | Ctrl+Shift+O, sürükle-bırak, `mdview <klasör>` | VS Code gezgini | – |

- Ortak kod `core`'da: `buildFrontmatterTable`, `prepareForExport`, `standaloneHtml` (`@mdview/core/export`, DOM'suz).
- Klasör modu `node_modules`, `.git`, `target`, `dist` gibi klasörleri atlar, en fazla 5000 dosya listeler. Asset izni klasörün tamamına verilir.
- Güvenlik: masaüstünde dışa aktarma komutu sadece `.html` / `.htm` dosyalarına yazar (Rust testi var).

## 3. Tuzaklar

- **Win11 varsayılan uygulama:** Sessizce varsayılan olunamaz. İlk seferde sağ tık → "Birlikte aç" → "Her zaman".
- **macOS dosya açma:** Windows'ta yol argv ile, Mac'te `RunEvent::Opened` ile gelir. İkisi de ele alınmalı.
- **İmzalama:** İmzasız exe → SmartScreen, imzasız app → Gatekeeper uyarısı. Dağıtım için sertifika.
- **Chrome file:// erişimi:** Kullanıcı elle açmalı; popup'ta belirt.
- **Performans:** Shiki ve Mermaid lazy-load (core'da yapıldı). Mermaid'i bundler ayrı chunk'a bölmeli (`splitting: true`).
- **TypeScript 7:** compiler API yok. tsup `dts` yerine `tsc` ile `.d.ts` üretiliyor.

## 4. Agent iş bölümü (Roo Code)

- Her faz ayrı bir Orchestrator görevi.
- **Architect (Gemini Pro / Claude):** API imzaları, klasör yapısı
- **Code (Gemini Flash):** Fazları tek tek uygular. Her faz kendi başına test edilebilir.
- **Review (Claude):** Her faz sonunda diff incelemesi. Özellikle güvenlik (DOMPurify/CSP) ve dosya ilişkilendirme.

**Toplam:** MVP (Faz 1–3) yaklaşık 1–1,5 hafta, Chrome ve Mac dahil yaklaşık 2 hafta.

## 5. Test durumu

| Paket | Birim | Uçtan uca |
|---|---|---|
| core | vitest (render, güvenlik, URL, export, client) | – |
| desktop | vitest (yollar, linkler, sekmeler, arama, ağaç, kısayollar) + Rust (`cargo test`, clippy) | Arayüz: Chromium'da 26 senaryo. Gerçek Tauri uygulaması: Linux/Xvfb'de elle doğrulandı |
| vscode-ext | vitest + sahte `vscode` modülü | Webview: Chromium'da gerçek CSP ile 22 senaryo |
| chrome-ext | vitest | Gerçek Chromium'a yüklenmiş eklentiyle 29 kontrol |

CI (`ci.yml`) bunların hepsini her push'ta çalıştırır ve `.vsix` ile Chrome paketini artifact olarak yükler. `desktop.yml` Windows/macOS/Linux kurulum dosyalarını üretir.

Henüz yapılamayanlar: gerçek VS Code/AGV içinde otomatik test (VS Code indirme sunucusu bu geliştirme ortamında kapalıydı) ve gerçek bir Mac/Windows makinesinde deneme.
