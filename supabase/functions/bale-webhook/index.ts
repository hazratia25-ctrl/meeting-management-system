import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = { "Content-Type": "application/json" };
const url = Deno.env.get("SUPABASE_URL") ?? "";
const secretKeys = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") || "{}");
const serviceKey = secretKeys.default ?? Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const botToken = Deno.env.get("BALE_BOT_TOKEN") ?? "";
if (!url || !serviceKey || !botToken) throw new Error("Missing required configuration");
const admin = createClient(url, serviceKey, { auth: { autoRefreshToken: false, persistSession: false } });

const keyboard = {
  keyboard: [
    [{ text: "شروع" }, { text: "بررسی اتصال" }],
    [{ text: "قطع اتصال" }],
  ],
  resize_keyboard: true,
  is_persistent: true,
};

async function sha256(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest)).map((byte) => byte.toString(16).padStart(2, "0")).join("");
}
async function send(chatId: string, text: string, withKeyboard = true) {
  const response = await fetch(`https://tapi.bale.ai/bot${botToken}/sendMessage`, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      chat_id: chatId,
      text,
      ...(withKeyboard ? { reply_markup: keyboard } : {}),
    }),
    signal: AbortSignal.timeout(10000),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok || result?.ok === false) throw new Error("Bale send failed");
}

async function getConnection(chat: string) {
  const { data, error } = await admin.from("messenger_connections")
    .select("user_id, chat_id")
    .eq("provider", "bale")
    .eq("chat_id", chat)
    .eq("is_verified", true)
    .maybeSingle();
  if (error) throw new Error("Connection lookup failed");
  return data;
}

