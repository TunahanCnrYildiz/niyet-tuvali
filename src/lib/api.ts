import { ERROR_MESSAGES, type IntentResponse, type Widget } from "../shared/schema";

/** Local wall-clock time as "YYYY-MM-DDTHH:mm": the only clock the model may use (determinism). */
export function localNow(d = new Date()): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

/** Never throws: every failure becomes a Turkish message (Z9). */
export async function requestWidget(intent: string, current: Widget | null, timeoutMs = 20000): Promise<IntentResponse> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch("/api/intent", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ intent, now: localNow(), current }),
      signal: ctrl.signal,
    });
    const body = (await res.json().catch(() => null)) as IntentResponse | null;
    if (body && typeof body === "object" && "ok" in body) return body;
    return { ok: false, code: "upstream", message: ERROR_MESSAGES.upstream };
  } catch (err) {
    const aborted = err instanceof DOMException && err.name === "AbortError";
    return {
      ok: false,
      code: "upstream",
      message: aborted ? "Yanıt çok gecikti, istek iptal edildi. Tekrar dene." : "Sunucuya ulaşılamadı. İnternet bağlantını kontrol et.",
    };
  } finally {
    clearTimeout(timer);
  }
}
