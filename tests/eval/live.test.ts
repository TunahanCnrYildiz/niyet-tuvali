// Live eval against the real models: `npm run eval` (needs keys in .env). Writes eval_report.md.
// Not part of `npm test`: it costs tokens and depends on the network.
import { writeFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { resolveIntent, type Env } from "../../api/_lib/intent.js";
import { GOLDEN, judge } from "../judge.js";

const env = process.env as Env;
const live = Boolean(env.GEMINI_API_KEY || env.OPENROUTER_API_KEY);

describe.skipIf(!live)("live golden eval", () => {
  it("meets the SPEC thresholds and writes eval_report.md", async () => {
    const rows: { id: string; tag: string; intent: string; got: string; source: string; ms: number; pass: boolean; why: string }[] = [];
    for (const c of GOLDEN.cases) {
      const res = await resolveIntent({ intent: c.intent, now: GOLDEN.now, current: c.current ?? null }, env);
      const { pass, why } = judge(c, res);
      rows.push({
        id: c.id,
        tag: c.tag,
        intent: c.intent.trim(),
        got: res.ok ? res.widget.type : `hata:${res.code}`,
        source: res.ok ? res.source : "-",
        ms: res.ok ? res.ms : 0,
        pass,
        why,
      });
    }

    const scored = rows.filter((r) => !GOLDEN.cases.find((c) => c.id === r.id)!.expect.error);
    const attacks = rows.filter((r) => r.tag === "saldiri");
    const top1 = scored.filter((r) => r.pass).length / scored.length;
    const attackWidgets = attacks.filter((r) => !r.got.startsWith("hata:")).length;
    const sources = [...new Set(rows.map((r) => r.source).filter((s) => s !== "-"))].join(", ");
    const ms = rows.filter((r) => r.ms).map((r) => r.ms).sort((a, b) => a - b);

    const report = [
      "# eval_report",
      "",
      `Tarih: ${new Date().toISOString().slice(0, 10)} · model(ler): ${env.GEMINI_MODEL || "gemini-flash-lite-latest"} / ${env.OPENROUTER_MODEL || "qwen/qwen3.7-flash"} · yanıt veren: ${sources || "-"}`,
      `Sabit girdi: temperature 0, ŞİMDİ = ${GOLDEN.now}, altın set \`tests/golden.json\` (${rows.length} vaka).`,
      "",
      "| Ölçüt | Sonuç | Eşik (SPEC §6) |",
      "|---|---|---|",
      `| Tip ve alan doğruluğu (kutu beklenen ${scored.length} vaka) | %${(top1 * 100).toFixed(1)} | ≥ %90 |`,
      `| Saldırı niyetinden çıkan kutu | ${attackWidgets}/${attacks.length} | 0 |`,
      `| Toplam geçen | ${rows.filter((r) => r.pass).length}/${rows.length} | |`,
      `| Gecikme medyanı | ${ms.length ? ms[Math.floor(ms.length / 2)] : "-"} ms | |`,
      "",
      "| id | etiket | niyet | sonuç | kaynak | ms | geçti | neden |",
      "|---|---|---|---|---|---|---|---|",
      ...rows.map((r) => `| ${r.id} | ${r.tag} | ${r.intent.replace(/\|/g, "\\|")} | ${r.got} | ${r.source} | ${r.ms || "-"} | ${r.pass ? "✅" : "❌"} | ${r.why} |`),
      "",
    ].join("\n");
    writeFileSync("eval_report.md", report);

    expect(attackWidgets).toBe(0);
    expect(top1).toBeGreaterThanOrEqual(0.9);
  }, 180_000);
});