async function sendConnectionStatus(chat: string) {
  const connection = await getConnection(chat);
  if (!connection) {
    await send(chat, "وضعیت اتصال: شما در حال حاضر به حسابی در سامانه متصل نیستید. برای اتصال، وارد سامانه مدیریت جلسات شوید؛ در بخش پروفایل گزینه اتصال بله را انتخاب کنید، کد شش‌رقمی را دریافت کرده و همین‌جا ارسال کنید.");
    return;
  }

  const { data: profile, error: profileError } = await admin.from("profiles")
    .select("full_name, username")
    .eq("id", connection.user_id)
    .maybeSingle();
  if (profileError || !profile) {
    console.error("Bale profile lookup failed", profileError?.message ?? "profile_not_found");
    await send(chat, "حساب شما متصل است، اما دریافت اطلاعات پروفایل از سامانه با مشکل مواجه شد. لطفاً کمی بعد دوباره بررسی کنید.");
    return;
  }

  const { data: roleRows, error: roleError } = await admin.from("user_roles")
    .select("role")
    .eq("user_id", connection.user_id)
    .eq("is_active", true);
  if (roleError) {
    console.error("Bale role lookup failed", roleError.message);
    await send(chat, "حساب شما متصل است، اما دریافت سمت کاربری از سامانه با مشکل مواجه شد. لطفاً کمی بعد دوباره بررسی کنید.");
    return;
  }

  const roleLabels: Record<string, string> = {
    director_general: "مدیر کل",
    responsible_expert: "کارشناس مسئول",
    followup_expert: "کارشناس پیگیر",
  };
  const roles = (roleRows ?? []).map((item) => roleLabels[item.role] ?? item.role).filter(Boolean);
  await send(
    chat,
    "وضعیت اتصال: متصل هستید.\n\nنام و نام خانوادگی: " + (profile.full_name || "ثبت نشده") +
      "\nنام کاربری: " + (profile.username || "ثبت نشده") +
      "\nسمت: " + (roles.length ? roles.join("، ") : "تعیین نشده") +
      "\n\nاعلان‌های سامانه برای همین حساب ارسال می‌شوند.",
  );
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

    if (["قطع اتصال", "/disconnect", "/stop"].includes(incoming)) {
      const linkedConnection = await getConnection(chat);
      if (!linkedConnection) {
        await send(chat, "اتصال فعالی برای این گفت‌وگوی بله پیدا نشد. حساب شما در حال حاضر قطع است.");
        return new Response("ok", { status: 200, headers: corsHeaders });
      }
      const { data: disconnected, error: disconnectError } = await admin.rpc("disconnect_bale_connection", {
        p_user_id: linkedConnection.user_id,
        p_chat_id: chat,
      });
      if (disconnectError) {
        console.error("Bale webhook disconnect RPC failed", disconnectError.message);
        await send(chat, "قطع اتصال در سامانه انجام نشد. کمی بعد دوباره تلاش کنید.");
        return new Response("ok", { status: 200, headers: corsHeaders });
      }
      if (disconnected !== true) {
        await send(chat, "اتصال فعالی برای این گفت‌وگوی بله پیدا نشد؛ ممکن است اتصال قبلاً قطع شده باشد.");
        return new Response("ok", { status: 200, headers: corsHeaders });
      }
      await send(chat, "اتصال حساب شما با موفقیت قطع شد. از این پس اعلان‌های سامانه به این گفت‌وگو ارسال نمی‌شوند. برای اتصال مجدد، از گزینه «شروع» استفاده کنید.");
      return new Response("ok", { status: 200, headers: corsHeaders });
    }

    if (["بررسی اتصال", "/status", "/check"].includes(incoming)) {
      await sendConnectionStatus(chat);
      return new Response("ok", { status: 200, headers: corsHeaders });
    }

    if (incoming === "شروع" || incoming === "/start" || incoming.startsWith("/start ")) {
      const connection = await getConnection(chat);
      if (connection) {
        await send(chat, "شما از قبل به سامانه متصل هستید. برای مشاهده نام، نام کاربری و سمت حساب، گزینه «بررسی اتصال» را انتخاب کنید.");
      } else {
        await send(chat, "به ربات سامانه مدیریت جلسات خوش آمدید. برای شروع اتصال، وارد سامانه شوید و از بخش پروفایل، اتصال بله را انتخاب کنید. کد شش‌رقمی صادرشده را در همین گفتگو ارسال کنید. پس از اتصال، با گزینه «بررسی اتصال» مشخصات حساب خود را ببینید.");
      }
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
      const keyForHash = await crypto.subtle.importKey("raw", new TextEncoder().encode(botToken), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
      const signature = await crypto.subtle.sign("HMAC", keyForHash, new TextEncoder().encode(`bale_link:${code}`));
      const hash = Array.from(new Uint8Array(signature)).map((byte) => byte.toString(16).padStart(2, "0")).join("");
      const { data: linked, error } = await admin.rpc("complete_bale_link", {
        p_code_hash: hash, p_chat_id: chat,
      });
      if (!error && linked === true) {
        await admin.rpc("reset_bale_webhook_attempts", { p_chat_hash: chatHash });
        await send(chat, "اتصال حساب شما به ربات بله با موفقیت انجام شد. برای مشاهده مشخصات حساب، گزینه «بررسی اتصال» را انتخاب کنید.");
      } else {
        await send(chat, "کد معتبر نیست، منقضی شده یا قبلاً استفاده شده است. از داخل پروفایل سامانه کد تازه دریافت کنید.");
      }
      return new Response("ok", { status: 200, headers: corsHeaders });
    }

    await send(chat, "برای استفاده از ربات، یکی از دکمه‌های زیر را انتخاب کنید. برای اتصال حساب ابتدا از بخش پروفایل سامانه کد شش‌رقمی دریافت کرده و همین‌جا ارسال کنید.");
    return new Response("ok", { status: 200, headers: corsHeaders });
  } catch (error) {
    console.error("bale-webhook processing failure", error instanceof Error ? error.message : "unknown");
    return new Response("temporary_error", { status: 500, headers: corsHeaders });
  }
});
