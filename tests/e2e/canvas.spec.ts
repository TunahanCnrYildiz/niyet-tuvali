import { expect, test, type Page } from "@playwright/test";
import type { Widget } from "../../src/shared/schema.js";

// Scripted "model": intent text -> widget. Keeps the e2e run deterministic and free.
const ANSWERS: [RegExp, Widget][] = [
  [/ilerleme/i, { type: "countdown", title: "Final sınavı", target: "2027-01-15T09:00", start: "2026-12-18T10:00", showProgress: true, accent: "rose" }],
  [/final/i, { type: "countdown", title: "Final sınavı", target: "2027-01-15T09:00", showProgress: false, accent: "rose" }],
  [/yapılacak/i, { type: "todo", title: "Bugün", items: [{ text: "Market", done: false }, { text: "Spor", done: false }, { text: "Rapor", done: false }], accent: "blue" }],
  [/hava/i, { type: "weather", title: "İstanbul", city: "İstanbul", accent: "blue" }],
  [/tokyo/i, { type: "clock", title: "Tokyo", timezone: "Asia/Tokyo", showSeconds: false, accent: "violet" }],
  [/uyku/i, { type: "chart", title: "Uyku saatleri", kind: "bar", labels: ["Pzt", "Sal", "Çar", "Per", "Cum"], values: [6, 7, 5, 8, 7], accent: "green" }],
  [/kısayol/i, { type: "link", title: "Kısayollar", links: [{ label: "GitHub", url: "https://github.com" }, { label: "YouTube", url: "https://www.youtube.com" }], accent: "slate" }],
  [/.*/, { type: "note", title: "Not", text: "Annemi akşam ara", accent: "amber" }],
];

async function mockNetwork(page: Page) {
  await page.route("**/api/intent", async (route) => {
    const { intent } = route.request().postDataJSON() as { intent: string };
    const widget = ANSWERS.find(([re]) => re.test(intent))![1];
    await route.fulfill({ json: { ok: true, widget, source: "gemini", ms: 5 } });
  });
  await page.route("https://geocoding-api.open-meteo.com/**", (route) =>
    route.fulfill({ json: { results: [{ name: "İstanbul", latitude: 41.01, longitude: 28.97, country: "Türkiye" }] } }),
  );
  await page.route("https://api.open-meteo.com/**", (route) =>
    route.fulfill({ json: { current: { temperature_2m: 9.4, weather_code: 3 }, daily: { temperature_2m_max: [12], temperature_2m_min: [6] } } }),
  );
}

async function login(page: Page, name: string) {
  await page.goto("/");
  await page.getByLabel("Kullanıcı adı").fill(name);
  await page.getByRole("button", { name: "Giriş yap" }).click();
}

async function ask(page: Page, intent: string, answer: "Evet" | "Hayır") {
  await page.getByLabel("Niyetin").fill(intent);
  await page.getByLabel("Niyetin").press("Enter");
  const preview = page.getByTestId("preview");
  await expect(preview).toBeVisible();
  await preview.getByRole("button", { name: answer }).click();
  await expect(preview).toHaveCount(0);
}

const boxes = (page: Page) => page.locator("section.box:not(.preview)");

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-12-18T10:00:00+03:00"));
  await mockNetwork(page);
});

test("Z1–Z7: empty canvas, preview + confirm, move, resize, improve, delete, survive reload", async ({ page }) => {
  await login(page, "ayse");
  await expect(page.getByText("Tuvalin boş.")).toBeVisible(); // Z2
  await expect(boxes(page)).toHaveCount(0);
  await page.screenshot({ path: "docs/bos-tuval.png" });

  await ask(page, "Final sınavıma geri sayım koy, 15 Ocak 09:00", "Evet"); // Z3, Z4
  await ask(page, "Bugünkü yapılacaklarım: market, spor, rapor", "Evet");
  await ask(page, "Bir şey yaz", "Hayır"); // Z4: "Hayır" leaves nothing behind
  await expect(boxes(page)).toHaveCount(2);
  await ask(page, "İstanbul hava durumu", "Evet");
  await ask(page, "Tokyo saati", "Evet");
  await ask(page, "Bu haftaki uyku grafiği", "Evet");
  await expect(boxes(page)).toHaveCount(5);

  // Z5: drag the countdown by its header, then resize it from the corner handle.
  const countdown = boxes(page).filter({ hasText: "Final sınavı" });
  const before = (await countdown.boundingBox())!;
  const head = countdown.locator(".box-head h2");
  const h = (await head.boundingBox())!;
  await page.mouse.move(h.x + 20, h.y + 8);
  await page.mouse.down();
  await page.mouse.move(h.x + 20, h.y + 330, { steps: 12 });
  await page.mouse.up();
  const moved = (await countdown.boundingBox())!;
  expect(moved.y).toBeGreaterThan(before.y + 200);

  const handle = countdown.locator(".react-resizable-handle");
  const r = (await handle.boundingBox())!;
  await page.mouse.move(r.x + r.width / 2, r.y + r.height / 2);
  await page.mouse.down();
  await page.mouse.move(r.x + 200, r.y + 60, { steps: 12 });
  await page.mouse.up();
  const resized = (await countdown.boundingBox())!;
  expect(resized.width).toBeGreaterThan(moved.width + 100);

  // Z6: improve the countdown, then delete the clock.
  await countdown.hover();
  await countdown.getByRole("button", { name: /iyileştir/ }).click();
  await ask(page, "geri sayıma ilerleme çubuğu ekle", "Evet");
  await expect(countdown.getByRole("progressbar")).toBeVisible();

  const clock = boxes(page).filter({ hasText: "Tokyo" });
  await clock.hover();
  await clock.getByRole("button", { name: "Tokyo kutusunu sil" }).click();
  await clock.getByRole("button", { name: "Tokyo kutusunu silmeyi onayla" }).click();
  await expect(boxes(page)).toHaveCount(4);
  await page.mouse.move(5, 5);
  await page.screenshot({ path: "docs/dolu-tuval.png" });

  // Z7: same boxes, same place, same size after a reload and after signing in again.
  const snapshot = async () => (await boxes(page).evaluateAll((els) => els.map((e) => e.getAttribute("aria-label") + "@" + (e as HTMLElement).style.transform + "/" + (e as HTMLElement).style.width + "x" + (e as HTMLElement).style.height))).sort();
  const layoutBefore = await snapshot();
  await page.reload();
  await expect(boxes(page)).toHaveCount(4);
  expect(await snapshot()).toEqual(layoutBefore);
  await expect(countdown.getByRole("progressbar")).toBeVisible();

  await page.getByRole("button", { name: "Çıkış" }).click();
  await login(page, "ayse");
  await expect(boxes(page)).toHaveCount(4);
  expect(await snapshot()).toEqual(layoutBefore);
});

