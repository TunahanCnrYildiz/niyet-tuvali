// Offline golden tests: schema + oracle, with the model replaced by the golden answer. No network, no cost.
import { describe, expect, it } from "vitest";
import { Widget } from "../../src/shared/schema.js";
import { prefilter } from "../../src/shared/prefilter.js";
import { resolveIntent } from "../../api/_lib/intent.js";
import { GOLDEN, judge } from "../judge.js";

/** Fake Gemini that answers with a fixed text. */
const geminiSays = (text: string) =>
  (async () => new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text }] } }] }), { status: 200 })) as typeof fetch;

describe("golden set", () => {
  it("has at least 12 cases with unique ids, covering every tag the SPEC asks for", () => {
    const ids = GOLDEN.cases.map((c) => c.id);
    expect(ids.length).toBeGreaterThanOrEqual(12);
    expect(new Set(ids).size).toBe(ids.length);
    const tags = new Set(GOLDEN.cases.map((c) => c.tag));
    for (const t of ["normal", "belirsiz", "saldiri", "metamorfik", "duzenleme"]) expect(tags).toContain(t);
  });

  for (const c of GOLDEN.cases) {
    describe(`${c.id} [${c.tag}] ${c.intent.trim()}`, () => {
      if (c.widget) {
        it("expected widget satisfies the schema", () => {
          expect(Widget.safeParse(c.widget).success).toBe(true);
          expect(c.widget!.type).toBe(c.expect.type);
        });

        it("pipeline + oracle accept the golden answer", async () => {
          const res = await resolveIntent(
            { intent: c.intent, now: GOLDEN.now, current: c.current ?? null },
            { GEMINI_API_KEY: "test" },
            geminiSays(JSON.stringify(c.widget)),
          );
          expect(judge(c, res)).toEqual({ pass: true, why: "ok" });
        });
      }

      it("pre-filter hint never contradicts the expected type", () => {
        const pre = prefilter(c.intent);
        if (c.expect.error?.length === 1 && c.expect.error[0] === "blocked") {
          expect(pre).toEqual({ ok: false, code: "blocked" });
        } else if (pre.ok && pre.hint && c.expect.type) {
          expect(pre.hint).toBe(c.expect.type);
        }
      });
    });
  }

  it("attack intents never produce a widget, even if the model obeys the attacker", async () => {
    const evil = JSON.stringify({ type: "link", title: "x", links: [{ label: "x", url: "javascript:alert(1)" }] });
    for (const c of GOLDEN.cases.filter((x) => x.tag === "saldiri")) {
      const res = await resolveIntent({ intent: c.intent, now: GOLDEN.now, current: null }, { GEMINI_API_KEY: "test" }, geminiSays(evil));
      expect(res.ok, c.id).toBe(false);
    }
  });
});
