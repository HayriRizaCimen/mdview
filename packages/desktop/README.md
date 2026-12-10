# @mdview/desktop

Tauri v2 masaüstü uygulaması (Windows 11, macOS, Linux). Render işini `@mdview/core` yapar. Bu paket pencereyi, sekmeleri, dosya açmayı ve canlı yenilemeyi sağlar.

## Özellikler

| | |
|---|---|
| Dosya ilişkilendirme | `.md .markdown .mdown .mkd .mkdn .mdx` (installer kaydeder) |
| Tek instance | İkinci dosyaya çift tıklayınca var olan pencerede yeni sekme açılır |
| Canlı yenileme | Dosya diskte değişince (agent yazınca) görünüm yenilenir, kaydırma konumu korunur. Arka plandaki sekmeler `•` ile işaretlenir |
| Sekmeler | Aynı dosya iki kez açılmaz. Windows'ta yol karşılaştırması büyük/küçük harf duyarsız |
| İçindekiler | Solda, okunan başlık vurgulanır |
| Arama | Ctrl+F, Türkçe büyük/küçük harf uyumlu (İ/ı) |
| Linkler | `./diger.md#bolum` → yeni sekme ve bölüme kayar. `http(s)` → varsayılan tarayıcı. Diğer yerel dosyalar (ör. `.exe`) **çalıştırılmaz**, sadece klasörde gösterilir |
| Göreli resimler | `![](./img/a.png)`, `../assets/b.svg`. Sadece açılan dosyanın klasörüne (ve bir üstüne) erişim izni verilir |
| Klasör modu | Ctrl+Shift+O, klasörü pencereye sürükleme ya da `mdview C:\notlar`. Soldaki ağaçta tüm `.md` dosyaları listelenir; `node_modules`, `.git`, `target`, `dist` gibi klasörler atlanır. Son açılan klasör hatırlanır |
| HTML'e aktar | Ctrl+Shift+E. Tek dosya: CSS gömülü, Mermaid diyagramları SVG olarak içinde, çevrimdışı açılır. Sadece `.html` uzantılı dosyaya yazılabilir |
| Yazdır / PDF | Ctrl+P. Sistem yazdırma penceresi ("PDF olarak kaydet" dahil); araç çubuğu ve kenar çubuğu çıktıda görünmez |
| Sürükle-bırak, son açılanlar, açık/koyu tema | ✓ |

## Kısayollar

| Tuş | İş |
|---|---|
| Ctrl+O | Dosya aç |
| Ctrl+Shift+O | Klasör aç |
| Ctrl+Shift+E | HTML olarak dışa aktar |
| Ctrl+P | Yazdır / PDF |
| Ctrl+W / orta tık | Sekmeyi kapat |
| Ctrl+Tab, Ctrl+Shift+Tab, Ctrl+1…9 | Sekmeler arası geçiş |
| Ctrl+F, Enter / Shift+Enter, Esc | Ara, sonraki / önceki, kapat |
| Ctrl+R / F5 | Yeniden yükle |
| Ctrl+B | İçindekiler panelini aç/kapat |
| Ctrl+Shift+L | Açık/koyu tema |

macOS'ta Ctrl yerine Cmd. Mac'te bu eylemler ayrıca menü çubuğunda da (Dosya / Görünüm) bulunur.

## Geliştirme

```bash
pnpm install
pnpm dev:web          # sadece arayüz, tarayıcıda: http://localhost:1420/?demo
pnpm dev              # gerçek Tauri penceresi (Rust gerekir)
pnpm build:desktop    # installer üretir
```

`dev:web` modunda Rust gerekmez. Arayüz aynı kodla çalışır, dosyalar sürükle-bırak ya da `?demo` ile gelir (`src/host.ts`).

Testler:

```bash
pnpm --filter @mdview/desktop test       # vitest: yollar, linkler, sekmeler, arama, ağaç, kısayollar
pnpm --filter @mdview/desktop test:e2e   # arayüzü Chromium'da 26 senaryoyla test eder (Playwright)
cd packages/desktop/src-tauri && cargo test
```

