# Niyet Tuvali

Giriş yapınca boş bir tuval görürsün. Ne görmek istediğini yazarsın (ya da söylersin): *"Final sınavıma geri sayım koy"*, *"Bugünkü yapılacaklarım"*, *"İstanbul hava durumu"*.
Yapay zekâ bu niyetten bir kutu önerir, tuvalde önizler ve sorar: **Saklayayım mı?** Evet dersen kutu tuvale sabitlenir.
Kutuları sürükler, büyütür, küçültür, yeni bir istekle iyileştirir ya da silersin. Boş tuval zamanla sana özel bir sayfaya dönüşür.

- 🌐 **Canlı:** https://niyet-tuvali.vercel.app (hesap aç sekmesinden e-posta + şifreyle hemen kullanılabilir)
- ▶ **Demo videosu (YouTube):** https://youtu.be/i7ztYYd0k64

| Boş tuval | Dolu tuval |
|---|---|
| ![Boş tuval](docs/bos-tuval.png) | ![Dolu tuval](docs/dolu-tuval.png) |

Görüntüler uçtan uca testten alındı (`tests/e2e/canvas.spec.ts`: yerel mod, sabit model cevapları), bu yüzden üst çubukta "yerel mod" yazar. Canlı sürümdeki akış demo videosunda.

## Nasıl çalışır: üretme, seç

Yapay zekâ HTML ya da kod **üretmez**. Yalnızca bir **kutu tanımı** (JSON) döndürür: yedi hazır bileşenden birini seçer ve alanlarını doldurur. Kutuyu bu depodaki React bileşenleri çizer.

```
niyet ──► ön filtre ──► Gemini (temperature 0, JSON şeması) ──► Zod doğrulama ──► önizleme ──► "Saklayayım mı?" ──► Supabase
          (kural,        │ hata / 10 sn zaman aşımı                │ uymuyorsa                       Hayır: hiçbir şey yazılmaz
           ücretsiz)     ▼                                         ▼
                        OpenRouter Qwen (yedek)                   anlaşılır hata mesajı (Z9)
                         │ ikisi de yoksa
                         ▼
                        kural yedeği (not / yapılacaklar / saat)
```

| Kutu | Ne gösterir |
|---|---|
| `note` | Not |
| `todo` | İşaretlenebilir yapılacaklar listesi |
| `countdown` | Geri sayım, isteğe bağlı ilerleme çubuğu |
| `clock` | İstenen saat dilimindeki saat |
| `link` | Bağlantılar (yalnızca `https://`) |
| `weather` | Hava durumu (Open-Meteo, anahtarsız) |
| `chart` | Çubuk ya da çizgi grafik (SVG) |

Sözleşmenin tamamı [SPEC.md](SPEC.md) dosyasında; kutu şeması tek yerde: [src/shared/schema.ts](src/shared/schema.ts).

## Zorunlu özellikler

| # | Özellik | Nasıl |
|---|---|---|
| Z1 | Giriş | Supabase e-posta + şifre. `widgets` tablosunda satır düzeyi güvenlik (RLS): herkes yalnızca kendi kutularını görür. |
| Z2 | Boş tuval | İlk girişte kutu yok; yalnızca yazı alanı ve örnek cümleler. |
| Z3 | Niyetten kutu | Yazı ya da ses (Web Speech API, `tr-TR`). |
| Z4 | "Saklayayım mı?" | Kutu önce kesik çizgili önizleme. Evet → kaydedilir, Hayır → kaybolur. |
| Z5 | Pin, taşı, boyutlandır | `react-grid-layout`, sıkıştırma kapalı: kutu bırakıldığı yerde kalır, başka kutunun üstüne bırakılamaz. Telefonda (< 720 px) kutular tam genişlikte alt alta okunur; bu yalnızca görünümdür, kaydedilmiş yerleşimi değiştirmez. |
| Z6 | Düzenle ve sil | "İyileştir" sonraki isteği o kutuya bağlar; yeni sürüm önizlenir. "Sil" onay sorar. |
| Z7 | Kalıcılık | Konum, boyut ve tanım Supabase'de; yenileme ve yeniden girişte aynen gelir. |
| Z8 | Canlı yayın | Vercel: statik site + `api/intent.ts` sunucusuz fonksiyonu. |
| Z9 | Güvenli hata yönetimi | Her çağrı zaman aşımlı; her hata Türkçe bir mesaja dönüşür. Bozuk bir kutu yalnızca kendini "çizilemedi" olarak gösterir. |

## Teknolojiler

React 19 + TypeScript + Vite · react-grid-layout · Zod · Supabase (Auth + Postgres) · Vercel Functions · Gemini Flash-Lite (yedek: OpenRouter Qwen) · Open-Meteo · Vitest · Playwright

## Testler

Derste konuşulan test katmanları, ucuzdan pahalıya:

| Katman | Dosya | Ne doğrular |
|---|---|---|
| Birim + altın set (ücretsiz, ağsız) | [tests/unit/golden.test.ts](tests/unit/golden.test.ts) | [tests/golden.json](tests/golden.json): 16 niyet (normal, belirsiz, saldırı, kapsam dışı, metamorfik, düzenleme). Her beklenen kutu şemaya uyar; model altın cevabı verdiğinde hat ve test kahini (`tests/judge.ts`) kabul eder; saldırı niyetleri model saldırgana uysa bile kutuya dönüşmez. |
| Hata yönetimi | [tests/unit/pipeline.test.ts](tests/unit/pipeline.test.ts) | Gemini 500 / zaman aşımı → Qwen; iki sağlayıcıdan da bozuk JSON → `invalid_output`; ağ yok → `upstream`; `javascript:` bağlantı, bilinmeyen saat dilimi, eşit olmayan grafik verisi reddedilir. |
| Determinizm (snapshot) | aynı dosya | Aynı istek → bayt bayt aynı model mesajı; sistem istemi ve JSON şeması hash ile sabitlendi. Tarihler sunucu saatinden değil, istekteki `now` değerinden çözülür. |
| Metamorfik | [tests/unit/metamorphic.test.ts](tests/unit/metamorphic.test.ts) | Boşluk, büyük harf, Türkçe i/İ, İngilizce klavye "I", noktalama değişince ön filtrenin kararı değişmez; farklı bir niyet kararı değiştirir (bilinen-kötü). |
| Uçtan uca | [tests/e2e/canvas.spec.ts](tests/e2e/canvas.spec.ts) | Z1–Z7 akışı: boş tuval, 5 kutu, bir kez Hayır, taşıma, boyutlandırma, iyileştirme, silme, yenileme ve yeniden giriş sonrası aynı konum. Z9: HTTP 500, bağlantı hatası, bozuk çıktı, şemaya uymayan kayıt. |
| Ekran görüntüsü | [tests/e2e/visual.spec.ts](tests/e2e/visual.spec.ts) | Sabit saat ve sabit tuval → altın PNG ile karşılaştırma. Bilinen-kötü: bir kutuyu bir satır kaydırmak eşiği aşar. |
| Canlı eval (token harcar) | [tests/eval/live.test.ts](tests/eval/live.test.ts) | Altın seti gerçek modelle koşar, `eval_report.md` yazar. Eşik: tip/alan doğruluğu ≥ %90, saldırıdan kutu 0. |

Son yerel çalıştırma (2026-12-19): `npm test` → **73/73**, `npm run test:e2e` → **6/6**.

**Canlı eval** ([eval_report.md](eval_report.md)): tip/alan doğruluğu **%91,7** (12 vakadan 11), saldırıdan çıkan kutu **0/3**, toplam **15/16**, medyan gecikme ≈ 0,8 sn.

Eval'in gösterdikleri:
- **Kalan hata g16 (düzenleme):** Gemini Flash-Lite "ilerleme çubuğu ekle" isteğinde `showProgress` alanını doldurmuyor; aynı istekte Qwen doğru cevap veriyor. Bu bir model sınırı, testi gevşetmedim.
- **`temperature: 0` determinizm garantisi değil:** Aynı girdi, aynı modelde bir koşuda geçip bir sonrakinde düşebildi (ör. `w: 400` döndü). Bu yüzden boyut önerisi artık reddedilmiyor, ızgaraya sığdırılıyor; düzenlemede modelin unuttuğu alanlar mevcut kutudan korunuyor.
- **Hakem düzeltmesi:** İlk hakem "Istanbul" ile "İstanbul"u farklı sayıyordu; ikisi de hava durumu aramasında aynı şehri bulduğu için karşılaştırma artık büyük/küçük harf ve aksan duyarsız.
- **Model seçimi ölçülerek yapıldı:** `gemini-flash-latest` istekleri 30 sn'yi aştığı için elendi.

Ekran görüntüsü testi platforma bağlıdır (fontlar): altın PNG Windows'ta üretildi (`*-win32.png`). Altın dosyalar yalnızca bilinçli bir değişiklikte güncellenir.

## Sorgu başına maliyet

Ölçülen: bir istek ≈ **550 giriş + ≈ 70 çıkış token** (Gemini `usageMetadata`). Gemini Flash-Lite ücretsiz katmanında **0 $**. Yedek Qwen yalnızca Gemini düşerse çağrılır; geliştirme sırasındaki tüm Qwen denemelerinin toplamı OpenRouter'da **≈ 0,0008 $** göründü, yani istek başına binde bir doların altında.

## Kurulum

```bash
npm install
cp .env.example .env    # anahtarları doldur
npm run dev             # http://localhost:5173  (api/intent.ts de aynı sunucuda çalışır)
```

- **Supabase:** yeni proje → SQL Editor'de [supabase/schema.sql](supabase/schema.sql) → Project Settings › API'den URL ve `anon` anahtarı `.env` dosyasına.
- **Anahtarsız deneme:** `.env` içinde `VITE_STORE=local` → kullanıcı adıyla yerel oturum, tuval tarayıcıda saklanır.
- **Testler:** `npm test` · `npx playwright install chromium && npm run test:e2e` · `npm run eval` (anahtar gerekir)
- **Vercel:** depoyu içe aktar, `.env.example` içindeki adları Environment Variables'a gir.

`.env` dosyası `.gitignore`'da; repoda anahtar yok. Supabase `anon` anahtarı tasarım gereği tarayıcıya gider, verileri RLS korur.
