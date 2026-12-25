import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const headers = { "Content-Type": "application/json" };
const url = Deno.env.get("SUPABASE_URL") ?? "";
const secretKeys = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") || "{}");
const serviceKey = secretKeys.default ?? Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const botToken = Deno.env.get("BALE_BOT_TOKEN") ?? "";

if (!url || !serviceKey || !botToken) throw new Error("Missing required configuration");

const admin = createClient(url, serviceKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});

type Connection = { user_id: string; chat_id: string };
type Guest = { guest_name: string };
type Meeting = {
  id: string;
  meeting_date: string;
  start_time: string;
  end_time: string | null;
  subject: string;
  location: string | null;
  description: string | null;
  status: string;
  is_public: boolean;
  meeting_guests?: Guest[];
};
type Draft = {
  meeting_id?: string;
  meeting_date: string;
  start_time: string;
  end_time: string;
  subject: string;
  location: string | null;
  description: string | null;
  is_public: boolean;
  guest_names: string[];
};

const MAIN_KEYBOARD = {
  keyboard: [
    [{ text: "جلسات امروز" }, { text: "جلسات این هفته" }],
    [{ text: "جلسات آینده" }, { text: "مشاهده جلسه" }],
    [{ text: "ثبت جلسه جدید" }, { text: "ویرایش جلسه" }],
    [{ text: "بررسی اتصال" }, { text: "قطع اتصال" }],
  ],
  resize_keyboard: true,
  is_persistent: true,
};
const CANCEL_KEYBOARD = {
  keyboard: [[{ text: "لغو عملیات" }], [{ text: "منوی اصلی" }]],
  resize_keyboard: true,
  is_persistent: true,
};
const PUBLIC_KEYBOARD = {
  keyboard: [[{ text: "بله" }, { text: "خیر" }], [{ text: "لغو عملیات" }, { text: "منوی اصلی" }]],
  resize_keyboard: true,
  is_persistent: true,
};
const EDIT_PUBLIC_KEYBOARD = {
  keyboard: [[{ text: "بله" }, { text: "خیر" }, { text: "بدون تغییر" }], [{ text: "لغو عملیات" }, { text: "منوی اصلی" }]],
  resize_keyboard: true,
  is_persistent: true,
};
const WIZARD_KEYBOARD = {
  keyboard: [[{ text: "بدون تغییر" }, { text: "لغو عملیات" }], [{ text: "منوی اصلی" }]],
  resize_keyboard: true,
  is_persistent: true,
};
const OPTIONAL_KEYBOARD = {
  keyboard: [[{ text: "رد شدن" }, { text: "پاک کردن" }], [{ text: "لغو عملیات" }, { text: "منوی اصلی" }]],
  resize_keyboard: true,
  is_persistent: true,
};
const CONFIRM_KEYBOARD = {
  keyboard: [[{ text: "تأیید و ثبت" }, { text: "انصراف" }], [{ text: "منوی اصلی" }]],
  resize_keyboard: true,
  is_persistent: true,
};
const OVERLAP_KEYBOARD = {
  keyboard: [[{ text: "ثبت با وجود تداخل" }, { text: "لغو ثبت" }], [{ text: "منوی اصلی" }]],
  resize_keyboard: true,
  is_persistent: true,
};

function json(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), { status, headers });
}

async function sha256(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest)).map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

function englishDigits(value: string): string {
  return value.replace(/[۰-۹]/g, (digit) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(digit)))
    .replace(/[٠-٩]/g, (digit) => String("٠١٢٣٤٥٦٧٨٩".indexOf(digit)));
}

function persianDigits(value: string): string {
  return value.replace(/[0-9]/g, (digit) => "۰۱۲۳۴۵۶۷۸۹"[Number(digit)]);
}

function isValidIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + "T12:00:00.000Z");
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function jalaliToGregorian(jy: number, jm: number, jd: number): string | null {
  if (jy < 1200 || jy > 1600 || jm < 1 || jm > 12 || jd < 1 || jd > 31) return null;
  const adjustedYear = jy + 1595;
  let days = -355668 + (365 * adjustedYear) + Math.floor(adjustedYear / 33) * 8
    + Math.floor(((adjustedYear % 33) + 3) / 4) + jd;
  days += jm < 7 ? (jm - 1) * 31 : ((jm - 7) * 30) + 186;

  let gy = 400 * Math.floor(days / 146097);
  days %= 146097;
  if (days > 36524) {
    gy += 100 * Math.floor(--days / 36524);
    days %= 36524;
    if (days >= 365) days++;
  }
  gy += 4 * Math.floor(days / 1461);
  days %= 1461;
  if (days > 365) {
    gy += Math.floor((days - 1) / 365);
    days = (days - 1) % 365;
  }
  let gd = days + 1;
  const leap = (gy % 4 === 0 && gy % 100 !== 0) || gy % 400 === 0;
  const monthDays = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  let gm = 0;
  while (gm < 12 && gd > monthDays[gm]) {
    gd -= monthDays[gm];
    gm++;
  }
  const result = new Date(Date.UTC(gy, gm, gd)).toISOString().slice(0, 10);
  const check = new Intl.DateTimeFormat("en-US-u-ca-persian", {
    year: "numeric", month: "numeric", day: "numeric", timeZone: "UTC",
  }).formatToParts(new Date(result + "T12:00:00.000Z"));
  const values = Object.fromEntries(check.filter((part) => part.type !== "literal").map((part) => [part.type, Number(part.value)]));
  if (values.year !== jy || values.month !== jm || values.day !== jd) return null;
  return result;
}

