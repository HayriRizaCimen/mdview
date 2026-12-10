# mdview: Markdown Viewer (VS Code / AGV)

`.md` dosyalarına tıklayınca kaynak yerine doğrudan okunabilir görünüm açılır. mdview masaüstü uygulaması ve Chrome eklentisiyle aynı render motorunu (`@mdview/core`) kullanır, yani her yerde aynı görünür.

## Özellikler

- Tıklayınca önizleme olarak açılır (varsayılan editör).
- Dosya değişince anında güncellenir: hem editörde yazarken hem agent diske yazdığında. Kaydırma konumu korunur.
- GFM tablo, görev listesi, dipnot, `> [!NOTE]` alert'leri, YAML frontmatter.
- Shiki kod renklendirme, Mermaid diyagramları, KaTeX formülleri. Hepsi sadece belgede varsa yüklenir.
- Geniş pencerede solda içindekiler; okunan başlık vurgulanır.
- Editör temasını takip eder (açık/koyu/yüksek kontrast) ya da sabit tema seçilebilir.

## Kaynağa geçiş

- Editörün sağ üstündeki **Kaynağı aç** veya **Kaynağı yana aç** düğmesi
- Önizlemede boş alana (yazının dışına) çift tıklamak
- Kaynaktan önizlemeye: sağ üstteki **mdview ile aç**
- Ya da sekmede sağ tık → **Reopen Editor With…**

## HTML'e aktarma

Önizleme açıkken sağ üstteki `…` menüsü ya da komut paleti → **mdview: HTML olarak dışa aktar**. Tek dosyalık HTML üretir: CSS gömülü, diyagramlar SVG olarak içinde. Varsayılan konum, md dosyasının yanı.

PDF için: aktarılan HTML'i tarayıcıda açıp yazdır → PDF olarak kaydet. VS Code webview'ları doğrudan yazdırmaya izin vermiyor.

## Linkler

| Link | Ne olur |
|---|---|
| `#bolum` | Sayfa içinde kayar |
| `./diger.md#bolum` | mdview'da açılır, ilgili bölüme kayar |
| `./src/app.ts` | Normal editörde açılır (çalıştırılmaz) |
| `https://…` | Tarayıcıda açılır |
| `command:…`, `vscode:…` | Yok sayılır |

## Ayarlar

| Ayar | Varsayılan | |
|---|---|---|
| `mdview.theme` | `vscode` | `vscode` (editörü takip et), `light`, `dark` |
| `mdview.maxWidth` | `920` | İçerik genişliği (px) |
| `mdview.showToc` | `true` | Solda içindekiler |

## Kurulum (.vsix)

1. Bu repo'nun Actions sekmesindeki **CI** çalıştırmasından `mdview-vsix` dosyasını indir ya da `pnpm --filter mdview-vscode package` ile kendin üret.
2. AGV / VS Code: Extensions paneli → sağ üstteki `…` → **Install from VSIX…** → `mdview.vsix`.

Komut satırından da kurulabilir:

```bash
code --install-extension mdview.vsix
```

AGV'nin komutu farklı bir isimde olabilir; emin değilsen yukarıdaki menü yolunu kullan.

## Güvenlik

- Webview'da sıkı CSP var: script'ler sadece eklentinin kendi paketinden yüklenir. md içindeki HTML DOMPurify'dan geçer.
- Webview sadece eklentinin klasörüne, dosyanın klasörüne ve çalışma alanına erişebilir.

## Geliştirme

```bash
pnpm --filter mdview-vscode build      # dist/
pnpm --filter mdview-vscode test       # birim testleri (sahte vscode modülüyle)
pnpm --filter mdview-vscode test:e2e   # webview'u Chromium'da test eder (Playwright gerekir)
pnpm --filter mdview-vscode package    # dist/mdview.vsix
```

VS Code'da denemek için bu klasörü açıp **F5** (Extension Development Host).
