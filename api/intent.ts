// Vercel serverless function: POST /api/intent. Keys stay here, never reach the browser.
import { IntentRequest, ERROR_MESSAGES } from "../src/shared/schema.js";
import { resolveIntent } from "./_lib/intent.js";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json; charset=utf-8" } });

export async function handleIntent(raw: string): Promise<{ status: number; body: unknown }> {
  if (raw.length > 8000) return { status: 413, body: { ok: false, code: "too_long", message: ERROR_MESSAGES.too_long } };
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return { status: 400, body: { ok: false, code: "bad_request", message: ERROR_MESSAGES.bad_request } };
  }
  const req = IntentRequest.safeParse(data);
  if (!req.success) return { status: 400, body: { ok: false, code: "bad_request", message: ERROR_MESSAGES.bad_request } };
  const out = await resolveIntent(req.data, process.env);
  return { status: 200, body: out };
}

export async function POST(request: Request): Promise<Response> {
  const { status, body } = await handleIntent(await request.text());
  return json(body, status);
}

export function GET(): Response {
  return json({
    ok: true,
    providers: [process.env.GEMINI_API_KEY ? "gemini" : null, process.env.OPENROUTER_API_KEY ? "openrouter" : null].filter(Boolean),
  });
}
