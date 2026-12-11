import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json",
};

function response(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: corsHeaders });
}

function normalizeUsername(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const username = value.trim().toLowerCase();
  return /^[a-z0-9_.-]{3,40}$/.test(username) ? username : null;
}

function syntheticEmail(username: string): string {
  // Internal Auth identifier only; never shown to users and never used for mail.
  return `${username}@login.meeting.invalid`;
}

async function sha256(value: string): Promise<string> {
  const bytes = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

function clientIp(req: Request): string {
  const cf = req.headers.get("cf-connecting-ip");
  if (cf) return cf.trim();
  const forwarded = req.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0].trim();
  return "unknown";
}

const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
const publishableKeys = JSON.parse(Deno.env.get("SUPABASE_PUBLISHABLE_KEYS") || "{}");
const secretKeys = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") || "{}");
const publishableKey = publishableKeys.default;
const secretKey = secretKeys.default;

if (!supabaseUrl || !publishableKey || !secretKey) {
  throw new Error("Supabase Edge Function keys are not configured");
}

const admin = createClient(supabaseUrl, secretKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});
const authClient = createClient(supabaseUrl, publishableKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});

async function throttleKeys(username: string, ip: string) {
  return [
    await sha256(`username:${username}`),
    await sha256(`ip:${ip}`),
  ];
}

async function isThrottled(keys: string[]) {
  for (const key of keys) {
    const { data, error } = await admin.rpc("login_is_throttled", {
      p_throttle_key_hash: key,
    }).maybeSingle();
    if (error) throw error;
    const throttle = data as { is_locked?: boolean; retry_after_seconds?: number } | null;
    if (throttle?.is_locked) {
      return Math.max(1, Number(throttle.retry_after_seconds || 1));
    }
  }
  return 0;
}

async function recordFailures(keys: string[]) {
  await Promise.all(keys.map((key) => admin.rpc("record_login_failure", {
    p_throttle_key_hash: key,
  })));
}

async function clearFailures(keys: string[]) {
  await Promise.all(keys.map((key) => admin.rpc("clear_login_failures", {
    p_throttle_key_hash: key,
  })));
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return response({ error: "روش درخواست پشتیبانی نمی‌شود." }, 405);

  try {
    const body = await req.json();
    const action = body?.action;
    const username = normalizeUsername(body?.username);
    const password = body?.password;

    if (!username || typeof password !== "string" || !/^\d{6}$/.test(password)) {
      return response({ error: "نام کاربری یا رمز عبور معتبر نیست." }, 400);
    }
    if (action !== "signin" && action !== "signup") {
      return response({ error: "درخواست نامعتبر است." }, 400);
    }

    const keys = await throttleKeys(username, clientIp(req));
    const retryAfter = await isThrottled(keys);
    if (retryAfter > 0) {
      return new Response(JSON.stringify({
        error: "به‌دلیل تلاش‌های ناموفق، ورود موقتاً محدود شده است.",
        retry_after_seconds: retryAfter,
      }), { status: 429, headers: { ...corsHeaders, "Retry-After": String(retryAfter) } });
    }

    if (action === "signup") {
      const fullName = typeof body?.full_name === "string" ? body.full_name.trim() : "";
      if (fullName.length < 3 || fullName.length > 120) {
        return response({ error: "نام و نام خانوادگی باید بین ۳ تا ۱۲۰ نویسه باشد." }, 400);
      }

      const { data: existing, error: lookupError } = await admin
        .from("profiles").select("id").eq("username", username).maybeSingle();
      if (lookupError) throw lookupError;
      if (existing) {
        await recordFailures(keys);
        return response({ error: "ثبت‌نام انجام نشد؛ اطلاعات واردشده را بررسی کنید." }, 400);
      }

      const { data: created, error: createError } = await admin.auth.admin.createUser({
        email: syntheticEmail(username),
        password,
        email_confirm: true,
        user_metadata: { username, full_name: fullName },
      });
      if (createError || !created.user) {
        await recordFailures(keys);
        return response({ error: "ثبت‌نام انجام نشد؛ اطلاعات واردشده را بررسی کنید." }, 400);
      }

      const { data: signedIn, error: signInError } = await authClient.auth.signInWithPassword({
        email: syntheticEmail(username),
        password,
      });
      if (signInError || !signedIn.session) {
        await admin.auth.admin.deleteUser(created.user.id);
        await recordFailures(keys);
        return response({ error: "تکمیل ثبت‌نام ممکن نشد. دوباره تلاش کنید." }, 500);
      }

      const { error: registrationError } = await authClient.rpc("complete_registration");
      if (registrationError) {
        await authClient.auth.signOut();
        await admin.auth.admin.deleteUser(created.user.id);
        throw registrationError;
      }

      const { data: assignedRoles, error: roleLookupError } = await admin
        .from("user_roles").select("role").eq("user_id", created.user.id).eq("is_active", true);
      if (roleLookupError) throw roleLookupError;
      const activeRole = assignedRoles?.[0]?.role ?? null;

      await clearFailures(keys);
      return response({
        ok: true,
        session: signedIn.session,
        user: { id: signedIn.user.id, username, full_name: fullName },
        registration_status: activeRole ? "active" : "pending",
        role: activeRole,
      });
    }

    const { data: signedIn, error: signInError } = await authClient.auth.signInWithPassword({
      email: syntheticEmail(username),
      password,
    });

    if (signInError || !signedIn.session || !signedIn.user) {
      await recordFailures(keys);
      return response({ error: "نام کاربری یا رمز عبور صحیح نیست." }, 401);
    }

    const { data: profile, error: profileError } = await admin
      .from("profiles").select("id, username, full_name, is_active")
      .eq("id", signedIn.user.id).maybeSingle();

    if (profileError || !profile || !profile.is_active) {
      await authClient.auth.signOut();
      await recordFailures(keys);
      return response({ error: "حساب کاربری فعال نیست یا اطلاعات ورود صحیح نیست." }, 403);
    }

    const { data: assignedRoles, error: roleLookupError } = await admin
      .from("user_roles").select("role").eq("user_id", profile.id).eq("is_active", true);
    if (roleLookupError) throw roleLookupError;
    const activeRole = assignedRoles?.[0]?.role ?? null;
    if (!activeRole) {
      await authClient.auth.signOut();
      return response({ error: "درخواست دسترسی شما هنوز تأیید نشده است." }, 403);
    }

    await clearFailures(keys);
    return response({
      ok: true,
      session: signedIn.session,
      user: { id: profile.id, username: profile.username, full_name: profile.full_name },
      role: activeRole,
    });
  } catch (error) {
    const requestId = crypto.randomUUID();
    const safeError = error instanceof Error ? error.message : String(error);
    console.error("username-auth failure", { requestId, message: safeError });
    return response({ error: "در انجام درخواست خطایی رخ داد. بعداً دوباره تلاش کنید.", request_id: requestId }, 500);
  }
});