function parseDate(value: string): string | null {
  const text = englishDigits(value.trim()).replace(/[.]/g, "/");
  const match = text.match(/^(\d{4})[/-](\d{1,2})[/-](\d{1,2})$/);
  if (!match) return isValidIsoDate(text) ? text : null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (year >= 1200 && year <= 1600) return jalaliToGregorian(year, month, day);
  const iso = String(year).padStart(4, "0") + "-" + String(month).padStart(2, "0") + "-" + String(day).padStart(2, "0");
  return isValidIsoDate(iso) ? iso : null;
}

function parseTime(value: string): string | null {
  const normalized = englishDigits(value.trim()).replace(/[٫.]/g, ":");
  const match = normalized.match(/^(\d{1,2}):(\d{2})$/);
  if (!match) return null;
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  if (hour < 0 || hour > 23 || minute < 0 || minute > 59) return null;
  return String(hour).padStart(2, "0") + ":" + String(minute).padStart(2, "0");
}

function formatJalaliDate(value: string): string {
  const date = new Date(value + "T12:00:00.000Z");
  return new Intl.DateTimeFormat("fa-IR-u-ca-persian", {
    year: "numeric", month: "long", day: "numeric", timeZone: "UTC",
  }).format(date);
}

function tehranToday(): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Tehran", year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(new Date());
  const map = Object.fromEntries(parts.filter((part) => part.type !== "literal").map((part) => [part.type, part.value]));
  return map.year + "-" + map.month + "-" + map.day;
}

function addDays(value: string, amount: number): string {
  const date = new Date(value + "T12:00:00.000Z");
  date.setUTCDate(date.getUTCDate() + amount);
  return date.toISOString().slice(0, 10);
}

function weekStart(value: string): string {
  const date = new Date(value + "T12:00:00.000Z");
  const offset = (date.getUTCDay() + 1) % 7;
  return addDays(value, -offset);
}

const statusLabels: Record<string, string> = {
  pending_approval: "در انتظار تأیید",
  revision_submitted: "ارسال اصلاحات",
  scheduled: "برنامه‌ریزی‌شده",
  in_progress: "در حال برگزاری",
  completed: "برگزارشده",
  cancelled: "لغوشده",
  postponed: "به تعویق افتاده",
  returned_for_revision: "برگشت برای اصلاح",
  rejected: "ردشده",
  in_follow_up: "در حال پیگیری",
  closed: "خاتمه‌یافته",
};

function formatMeetingLine(meeting: Meeting, index?: number): string {
  const prefix = typeof index === "number" ? (index + 1) + ") " : "";
  return prefix + meeting.subject + "\n"
    + "تاریخ: " + formatJalaliDate(meeting.meeting_date) + "\n"
    + "ساعت: " + String(meeting.start_time).slice(0, 5) + " تا " + String(meeting.end_time ?? "—").slice(0, 5) + "\n"
    + "مکان: " + (meeting.location || "ثبت نشده") + "\n"
    + "وضعیت: " + (statusLabels[meeting.status] || meeting.status);
}

function formatDraft(draft: Draft): string {
  return "موضوع: " + draft.subject
    + "\nتاریخ: " + formatJalaliDate(draft.meeting_date)
    + "\nساعت: " + draft.start_time + " تا " + draft.end_time
    + "\nمکان: " + (draft.location || "ثبت نشده")
    + "\nمهمانان: " + (draft.guest_names.length ? draft.guest_names.join("، ") : "بدون مهمان")
    + "\nتوضیحات: " + (draft.description || "ثبت نشده")
    + "\nنمایش در تقویم عمومی: " + (draft.is_public ? "بله" : "خیر");
}

async function send(chatId: string, text: string, keyboard = MAIN_KEYBOARD) {
  const response = await fetch("https://tapi.bale.ai/bot" + botToken + "/sendMessage", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ chat_id: chatId, text, reply_markup: keyboard }),
    signal: AbortSignal.timeout(10000),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok || result?.ok === false) {
    console.error("Bale send failed", result?.description ?? response.status);
    throw new Error("Bale send failed");
  }
}

async function getConnection(chat: string): Promise<Connection | null> {
  const { data, error } = await admin.from("messenger_connections")
    .select("user_id, chat_id")
    .eq("provider", "bale")
    .eq("chat_id", chat)
    .eq("is_verified", true)
    .maybeSingle();
  if (error) throw new Error("Connection lookup failed");
  return data;
}

async function getAuthorizedConnection(chat: string): Promise<Connection | null> {
  const connection = await getConnection(chat);
  if (!connection) return null;
  const { data: profile, error: profileError } = await admin.from("profiles")
    .select("id,is_active").eq("id", connection.user_id).maybeSingle();
  if (profileError || !profile?.is_active) return null;
  const { data: roles, error: roleError } = await admin.from("user_roles")
    .select("role").eq("user_id", connection.user_id).eq("is_active", true);
  if (roleError) throw new Error("Role lookup failed");
  const permitted = (roles ?? []).some((row) =>
    ["director_general", "responsible_expert", "followup_expert"].includes(row.role)
  );
  return permitted ? connection : null;
}

