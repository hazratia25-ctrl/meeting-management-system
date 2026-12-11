import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = { "Content-Type": "application/json" };
const url = Deno.env.get("SUPABASE_URL") ?? "";
const publishableKeys = JSON.parse(Deno.env.get("SUPABASE_PUBLISHABLE_KEYS") || "{}");
const secretKeys = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") || "{}");
const publishableKey = publishableKeys.default ?? "";
const serviceKey = secretKeys.default ?? Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const botToken = Deno.env.get("BALE_BOT_TOKEN") ?? "";
if (!url || !publishableKey || !serviceKey || !botToken) throw new Error("Missing required configuration");
const admin = createClient(url, serviceKey, { auth: { autoRefreshToken: false, persistSession: false } });

async function sha256(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest)).map((byte) => byte.toString(16).padStart(2, "0")).join("");
}
Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return Response.json({ error: "method_not_allowed" }, { status: 405, headers: corsHeaders });
  try {
    const authorization = req.headers.get("Authorization") ?? "";
    const token = authorization.startsWith("Bearer ") ? authorization.slice(7) : "";
    const hash = await sha256(token);
    const { data: authorized, error } = await admin.rpc("validate_notification_cron_secret", { p_secret_hash: hash });
    if (error || authorized !== true) return Response.json({ error: "unauthorized" }, { status: 401, headers: corsHeaders });

    const body = await req.json().catch(() => ({}));
    const method = body?.action === "status" ? "getWebhookInfo" : "setWebhook";
    let payload: Record<string, unknown> | undefined;
    if (method === "setWebhook") {
      const webhookSecret = typeof body?.webhook_secret === "string" ? body.webhook_secret : "";
      if (!/^[0-9a-f]{96}$/.test(webhookSecret)) return Response.json({ error: "invalid_webhook_secret" }, { status: 400, headers: corsHeaders });
      const webhookHash = await sha256(webhookSecret);
      const { data: validWebhookSecret } = await admin.rpc("validate_bale_webhook_secret", { p_secret_hash: webhookHash });
      if (validWebhookSecret !== true) return Response.json({ error: "invalid_webhook_secret" }, { status: 400, headers: corsHeaders });
      payload = { url: `${url}/functions/v1/bale-webhook?key=${webhookSecret}` };
    }
    const response = await fetch(`https://tapi.bale.ai/bot${botToken}/${method}`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      ...(payload ? { body: JSON.stringify(payload) } : {}),
      signal: AbortSignal.timeout(15000),
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok || result?.ok === false || (method === "setWebhook" && result?.result === false)) {
      console.error("Bale webhook API rejected request", { status: response.status, method });
      return Response.json({ error: "webhook_api_failed" }, { status: 502, headers: corsHeaders });
    }
    return Response.json({ ok: true, webhook_registered: method === "setWebhook", webhook_info: method === "getWebhookInfo" ? result?.result : undefined }, { headers: corsHeaders });
  } catch (error) {
    console.error("register-bale-webhook failure", error instanceof Error ? error.message : "unknown");
    return Response.json({ error: "registration_failed" }, { status: 500, headers: corsHeaders });
  }
});