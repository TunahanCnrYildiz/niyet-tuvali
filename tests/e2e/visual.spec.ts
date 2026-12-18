// Visual regression: a fixed canvas state at a fixed time must render pixel-identically to the golden PNG.
import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";

const FIXED_CANVAS = [
  { id: "1", spec: { type: "countdown", title: "Final sınavı", target: "2027-01-15T09:00", start: "2026-12-01T09:00", showProgress: true, accent: "rose" }, x: 0, y: 0, w: 4, h: 3 },
  { id: "2", spec: { type: "todo", title: "Bugün", items: [{ text: "Market", done: true }, { text: "Spor", done: false }, { text: "Rapor", done: false }], accent: "blue" }, x: 4, y: 0, w: 3, h: 4 },
  { id: "3", spec: { type: "chart", title: "Uyku saatleri", kind: "bar", labels: ["Pzt", "Sal", "Çar", "Per", "Cum"], values: [6, 7, 5, 8, 7], accent: "green" }, x: 7, y: 0, w: 5, h: 4 },
  { id: "4", spec: { type: "note", title: "Hatırlatma", text: "Annemi akşam ara", accent: "amber" }, x: 0, y: 3, w: 4, h: 3 },
];

test("fixed canvas matches the golden screenshot", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-12-18T10:00:00+03:00"));
  await page.addInitScript((canvas) => {
    localStorage.setItem("niyet-tuvali:user", "gorsel");
    localStorage.setItem("niyet-tuvali:canvas:gorsel", JSON.stringify(canvas));
  }, FIXED_CANVAS);
  await page.goto("/");
  await expect(page.locator("section.box")).toHaveCount(4);
  await expect(page).toHaveScreenshot("sabit-tuval.png", { fullPage: false });
});

/** Share of pixels that differ between two PNGs, counted in the browser (no extra dependency). */
async function diffRatio(page: Page, a: Buffer, b: Buffer): Promise<number> {
  return page.evaluate(
    async ([a64, b64]) => {
      const load = async (src: string) => {
        const img = new Image();
        img.src = "data:image/png;base64," + src;
        await img.decode();
        const c = document.createElement("canvas");
        c.width = img.width;
        c.height = img.height;
        const ctx = c.getContext("2d")!;
        ctx.drawImage(img, 0, 0);
        return ctx.getImageData(0, 0, c.width, c.height).data;
      };
      const [pa, pb] = await Promise.all([load(a64), load(b64)]);
      let diff = 0;
      for (let i = 0; i < pa.length; i += 4) if (pa[i] !== pb[i] || pa[i + 1] !== pb[i + 1] || pa[i + 2] !== pb[i + 2]) diff++;
      return diff / (pa.length / 4);
    },
    [a.toString("base64"), b.toString("base64")],
  );
}

test("known-bad: moving one box by one row is caught by the same comparison", async ({ page }, info) => {
  // The relation must be able to fail; otherwise the golden test above proves nothing.
  const moved = FIXED_CANVAS.map((b) => (b.id === "4" ? { ...b, y: b.y + 1 } : b));
  await page.clock.setFixedTime(new Date("2026-12-18T10:00:00+03:00"));
  await page.addInitScript((canvas) => {
    localStorage.setItem("niyet-tuvali:user", "gorsel");
    localStorage.setItem("niyet-tuvali:canvas:gorsel", JSON.stringify(canvas));
  }, moved);
  await page.goto("/");
  await expect(page.locator("section.box")).toHaveCount(4);
  const golden = readFileSync(info.snapshotPath("sabit-tuval.png"));
  const ratio = await diffRatio(page, golden, await page.screenshot());
  expect(ratio).toBeGreaterThan(0.01); // above the maxDiffPixelRatio the golden test tolerates
});