async function sendConnectionStatus(chat: string) {
  const connection = await getConnection(chat);
  if (!connection) {
    await send(chat, "وضعیت اتصال: این گفت‌وگوی بله به حسابی در سامانه متصل نیست. از بخش پروفایل سامانه، اتصال بله را انتخاب کنید و کد شش‌رقمی را همین‌جا ارسال کنید.");
    return;
  }
  const { data: profile } = await admin.from("profiles")
    .select("full_name,username,is_active").eq("id", connection.user_id).maybeSingle();
  const { data: roleRows } = await admin.from("user_roles")
    .select("role").eq("user_id", connection.user_id).eq("is_active", true);
  const roleLabels: Record<string, string> = {
    director_general: "مدیرکل",
    responsible_expert: "کارشناس مسئول",
    followup_expert: "کارشناس پیگیری",
  };
  const roles = (roleRows ?? []).map((item) => roleLabels[item.role] ?? item.role);
  if (!profile?.is_active || !roles.length) {
    await send(chat, "اتصال بله شناسایی شد، اما حساب کاربری در سامانه فعال یا دارای نقش معتبر نیست. با مدیر سامانه تماس بگیرید.");
    return;
  }
  await send(chat,
    "اتصال حساب شما فعال است.\nنام: " + (profile.full_name || "ثبت نشده")
      + "\nنام کاربری: " + (profile.username || "ثبت نشده")
      + "\nسمت: " + roles.join("، ")
      + "\n\nاز منوی زیر برای مشاهده، ثبت و ویرایش جلسات استفاده کنید."
  );
}

async function saveFlow(chat: string, userId: string, state: string, payload: Record<string, unknown>) {
  const { error } = await admin.from("bale_bot_sessions").upsert({
    chat_id: chat,
    user_id: userId,
    state,
    payload,
    expires_at: new Date(Date.now() + 20 * 60 * 1000).toISOString(),
    updated_at: new Date().toISOString(),
  }, { onConflict: "chat_id" });
  if (error) {
    console.error("Bale flow state save failed", error.message);
    throw new Error("ذخیره مرحله جاری انجام نشد.");
  }
}

async function getFlow(chat: string, userId: string) {
  const { data, error } = await admin.from("bale_bot_sessions")
    .select("state,payload,expires_at,user_id")
    .eq("chat_id", chat)
    .eq("user_id", userId)
    .gt("expires_at", new Date().toISOString())
    .maybeSingle();
  if (error) throw new Error("Flow lookup failed");
  return data;
}

async function clearFlow(chat: string) {
  const { error } = await admin.from("bale_bot_sessions").delete().eq("chat_id", chat);
  if (error) console.error("Bale flow clear failed", error.message);
}

async function showMeetings(chat: string, mode: "today" | "week" | "future") {
  const today = tehranToday();
  let query = admin.from("meetings")
    .select("id,meeting_date,start_time,end_time,subject,location,description,status,is_public")
    .order("meeting_date", { ascending: true })
    .order("start_time", { ascending: true })
    .limit(15);
  if (mode === "today") query = query.eq("meeting_date", today);
  if (mode === "week") {
    const start = weekStart(today);
    query = query.gte("meeting_date", start).lt("meeting_date", addDays(start, 7));
  }
  if (mode === "future") query = query.gte("meeting_date", today);
  const { data, error } = await query;
  if (error) throw new Error("دریافت جلسات انجام نشد.");
  if (!data?.length) {
    await send(chat, "برای این بازه جلسه‌ای ثبت نشده است.");
    return;
  }
  const title = mode === "today" ? "جلسات امروز" : mode === "week" ? "جلسات هفته جاری" : "جلسات پیش‌رو";
  const body = data.map((meeting, index) => formatMeetingLine(meeting as Meeting, index)).join("\n\n");
  await send(chat, title + "\n\n" + body + "\n\nبرای ویرایش، گزینه «ویرایش جلسه» را انتخاب کنید.");
}

async function searchMeetings(chat: string, userId: string, searchText: string, mode: "view" | "edit") {
  const date = parseDate(searchText);
  let query = admin.from("meetings")
    .select("id,meeting_date,start_time,end_time,subject,location,description,status,is_public")
    .order("meeting_date", { ascending: false })
    .order("start_time", { ascending: true })
    .limit(10);
  if (date) query = query.eq("meeting_date", date);
  else query = query.ilike("subject", "%" + searchText.trim() + "%");
  const { data, error } = await query;
  if (error) throw new Error("جست‌وجوی جلسات انجام نشد.");
  if (!data?.length) {
    await clearFlow(chat);
    await send(chat, "جلسه‌ای با این مشخصات پیدا نشد. عبارت دیگری وارد کنید یا از منوی اصلی استفاده کنید.");
    return;
  }
  const ids = data.map((meeting) => meeting.id);
  await saveFlow(chat, userId, mode === "view" ? "choose_view" : "choose_edit", { meeting_ids: ids });
  const rows = data.map((meeting, index) => formatMeetingLine(meeting as Meeting, index)).join("\n\n");
  await send(chat, "نتایج جست‌وجو:\n\n" + rows + "\n\nشماره جلسه موردنظر را ارسال کنید.", CANCEL_KEYBOARD);
}