test("Z1: another user sees an empty canvas of their own", async ({ page }) => {
  await login(page, "ayse");
  await ask(page, "not al", "Evet");
  await page.getByRole("button", { name: "Çıkış" }).click();
  await login(page, "mehmet");
  await expect(page.getByText("Tuvalin boş.")).toBeVisible();
});

test("Z9: API failure, timeout and a broken widget never crash the page", async ({ page }) => {
  await login(page, "hata");
  await page.unroute("**/api/intent");
  await page.route("**/api/intent", (route) => route.fulfill({ status: 500, body: "<html>Internal Server Error</html>" }));
  await page.getByLabel("Niyetin").fill("İstanbul hava durumu");
  await page.getByLabel("Niyetin").press("Enter");
  await expect(page.getByRole("alert")).toContainText("ulaşılamıyor");

  await page.unroute("**/api/intent");
  await page.route("**/api/intent", (route) => route.abort("connectionrefused"));
  await page.getByLabel("Niyetin").press("Enter");
  await expect(page.getByRole("alert")).toContainText("Sunucuya ulaşılamadı");

  await page.unroute("**/api/intent");
  await page.route("**/api/intent", (route) => route.fulfill({ json: { ok: false, code: "invalid_output", message: "Yapay zekâ bozuk bir kutu tarifi döndürdü, tuvale koymadım. Bir kez daha dener misin?" } }));
  await page.getByLabel("Niyetin").press("Enter");
  await expect(page.getByRole("alert")).toContainText("bozuk");
  await expect(page.getByTestId("preview")).toHaveCount(0);

  // A stored row that no longer matches the schema is skipped, the rest of the canvas still loads.
  await page.evaluate(() =>
    localStorage.setItem(
      "niyet-tuvali:canvas:hata",
      JSON.stringify([
        { id: "a", spec: { type: "clock", title: "Bozuk", timezone: "Mars/Olympus" }, x: 0, y: 0, w: 3, h: 3 },
        { id: "b", spec: { type: "note", title: "Sağlam", text: "ok", accent: "slate" }, x: 3, y: 0, w: 3, h: 3 },
      ]),
    ),
  );
  await page.reload();
  await expect(boxes(page)).toHaveCount(1);
  await expect(page.getByText("Sağlam")).toBeVisible();
});

test("narrow screen: one full-width column in reading order, layout untouched", async ({ page }) => {
  await login(page, "mobil");
  await ask(page, "Final sınavıma geri sayım koy, 15 Ocak 09:00", "Evet");
  await ask(page, "Tokyo saatini göster", "Evet");
  const saved = await page.evaluate(() => localStorage.getItem("niyet-tuvali:canvas:mobil"));

  await page.setViewportSize({ width: 375, height: 812 });
  await expect(async () => {
    const rects = await boxes(page).evaluateAll((els) => els.map((e) => e.getBoundingClientRect().toJSON() as DOMRect));
    expect(rects).toHaveLength(2);
    for (const r of rects) expect(r.width).toBeGreaterThan(330); // full width, not a 12th of the screen
    expect(rects[1].top).toBeGreaterThanOrEqual(rects[0].bottom); // stacked, no overlap
  }).toPass();
  // The intent bar fits the phone screen.
  const bar = await page.getByRole("button", { name: "Oluştur" }).boundingBox();
  expect(bar!.x + bar!.width).toBeLessThanOrEqual(375);
  // Viewing on a phone never rewrites the saved desktop layout.
  expect(await page.evaluate(() => localStorage.getItem("niyet-tuvali:canvas:mobil"))).toBe(saved);
});
