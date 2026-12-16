import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = { "Content-Type": "application/json" };
const url = Deno.env.get("SUPABASE_URL") ?? "";
const secretKeys = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") || "{}");
const serviceKey = secretKeys.default ?? Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const botToken = Deno.env.get("BALE_BOT_TOKEN") ?? "";
if (!url || !serviceKey || !botToken) throw new Error("Missing required configuration");
const admin = createClient(url, serviceKey, { auth: { autoRefreshToken: false, persistSession: false } });

async function sha256(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest)).map((byte) => byte.toString(16).padStart(2, "0")).join("");
}
async function codeHash(userId: string, purpose: string, code: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(botToken), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const message = purpose === "bale_link" ? `bale_link:${code}` : `${userId}:${purpose}:${code}`;
  const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(message));
  return Array.from(new Uint8Array(signature)).map((byte) => byte.toString(16).padStart(2, "0")).join("");
}
async function send(chatId: string, text: string) {
  const response = await fetch(`https://tapi.bale.ai/bot${botToken}/sendMessage`, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ chat_id: chatId, text }), signal: AbortSignal.timeout(10000),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok || result?.ok === false) throw new Error("Bale send failed");
}
Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return new Response("method_not_allowed", { status: 405 });
  try {
    const key = new URL(req.url).searchParams.get("key") ?? "";
    if (!/^[0-9a-f]{96}$/.test(key)) return new Response("unauthorized", { status: 401 });
    const validHash = await sha256(key);
    const { data: authorized, error: authError } = await admin.rpc("validate_bale_webhook_secret", { p_secret_hash: validHash });
    if (authError || authorized !== true) return new Response("unauthorized", { status: 401 });

    const update = await req.json().catch(() => null);
    const message = update?.message;
    const chatId = message?.chat?.id;
    const incoming = typeof message?.text === "string" ? message.text.trim() : "";
    if (chatId === undefined || !incoming) return new Response("ok", { status: 200, headers: corsHeaders });
    const chat = String(chatId);

    if (incoming === "/disconnect" || incoming === "/stop") {
      const { data: connection, error: lookupError } = await admin.from("messenger_connections")
        .select("id,user_id").eq("provider", "bale").eq("chat_id", chat).eq("is_verified", true).maybeSingle();
      if (lookupError) {
        await send(chat, "در حال حاضر امکان بررسی اتصال وجود ندارد. کمی بعد دوباره تلاش کنید.");
        return new Response("ok", { status: 200, headers: corsHeaders });
      }
      if (!connection) {
        await send(chat, "اتصال فعالی برای این گفت‌وگوی بله پیدا نشد.");
        return new Response("ok", { status: 200, headers: corsHeaders });
      }
      const now = new Date().toISOString();
      const { error: disconnectError } = await admin.from("messenger_connections")
        .update({ is_verified: false, chat_id: null, verified_at: null, updated_at: now })
        .eq("id", connection.id).eq("user_id", connection.user_id).eq("chat_id", chat);
      if (disconnectError) {
        await send(chat, "قطع اتصال انجام نشد. کمی بعد دوباره تلاش کنید.");
        return new Response("ok", { status: 200, headers: corsHeaders });
      }
      await admin.from("verification_codes").update({ consumed_at: now })
        .eq("user_id", connection.user_id).eq("purpose", "bale_link").is("consumed_at", null);
      const { data: pending } = await admin.from("notification_deliveries").select("id,notifications!inner(user_id)")
        .eq("channel", "bale").in("delivery_status", ["queued", "processing"]).eq("notifications.user_id", connection.user_id);
      if (pending?.length) {
        await admin.from("notification_deliveries").update({
          delivery_status: "failed", error_detail: "Bale connection disconnected by user in Bale bot",
          processing_started_at: null,
        }).in("id", pending.map((item: {id:string}) => item.id)).in("delivery_status", ["queued", "processing"]);
      }
      await send(chat, "اتصال بله با موفقیت قطع شد. از این پس اعلان‌های سامانه به این حساب ارسال نمی‌شوند. برای اتصال دوباره، از بخش پروفایل سامانه کد اتصال تازه دریافت کنید.");
      return new Response("ok", { status: 200, headers: corsHeaders });
    }

    if (incoming === "/start" || incoming.startsWith("/start ")) {
      await send(chat, "به ربات سامانه مدیریت جلسات خوش آمدید. برای اتصال حساب، ابتدا از داخل پروفایل سامانه کد اتصال دریافت کنید و همان کد شش‌رقمی را در همین گفتگو ارسال کنید. برای بازیابی رمز، از صفحه ورود سامانه اقدام کنید. برای قطع اتصال حساب، فرمان /disconnect را ارسال کنید.");
      return new Response("ok", { status: 200, headers: corsHeaders });
    }

    const match = incoming.match(/(?:^|\s)(\d{6})(?:$|\s)/);
    if (match) {
      const chatHash = await sha256(chat);
      const { data: allowed, error: rateError } = await admin.rpc("allow_bale_webhook_attempt", { p_chat_hash: chatHash });
      if (rateError || allowed !== true) {
        await send(chat, "تعداد تلاش‌ها بیش از حد مجاز است. لطفاً ده دقیقه دیگر دوباره اقدام کنید.");
        return new Response("ok", { status: 200, headers: corsHeaders });
      }
      const code = match[1];
      const hash = await codeHashPlaceholder(code);
      const { data: linked, error } = await admin.rpc("complete_bale_link", {
        p_code_hash: hash, p_chat_id: chat,
      });
      if (!error && linked === true) {
        await admin.rpc("reset_bale_webhook_attempts", { p_chat_hash: chatHash });
        await send(chat, "اتصال حساب شما به ربات بله با موفقیت انجام شد. از این پس اعلان‌های سامانه در همین گفتگو ارسال می‌شوند.");
      } else {
        await send(chat, "کد معتبر نیست، منقضی شده یا قبلاً استفاده شده است. از داخل پروفایل سامانه کد تازه دریافت کنید.");
      }
      return new Response("ok", { status: 200, headers: corsHeaders });
    }

    await send(chat, "برای اتصال حساب، کد شش‌رقمی را از بخش پروفایل سامانه دریافت و ارسال کنید. برای قطع اتصال، /disconnect را بفرستید. برای بازیابی رمز از صفحه ورود سامانه استفاده کنید.");
    return new Response("ok", { status: 200, headers: corsHeaders });
  } catch (error) {
    console.error("bale-webhook processing failure", error instanceof Error ? error.message : "unknown");
    return new Response("temporary_error", { status: 500, headers: corsHeaders });
  }
});

async function codeHashPlaceholder(code: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(botToken), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`bale_link:${code}`));
  return Array.from(new Uint8Array(signature)).map((byte) => byte.toString(16).padStart(2, "0")).join("");
}