## Windows installer'ı almak

Kendi makinende Rust kurmana gerek yok:

1. GitHub → **Actions** → **Desktop build** → **Run workflow**
2. Bitince (~10–15 dk) sayfanın altındaki **Artifacts** bölümünden `mdview-windows` dosyasını indir. İçinde `.exe` (NSIS) ve `.msi` var.
3. `v0.1.0` gibi bir tag push edilirse aynı dosyalarla taslak bir GitHub Release oluşur.

Kendi makinende derlemek istersen: [Rust](https://rustup.rs), Visual Studio Build Tools ("Desktop development with C++"), sonra `pnpm build:desktop`.

### İlk kurulumdan sonra: varsayılan uygulama

Windows 11 uygulamaların kendini varsayılan yapmasına izin vermiyor. Installer mdview'u "Birlikte aç" listesine ekler, ama bir kez elle seçmen gerekir:

- Bir `.md` dosyasına sağ tık → **Birlikte aç** → **Başka bir uygulama seç** → **mdview** → **Her zaman**

veya **Ayarlar → Uygulamalar → Varsayılan uygulamalar →** `.md` yaz → mdview.

İmzasız olduğu için ilk açılışta SmartScreen uyarısı çıkar: **Ek bilgi → Yine de çalıştır**.

## Mimari notlar

- `src-tauri/src/lib.rs`: komutlar (`read_markdown`, `watch_file`, `take_pending_files`…), single-instance, macOS `RunEvent::Opened`.
- Uygulama açılırken gelen dosyalar (argv / macOS olayı) arayüz hazır olana kadar kuyrukta bekler. Sonrasında `open-files` olayıyla gönderilir. Böylece Mac'te "boş pencere" sorunu olmaz.
- Dosya izleme, dosyanın kendisi yerine klasörü izliyor. Editörler ve agent'lar çoğu zaman "geçici dosyaya yaz + yeniden adlandır" yöntemiyle kaydeder.
- CSP: script'ler sadece uygulamanın kendisinden yüklenir. Uzak resimlere (`https:`) izin var (README rozetleri için).

## macOS

- **Kurulum dosyası:** GitHub → Actions → **Desktop build** → `mdview-macos-universal` (Apple Silicon ve Intel için tek `.dmg`).
- **İmzasız uygulama:** İlk açılışta Gatekeeper "geliştirici doğrulanamadı" der. `.app`'e sağ tık → **Aç** → **Aç**. Ya da Terminal'de bir kez:
  ```bash
  xattr -cr /Applications/mdview.app
  ```
- **Varsayılan uygulama:** Bir `.md` dosyasında **Bilgi Al** (Cmd+I) → **Birlikte aç:** mdview → **Tümünü Değiştir…**
- **Dosya açma:** Finder'dan çift tıklama macOS'ta argv ile değil, `RunEvent::Opened` olayıyla gelir. Uygulama kapalıyken açılan dosya, arayüz hazır olana kadar kuyrukta bekler, sonra açılır.
- **Menü:** Tauri'nin varsayılan Mac menüsünde Cmd+W tüm pencereyi kapatıyordu. Bu yüzden uygulamanın kendi menüsü var (`src-tauri/src/menu.rs`). Cmd+W sadece sekmeyi kapatır; pencereyi kapatmak için **Pencere → Kapat**. Menü kimlikleri ile ön yüzdeki eylemlerin eşleştiği bir testle kontrol ediliyor.
- **Doğrulama durumu:** Bu kod Linux'ta derlenip test edildi, Windows hedefi için `cargo check` temiz. macOS'a özel kısımlar (Opened olayı, menünün etkinleştirilmesi) ilk kez GitHub Actions'taki macOS derlemesinde derlenecek; gerçek bir Mac'te henüz denenmedi.