async function getMeeting(meetingId: string): Promise<Meeting | null> {
  const { data, error } = await admin.from("meetings")
    .select("id,meeting_date,start_time,end_time,subject,location,description,status,is_public")
    .eq("id", meetingId).maybeSingle();
  if (error) throw new Error("دریافت جزئیات جلسه انجام نشد.");
  if (!data) return null;
  const { data: guests, error: guestsError } = await admin.from("meeting_guests")
    .select("guest_name").eq("meeting_id", meetingId).order("created_at", { ascending: true });
  if (guestsError) throw new Error("دریافت مهمانان جلسه انجام نشد.");
  return { ...(data as Meeting), meeting_guests: (guests ?? []) as Guest[] };
}

function parseGuestNames(value: string): string[] {
  const normalized = value.replace(/[؛،;]/g, ",");
  return Array.from(new Set(normalized.split(/[,\n]+/).map((name) => name.trim()).filter(Boolean)));
}

function draftFromMeeting(meeting: Meeting): Draft {
  return {
    meeting_id: meeting.id,
    meeting_date: meeting.meeting_date,
    start_time: String(meeting.start_time).slice(0, 5),
    end_time: String(meeting.end_time ?? "").slice(0, 5),
    subject: meeting.subject,
    location: meeting.location,
    description: meeting.description,
    is_public: meeting.is_public,
    guest_names: (meeting.meeting_guests ?? []).map((guest) => guest.guest_name),
  };
}

async function beginCreate(chat: string, userId: string) {
  const draft: Partial<Draft> = { is_public: true, guest_names: [], location: null, description: null };
  await saveFlow(chat, userId, "create_subject", { draft });
  await send(chat, "ثبت جلسه جدید\n\n۱) موضوع جلسه را وارد کنید. (حداقل ۳ و حداکثر ۳۰۰ نویسه)", CANCEL_KEYBOARD);
}

async function beginSearch(chat: string, userId: string, mode: "view" | "edit") {
  await saveFlow(chat, userId, mode === "view" ? "search_view" : "search_edit", {});
  await send(chat, (mode === "view" ? "برای مشاهده جزئیات، " : "برای ویرایش، ")
    + "موضوع جلسه یا تاریخ شمسی را ارسال کنید.\nنمونه تاریخ: ۱۴۰۵/۱۰/۰۵", CANCEL_KEYBOARD);
}

async function beginEdit(chat: string, userId: string, meeting: Meeting) {
  const draft = draftFromMeeting(meeting);
  await saveFlow(chat, userId, "edit_subject", { draft });
  await send(chat, "ویرایش جلسه\n\n" + formatMeetingLine(meeting)
    + "\n\nموضوع فعلی: " + draft.subject + "\nموضوع جدید را وارد کنید یا «بدون تغییر» را بزنید.", WIZARD_KEYBOARD);
}

async function showCreateConfirmation(chat: string, userId: string, draft: Draft) {
  await saveFlow(chat, userId, "create_confirm", { draft });
  await send(chat, "پیش‌نمایش جلسه جدید\n\n" + formatDraft(draft)
    + "\n\nبرای ثبت نهایی، «تأیید و ثبت» را انتخاب کنید.", CONFIRM_KEYBOARD);
}

async function showEditConfirmation(chat: string, userId: string, draft: Draft) {
  await saveFlow(chat, userId, "edit_confirm", { draft });
  await send(chat, "پیش‌نمایش تغییرات جلسه\n\n" + formatDraft(draft)
    + "\n\nبرای ذخیره تغییرات، «تأیید و ثبت» را انتخاب کنید.", CONFIRM_KEYBOARD);
}

async function createMeeting(chat: string, userId: string, draft: Draft, allowOverlap = false) {
  const { data, error } = await admin.rpc("bale_bot_create_meeting", {
    p_chat_id: chat,
    p_meeting_date: draft.meeting_date,
    p_start_time: draft.start_time,
    p_end_time: draft.end_time,
    p_subject: draft.subject,
    p_location: draft.location,
    p_description: draft.description,
    p_is_public: draft.is_public,
    p_guest_names: draft.guest_names,
    p_allow_overlap: allowOverlap,
  });
  if (error) {
    console.error("Bale meeting create RPC failed", error.message);
    if (error.message.includes("تداخل زمانی")) {
      await send(chat, error.message);
      return;
    }
    await send(chat, "ثبت جلسه انجام نشد. اطلاعات را بررسی کنید و دوباره تلاش کنید.");
    return;
  }
  const result = data as { created?: boolean; requires_confirmation?: boolean; conflicts?: Array<{ subject: string; start_time: string; end_time: string }>; id?: string; status?: string };
  if (result?.requires_confirmation && !result.created) {
    const conflicts = (result.conflicts ?? []).map((item) =>
      "• " + item.subject + " (" + String(item.start_time).slice(0, 5) + " تا " + String(item.end_time).slice(0, 5) + ")"
    ).join("\n");
    await saveFlow(chat, userId, "create_overlap_confirm", { draft });
    await send(chat, "در این بازه زمانی جلسه دیگری ثبت شده است:\n" + conflicts
      + "\n\nآیا با وجود تداخل ثبت شود؟", OVERLAP_KEYBOARD);
    return;
  }
  if (!result?.created || !result.id) {
    await send(chat, "ثبت جلسه از سرور تأیید نشد. لطفاً دوباره تلاش کنید.");
    return;
  }
  const status = statusLabels[result.status ?? ""] || "ثبت‌شده";
  await clearFlow(chat);
  await send(chat, "جلسه با موفقیت ثبت شد.\n\n" + formatDraft(draft)
    + "\nوضعیت: " + status + "\nشناسه جلسه: " + result.id.slice(0, 8));
}

