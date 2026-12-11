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
function normalizeUsername(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const username = value.trim().toLowerCase();
  return /^[a-z0-9_.-]{3,40}$/.test(username) ? username : null;
}
function alias(username: string) { return `${username}@login.meeting.invalid`; }

const url = Deno.env.get("SUPABASE_URL") ?? "";
const publishableKeys = JSON.parse(Deno.env.get("SUPABASE_PUBLISHABLE_KEYS") || "{}");
const secretKeys = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") || "{}");
const publishableKey = publishableKeys.default ?? "";
const serviceKey = secretKeys.default ?? Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
if (!url || !publishableKey || !serviceKey) throw new Error("Missing Supabase configuration");
const admin = createClient(url, serviceKey, { auth: { autoRefreshToken: false, persistSession: false } });

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);
  try {
    const authorization = req.headers.get("Authorization");
    if (!authorization) return json({ error: "unauthorized" }, 401);
    const userClient = createClient(url, publishableKey, {
      global: { headers: { Authorization: authorization } },
      auth: { autoRefreshToken: false, persistSession: false },
    });
    const { data: { user }, error: authError } = await userClient.auth.getUser();
    if (authError || !user) return json({ error: "unauthorized" }, 401);

    const body = await req.json().catch(() => ({}));
    const newUsername = normalizeUsername(body?.new_username);
    if (!newUsername) return json({ error: "نام کاربری جدید معتبر نیست." }, 400);

    const { data: profile, error: profileError } = await admin.from("profiles")
      .select("username,is_active").eq("id", user.id).maybeSingle();
    if (profileError || !profile?.is_active) return json({ error: "حساب کاربری فعال نیست." }, 403);
    const oldUsername = profile.username;
    if (oldUsername === newUsername) return json({ ok: true, username: oldUsername });

    const { data: existing, error: lookupError } = await admin.from("profiles")
      .select("id").eq("username", newUsername).neq("id", user.id).maybeSingle();
    if (lookupError) throw lookupError;
    if (existing) return json({ error: "این نام کاربری قبلاً انتخاب شده است." }, 409);

    const { error: authUpdateError } = await admin.auth.admin.updateUserById(user.id, {
      email: alias(newUsername), email_confirm: true,
    });
    if (authUpdateError) return json({ error: "تغییر نام کاربری انجام نشد؛ نام دیگری انتخاب کنید." }, 409);

    const { data: savedUsername, error: rpcError } = await userClient.rpc("change_username", {
      p_new_username: newUsername,
    });
    if (rpcError || savedUsername !== newUsername) {
      const { error: rollbackError } = await admin.auth.admin.updateUserById(user.id, {
        email: alias(oldUsername), email_confirm: true,
      });
      if (rollbackError) console.error("Username change rollback requires manual reconciliation", { userId: user.id });
      return json({ error: "ثبت تغییر نام کاربری انجام نشد؛ دوباره تلاش کنید." }, 500);
    }

    await admin.auth.admin.updateUserById(user.id, { user_metadata: { ...user.user_metadata, username: newUsername } });
    return json({ ok: true, username: newUsername });
  } catch (error) {
    console.error("change-username failure", error instanceof Error ? error.message : "unknown");
    return json({ error: "در انجام درخواست خطایی رخ داد." }, 500);
  }
});