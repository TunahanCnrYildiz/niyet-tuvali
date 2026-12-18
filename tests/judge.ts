// Test oracle for the golden set: compares one pipeline response with a case's expectation.
import type { IntentResponse, Widget } from "../src/shared/schema.js";
import golden from "./golden.json" with { type: "json" };

export type GoldenCase = {
  id: string;
  tag: string;
  intent: string;
  current?: Widget;
  widget?: Widget;
  expect: {
    type?: Widget["type"];
    fields?: Record<string, unknown>;
    minItems?: number;
    minLinks?: number;
    error?: string[];
    orType?: Widget["type"][];
  };
};

export const GOLDEN = golden as unknown as { now: string; cases: GoldenCase[] };

// Strings compare case- and diacritic-insensitively: "Istanbul" and "İstanbul" name the same city for the weather lookup.
const norm = (v: unknown) =>
  typeof v === "string"
    ? v.toLocaleLowerCase("tr-TR").normalize("NFD").replace(/\p{M}/gu, "").replace(/ı/g, "i").trim()
    : JSON.stringify(v);

export function judge(c: GoldenCase, res: IntentResponse): { pass: boolean; why: string } {
  const e = c.expect;
  if (!res.ok) {
    if (e.error?.includes(res.code)) return { pass: true, why: `beklenen hata: ${res.code}` };
    return { pass: false, why: `hata: ${res.code}` };
  }
  const w = res.widget as Record<string, unknown> & Widget;
  if (e.error && !e.orType?.includes(w.type)) return { pass: false, why: `hata beklenirken kutu geldi: ${w.type}` };
  if (e.orType?.includes(w.type)) return { pass: true, why: `kabul edilen alternatif: ${w.type}` };
  if (w.type !== e.type) return { pass: false, why: `tip ${w.type}, beklenen ${e.type}` };
  for (const [key, want] of Object.entries(e.fields ?? {})) {
    if (norm(w[key]) !== norm(want)) return { pass: false, why: `${key}=${JSON.stringify(w[key])}, beklenen ${JSON.stringify(want)}` };
  }
  if (e.minItems && (w.type !== "todo" || w.items.length < e.minItems)) return { pass: false, why: "madde sayısı az" };
  if (e.minLinks && (w.type !== "link" || w.links.length < e.minLinks)) return { pass: false, why: "bağlantı sayısı az" };
  return { pass: true, why: "ok" };
}