async function updateMeeting(chat: string, draft: Draft) {
  const { data, error } = await admin.rpc("bale_bot_update_meeting", {
    p_chat_id: chat,
    p_meeting_id: draft.meeting_id,
    p_meeting_date: draft.meeting_date,
    p_start_time: draft.start_time,
    p_end_time: draft.end_time,
    p_subject: draft.subject,
    p_description: draft.description,
    p_location: draft.location,
    p_guest_names: draft.guest_names,
    p_is_public: draft.is_public,
  });
  if (error) {
    console.error("Bale meeting update RPC failed", error.message);
    if (error.message.includes("تداخل زمانی")) {
      await send(chat, error.message);
    } else if (error.code === "42501") {
      await send(chat, "طبق وضعیت فعلی این جلسه، مجوز ویرایش آن را ندارید.");
    } else {
      await send(chat, "ذخیره تغییرات جلسه انجام نشد. اطلاعات را بررسی کنید و دوباره تلاش کنید.");
    }
    return;
  }
  if (!data) {
    await send(chat, "سامانه شناسه به‌روزرسانی را تأیید نکرد.");
    return;
  }
  await clearFlow(chat);
  await send(chat, "تغییرات جلسه با موفقیت ذخیره شد. تاریخچه تغییرات و اعلان افراد مرتبط در سامانه ثبت شده است.");
}

async function askFlow(chat: string, userId: string, state: string, payload: Record<string, unknown>, message: string, keyboard = WIZARD_KEYBOARD) {
  await saveFlow(chat, userId, state, payload);
  await send(chat, message, keyboard);
}

