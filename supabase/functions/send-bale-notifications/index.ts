import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

// Convert Gregorian dates embedded in every outbound Bale message to the Persian calendar.
// UTC noon avoids timezone offsets moving the date to an adjacent calendar day.
function toPersianCalendarMessage(value: string): string {
  return value.replace(/\\b(20\\d{2})[-/](\\d{2})[-/](\\d{2})\\b/g, (match, year, month, day) => {
    const date = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day), 12));
    if (
      date.getUTCFullYear() !== Number(year) ||
      date.getUTCMonth() !== Number(month) - 1 ||
      date.getUTCDate() !== Number(day)
    ) return match;
    return new Intl.DateTimeFormat("fa-IR-u-ca-persian", {
      day: "numeric",
      month: "long",
      year: "numeric",
      timeZone: "UTC",
    }).format(date);
  });
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return Response.json({ error: "method_not_allowed" }, { status: 405, headers: corsHeaders });

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const botToken = Deno.env.get("BALE_BOT_TOKEN");
  if (!supabaseUrl || !serviceKey || !botToken) {
    return Response.json({ error: "server_configuration_incomplete" }, { status: 500, headers: corsHeaders });
  }

  const supabase = createClient(supabaseUrl, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const authorization = req.headers.get("Authorization") ?? "";
  let authorized = authorization === `Bearer ${serviceKey}`;
  if (!authorized && authorization.startsWith("Bearer ")) {
    const token = authorization.slice(7);
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
    const hash = Array.from(new Uint8Array(digest)).map((byte) => byte.toString(16).padStart(2, "0")).join("");
    const { data, error } = await supabase.rpc("validate_notification_cron_secret", { p_secret_hash: hash });
    authorized = !error && data === true;
  }
  if (!authorized) {
    return Response.json({ error: "unauthorized" }, { status: 401, headers: corsHeaders });
  }

  let limit = 20;
  const body = await req.json().catch(() => ({}));
  if (body && Number.isInteger(body.limit)) limit = Math.min(100, Math.max(1, body.limit));

  const { data: jobs, error: claimError } = await supabase.rpc(
    "claim_bale_notification_deliveries",
    { p_limit: limit },
  );
  if (claimError) return Response.json({ error: "queue_claim_failed" }, { status: 500, headers: corsHeaders });

  let sent = 0;
  let retried = 0;
  let failed = 0;

  for (const job of jobs ?? []) {
    try {
      // Re-check the recipient's live connection immediately before sending.
      const { data: notification } = await supabase.from("notifications")
        .select("user_id,category,related_meeting_id").eq("id", job.notification_id).maybeSingle();
      const { data: connection } = notification?.user_id
        ? await supabase.from("messenger_connections").select("chat_id,is_verified")
            .eq("user_id", notification.user_id).eq("provider", "bale").maybeSingle()
        : { data: null };
      if (!connection?.is_verified || !connection.chat_id || connection.chat_id !== job.chat_id) {
        await supabase.from("notification_deliveries").update({
          delivery_status: "failed",
          error_detail: "Bale connection is no longer active; delivery cancelled",
          processing_started_at: null,
        }).eq("id", job.delivery_id).eq("delivery_status", "processing");
        failed++;
        continue;
      }

      let replyMarkup: Record<string, unknown> | undefined;
      // Initial meeting requests and resubmitted corrections are routed by the database
      // to the responsible reviewer roles. Attach the same review controls to both categories;
      // the review RPC re-validates the actor and meeting status when a button is pressed.
      const hasReviewableMeeting =
        Boolean(notification?.related_meeting_id) &&
        ["meeting_created", "meeting_resubmitted"].includes(notification?.category ?? "");
      if (hasReviewableMeeting && notification?.related_meeting_id) {
        const meetingId = String(notification.related_meeting_id);
        replyMarkup = { inline_keyboard: [
          [
            { text: "تأیید", callback_data: "mr:approved:" + meetingId },
            { text: "رد", callback_data: "mr:rejected:" + meetingId },
          ],
          [{ text: "برگشت به اصلاح", callback_data: "mr:returned:" + meetingId }],
        ] };
      }
      if (replyMarkup) {
        console.info("Bale meeting review keyboard attached", JSON.stringify({
          notification_id: job.notification_id,
          keyboard_rows: (replyMarkup.inline_keyboard as unknown[])?.length ?? 0,
        }));
      }
      const response = await fetch(`https://tapi.bale.ai/bot${botToken}/sendMessage`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          chat_id: job.chat_id,
          text: toPersianCalendarMessage(job.message_text),
          ...(notification && ["meeting_created", "meeting_update", "meeting_status"].includes(notification.category)
            ? { parse_mode: "Markdown" }
            : {}),
          ...(replyMarkup ? { reply_markup: replyMarkup } : {}),
        }),
        signal: AbortSignal.timeout(12000),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok || result?.ok === false || !result?.result?.message_id) {
        const detail = `Bale API returned HTTP ${response.status}`;
        if (job.attempt_count >= 5) {
          await supabase.from("notification_deliveries").update({
            delivery_status: "failed", error_detail: detail, processing_started_at: null,
          }).eq("id", job.delivery_id);
          failed++;
        } else {
          const delays = [30, 120, 600, 1800, 3600];
          const delay = delays[Math.min(job.attempt_count - 1, delays.length - 1)];
          await supabase.from("notification_deliveries").update({
            delivery_status: "queued", error_detail: detail,
            next_attempt_at: new Date(Date.now() + delay * 1000).toISOString(),
            processing_started_at: null,
          }).eq("id", job.delivery_id);
          retried++;
        }
        continue;
      }

      const { error: updateError } = await supabase.from("notification_deliveries").update({
        delivery_status: "sent",
        external_message_id: String(result.result.message_id),
        delivered_at: new Date().toISOString(),
        error_detail: null,
        processing_started_at: null,
      }).eq("id", job.delivery_id);
      if (updateError) retried++;
      else sent++;
    } catch {
      const detail = "Network or delivery processing error";
      if (job.attempt_count >= 5) {
        await supabase.from("notification_deliveries").update({
          delivery_status: "failed", error_detail: detail, processing_started_at: null,
        }).eq("id", job.delivery_id);
        failed++;
      } else {
        const delays = [30, 120, 600, 1800, 3600];
        const delay = delays[Math.min(job.attempt_count - 1, delays.length - 1)];
        await supabase.from("notification_deliveries").update({
          delivery_status: "queued", error_detail: detail,
          next_attempt_at: new Date(Date.now() + delay * 1000).toISOString(),
          processing_started_at: null,
        }).eq("id", job.delivery_id);
        retried++;
      }
    }
  }

  return Response.json({ processed: (jobs ?? []).length, sent, retried, failed }, { headers: corsHeaders });
});