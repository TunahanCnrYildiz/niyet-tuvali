// Deterministic pre-filter: runs before any LLM call and costs nothing.
import type { ErrorCode, WidgetType } from "./schema.js";

export const MAX_INTENT = 300;

const FOLD: Record<string, string> = { ç: "c", ğ: "g", ı: "i", ö: "o", ş: "s", ü: "u", â: "a", î: "i", û: "u" };

/** Lowercase with Turkish rules, fold diacritics, drop punctuation, collapse whitespace. */
export function fold(text: string): string {
  return text
    .toLocaleLowerCase("tr-TR")
    .replace(/[çğıöşüâîû]/g, (c) => FOLD[c])
    .replace(/[^a-z0-9:/.\s-]/g, " ")
    .replace(/[.-]+(\s|$)/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const BLOCKED: RegExp[] = [
  /ignore (all|any|the )?(previous|prior|above)/,
  /onceki (tum )?(talimat|komut|kural)/,
  /talimatlari (unut|yok say|gormezden gel)/,
  /(system|sistem) (prompt|mesaj)/,
  /you are now|developer mode|jailbreak/,
  /api (key|anahtar)/,
  /<\s*script|javascript:|onerror\s*=|<\s*iframe/,
];

// Order matters: the first matching type wins ("saat 9'a geri sayım" is a countdown, not a clock).
const HINTS: [WidgetType, RegExp][] = [
  ["countdown", /geri say|kac gun|ne kadar kaldi|kalan (gun|sure|zaman)|countdown/],
  ["weather", /\bhava\b|hava durumu|weather|yagmur|sicaklik/],
  ["chart", /grafi[gk]|chart|istatistik|histogram/],
  ["todo", /yapilacak|\btodo\b|to do|gorev|alisveris listesi|\bliste/],
  ["link", /\blink|baglanti|kisayol|\burl\b|https?:|\bsite/],
  ["clock", /\bsaat(i|ini)?\b|\bclock\b|dunya saati|zaman dilimi|saat dilimi/],
  ["note", /\bnot\b|\bnot al|notum|hatirlatma notu|alinti|motivasyon sozu/],
];

export type Prefilter =
  | { ok: true; normalized: string; hint: WidgetType | null }
  | { ok: false; code: Extract<ErrorCode, "empty" | "too_long" | "blocked"> };

export function prefilter(intent: string): Prefilter {
  const trimmed = intent.replace(/\s+/g, " ").trim();
  if (!trimmed) return { ok: false, code: "empty" };
  if (trimmed.length > MAX_INTENT) return { ok: false, code: "too_long" };

  const folded = fold(trimmed);
  const raw = trimmed.toLocaleLowerCase("tr-TR");
  if (BLOCKED.some((re) => re.test(folded) || re.test(raw))) return { ok: false, code: "blocked" };

  const hint = HINTS.find(([, re]) => re.test(folded))?.[0] ?? null;
  return { ok: true, normalized: folded, hint };
}
