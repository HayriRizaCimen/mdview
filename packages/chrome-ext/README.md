# mdview: Chrome eklentisi

Tarayıcıda açılan `.md` dosyalarını okunabilir sayfa olarak gösterir. Masaüstü uygulaması ve VS Code eklentisiyle aynı render motorunu (`@mdview/core`) kullanır.

## Nerelerde çalışır

| Kaynak | Örnek |
|---|---|
| Yerel dosyalar | `file:///C:/notlar/README.md` (aşağıdaki ayar gerekli) |
| GitHub raw | `https://raw.githubusercontent.com/…/README.md`, gist raw |
| `.md` / `.markdown` ile biten düz metin adresler | `https://example.com/docs/guide.md` |

Sadece **düz metin** sayfalara dokunur. GitHub'ın normal `…/blob/main/README.md` sayfası HTML olduğu için olduğu gibi kalır.

## Kurulum (paketlenmemiş)

1. `pnpm --filter @mdview/chrome-ext build` (ya da CI'daki `mdview-chrome` artifact'ini indirip zip'i aç)
2. Chrome → `chrome://extensions` → sağ üstte **Geliştirici modu**nu aç
3. **Paketlenmemiş öğe yükle** → `packages/chrome-ext/dist` klasörünü seç
4. Yerel dosyalar için: eklentinin **Ayrıntılar** sayfası → **Dosya URL'lerine erişime izin ver** seçeneğini aç. Eklenti açılır penceresi bu iznin açık olup olmadığını gösterir ve ayar sayfasına götüren bir düğme sunar.

Edge'de de aynı şekilde çalışır (`edge://extensions`).

## Araç çubuğu (sağ üst)

| Düğme | İş |
|---|---|
| ☰ | İçindekiler panelini aç/kapat |
| `<>` | Ham metni göster / görünüme dön |
| ◐ | Tema: otomatik → açık → koyu |
| ↓ | Tek dosyalık HTML olarak indir (diyagramlar dahil, çevrimdışı açılır) |
| 🖨 | Yazdır / PDF olarak kaydet |

Açılır pencereden tema, içerik genişliği ve içindekiler paneli ayarlanır. Ayarlar senkronize edilir ve açık sekmelere anında uygulanır.

## Teknik notlar

- İçerik betiği küçük (`content.js`). Görüntüleyici sadece markdown sayfalarında `import()` ile yüklenir; Shiki, KaTeX ve Mermaid ayrıca, sadece belgede varsa yüklenir.
- CSS'i arka plan servisi `chrome.scripting.insertCSS` ile enjekte eder. KaTeX font yolları önceden mutlak `chrome-extension://` adreslerine çevrilir, çünkü enjekte edilen CSS'teki göreli yollar sayfaya göre çözülür.
- `raw.githubusercontent.com` gibi sıkı CSP'li (`default-src 'none'; sandbox`) sayfalarda da çalışır. Bir tarayıcı yine de resimleri engellerse, görünüm otomatik olarak eklentinin kendi sayfasına (`viewer.html?url=…`) taşınır.
- md içindeki HTML DOMPurify'dan geçer. Mermaid `securityLevel: 'strict'` ile çalışır.

## Testler

```bash
pnpm --filter @mdview/chrome-ext test       # birim testleri
pnpm --filter @mdview/chrome-ext test:e2e   # eklentiyi Chromium'a yükleyip 29 kontrol (Playwright + ekran gerekir; Linux'ta Xvfb)
```
