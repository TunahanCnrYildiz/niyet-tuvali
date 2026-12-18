// Single source of truth for the widget catalog. Used by the browser, the API and the tests.
import { z } from "zod";

export const WIDGET_TYPES = ["note", "todo", "countdown", "clock", "link", "weather", "chart"] as const;
export type WidgetType = (typeof WIDGET_TYPES)[number];

export const ACCENTS = ["slate", "blue", "green", "amber", "rose", "violet"] as const;

const title = z.string().trim().min(1).max(60);
const LOCAL_DATETIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;

const base = {
  title,
  accent: z.enum(ACCENTS).default("slate"),
  w: z.number().int().min(2).max(12).optional(),
  h: z.number().int().min(2).max(8).optional(),
};

const isTimeZone = (tz: string) => {
  try {
    new Intl.DateTimeFormat("en", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
};

export const NoteWidget = z.object({ type: z.literal("note"), ...base, text: z.string().trim().min(1).max(600) });

export const TodoWidget = z.object({
  type: z.literal("todo"),
  ...base,
  items: z
    .array(z.object({ text: z.string().trim().min(1).max(80), done: z.boolean().default(false) }))
    .min(1)
    .max(12),
});

export const CountdownWidget = z
  .object({
    type: z.literal("countdown"),
    ...base,
    target: z.string().regex(LOCAL_DATETIME),
    start: z.string().regex(LOCAL_DATETIME).optional(),
    showProgress: z.boolean().default(false),
  })
  .refine((w) => !w.start || w.start < w.target, { message: "start must be before target" });

export const ClockWidget = z.object({
  type: z.literal("clock"),
  ...base,
  timezone: z.string().refine(isTimeZone, "unknown IANA time zone"),
  showSeconds: z.boolean().default(false),
});

const httpsUrl = z
  .string()
  .trim()
  .max(300)
  .refine((u) => {
    try {
      return new URL(u).protocol === "https:";
    } catch {
      return false;
    }
  }, "only https:// links");

export const LinkWidget = z.object({
  type: z.literal("link"),
  ...base,
  links: z.array(z.object({ label: z.string().trim().min(1).max(40), url: httpsUrl })).min(1).max(8),
});

export const WeatherWidget = z.object({ type: z.literal("weather"), ...base, city: z.string().trim().min(2).max(60) });

export const ChartWidget = z
  .object({
    type: z.literal("chart"),
    ...base,
    kind: z.enum(["bar", "line"]).default("bar"),
    labels: z.array(z.string().trim().min(1).max(20)).min(2).max(12),
    values: z.array(z.number().finite()).min(2).max(12),
  })
  .refine((w) => w.labels.length === w.values.length, { message: "labels and values differ in length" });

export const Widget = z.discriminatedUnion("type", [
  NoteWidget,
  TodoWidget,
  CountdownWidget,
  ClockWidget,
  LinkWidget,
  WeatherWidget,
  ChartWidget,
]);
export type Widget = z.infer<typeof Widget>;

/** Default size per type when the model does not suggest one. */
export const DEFAULT_SIZE: Record<WidgetType, { w: number; h: number }> = {
  note: { w: 3, h: 3 },
  todo: { w: 3, h: 4 },
  countdown: { w: 4, h: 3 },
  clock: { w: 3, h: 3 },
  link: { w: 3, h: 3 },
  weather: { w: 3, h: 3 },
  chart: { w: 5, h: 4 },
};

export const IntentRequest = z.object({
  intent: z.string(),
  now: z.string().regex(LOCAL_DATETIME),
  current: Widget.nullable().default(null),
});
export type IntentRequest = z.infer<typeof IntentRequest>;

export type ErrorCode = "empty" | "too_long" | "blocked" | "not_a_widget" | "invalid_output" | "upstream" | "bad_request";
export type Source = "gemini" | "openrouter" | "kural";

export type IntentResponse =
  | { ok: true; widget: Widget; source: Source; ms: number }
  | { ok: false; code: ErrorCode; message: string };

/** Turkish, user-facing messages (Z9). */
export const ERROR_MESSAGES: Record<ErrorCode, string> = {
  empty: "Bir şey yazmadın. Örneğin: \"Final sınavıma geri sayım koy\".",
  too_long: "İstek çok uzun. 300 karakterin altında, tek bir kutu için yaz.",
  blocked: "Bu istek bir kutu tarifi gibi görünmüyor, çalıştırmadım.",
  not_a_widget: "Bunu bir kutuya çeviremedim. Not, yapılacaklar, geri sayım, saat, bağlantı, hava durumu ya da grafik isteyebilirsin.",
  invalid_output: "Yapay zekâ bozuk bir kutu tarifi döndürdü, tuvale koymadım. Bir kez daha dener misin?",
  upstream: "Yapay zekâ servisine şu an ulaşılamıyor. Biraz sonra tekrar dene.",
  bad_request: "İstek okunamadı. Sayfayı yenileyip tekrar dene.",
};
