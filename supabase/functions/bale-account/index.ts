import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json",
};

function json(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: corsHeaders });
}

function randomCode(): string {
  const bytes = crypto.getRandomValues(new Uint32Array(1));
  return String(100000 + (bytes[0] % 900000));
}

async function codeHash(botToken: string, userId: string, purpose: string, code: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(botToken), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const message = purpose === "bale_link" ? `bale_link:${code}` : `${userId}:${purpose}:${code}`;
  const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(message));
  return Array.from(new Uint8Array(signature)).map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

const url = Deno.env.get("SUPABASE_URL") ?? "";
const publishableKeys = JSON.parse(Deno.env.get("SUPABASE_PUBLISHABLE_KEYS") || "{}");
const secretKeys = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") || "{}");
const publishableKey = publishableKeys.default ?? Deno.env.get("SUPABASE_ANON_KEY") ?? "";
const serviceKey = secretKeys.default ?? Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const botToken = Deno.env.get("BALE_BOT_TOKEN") ?? "";

if (!url || !publishableKey || !serviceKey || !botToken) throw new Error("Missing required Supabase or Bale configuration");

const admin = createClient(url, serviceKey, { auth: { autoRefreshToken: false, persistSession: false } });

async function sendBale(chatId: string, text: string) {
  const response = await fetch(`https://tapi.bale.ai/bot${botToken}/sendMessage`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ chat_id: chatId, text }),
    signal: AbortSignal.timeout(12000),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok || result?.ok === false || !result?.result?.message_id) throw new Error("Bale message delivery failed");
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);

  try {
    const body = await req.json().catch(() => ({}));
    const action = body?.action;

    if (action === "request_link") {
      const authorization = req.headers.get("Authorization");
      if (!authorization) return json({ error: "unauthorized" }, 401);
      const userClient = createClient(url, publishableKey, {
        global: { headers: { Authorization: authorization } },
        auth: { autoRefreshToken: false, persistSession: false },
      });
      const { data: { user }, error: userError } = await userClient.auth.getUser();
      if (userError || !user) return json({ error: "unauthorized" }, 401);
      const { data: profile } = await admin.from("profiles").select("id,is_active").eq("id", user.id).maybeSingle();
      if (!profile?.is_active) return json({ error: "account_unavailable" }, 403);

      let code = "";
      let codeId: string | null = null;
      for (let attempt = 0; attempt < 10 && !codeId; attempt += 1) {
        code = randomCode();
        const hash = await codeHash(botToken, user.id, "bale_link", code);
        // The SECURITY DEFINER RPC performs issuance atomically. Do not query
        // verification_codes directly: service_role intentionally has no table
        // read grant, and the partial unique index rejects duplicate active hashes.
        const { data: issued, error } = await admin.rpc("issue_bale_verification_code", {
          p_user_id: user.id, p_purpose: "bale_link", p_code_hash: hash,
        });
        if (error?.code === "23505") continue;
        if (error) throw error;
        codeId = issued;
      }
      if (!codeId) return json({ error: "verification_rate_limited" }, 429);
      return json({ ok: true, code, bot_username: "kara1bot", expires_in_seconds: 600 });
    }

    if (action === "disconnect") {
      const authorization = req.headers.get("Authorization");
      if (!authorization) return json({ error: "unauthorized" }, 401);
      const userClient = createClient(url, publishableKey, {
        global: { headers: { Authorization: authorization } },
        auth: { autoRefreshToken: false, persistSession: false },
      });
      const { data: { user }, error: userError } = await userClient.auth.getUser();
      if (userError || !user) return json({ error: "unauthorized" }, 401);
      const { data: connection, error: connectionError } = await admin.from("messenger_connections")
        .select("id,user_id").eq("user_id", user.id).eq("provider", "bale").eq("is_verified", true).maybeSingle();
      if (connectionError) return json({ error: "وضعیت اتصال بله بررسی نشد؛ دوباره تلاش کنید." }, 503);
      if (!connection) return json({ ok: true, already_disconnected: true });
      const now = new Date().toISOString();
      const { error: disconnectError } = await admin.from("messenger_connections")
        .update({ is_verified: false, chat_id: null, verified_at: null, updated_at: now })
        .eq("id", connection.id).eq("user_id", user.id);
      if (disconnectError) return json({ error: "قطع اتصال بله انجام نشد؛ دوباره تلاش کنید." }, 503);
      await admin.from("verification_codes").update({ consumed_at: now })
        .eq("user_id", user.id).eq("purpose", "bale_link").is("consumed_at", null);
      const { data: pending } = await admin.from("notification_deliveries").select("id,notifications!inner(user_id)")
        .eq("channel", "bale").in("delivery_status", ["queued", "processing"]).eq("notifications.user_id", user.id);
      if (pending?.length) {
        await admin.from("notification_deliveries").update({
          delivery_status: "failed", error_detail: "Bale connection disconnected by account owner",
          processing_started_at: null,
        }).in("id", pending.map((item: {id:string}) => item.id)).in("delivery_status", ["queued", "processing"]);
      }
      return json({ ok: true });
    }

    if (action === "request_recovery") {
      const username = typeof body?.username === "string" ? body.username.trim().toLowerCase() : "";
      if (!/^[a-z0-9_.-]{3,40}$/.test(username)) {
        return json({ ok: true, message: "اگر حساب واجد شرایط باشد، کد بازیابی به بله ارسال می‌شود." });
      }
      const { data: profile, error: profileError } = await admin.from("profiles")
        .select("id,is_active").eq("username", username).maybeSingle();
      if (profileError) {
        console.error("Recovery profile lookup failed");
        return json({ error: "بررسی حساب انجام نشد؛ کمی بعد دوباره تلاش کنید." }, 503);
      }
      if (!profile?.is_active) {
        return json({ ok: true, message: "اگر حساب واجد شرایط باشد، کد بازیابی به بله ارسال می‌شود." });
      }

      const { data: connection, error: connectionError } = await admin.from("messenger_connections")
        .select("chat_id,is_verified").eq("user_id", profile.id).eq("provider", "bale").maybeSingle();
      if (connectionError) {
        console.error("Recovery Bale connection lookup failed");
        return json({ error: "وضعیت اتصال بله بررسی نشد؛ کمی بعد دوباره تلاش کنید." }, 503);
      }
      if (!connection?.is_verified || !connection.chat_id?.trim()) {
        return json({ error: "اتصال تأییدشده بله برای این حساب فعال نیست. ابتدا اتصال را از پروفایل بررسی کنید." }, 409);
      }

      const code = randomCode();
      const hash = await codeHash(botToken, profile.id, "password_recovery", code);
      const { data: codeId, error: issueError } = await admin.rpc("issue_bale_verification_code", {
        p_user_id: profile.id, p_purpose: "password_recovery", p_code_hash: hash,
      });
      if (issueError) {
        console.error("Recovery OTP issuance failed", issueError.message);
        return json({ error: "ثبت کد بازیابی در سامانه انجام نشد؛ کمی بعد دوباره تلاش کنید." }, 503);
      }
      if (!codeId) {
        return json({ error: "محدودیت درخواست کد بازیابی فعال است. ۱۵ دقیقه بعد دوباره تلاش کنید." }, 429);
      }

      try {
        await sendBale(connection.chat_id, `کد بازیابی رمز سامانه جلسات: ${code}
این کد تا ۱۰ دقیقه معتبر است و فقط یک‌بار استفاده می‌شود. آن را در اختیار هیچ‌کس قرار ندهید.`);
      } catch (deliveryError) {
        await admin.from("verification_codes").update({ consumed_at: new Date().toISOString() })
          .eq("id", codeId).is("consumed_at", null);
        console.error("Bale recovery delivery failed", deliveryError instanceof Error ? deliveryError.message : "unknown");
        return json({ error: "کد در سامانه ساخته شد، اما ارسال پیام به بله ناموفق بود. اتصال ربات یا گفت‌وگوی بله را بررسی کنید و دوباره تلاش کنید." }, 502);
      }
      return json({ ok: true, message: "کد بازیابی به گفت‌وگوی تأییدشده بله ارسال شد. پیام‌های ربات را بررسی کنید." });
    }

    if (action === "complete_recovery") {
      const username = typeof body?.username === "string" ? body.username.trim().toLowerCase() : "";
      const code = typeof body?.code === "string" ? body.code.trim() : "";
      const newPassword = typeof body?.new_password === "string" ? body.new_password : "";
      if (!/^[a-z0-9_.-]{3,40}$/.test(username) || !/^\d{6}$/.test(code) || !/^\d{6}$/.test(newPassword)) {
        return json({ error: "اطلاعات بازیابی معتبر نیست." }, 400);
      }
      const { data: profile } = await admin.from("profiles").select("id,is_active").eq("username", username).maybeSingle();
      if (!profile?.is_active) return json({ error: "کد بازیابی معتبر یا قابل استفاده نیست." }, 400);
      const { data: connection } = await admin.from("messenger_connections")
        .select("chat_id,is_verified").eq("user_id", profile.id).eq("provider", "bale").maybeSingle();
      if (!connection?.is_verified || !connection.chat_id) return json({ error: "کد بازیابی معتبر یا قابل استفاده نیست." }, 400);
      const hash = await codeHash(botToken, profile.id, "password_recovery", code);
      const { data: consumed, error: consumeError } = await admin.rpc("consume_password_recovery_code", {
        p_user_id: profile.id, p_code_hash: hash,
      });
      if (consumeError || consumed !== true) return json({ error: "کد بازیابی معتبر یا قابل استفاده نیست." }, 400);
      const { error: updateError } = await admin.auth.admin.updateUserById(profile.id, { password: newPassword });
      if (updateError) {
        console.error("Password update failed after OTP consumption");
        return json({ error: "تغییر رمز انجام نشد؛ کد تازه درخواست کنید." }, 500);
      }
      return json({ ok: true, message: "رمز عبور با موفقیت تغییر کرد." });
    }

    return json({ error: "invalid_action" }, 400);
  } catch (error) {
    const detail = error instanceof Error ? error.message : JSON.stringify(error);
    console.error("bale-account failure", detail || "unknown");
    return json({ error: "در انجام درخواست خطایی رخ داد." }, 500);
  }
});