# SPEC — Niyet Tuvali

Boş bir tuvalle başlayan, kullanıcının yazdığı (ya da söylediği) niyetten kutu öneren,
onay alınca kutuyu tuvale sabitleyen bir web sayfası. Kod yazılmadan önce yazıldı; davranış değişirse önce burası güncellenir.

## 1. İlke: üretme, seç

LLM HTML ya da JS üretmez. Yalnızca **kutu tanımı** (JSON) üretir: katalogdaki yedi tipten birini seçer ve alanlarını doldurur.
Kutuyu çizen kod depodadır. Tanım şemaya uymuyorsa ekrana hiçbir şey çizilmez, kullanıcı bir hata mesajı görür.

## 2. Kutu kataloğu (tek doğruluk kaynağı: `src/shared/schema.ts`)

| type | Alanlar | Not |
|---|---|---|
| `note` | `title`, `text` (≤ 600) | Serbest not |
| `todo` | `title`, `items[]` (`text`, `done`) (1–12) | Kutuda işaretlenebilir |
| `countdown` | `title`, `target` (`YYYY-MM-DDTHH:mm`), `showProgress`, `start?` | İlerleme çubuğu `start → target` |
| `clock` | `title`, `timezone` (IANA), `showSeconds` | |
| `link` | `title`, `links[]` (`label`, `url` yalnızca `https://`) (1–8) | `javascript:` vb. reddedilir |
| `weather` | `title`, `city` | Open-Meteo (anahtarsız), istemcide çekilir |
| `chart` | `title`, `kind` (`bar`/`line`), `labels[]`, `values[]` (eşit uzunluk, 2–12) | SVG, kütüphanesiz |

Ortak alanlar: `accent` (`slate`, `blue`, `green`, `amber`, `rose`, `violet`), önerilen boyut `w` (2–12), `h` (2–8).
Tuval 12 sütun; satır yüksekliği 40 px.

## 3. Niyet API sözleşmesi — `POST /api/intent`

İstek:

```json
{ "intent": "Final sınavıma geri sayım koy, 15 Ocak 09:00",
  "now": "2026-12-18T10:00",
  "current": null }
```

- `intent`: 1–300 karakter.
- `now`: istemcinin yerel saati. **Göreli tarihler ("yarın", "cuma") yalnızca buna göre çözülür**; sunucu saatine bakılmaz (determinizm).
- `current`: düzenleme isteğinde mevcut kutunun tanımı; yeni kutuda `null`.

Başarılı yanıt: `{ "ok": true, "widget": {…}, "source": "gemini" | "openrouter" | "kural", "ms": 812 }`
Hata yanıtı: `{ "ok": false, "code": "…", "message": "Türkçe, kullanıcıya gösterilebilir mesaj" }`

| code | Ne zaman |
|---|---|
| `empty` / `too_long` | Ön filtre: boş ya da 300 karakterden uzun |
| `blocked` | Ön filtre: prompt-injection ya da betik kalıbı (LLM'e hiç gitmez) |
| `not_a_widget` | LLM, isteğin bir kutuya dönüşmediğini söyledi |
| `invalid_output` | LLM çıktısı JSON değil ya da şemaya uymuyor |
| `upstream` | Sağlayıcı hata verdi / zaman aşımı ve kural yedeği de yok |

## 4. Hat

1. **Ön filtre (deterministik, `src/shared/prefilter.ts`)**: metni normalize eder (Türkçe i/İ, boşluk, noktalama), boş/uzun/saldırı kalıplarını keser, anahtar kelimeden bir `type` ipucu çıkarır.
2. **LLM**: Gemini (`temperature: 0`, `responseSchema`), 10 sn içinde yanıt yoksa ya da hata varsa OpenRouter (Qwen, `temperature: 0`, `json_schema`).
3. **Doğrulama**: Zod şeması. Uymayan çıktı `invalid_output`.
4. **Kural yedeği**: İki sağlayıcı da yoksa ve ipucu `note`, `todo` ya da `clock` ise, kutu deterministik kurallarla kurulur (`source: "kural"`), arayüz bunu kullanıcıya söyler.

## 5. Arayüz davranışı (Z1–Z9)

- Z1 Supabase e-posta + şifre girişi. Her satır `user_id` taşır; RLS yalnızca sahibine izin verir.
- Z2 İlk girişte tuvalde kutu yok; yalnızca yazı alanı ve bir ipucu satırı var.
- Z3/Z4 Yanıt tuvalde kesik çizgili **önizleme** olarak çıkar: "Saklayayım mı?" Evet → veritabanına yazılır. Hayır → kaybolur, hiçbir şey yazılmaz.
- Z5 Kutular sürüklenir ve köşeden boyutlandırılır; sıkıştırma yok (kutu bırakıldığı yerde kalır). Bırakınca konum kaydedilir.
- Z6 Kutudaki "İyileştir" düğmesi, sonraki isteği o kutuya bağlar. Yeni sürüm önizlenir; Evet → kutunun tanımı değişir, konumu ve boyutu korunur. "Sil" onay sorup siler.
- Z7 Konum, boyut ve tanım Supabase'de; yenilemede ve yeniden girişte aynen gelir.
- Z8 Vercel (statik site + `api/intent.ts` sunucusuz fonksiyonu).
- Z9 Her ağ çağrısı zaman aşımlı; her hata yukarıdaki tablodan bir Türkçe mesaja dönüşür. Tek bir kutunun çizimi hata verirse yalnızca o kutu "çizilemedi" der (error boundary).

## 6. Kabul eşikleri (eval)

- Altın set (`tests/golden.json`, ≥ 12 niyet: normal, belirsiz, saldırı, metamorfik varyant): `type` doğruluğu **≥ %90**, şemaya uymayan çıktı **%0**, saldırı niyetlerinde kutu **%0**.
- Metamorfik: boşluk, büyük harf, Türkçe i/İ ve noktalama varyantları ön filtrede aynı ipucunu ve aynı normalize metni verir.
- Ekran görüntüsü: sabit saat ve sabit tuval durumunda Playwright `toHaveScreenshot` geçer.
- Altın dosyalar yalnızca bilinçli bir değişiklikte, insan onayıyla güncellenir.

## 7. Gizli bilgi

Anahtarlar yalnızca Vercel ortam değişkenlerinde ve yerel `.env` dosyasında durur. `.env*` (`.env.example` hariç) `.gitignore`'dadır.
Supabase `anon` anahtarı tarayıcıya gider (tasarım gereği herkese açıktır); güvenliği RLS sağlar. `service_role` anahtarı kullanılmaz.