async function handleFlow(chat: string, userId: string, state: string, payload: Record<string, unknown>, rawText: string) {
  const text = rawText.trim();
  const normalized = englishDigits(text);
  const isSkip = ["بدون تغییر", "رد شدن", "ردشدن", "رد"].includes(text);
  const isClear = text === "پاک کردن" || text === "حذف";
  const draft = (payload.draft ?? {}) as Partial<Draft>;

  if (state === "search_edit" || state === "search_view") {
    await searchMeetings(chat, userId, text, state === "search_view" ? "view" : "edit");
    return;
  }
  if (state === "choose_edit" || state === "choose_view") {
    const ids = Array.isArray(payload.meeting_ids) ? payload.meeting_ids as string[] : [];
    const index = Number(normalized) - 1;
    if (!Number.isInteger(index) || index < 0 || index >= ids.length) {
      await send(chat, "شماره معتبر نیست. یکی از شماره‌های فهرست را ارسال کنید یا عملیات را لغو کنید.", CANCEL_KEYBOARD);
      return;
    }
    const meeting = await getMeeting(ids[index]);
    if (!meeting) {
      await clearFlow(chat);
      await send(chat, "جلسه موردنظر دیگر در سامانه وجود ندارد.");
      return;
    }
    if (state === "choose_view") {
      await clearFlow(chat);
      const guests = (meeting.meeting_guests ?? []).map((guest) => guest.guest_name).join("، ");
      await send(chat,
        "جزئیات جلسه\n\n" + formatMeetingLine(meeting)
          + "\nمهمانان: " + (guests || "بدون مهمان")
          + "\nتوضیحات: " + (meeting.description || "ثبت نشده")
          + "\nنمایش در تقویم عمومی: " + (meeting.is_public ? "بله" : "خیر")
          + "\n\nبرای تغییر اطلاعات، از منوی اصلی «ویرایش جلسه» را انتخاب کنید."
      );
    } else {
      await beginEdit(chat, userId, meeting);
    }
    return;
  }

  if (state === "create_subject") {
    if (text.length < 3 || text.length > 300) {
      await send(chat, "موضوع باید حداقل ۳ و حداکثر ۳۰۰ نویسه باشد. دوباره وارد کنید.", CANCEL_KEYBOARD);
      return;
    }
    const next = { ...payload, draft: { ...draft, subject: text } };
    await askFlow(chat, userId, "create_location", next, "مکان برگزاری جلسه را وارد کنید. این فیلد در سایت اختیاری است؛ برای ردشدن «رد شدن» را بزنید.", OPTIONAL_KEYBOARD);
    return;
  }
  if (state === "create_location") {
    if (text.length > 300) { await send(chat, "مکان حداکثر ۳۰۰ نویسه است.", OPTIONAL_KEYBOARD); return; }
    const next = { ...payload, draft: { ...draft, location: isSkip || isClear ? null : (text || null) } };
    await askFlow(chat, userId, "create_date", next, "تاریخ جلسه را به شمسی وارد کنید. نمونه: ۱۴۰۵/۱۰/۰۵", CANCEL_KEYBOARD);
    return;
  }
  if (state === "create_date") {
    const date = parseDate(text);
    if (!date) { await send(chat, "تاریخ معتبر نیست. تاریخ شمسی را با قالب سال/ماه/روز وارد کنید؛ نمونه: ۱۴۰۵/۱۰/۰۵", CANCEL_KEYBOARD); return; }
    await askFlow(chat, userId, "create_start", { ...payload, draft: { ...draft, meeting_date: date } }, "ساعت شروع جلسه را وارد کنید. نمونه: ۱۰:۳۰", CANCEL_KEYBOARD);
    return;
  }
  if (state === "create_start") {
    const time = parseTime(text);
    if (!time) { await send(chat, "ساعت معتبر نیست. از قالب ۲۴ ساعته ساعت:دقیقه استفاده کنید؛ نمونه: ۱۰:۳۰", CANCEL_KEYBOARD); return; }
    await askFlow(chat, userId, "create_end", { ...payload, draft: { ...draft, start_time: time } }, "ساعت پایان جلسه را وارد کنید. نمونه: ۱۲:۰۰", CANCEL_KEYBOARD);
    return;
  }
  if (state === "create_end") {
    const time = parseTime(text);
    if (!time || time <= String(draft.start_time ?? "")) {
      await send(chat, "ساعت پایان باید معتبر و بعد از ساعت شروع باشد.", CANCEL_KEYBOARD);
      return;
    }
    await askFlow(chat, userId, "create_guests", { ...payload, draft: { ...draft, end_time: time } },
      "نام مهمانان را با ویرگول از هم جدا کنید. حداکثر ۳۰ مهمان؛ در صورت نداشتن مهمان «رد شدن» را بزنید.", OPTIONAL_KEYBOARD);
    return;
  }
  if (state === "create_guests") {
    const names = isSkip || isClear ? [] : parseGuestNames(text);
    if (names.length > 30 || names.some((name) => name.length > 200)) {
      await send(chat, "حداکثر ۳۰ مهمان مجاز است و نام هر مهمان باید حداکثر ۲۰۰ نویسه باشد.", OPTIONAL_KEYBOARD);
      return;
    }
    await askFlow(chat, userId, "create_description", { ...payload, draft: { ...draft, guest_names: names } },
      "توضیحات یا دستور جلسه را وارد کنید. برای ردشدن «رد شدن» را بزنید.", OPTIONAL_KEYBOARD);
    return;
  }
  if (state === "create_description") {
    if (text.length > 10000) { await send(chat, "توضیحات بیش از حد طولانی است؛ حداکثر ۱۰۰۰۰ نویسه.", OPTIONAL_KEYBOARD); return; }
    await askFlow(chat, userId, "create_public", { ...payload, draft: { ...draft, description: isSkip || isClear ? null : (text || null) } },
      "آیا جلسه در تقویم عمومی سایت نمایش داده شود؟ پاسخ «بله» یا «خیر» است. پیش‌فرض سایت: بله.", PUBLIC_KEYBOARD);
    return;
  }
  if (state === "create_public") {
    const value = text === "بله" || normalized.toLowerCase() === "yes" ? true
      : text === "خیر" || normalized.toLowerCase() === "no" ? false : null;
    if (value === null) { await send(chat, "لطفاً فقط «بله» یا «خیر» را انتخاب کنید.", PUBLIC_KEYBOARD); return; }
    const complete = { ...draft, is_public: value } as Draft;
    await showCreateConfirmation(chat, userId, complete);
    return;
  }
  if (state === "create_confirm") {
    if (text === "تأیید و ثبت" || text === "تایید و ثبت") {
      await createMeeting(chat, userId, draft as Draft, false);
    } else {
      await send(chat, "برای ثبت جلسه «تأیید و ثبت» یا برای بازگشت «انصراف» را انتخاب کنید.", CONFIRM_KEYBOARD);
    }
    return;
  }
  if (state === "create_overlap_confirm") {
    if (text === "ثبت با وجود تداخل") {
      await createMeeting(chat, userId, draft as Draft, true);
    } else {
      await clearFlow(chat);
      await send(chat, "ثبت جلسه لغو شد.");
    }
    return;
  }

  if (state === "edit_subject") {
    const value = isSkip ? draft.subject : text;
    if (value.length < 3 || value.length > 300) { await send(chat, "موضوع باید حداقل ۳ و حداکثر ۳۰۰ نویسه باشد.", WIZARD_KEYBOARD); return; }
    await askFlow(chat, userId, "edit_location", { ...payload, draft: { ...draft, subject: value } },
      "مکان فعلی: " + (draft.location || "ثبت نشده") + "\nمکان جدید را وارد کنید؛ «بدون تغییر» برای حفظ و «پاک کردن» برای حذف.", OPTIONAL_KEYBOARD);
    return;
  }
  if (state === "edit_location") {
    const location = isSkip ? (draft.location ?? null) : isClear ? null : text;
    if ((location ?? "").length > 300) { await send(chat, "مکان حداکثر ۳۰۰ نویسه است.", OPTIONAL_KEYBOARD); return; }
    await askFlow(chat, userId, "edit_date", { ...payload, draft: { ...draft, location } },
      "تاریخ فعلی: " + formatJalaliDate(String(draft.meeting_date)) + "\nتاریخ جدید شمسی را وارد کنید یا «بدون تغییر» را بزنید.", WIZARD_KEYBOARD);
    return;
  }
  if (state === "edit_date") {
    const date = isSkip ? String(draft.meeting_date) : parseDate(text);
    if (!date) { await send(chat, "تاریخ معتبر نیست. نمونه: ۱۴۰۵/۱۰/۰۵", WIZARD_KEYBOARD); return; }
    await askFlow(chat, userId, "edit_start", { ...payload, draft: { ...draft, meeting_date: date } },
      "ساعت شروع فعلی: " + String(draft.start_time) + "\nساعت شروع جدید را وارد کنید یا «بدون تغییر» را بزنید.", WIZARD_KEYBOARD);
    return;
  }
  if (state === "edit_start") {
    const time = isSkip ? String(draft.start_time) : parseTime(text);
    if (!time) { await send(chat, "ساعت معتبر نیست؛ نمونه: ۱۰:۳۰", WIZARD_KEYBOARD); return; }
    await askFlow(chat, userId, "edit_end", { ...payload, draft: { ...draft, start_time: time } },
      "ساعت پایان فعلی: " + String(draft.end_time) + "\nساعت پایان جدید را وارد کنید یا «بدون تغییر» را بزنید.", WIZARD_KEYBOARD);
    return;
  }
  if (state === "edit_end") {
    const time = isSkip ? String(draft.end_time) : parseTime(text);
    if (!time || time <= String(draft.start_time)) { await send(chat, "ساعت پایان باید معتبر و بعد از ساعت شروع باشد.", WIZARD_KEYBOARD); return; }
    await askFlow(chat, userId, "edit_guests", { ...payload, draft: { ...draft, end_time: time } },
      "مهمانان فعلی: " + (draft.guest_names?.join("، ") || "بدون مهمان")
        + "\nفهرست جدید را با ویرگول جدا کنید؛ «بدون تغییر» برای حفظ و «پاک کردن» برای حذف همه مهمانان.", OPTIONAL_KEYBOARD);
    return;
  }
  if (state === "edit_guests") {
    const names = isSkip ? (draft.guest_names ?? []) : isClear ? [] : parseGuestNames(text);
    if (names.length > 30 || names.some((name) => name.length > 200)) {
      await send(chat, "حداکثر ۳۰ مهمان مجاز است و نام هر مهمان باید حداکثر ۲۰۰ نویسه باشد.", OPTIONAL_KEYBOARD);
      return;
    }
    await askFlow(chat, userId, "edit_description", { ...payload, draft: { ...draft, guest_names: names } },
      "توضیحات فعلی: " + (draft.description || "ثبت نشده")
        + "\nتوضیحات جدید را وارد کنید؛ «بدون تغییر» برای حفظ و «پاک کردن» برای حذف.", OPTIONAL_KEYBOARD);
    return;
  }
  if (state === "edit_description") {
    const description = isSkip ? (draft.description ?? null) : isClear ? null : text;
    if ((description ?? "").length > 10000) { await send(chat, "توضیحات حداکثر ۱۰۰۰۰ نویسه است.", OPTIONAL_KEYBOARD); return; }
    await askFlow(chat, userId, "edit_public", { ...payload, draft: { ...draft, description } },
      "وضعیت انتشار فعلی: " + (draft.is_public ? "عمومی" : "خصوصی") + "\nجلسه در تقویم عمومی نمایش داده شود؟ بله یا خیر؛ برای حفظ وضعیت «بدون تغییر».", EDIT_PUBLIC_KEYBOARD);
    return;
  }
  if (state === "edit_public") {
    const value = isSkip ? Boolean(draft.is_public) : text === "بله" ? true : text === "خیر" ? false : null;
    if (value === null) { await send(chat, "لطفاً «بله»، «خیر» یا «بدون تغییر» را انتخاب کنید.", EDIT_PUBLIC_KEYBOARD); return; }
    await showEditConfirmation(chat, userId, { ...draft, is_public: value } as Draft);
    return;
  }
  if (state === "edit_confirm") {
    if (text === "تأیید و ثبت" || text === "تایید و ثبت") {
      await updateMeeting(chat, draft as Draft);
    } else {
      await send(chat, "برای ذخیره تغییرات «تأیید و ثبت» یا برای انصراف «انصراف» را انتخاب کنید.", CONFIRM_KEYBOARD);
    }
    return;
  }

  await clearFlow(chat);
  await send(chat, "مرحله قبلی قابل ادامه نیست. از منوی اصلی دوباره شروع کنید.");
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
    if (chatId === undefined || !incoming || message?.from?.is_bot === true) {
      return new Response("ok", { status: 200, headers });
    }
    const chat = String(chatId);
    if (message?.chat?.type && message.chat.type !== "private") {
      await send(chat, "برای حفظ محرمانگی اطلاعات، امکانات مدیریت جلسات فقط در گفت‌وگوی خصوصی ربات فعال است.");
      return new Response("ok", { status: 200, headers });
    }

    if (["قطع اتصال", "/disconnect", "/stop"].includes(incoming)) {
      const linkedConnection = await getConnection(chat);
      if (!linkedConnection) {
        await send(chat, "اتصال فعالی برای این گفت‌وگوی بله پیدا نشد. حساب شما در حال حاضر قطع است.");
        return new Response("ok", { status: 200, headers });
      }
      const { data: disconnected, error: disconnectError } = await admin.rpc("disconnect_bale_connection", {
        p_user_id: linkedConnection.user_id, p_chat_id: chat,
      });
      if (disconnectError || disconnected !== true) {
        await send(chat, "قطع اتصال در سامانه انجام نشد یا اتصال قبلاً قطع شده است. کمی بعد دوباره تلاش کنید.");
      } else {
        await clearFlow(chat);
        await send(chat, "اتصال حساب شما با موفقیت قطع شد. اعلان‌های سامانه دیگر به این گفت‌وگو ارسال نمی‌شوند.");
      }
      return new Response("ok", { status: 200, headers });
    }

    if (["بررسی اتصال", "/status", "/check"].includes(incoming)) {
      await sendConnectionStatus(chat);
      return new Response("ok", { status: 200, headers });
    }

    const connection = await getAuthorizedConnection(chat);

    if (incoming === "شروع" || incoming === "/start" || incoming.startsWith("/start ")) {
      if (connection) {
        await clearFlow(chat);
        await send(chat, "به دستیار مدیریت جلسات خوش آمدید. هر سه نقش فعال سامانه امکان مشاهده، ایجاد و ویرایش جلسه را دارند.");
      } else {
        await send(chat, "به ربات سامانه مدیریت جلسات خوش آمدید. برای اتصال، از پروفایل سایت کد شش‌رقمی دریافت کرده و در همین گفت‌وگو ارسال کنید.");
      }
      return new Response("ok", { status: 200, headers });
    }

    const normalizedIncoming = englishDigits(incoming);
    const codeMatch = normalizedIncoming.match(/(?:^|\s)(\d{6})(?:$|\s)/);
    if (codeMatch && !connection) {
      const chatHash = await sha256(chat);
      const { data: allowed, error: rateError } = await admin.rpc("allow_bale_webhook_attempt", { p_chat_hash: chatHash });
      if (rateError || allowed !== true) {
        await send(chat, "تعداد تلاش‌ها بیش از حد مجاز است. لطفاً ده دقیقه دیگر دوباره اقدام کنید.");
        return new Response("ok", { status: 200, headers });
      }
      const code = codeMatch[1];
      const keyForHash = await crypto.subtle.importKey("raw", new TextEncoder().encode(botToken), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
      const signature = await crypto.subtle.sign("HMAC", keyForHash, new TextEncoder().encode("bale_link:" + code));
      const hash = Array.from(new Uint8Array(signature)).map((byte) => byte.toString(16).padStart(2, "0")).join("");
      const { data: linked, error } = await admin.rpc("complete_bale_link", { p_code_hash: hash, p_chat_id: chat });
      if (!error && linked === true) {
        await admin.rpc("reset_bale_webhook_attempts", { p_chat_hash: chatHash });
        await send(chat, "اتصال حساب شما به ربات بله با موفقیت انجام شد. اکنون می‌توانید جلسات را مشاهده، ثبت و ویرایش کنید.");
      } else {
        await send(chat, "کد معتبر نیست، منقضی شده یا قبلاً استفاده شده است. از داخل پروفایل سامانه کد تازه دریافت کنید.");
      }
      return new Response("ok", { status: 200, headers });
    }

    if (!connection) {
      await send(chat, "برای استفاده از امکانات مدیریت جلسات، ابتدا حساب خود را از بخش پروفایل سایت به ربات بله متصل و تأیید کنید.");
      return new Response("ok", { status: 200, headers });
    }

    if (["منوی اصلی", "بازگشت", "لغو عملیات", "انصراف"].includes(incoming)) {
      await clearFlow(chat);
      await send(chat, "به منوی اصلی بازگشتید.");
      return new Response("ok", { status: 200, headers });
    }

    if (incoming === "جلسات امروز") {
      await clearFlow(chat); await showMeetings(chat, "today");
      return new Response("ok", { status: 200, headers });
    }
    if (incoming === "جلسات این هفته") {
      await clearFlow(chat); await showMeetings(chat, "week");
      return new Response("ok", { status: 200, headers });
    }
    if (incoming === "جلسات آینده" || incoming === "جلسات پیش‌رو") {
      await clearFlow(chat); await showMeetings(chat, "future");
      return new Response("ok", { status: 200, headers });
    }
    if (incoming === "ثبت جلسه جدید") {
      await beginCreate(chat, connection.user_id);
      return new Response("ok", { status: 200, headers });
    }
    if (incoming === "مشاهده جلسه" || incoming === "جست‌وجوی جلسه" || incoming === "جستجوی جلسه") {
      await beginSearch(chat, connection.user_id, "view");
      return new Response("ok", { status: 200, headers });
    }
    if (incoming === "ویرایش جلسه") {
      await beginSearch(chat, connection.user_id, "edit");
      return new Response("ok", { status: 200, headers });
    }

    const flow = await getFlow(chat, connection.user_id);
    if (flow) {
      await handleFlow(chat, connection.user_id, flow.state, flow.payload as Record<string, unknown>, incoming);
      return new Response("ok", { status: 200, headers });
    }

    await send(chat, "از منوی اصلی یکی از عملیات را انتخاب کنید. برای ثبت یا ویرایش جلسه، ابتدا گزینه مربوط را انتخاب کنید.");
    return new Response("ok", { status: 200, headers });
  } catch (error) {
    console.error("bale-webhook processing failure", error instanceof Error ? error.message : "unknown");
    return new Response("temporary_error", { status: 500, headers });
  }
});
