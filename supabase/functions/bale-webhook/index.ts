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
  creator_name?: string | null;
  latest_review_decision?: string | null;
  latest_review_reason?: string | null;
};
type ActionReport = {
  report_text: string;
  progress_percent: number | null;
  review_status: string;
  review_reason: string | null;
  submitted_at: string;
  reviewed_at: string | null;
  submitted_by_name?: string | null;
  reviewed_by_name?: string | null;
};
type Action = {
  id: string;
  meeting_id: string;
  title: string;
  description: string;
  due_at: string | null;
  priority: string;
  status: string;
  meeting_subject?: string | null;
  meeting_date?: string | null;
  meeting_status?: string | null;
  assignee_name?: string | null;
  latest_report_text?: string | null;
  latest_progress_percent?: number | null;
  latest_review_status?: string | null;
  latest_report_submitted_at?: string | null;
  reports?: ActionReport[];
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

const BASE_MAIN_KEYBOARD = {
  keyboard: [
    [{ text: "جلسات امروز" }, { text: "جلسات آینده" }],
    [{ text: "مشاهده جزئیات جلسه" }, { text: "ویرایش جلسه" }],
    [{ text: "اقدامات" }, { text: "ثبت جلسه جدید" }],
    [{ text: "بررسی اتصال" }, { text: "قطع اتصال" }],
  ],
  resize_keyboard: true,
};
const START_ONLY_KEYBOARD = {
  keyboard: [[{ text: "شروع" }]],
  resize_keyboard: true,
};
const REMOVE_KEYBOARD = { remove_keyboard: true as const };
const CANCEL_KEYBOARD = {
  keyboard: [[{ text: "لغو عملیات" }], [{ text: "منوی اصلی" }]],
  resize_keyboard: true,
};
const PUBLIC_KEYBOARD = {
  keyboard: [[{ text: "بله" }, { text: "خیر" }], [{ text: "لغو عملیات" }, { text: "منوی اصلی" }]],
  resize_keyboard: true,
};
const EDIT_PUBLIC_KEYBOARD = {
  keyboard: [[{ text: "بله" }, { text: "خیر" }, { text: "بدون تغییر" }], [{ text: "لغو عملیات" }, { text: "منوی اصلی" }]],
  resize_keyboard: true,
};
const WIZARD_KEYBOARD = {
  keyboard: [[{ text: "بدون تغییر" }, { text: "لغو عملیات" }], [{ text: "منوی اصلی" }]],
  resize_keyboard: true,
};
const OPTIONAL_KEYBOARD = {
  keyboard: [[{ text: "رد شدن" }, { text: "پاک کردن" }], [{ text: "لغو عملیات" }, { text: "منوی اصلی" }]],
  resize_keyboard: true,
};
const CONFIRM_KEYBOARD = {
  keyboard: [[{ text: "تأیید و ثبت" }, { text: "انصراف" }], [{ text: "منوی اصلی" }]],
  resize_keyboard: true,
};
const OVERLAP_KEYBOARD = {
  keyboard: [[{ text: "ثبت با وجود تداخل" }, { text: "لغو ثبت" }], [{ text: "منوی اصلی" }]],
  resize_keyboard: true,
};
async function sha256(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest)).map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

function englishDigits(value: string): string {
  return value.replace(/[۰-۹]/g, (digit) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(digit)))
    .replace(/[٠-٩]/g, (digit) => String("٠١٢٣٤٥٦٧٨٩".indexOf(digit)));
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
  const dateParts = new Intl.DateTimeFormat("fa-IR-u-ca-persian", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).formatToParts(date);
  const parts = new Map(dateParts.map((part) => [part.type, part.value]));
  const weekday = new Intl.DateTimeFormat("fa-IR-u-ca-persian", {
    weekday: "long",
    timeZone: "UTC",
  }).format(date);
  return [parts.get("day"), parts.get("month"), parts.get("year"), weekday].join(" ");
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

function persianDigits(value: string): string {
  return value.replace(/[0-9]/g, (digit) => "۰۱۲۳۴۵۶۷۸۹"[Number(digit)]);
}

type DateChoice = { label: string; value: string };

function buildWeekDateChoices(weekOffset = 0): DateChoice[] {
  const start = addDays(tehranToday(), weekOffset * 7);
  return Array.from({ length: 7 }, (_, index) => {
    const value = addDays(start, index);
    return { label: formatJalaliDate(value), value };
  });
}

function makeKeyboard(labels: string[], columns = 3, footer: string[] = []): { keyboard: { text: string }[][]; resize_keyboard: boolean } {
  const rows: { text: string }[][] = [];
  for (let i = 0; i < labels.length; i += columns) {
    rows.push(labels.slice(i, i + columns).map((text) => ({ text })));
  }
  for (let i = 0; i < footer.length; i += columns) {
    rows.push(footer.slice(i, i + columns).map((text) => ({ text })));
  }
  return { keyboard: rows, resize_keyboard: true };
}

function buildStartTimeChoices(): string[] {
  const result: string[] = [];
  for (let minutes = 0; minutes <= 23 * 60; minutes += 30) {
    result.push(String(Math.floor(minutes / 60)).padStart(2, "0") + ":" + String(minutes % 60).padStart(2, "0"));
  }
  return result;
}

function buildEndTimeChoices(startTime: string): string[] {
  const start = parseTime(startTime);
  if (!start) return [];
  const [hour, minute] = start.split(":").map(Number);
  const first = hour * 60 + minute + 30;
  const result: string[] = [];
  for (let minutes = first; minutes <= 23 * 60 + 30; minutes += 30) {
    result.push(String(Math.floor(minutes / 60)).padStart(2, "0") + ":" + String(minutes % 60).padStart(2, "0"));
  }
  return result;
}

function buildTimeKeyboard(values: string[], allowUnchanged = false) {
  const labels = values.map(persianDigits);
  if (allowUnchanged) labels.push("بدون تغییر");
  return makeKeyboard(labels, 3, ["لغو عملیات", "منوی اصلی"]);
}

async function showDatePicker(
  chat: string,
  userId: string,
  state: "create_date" | "edit_date" | "edit_field_date",
  draft: Record<string, unknown>,
  weekOffset = 0,
) {
  const choices = buildWeekDateChoices(weekOffset);
  const labels = choices.map((choice) => choice.label);
  const footer = [];
  if (weekOffset > 0) footer.push("هفته قبل");
  footer.push("هفته بعد");
  if (state === "edit_date") footer.unshift("بدون تغییر");
  if (state === "edit_field_date") footer.push("بازگشت به انتخاب بخش");
  footer.push("لغو عملیات", "منوی اصلی");
  await saveFlow(chat, userId, state, {
    draft,
    date_options: choices,
    week_offset: weekOffset,
  });
  const prompt = state === "create_date"
    ? "تاریخ جلسه را از فهرست هفت‌روزه زیر انتخاب کنید."
    : state === "edit_field_date"
    ? "تاریخ جدید جلسه را انتخاب کنید."
    : "تاریخ جدید جلسه را از فهرست زیر انتخاب کنید؛ برای حفظ تاریخ فعلی «بدون تغییر» را بزنید.";
  await send(chat, prompt, makeKeyboard(labels, 2, footer));
}

async function showTimePicker(
  chat: string,
  userId: string,
  state: "create_start" | "create_end" | "edit_start" | "edit_end" | "edit_field_start" | "edit_field_end",
  draft: Record<string, unknown>,
) {
  const isEnd = state === "create_end" || state === "edit_end" || state === "edit_field_end";
  const values = isEnd
    ? buildEndTimeChoices(String(draft.start_time ?? ""))
    : buildStartTimeChoices();
  const isEdit = state.startsWith("edit_");
  const existing = isEnd ? draft.end_time : draft.start_time;
  const canKeepExisting = isEdit && Boolean(existing)
    && (!isEnd || String(existing).slice(0, 5) > String(draft.start_time ?? "").slice(0, 5));
  const title = isEnd
    ? "ساعت پایان را انتخاب کنید. فقط ساعت‌های بعد از ساعت شروع نمایش داده شده‌اند."
    : "ساعت شروع جلسه را از فهرست زیر انتخاب کنید.";
  await saveFlow(chat, userId, state, { draft });
  const keyboard = buildTimeKeyboard(values, canKeepExisting);
  if (state === "edit_field_start" || state === "edit_field_end") {
    keyboard.keyboard.push([{ text: "بازگشت به انتخاب بخش" }]);
  }
  const currentLine = canKeepExisting && existing
    ? "\nساعت فعلی: " + persianDigits(String(existing).slice(0, 5)) + "؛ برای حفظ آن «بدون تغییر» را بزنید."
    : "";
  await send(chat, title + currentLine, keyboard);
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

const MEETING_SEPARATOR = "ـــــــــــــــــــــــــــــــــــــــــــــــــــــــــــــــــــــــــ";

function formatMeetingLine(meeting: Meeting, index?: number): string {
  const prefix = typeof index === "number" ? (index + 1) + ") " : "";
  return prefix + meeting.subject + "\n"
    + "*تاریخ:* " + formatJalaliDate(meeting.meeting_date) + "\n"
    + "*ساعت:* " + String(meeting.start_time).slice(0, 5) + " تا " + String(meeting.end_time ?? "—").slice(0, 5) + "\n"
    + "*مکان:* " + (meeting.location || "ثبت نشده") + "\n"
    + "*وضعیت:* " + (statusLabels[meeting.status] || meeting.status);
}

function formatMeetingListLine(meeting: Meeting, index?: number): string {
  const prefix = typeof index === "number" ? (index + 1) + ") " : "";
  const safeSubject = meeting.subject.replace(/\\/g, "\\\\").replace(/\*/g, "\\*").replace(/_/g, "\\_");
  const guests = (meeting.meeting_guests ?? []).map((guest) =>
    guest.guest_name.replace(/\\/g, "\\\\").replace(/\*/g, "\\*").replace(/_/g, "\\_")
  ).join("، ");
  return prefix + "*" + safeSubject + "*\n"
    + "*تاریخ:* " + formatJalaliDate(meeting.meeting_date) + "\n"
    + "*ساعت:* " + String(meeting.start_time).slice(0, 5) + " تا " + String(meeting.end_time ?? "—").slice(0, 5) + "\n"
    + "*مکان:* " + (meeting.location || "ثبت نشده") + "\n"
    + "*مهمانان:* " + (guests || "بدون مهمان") + "\n"
    + "*وضعیت:* " + (statusLabels[meeting.status] || meeting.status);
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

type ReplyMarkup =
  | { keyboard: { text: string }[][]; resize_keyboard?: boolean }
  | { inline_keyboard: { text: string; callback_data?: string; url?: string }[][] }
  | { remove_keyboard: true };

async function send(chatId: string, text: string, keyboard?: ReplyMarkup) {
  const replyMarkup = keyboard ?? await mainKeyboardForChat(chatId);
  const response = await fetch("https://tapi.bale.ai/bot" + botToken + "/sendMessage", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ chat_id: chatId, text, reply_markup: replyMarkup }),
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

async function canReviewMeetings(userId: string): Promise<boolean> {
  const { data, error } = await admin.from("user_roles")
    .select("role")
    .eq("user_id", userId)
    .eq("is_active", true);
  if (error) throw new Error("Role lookup failed");
  return (data ?? []).some((item) => ["director_general", "responsible_expert"].includes(item.role));
}

async function mainKeyboardForChat(chat: string) {
  const connection = await getConnection(chat);
  if (!connection || !await canReviewMeetings(connection.user_id)) return BASE_MAIN_KEYBOARD;
  return {
    keyboard: [
      [{ text: "جلسات امروز" }, { text: "جلسات آینده" }],
      [{ text: "بررسی درخواست‌ها" }],
      [{ text: "مشاهده جزئیات جلسه" }, { text: "ویرایش جلسه" }],
      [{ text: "اقدامات" }, { text: "ثبت جلسه جدید" }],
      [{ text: "بررسی اتصال" }, { text: "قطع اتصال" }],
    ],
    resize_keyboard: true,
  };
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
    await send(chat, "این گفت‌وگو هنوز به حساب سامانه متصل نیست. برای آغاز اتصال، دکمه «شروع» را انتخاب کنید.", START_ONLY_KEYBOARD);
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
    await send(chat, "اتصال بله شناسایی شد، اما حساب کاربری در سامانه فعال یا دارای نقش معتبر نیست. با مدیر سامانه تماس بگیرید.", START_ONLY_KEYBOARD);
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


async function showMeetings(chat: string, mode: "today" | "week") {
  const { data, error } = await admin.rpc("bale_bot_list_meetings", {
    p_chat_id: chat,
    p_mode: mode,
    p_search: null,
    p_date: null,
    p_offset: 0,
    p_limit: 15,
  });
  if (error) {
    console.error("Bale meeting list RPC failed", error.message, error.code, error.details);
    await send(chat, "دریافت فهرست جلسات انجام نشد. لطفاً کمی بعد دوباره تلاش کنید.");
    return;
  }
  const result = data as { items?: Meeting[]; total?: number };
  const items = result?.items ?? [];
  const title = mode === "today" ? "جلسات امروز" : "جلسات این هفته";
  if (!items.length) {
    await send(chat, title + ": در این بازه جلسه‌ای ثبت نشده است.");
    return;
  }
  const body = items.map((meeting, index) => formatMeetingListLine(meeting, index)).join("\n" + MEETING_SEPARATOR + "\n");
  const more = Number(result.total ?? 0) > items.length ? "\n\nبرای مشاهده همه موارد، «مشاهده جلسات» را انتخاب کنید." : "";
  await send(chat, title + "\n\n" + body + more);
}



async function showMeetingsForDate(chat: string, date: string, title: string) {
  const { data, error } = await admin.rpc("bale_bot_list_meetings", {
    p_chat_id: chat,
    p_mode: "search",
    p_search: null,
    p_date: date,
    p_offset: 0,
    p_limit: 15,
  });
  if (error) {
    console.error("Bale meeting date list RPC failed", error.message, error.code, error.details);
    await send(chat, "دریافت جلسات این تاریخ انجام نشد. لطفاً کمی بعد دوباره تلاش کنید.");
    return;
  }
  const result = data as { items?: Meeting[]; total?: number };
  const items = result?.items ?? [];
  const heading = title;
  if (!items.length) {
    await send(chat, heading + ": برای این روز جلسه‌ای ثبت نشده است.");
    return;
  }
  const body = items.map((meeting, index) => formatMeetingListLine(meeting, index)).join("\n" + MEETING_SEPARATOR + "\n");
  const more = Number(result.total ?? 0) > items.length
    ? "\n\nبرای مشاهده همه موارد، از گزینه «مشاهده جزئیات جلسه» استفاده کنید."
    : "";
  await send(chat, heading + "\n\n" + body + more);
}

async function showUpcomingMeetingsMenu(chat: string, userId: string) {
  await saveFlow(chat, userId, "upcoming_menu", {});
  await send(
    chat,
    "بازه موردنظر را برای مشاهده جلسات انتخاب کنید:",
    makeKeyboard(["جلسات فردا", "جلسات این هفته", "تاریخ انتخابی"], 1, ["منوی اصلی"]),
  );
}

async function showUpcomingDatePicker(chat: string, userId: string, weekOffset = 0) {
  const safeOffset = Math.max(0, weekOffset);
  const choices = buildWeekDateChoices(safeOffset);
  const footer: string[] = [];
  if (safeOffset > 0) footer.push("هفته قبل");
  footer.push("هفته بعد", "بازگشت به گزینه‌ها", "منوی اصلی");
  await saveFlow(chat, userId, "upcoming_pick_date", {
    date_options: choices,
    week_offset: safeOffset,
  });
  await send(
    chat,
    "یکی از روزهای این فهرست هفت‌روزه را انتخاب کنید تا جلسات همان روز نمایش داده شود:",
    makeKeyboard(choices.map((choice) => choice.label), 2, footer),
  );
}

function truncateKeyboardLabel(value: string, maxLength = 64): string {
  const chars = Array.from(value.trim());
  return chars.length <= maxLength ? chars.join("") : chars.slice(0, maxLength - 1).join("") + "…";
}

function buildMeetingChoiceLabels(items: Meeting[]): string[] {
  const used = new Set<string>();
  return items.map((meeting, index) => {
    const subject = meeting.subject.trim() || "جلسه بدون عنوان";
    const date = formatJalaliDate(meeting.meeting_date);
    const time = persianDigits(String(meeting.start_time).slice(0, 5));
    const identity = subject + " | " + date + " | " + time;
    let label = truncateKeyboardLabel(identity);
    if (used.has(label)) {
      const suffix = " · " + persianDigits(String(index + 1));
      label = truncateKeyboardLabel(identity, 64 - Array.from(suffix).length) + suffix;
    }
    used.add(label);
    return label;
  });
}

function meetingSelectionKeyboard(labels: string[], hasMore: boolean, offset: number) {
  const footer: string[] = [];
  if (offset > 0) footer.push("صفحه قبل");
  if (hasMore) footer.push("صفحه بعد");
  footer.push("لغو عملیات", "منوی اصلی");
  return makeKeyboard(labels, 1, footer);
}

async function listMeetingChoices(
  chat: string,
  userId: string,
  mode: "all" | "upcoming",
  offset = 0,
) {
  const { data, error } = await admin.rpc("bale_bot_list_meetings", {
    p_chat_id: chat,
    p_mode: mode,
    p_search: null,
    p_date: null,
    p_offset: offset,
    p_limit: 10,
  });
  if (error) {
    console.error("Bale meeting selection RPC failed", error.message, error.code, error.details);
    await send(chat, "فهرست جلسات دریافت نشد. لطفاً کمی بعد دوباره تلاش کنید.");
    return;
  }
  const result = data as { items?: Meeting[]; total?: number; has_more?: boolean };
  const items = result?.items ?? [];
  if (!items.length) {
    await clearFlow(chat);
    await send(chat, mode === "upcoming"
      ? "برای امروز یا روزهای آینده جلسه‌ای برای ویرایش وجود ندارد."
      : "هنوز جلسه‌ای برای مشاهده در سامانه ثبت نشده است.");
    return;
  }
  const state = mode === "upcoming" ? "choose_edit" : "choose_view";
  const labels = buildMeetingChoiceLabels(items);
  await saveFlow(chat, userId, state, {
    meeting_ids: items.map((meeting) => meeting.id),
    meeting_labels: labels,
    mode,
    offset,
    has_more: Boolean(result.has_more),
  });
  const title = mode === "upcoming" ? "انتخاب جلسه برای ویرایش" : "مشاهده جزئیات جلسه";
  const instruction = mode === "upcoming"
    ? "همه جلساتی که تاریخ آن‌ها امروز یا بعد از امروز است در این فهرست قرار دارند."
    : "برای مشاهده جزئیات، عنوان جلسه موردنظر را انتخاب کنید.";
  const body = labels.map((label) => "• " + label).join("\n" + MEETING_SEPARATOR + "\n");
  await send(chat, title + "\n\n" + instruction + "\n\n" + body,
    meetingSelectionKeyboard(labels, Boolean(result.has_more), offset));
}

async function getMeeting(chat: string, meetingId: string): Promise<Meeting | null> {
  const { data, error } = await admin.rpc("bale_bot_get_meeting", {
    p_chat_id: chat,
    p_meeting_id: meetingId,
  });
  if (error) {
    console.error("Bale meeting detail RPC failed", error.message, error.code, error.details);
    throw new Error("دریافت جزئیات جلسه انجام نشد.");
  }
  return data ? data as Meeting : null;
}

async function getAction(chat: string, actionId: string): Promise<Action | null> {
  const { data, error } = await admin.rpc("bale_bot_get_action", {
    p_chat_id: chat,
    p_action_id: actionId,
  });
  if (error) {
    console.error("Bale action detail RPC failed", error.message, error.code, error.details);
    throw new Error("دریافت جزئیات اقدام انجام نشد.");
  }
  return data ? data as Action : null;
}

function buildActionChoiceLabels(items: Action[]): string[] {
  const counts = new Map<string, number>();
  for (const action of items) {
    const title = action.title.trim() || "اقدام بدون عنوان";
    counts.set(title, (counts.get(title) ?? 0) + 1);
  }
  const used = new Set<string>();
  return items.map((action, index) => {
    const title = action.title.trim() || "اقدام بدون عنوان";
    const status = actionStatusLabels[action.status] || action.status || "وضعیت نامشخص";
    const reportStatus = action.latest_review_status
      ? reportReviewLabels[action.latest_review_status] || action.latest_review_status
      : "";
    const statusSuffix = " [" + status + (reportStatus ? "؛ گزارش: " + reportStatus : "") + "]";
    let identity = counts.get(title)! > 1
      ? title + " | " + (action.meeting_subject || "جلسه مرتبط")
      : title;
    if (used.has(truncateKeyboardLabel(identity, Math.max(1, 64 - Array.from(statusSuffix).length)) + statusSuffix)) {
      identity = title + " | " + (action.meeting_subject || "جلسه مرتبط")
        + (action.meeting_date ? " | " + formatJalaliDate(action.meeting_date) : "");
    }
    const suffix = " · " + persianDigits(String(index + 1));
    let label = truncateKeyboardLabel(identity, Math.max(1, 64 - Array.from(statusSuffix + suffix).length))
      + statusSuffix;
    if (used.has(label)) label = truncateKeyboardLabel(identity, Math.max(1, 64 - Array.from(statusSuffix + suffix).length)) + statusSuffix + suffix;
    used.add(label);
    return label;
  });
}

async function listActionChoices(chat: string, userId: string, offset = 0) {
  const [actionResponse, meetingResponse] = await Promise.all([
    admin.rpc("bale_bot_list_actions", {
      p_chat_id: chat,
      p_offset: offset,
      p_limit: 10,
    }),
    admin.rpc("bale_bot_list_returned_meetings", {
      p_chat_id: chat,
      p_offset: 0,
      p_limit: 100,
    }),
  ]);

  const { data, error } = actionResponse;
  if (error) {
    console.error("Bale action selection RPC failed", error.message, error.code, error.details);
    await send(chat, "فهرست اقدامات دریافت نشد. لطفاً کمی بعد دوباره تلاش کنید.");
    return;
  }
  const { data: meetingData, error: meetingError } = meetingResponse;
  if (meetingError) {
    console.error("Bale returned-meeting list RPC failed", meetingError.message, meetingError.code, meetingError.details);
    await send(chat, "فهرست جلسه‌های برگشت‌خورده برای اصلاح دریافت نشد. لطفاً دوباره تلاش کنید.");
    return;
  }

  const result = data as { items?: Action[]; total?: number; has_more?: boolean };
  const returnedResult = meetingData as { items?: Meeting[]; total?: number; has_more?: boolean } | null;
  const items = result?.items ?? [];
  const returnedMeetings = returnedResult?.items ?? [];
  const actionLabels = buildActionChoiceLabels(items);
  const meetingLabels = returnedMeetings.map((meeting) =>
    truncateKeyboardLabel("برگشت برای اصلاح: " + meeting.subject + " | " + formatJalaliDate(meeting.meeting_date))
  );

  // Put returned meetings first so they remain immediately visible even when many follow-up actions exist.
  const labels = [...meetingLabels, ...actionLabels];
  if (!labels.length) {
    await clearFlow(chat);
    await send(chat, "در حال حاضر اقدام پیگیری یا جلسه برگشت‌خورده‌ای برای اصلاح در دسترس شما نیست.");
    return;
  }

  await saveFlow(chat, userId, "choose_action", {
    action_ids: items.map((action) => action.id),
    action_labels: actionLabels,
    returned_meeting_ids: returnedMeetings.map((meeting) => meeting.id),
    returned_meeting_labels: meetingLabels,
    offset,
    has_more: Boolean(result?.has_more),
  });

  const footer: string[] = [];
  if (offset > 0) footer.push("صفحه قبل");
  if (result?.has_more) footer.push("صفحه بعد");
  footer.push("لغو عملیات", "منوی اصلی");

  await send(
    chat,
    "جلسات برگشت‌خورده برای اصلاح:\n"
      + (meetingLabels.length ? meetingLabels.map((label) => "• " + label).join("\n") : "موردی وجود ندارد.")
      + "\n\nاقدامات پیگیری:\n"
      + (actionLabels.length ? actionLabels.map((label) => "• " + label).join("\n") : "موردی ثبت نشده است.")
      + "\n\nبرای مشاهده جزئیات، عنوان موردنظر را انتخاب کنید.",
    makeKeyboard(labels, 1, footer),
  );
}

function meetingReviewKeyboard(meetingId: string) {
  return {
    inline_keyboard: [
      [
        { text: "تأیید", callback_data: "mr:approved:" + meetingId },
        { text: "رد", callback_data: "mr:rejected:" + meetingId },
      ],
      [{ text: "برگشت به اصلاح", callback_data: "mr:returned:" + meetingId }],
    ],
  };
}

function reviewRequestLabel(meeting: Meeting, index: number): string {
  const stateLabel = meeting.status === "revision_submitted" ? "اصلاح‌شده؛ آماده بررسی" : "در انتظار تأیید";
  const suffix = " · " + persianDigits(String(index + 1));
  return truncateKeyboardLabel(
    meeting.subject + " | " + formatJalaliDate(meeting.meeting_date)
      + " | " + persianDigits(String(meeting.start_time).slice(0, 5))
      + " [" + stateLabel + "]",
    64 - Array.from(suffix).length,
  ) + suffix;
}

async function listReviewRequests(chat: string, userId: string, offset = 0) {
  if (!await canReviewMeetings(userId)) {
    await send(chat, "بخش بررسی درخواست‌ها فقط برای مدیرکل و کارشناس مسئول فعال است.");
    return;
  }
  const { data, error } = await admin.rpc("bale_bot_list_review_requests", {
    p_chat_id: chat,
    p_offset: offset,
    p_limit: 20,
  });
  if (error) {
    console.error("Bale review request list failed", error.message, error.code, error.details);
    await send(chat, "دریافت درخواست‌های در انتظار بررسی انجام نشد. لطفاً دوباره تلاش کنید.");
    return;
  }
  const result = data as { items?: Meeting[]; total?: number; has_more?: boolean };
  const items = result?.items ?? [];
  if (!items.length) {
    await clearFlow(chat);
    await send(chat, "در حال حاضر درخواست جلسه‌ای در انتظار بررسی وجود ندارد.");
    return;
  }
  const labels = items.map(reviewRequestLabel);
  await saveFlow(chat, userId, "choose_review_request", {
    review_request_ids: items.map((item) => item.id),
    review_request_labels: labels,
    review_request_creators: items.map((item) => item.creator_name ?? null),
    offset,
    has_more: Boolean(result.has_more),
  });
  const footer: string[] = [];
  if (offset > 0) footer.push("صفحه قبل");
  if (result.has_more) footer.push("صفحه بعد");
  footer.push("لغو عملیات", "منوی اصلی");
  await send(
    chat,
    "درخواست‌های جلسه در انتظار بررسی\n\n"
      + items.map((item, index) =>
        (index + 1) + ") " + item.subject
          + "\nتاریخ: " + formatJalaliDate(item.meeting_date)
          + " | ساعت: " + persianDigits(String(item.start_time).slice(0, 5))
          + "\nثبت‌کننده: " + (item.creator_name || "نامشخص")
          + "\nوضعیت: " + (statusLabels[item.status] || item.status)
      ).join("\n\n")
      + "\n\nبرای بررسی، عنوان درخواست را انتخاب کنید.",
    makeKeyboard(labels, 1, footer),
  );
}

async function showReviewRequestDetails(chat: string, meetingId: string, creatorName?: string | null) {
  const meeting = await getMeeting(chat, meetingId);
  if (!meeting) {
    await send(chat, "درخواست جلسه دیگر در سامانه قابل مشاهده نیست.");
    return;
  }
  if (!["pending_approval", "revision_submitted"].includes(meeting.status)) {
    await send(chat, "این درخواست قبلاً بررسی شده یا در وضعیت قابل بررسی نیست. فهرست درخواست‌ها را تازه‌سازی کنید.");
    return;
  }
  const latestReason = meeting.latest_review_reason
    ? "\nدلیل بازبینی قبلی: " + meeting.latest_review_reason
    : "";
  await send(
    chat,
    "بررسی درخواست جلسه\n\n" + formatMeetingLine(meeting)
      + "\nثبت‌کننده: " + (creatorName || "نامشخص")
      + latestReason
      + "\n\nیکی از سه تصمیم زیر را انتخاب کنید.",
    meetingReviewKeyboard(meeting.id),
  );
}

const actionPriorityLabels: Record<string, string> = {
  urgent: "فوری",
  high: "بالا",
  normal: "عادی",
  low: "پایین",
};
const actionStatusLabels: Record<string, string> = {
  assigned: "ارجاع‌شده",
  in_progress: "در حال انجام",
  submitted_for_review: "در انتظار تأیید نهایی",
  returned: "برگشت برای اصلاح",
  completed: "تکمیل‌شده",
};
const reportReviewLabels: Record<string, string> = {
  pending: "در انتظار بررسی",
  approved: "تأییدشده",
  returned: "برگشت برای اصلاح",
};

function formatActionDateTime(value: string | null | undefined): string {
  if (!value) return "تعیین نشده";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  const dateParts = new Intl.DateTimeFormat("fa-IR-u-ca-persian", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    timeZone: "Asia/Tehran",
  }).formatToParts(date);
  const parts = new Map(dateParts.map((part) => [part.type, part.value]));
  const dateText = [parts.get("day"), parts.get("month"), parts.get("year"), parts.get("weekday")].join(" ");
  const timeText = [parts.get("hour"), parts.get("minute")].filter(Boolean).join(":");
  return dateText + (timeText ? "، " + timeText : "");
}

function formatActionDetails(action: Action): string {
  const reports = action.reports ?? [];
  const reportText = reports.length
    ? reports.map((report, index) =>
      (index === 0 ? "آخرین گزارش پیشرفت" : "گزارش پیشین " + persianDigits(String(index + 1)))
        + "\nپیشرفت: " + (report.progress_percent === null ? "اعلام نشده" : persianDigits(String(report.progress_percent)) + "٪")
        + "\nوضعیت بررسی: " + (reportReviewLabels[report.review_status] || report.review_status)
        + "\nثبت‌کننده: " + (report.submitted_by_name || "ثبت نشده")
        + "\nتاریخ ثبت: " + formatActionDateTime(report.submitted_at)
        + "\nشرح گزارش: " + report.report_text
        + (report.review_reason ? "\nدلیل بازگشت: " + report.review_reason : "")
      ).join("\n\n")
    : "هنوز گزارشی برای این اقدام ثبت نشده است.";
  return "جزئیات اقدام\n\n"
    + "عنوان: " + action.title
    + "\nجلسه مرتبط: " + (action.meeting_subject || "ثبت نشده")
    + "\nتاریخ جلسه: " + (action.meeting_date ? formatJalaliDate(action.meeting_date) : "ثبت نشده")
    + "\nشرح اقدام: " + action.description
    + "\nمسئول پیگیری: " + (action.assignee_name || "تعیین نشده")
    + "\nمهلت انجام: " + formatActionDateTime(action.due_at)
    + "\nاولویت: " + (actionPriorityLabels[action.priority] || action.priority)
    + "\nوضعیت اقدام: " + (actionStatusLabels[action.status] || action.status)
    + "\nوضعیت آخرین گزارش: " + (action.latest_review_status
      ? (reportReviewLabels[action.latest_review_status] || action.latest_review_status)
      : "گزارشی ثبت نشده")
    + "\n\n" + reportText;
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
  await send(chat, "ثبت جلسه جدید\n\n۱) موضوع جلسه را وارد کنید. (حداکثر ۳۰۰ نویسه)", CANCEL_KEYBOARD);
}

const EDIT_FIELD_OPTIONS = [
  { key: "subject", label: "موضوع جلسه" },
  { key: "location", label: "مکان جلسه" },
  { key: "date", label: "تاریخ جلسه" },
  { key: "start", label: "ساعت شروع" },
  { key: "end", label: "ساعت پایان" },
  { key: "guests", label: "مهمانان" },
  { key: "description", label: "توضیحات" },
  { key: "public", label: "نمایش در تقویم عمومی" },
] as const;

function formatEditFieldValue(field: string, draft: Draft): string {
  switch (field) {
    case "subject": return draft.subject || "ثبت نشده";
    case "location": return draft.location || "ثبت نشده";
    case "date": return formatJalaliDate(draft.meeting_date);
    case "start": return persianDigits(draft.start_time);
    case "end": return persianDigits(draft.end_time);
    case "guests": return draft.guest_names.length ? draft.guest_names.join("، ") : "بدون مهمان";
    case "description": return draft.description || "ثبت نشده";
    case "public": return draft.is_public ? "بله، عمومی" : "خیر، خصوصی";
    default: return "ثبت نشده";
  }
}

async function showEditFieldChoices(chat: string, userId: string, meeting: Meeting, notice = "") {
  await saveFlow(chat, userId, "choose_edit_field", { meeting_id: meeting.id });
  const heading = notice ? notice + "\n\n" : "";
  await send(
    chat,
    heading + "ویرایش جلسه: " + meeting.subject
      + "\n\nکدام بخش را می‌خواهید ویرایش کنید؟ فقط همان بخش تغییر خواهد کرد.",
    makeKeyboard(EDIT_FIELD_OPTIONS.map((field) => field.label), 2, ["منوی اصلی"]),
  );
}

async function beginEditField(chat: string, userId: string, meeting: Meeting, field: string) {
  const draft = draftFromMeeting(meeting);
  const label = EDIT_FIELD_OPTIONS.find((item) => item.key === field)?.label ?? "بخش انتخاب‌شده";
  if (field === "date") {
    const todayMs = Date.parse(tehranToday() + "T12:00:00.000Z");
    const selectedMs = Date.parse(draft.meeting_date + "T12:00:00.000Z");
    const weekOffset = Math.max(0, Math.floor((selectedMs - todayMs) / (7 * 86400000)));
    await showDatePicker(chat, userId, "edit_field_date", draft as unknown as Record<string, unknown>, weekOffset);
    return;
  }
  if (field === "start") {
    await showTimePicker(chat, userId, "edit_field_start", draft as unknown as Record<string, unknown>);
    return;
  }
  if (field === "end") {
    await showTimePicker(chat, userId, "edit_field_end", draft as unknown as Record<string, unknown>);
    return;
  }
  if (field === "public") {
    await askFlow(
      chat, userId, "edit_field_public", { draft, field },
      "وضعیت فعلی انتشار: " + (draft.is_public ? "عمومی" : "خصوصی")
        + "\nوضعیت جدید را انتخاب کنید.",
      makeKeyboard(["بله", "خیر"], 2, ["بازگشت به انتخاب بخش", "لغو عملیات", "منوی اصلی"]),
    );
    return;
  }
  const currentValue = formatEditFieldValue(field, draft);
  const keyboard = field === "subject"
    ? makeKeyboard(["بدون تغییر"], 1, ["بازگشت به انتخاب بخش", "لغو عملیات", "منوی اصلی"])
    : makeKeyboard(["بدون تغییر", "پاک کردن"], 2, ["بازگشت به انتخاب بخش", "لغو عملیات", "منوی اصلی"]);
  const prompts: Record<string, string> = {
    subject: "موضوع فعلی: " + currentValue + "\nموضوع جدید را وارد کنید.",
    location: "مکان فعلی: " + currentValue + "\nمکان جدید را وارد کنید. برای حذف مکان «پاک کردن» را بزنید.",
    guests: "مهمانان فعلی: " + currentValue + "\nنام مهمانان جدید را با ویرگول جدا کنید؛ برای حذف همه مهمانان «پاک کردن» را بزنید.",
    description: "توضیحات فعلی: " + currentValue + "\nتوضیحات جدید را وارد کنید؛ برای حذف توضیحات «پاک کردن» را بزنید.",
  };
  await askFlow(chat, userId, "edit_field_value", { draft, field }, prompts[field] || ("مقدار جدید " + label + " را وارد کنید."), keyboard);
}

async function showEditFieldConfirmation(
  chat: string,
  userId: string,
  draft: Draft,
  field: string,
  oldValue: string,
  newValue: string,
) {
  const label = EDIT_FIELD_OPTIONS.find((item) => item.key === field)?.label ?? "بخش انتخاب‌شده";
  await saveFlow(chat, userId, "edit_field_confirm", { draft, field_label: label });
  await send(
    chat,
    "پیش‌نمایش ویرایش جلسه\n\nبخش: " + label
      + "\nمقدار قبلی: " + oldValue
      + "\nمقدار جدید: " + newValue
      + "\n\nبرای ثبت همین تغییر، «تأیید و ثبت» را انتخاب کنید.",
    makeKeyboard(["تأیید و ثبت"], 1, ["بازگشت به انتخاب بخش", "منوی اصلی"]),
  );
}

async function beginEdit(chat: string, userId: string, meeting: Meeting) {
  await showEditFieldChoices(chat, userId, meeting);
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

async function updateMeeting(chat: string, draft: Draft, userId?: string, editedField?: string) {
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
  if (userId && draft.meeting_id) {
    try {
      const updatedMeeting = await getMeeting(chat, draft.meeting_id);
      if (updatedMeeting) {
        const notice = editedField
          ? "بخش «" + editedField + "» با موفقیت ویرایش شد. تاریخچه تغییرات و اعلان افراد مرتبط ثبت شده است."
          : "تغییرات جلسه با موفقیت ذخیره شد.";
        await showEditFieldChoices(chat, userId, updatedMeeting, notice);
        return;
      }
    } catch (refreshError) {
      console.error("Bale updated meeting refresh failed", refreshError instanceof Error ? refreshError.message : "unknown");
    }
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

  if (state === "upcoming_menu") {
    if (text === "جلسات فردا") {
      await clearFlow(chat);
      await showMeetingsForDate(chat, addDays(tehranToday(), 1), "جلسات فردا");
      return;
    }
    if (text === "جلسات این هفته") {
      await clearFlow(chat);
      await showMeetings(chat, "week");
      return;
    }
    if (text === "تاریخ انتخابی") {
      await showUpcomingDatePicker(chat, userId, 0);
      return;
    }
    await showUpcomingMeetingsMenu(chat, userId);
    return;
  }

  if (state === "upcoming_pick_date") {
    const currentOffset = Math.max(0, Number(payload.week_offset ?? 0));
    if (text === "هفته بعد" || (text === "هفته قبل" && currentOffset > 0)) {
      const nextOffset = Math.max(0, currentOffset + (text === "هفته بعد" ? 1 : -1));
      await showUpcomingDatePicker(chat, userId, nextOffset);
      return;
    }
    if (text === "بازگشت به گزینه‌ها") {
      await showUpcomingMeetingsMenu(chat, userId);
      return;
    }
    const choices = Array.isArray(payload.date_options) ? payload.date_options as DateChoice[] : [];
    const selected = choices.find((choice) => choice.label === text);
    if (!selected) {
      await showUpcomingDatePicker(chat, userId, currentOffset);
      return;
    }
    await clearFlow(chat);
    await showMeetingsForDate(chat, selected.value, "جلسات تاریخ انتخابی");
    return;
  }

  if (state === "review_return_reason") {
    if (text.length < 5 || text.length > 1000) {
      await send(chat, "دلیل برگشت باید دست‌کم ۵ و حداکثر ۱۰۰۰ نویسه باشد. لطفاً دلیل را روشن و مشخص بنویسید.", CANCEL_KEYBOARD);
      return;
    }
    const meetingId = String(payload.meeting_id ?? "");
    const { data, error } = await admin.rpc("bale_bot_review_meeting_request", {
      p_chat_id: chat,
      p_meeting_id: meetingId,
      p_decision: "returned",
      p_reason: text,
    });
    if (error || !data) {
      console.error("Bale returned meeting review failed", error?.message, error?.code);
      await clearFlow(chat);
      await send(chat, "ثبت برگشت به اصلاح انجام نشد؛ ممکن است درخواست قبلاً بررسی شده باشد. از بخش «بررسی درخواست‌ها» وضعیت آن را بررسی کنید.");
      return;
    }
    await clearFlow(chat);
    let subject = "درخواست جلسه";
    try {
      const meeting = await getMeeting(chat, meetingId);
      if (meeting?.subject) subject = meeting.subject;
    } catch {
      // The review decision has already been committed.
    }
    await send(chat, "درخواست جلسه «" + subject + "» برای اصلاح برگشت داده شد.\nدلیل ثبت‌شده: " + text);
    return;
  }

  if (state === "choose_review_request") {
    if (text === "صفحه بعد" || text === "صفحه قبل") {
      const offset = Number(payload.offset ?? 0);
      const nextOffset = Math.max(0, offset + (text === "صفحه بعد" ? 20 : -20));
      await listReviewRequests(chat, userId, nextOffset);
      return;
    }
    const ids = Array.isArray(payload.review_request_ids) ? payload.review_request_ids as string[] : [];
    const labels = Array.isArray(payload.review_request_labels) ? payload.review_request_labels as string[] : [];
    const creators = Array.isArray(payload.review_request_creators) ? payload.review_request_creators as Array<string | null> : [];
    const index = labels.indexOf(text);
    if (index >= 0 && index < ids.length) {
      await clearFlow(chat);
      await showReviewRequestDetails(chat, ids[index], creators[index] ?? null);
      return;
    }
    await listReviewRequests(chat, userId, Number(payload.offset ?? 0));
    return;
  }



  if (state === "choose_action") {
    if (text === "صفحه بعد" || text === "صفحه قبل") {
      const offset = Number(payload.offset ?? 0);
      const nextOffset = Math.max(0, offset + (text === "صفحه بعد" ? 10 : -10));
      await listActionChoices(chat, userId, nextOffset);
      return;
    }
    const actionIds = Array.isArray(payload.action_ids) ? payload.action_ids as string[] : [];
    const actionLabels = Array.isArray(payload.action_labels) ? payload.action_labels as string[] : [];
    const meetingIds = Array.isArray(payload.returned_meeting_ids) ? payload.returned_meeting_ids as string[] : [];
    const meetingLabels = Array.isArray(payload.returned_meeting_labels) ? payload.returned_meeting_labels as string[] : [];
    const actionIndex = actionLabels.indexOf(text);
    if (actionIndex >= 0 && actionIndex < actionIds.length) {
      const action = await getAction(chat, actionIds[actionIndex]);
      if (!action) {
        await clearFlow(chat);
        await send(chat, "اقدام موردنظر دیگر برای این حساب قابل مشاهده نیست.");
        return;
      }
      await clearFlow(chat);
      await send(chat, formatActionDetails(action), await mainKeyboardForChat(chat));
      return;
    }
    const meetingIndex = meetingLabels.indexOf(text);
    if (meetingIndex >= 0 && meetingIndex < meetingIds.length) {
      const meeting = await getMeeting(chat, meetingIds[meetingIndex]);
      if (!meeting) {
        await clearFlow(chat);
        await send(chat, "جلسه موردنظر دیگر برای این حساب قابل مشاهده نیست.");
        return;
      }
      await clearFlow(chat);
      await send(chat,
        "جلسه برگشت‌خورده برای اصلاح\n\n" + formatMeetingLine(meeting)
          + "\nوضعیت: " + (statusLabels[meeting.status] || meeting.status)
          + "\n\nبرای مشاهده دلیل و ثبت اصلاحات، از گزینه «ویرایش جلسه» استفاده کنید.",
        await mainKeyboardForChat(chat));
      return;
    }
    await listActionChoices(chat, userId, Number(payload.offset ?? 0));
    return;
  }

  if (state === "choose_edit_field") {
    const selected = EDIT_FIELD_OPTIONS.find((item) => item.label === text);
    if (!selected) {
      const meeting = await getMeeting(chat, String(payload.meeting_id ?? ""));
      if (meeting) await showEditFieldChoices(chat, userId, meeting);
      else { await clearFlow(chat); await send(chat, "جلسه موردنظر دیگر در سامانه قابل مشاهده نیست."); }
      return;
    }
    const meeting = await getMeeting(chat, String(payload.meeting_id ?? ""));
    if (!meeting) {
      await clearFlow(chat);
      await send(chat, "جلسه موردنظر دیگر در سامانه قابل مشاهده نیست.");
      return;
    }
    await beginEditField(chat, userId, meeting, selected.key);
    return;
  }

  if (state === "edit_field_value") {
    const field = String(payload.field ?? "");
    const currentDraft = draft as Draft;
    if (text === "بازگشت به انتخاب بخش" || isSkip) {
      const meeting = await getMeeting(chat, currentDraft.meeting_id ?? "");
      if (meeting) await showEditFieldChoices(chat, userId, meeting);
      else { await clearFlow(chat); await send(chat, "جلسه موردنظر دیگر در سامانه قابل مشاهده نیست."); }
      return;
    }
    const nextDraft: Draft = { ...currentDraft };
    if (field === "subject") {
      if (!text || text.length > 300) { await send(chat, "موضوع نمی‌تواند خالی باشد و حداکثر ۳۰۰ نویسه است.", WIZARD_KEYBOARD); return; }
      nextDraft.subject = text;
    } else if (field === "location") {
      if (!isClear && text.length > 300) { await send(chat, "مکان حداکثر ۳۰۰ نویسه است.", OPTIONAL_KEYBOARD); return; }
      nextDraft.location = isClear ? null : text;
    } else if (field === "guests") {
      const names = isClear ? [] : parseGuestNames(text);
      if (names.length > 30 || names.some((name) => name.length > 200)) {
        await send(chat, "حداکثر ۳۰ مهمان مجاز است و نام هر مهمان باید حداکثر ۲۰۰ نویسه باشد.", OPTIONAL_KEYBOARD);
        return;
      }
      nextDraft.guest_names = names;
    } else if (field === "description") {
      if (!isClear && text.length > 10000) { await send(chat, "توضیحات حداکثر ۱۰۰۰۰ نویسه است.", OPTIONAL_KEYBOARD); return; }
      nextDraft.description = isClear ? null : text;
    } else {
      const meeting = currentDraft.meeting_id
        ? await getMeeting(chat, currentDraft.meeting_id)
        : null;
      if (meeting) await showEditFieldChoices(chat, userId, meeting);
      else {
        await clearFlow(chat);
        await send(chat, "جلسه موردنظر دیگر در سامانه قابل مشاهده نیست.");
      }
      return;
    }
    await showEditFieldConfirmation(
      chat, userId, nextDraft, field,
      formatEditFieldValue(field, currentDraft),
      formatEditFieldValue(field, nextDraft),
    );
    return;
  }

  if (state === "edit_field_public") {
    if (text === "بازگشت به انتخاب بخش") {
      const meeting = await getMeeting(chat, String(draft.meeting_id ?? ""));
      if (meeting) await showEditFieldChoices(chat, userId, meeting);
      else { await clearFlow(chat); await send(chat, "جلسه موردنظر دیگر در سامانه قابل مشاهده نیست."); }
      return;
    }
    const value = text === "بله" ? true : text === "خیر" ? false : null;
    if (value === null) {
      await send(chat, "لطفاً فقط «بله» یا «خیر» را انتخاب کنید.", makeKeyboard(["بله", "خیر"], 2, ["بازگشت به انتخاب بخش", "لغو عملیات", "منوی اصلی"]));
      return;
    }
    const nextDraft = { ...(draft as Draft), is_public: value };
    await showEditFieldConfirmation(chat, userId, nextDraft, "public",
      formatEditFieldValue("public", draft as Draft), formatEditFieldValue("public", nextDraft));
    return;
  }

  if (state === "edit_field_date") {
    if (text === "بازگشت به انتخاب بخش") {
      const meeting = await getMeeting(chat, String(draft.meeting_id ?? ""));
      if (meeting) await showEditFieldChoices(chat, userId, meeting);
      else { await clearFlow(chat); await send(chat, "جلسه موردنظر دیگر در سامانه قابل مشاهده نیست."); }
      return;
    }
    if (text === "هفته بعد" || text === "هفته قبل") {
      const nextOffset = Math.max(0, Number(payload.week_offset ?? 0) + (text === "هفته بعد" ? 1 : -1));
      await showDatePicker(chat, userId, "edit_field_date", draft as Record<string, unknown>, nextOffset);
      return;
    }
    const choices = Array.isArray(payload.date_options) ? payload.date_options as DateChoice[] : [];
    const selectedDate = choices.find((choice) => choice.label === text);
    if (!selectedDate) {
      await showDatePicker(chat, userId, "edit_field_date", draft as Record<string, unknown>, Number(payload.week_offset ?? 0));
      return;
    }
    const nextDraft = { ...(draft as Draft), meeting_date: selectedDate.value };
    await showEditFieldConfirmation(chat, userId, nextDraft, "date",
      formatEditFieldValue("date", draft as Draft), formatEditFieldValue("date", nextDraft));
    return;
  }

  if (state === "edit_field_start" || state === "edit_field_end") {
    if (text === "بازگشت به انتخاب بخش" || text === "بدون تغییر") {
      const meeting = await getMeeting(chat, String(draft.meeting_id ?? ""));
      if (meeting) await showEditFieldChoices(chat, userId, meeting);
      else { await clearFlow(chat); await send(chat, "جلسه موردنظر دیگر در سامانه قابل مشاهده نیست."); }
      return;
    }
    const field = state === "edit_field_start" ? "start" : "end";
    const time = parseTime(text);
    const valid = Boolean(time)
      && (field === "start"
        ? time! < String(draft.end_time ?? "")
        : time! > String(draft.start_time ?? ""));
    const allowed = field === "start"
      ? buildStartTimeChoices().includes(time ?? "")
      : buildEndTimeChoices(String(draft.start_time ?? "")).includes(time ?? "");
    if (!valid || !allowed) {
      await send(chat, field === "start"
        ? "ساعت شروع باید قبل از ساعت پایان باشد. ساعت دیگری انتخاب کنید."
        : "ساعت پایان باید بعد از ساعت شروع باشد. ساعت دیگری انتخاب کنید.");
      await showTimePicker(chat, userId, state, draft as Record<string, unknown>);
      return;
    }
    const nextDraft = { ...(draft as Draft), [field === "start" ? "start_time" : "end_time"]: time! };
    await showEditFieldConfirmation(chat, userId, nextDraft, field,
      formatEditFieldValue(field, draft as Draft), formatEditFieldValue(field, nextDraft));
    return;
  }

  if (state === "edit_field_confirm") {
    if (text === "بازگشت به انتخاب بخش") {
      const meeting = await getMeeting(chat, String(draft.meeting_id ?? ""));
      if (meeting) await showEditFieldChoices(chat, userId, meeting);
      else { await clearFlow(chat); await send(chat, "جلسه موردنظر دیگر در سامانه قابل مشاهده نیست."); }
      return;
    }
    if (text === "تأیید و ثبت" || text === "تایید و ثبت") {
      await updateMeeting(chat, draft as Draft, userId, String(payload.field_label ?? ""));
    } else {
      await send(chat, "برای ذخیره همین تغییر «تأیید و ثبت» یا برای بازگشت «بازگشت به انتخاب بخش» را انتخاب کنید.",
        makeKeyboard(["تأیید و ثبت"], 1, ["بازگشت به انتخاب بخش", "منوی اصلی"]));
    }
    return;
  }

  if (state === "choose_edit" || state === "choose_view") {
    if (text === "صفحه بعد" || text === "صفحه قبل") {
      const offset = Number(payload.offset ?? 0);
      const nextOffset = Math.max(0, offset + (text === "صفحه بعد" ? 10 : -10));
      await listMeetingChoices(chat, userId, payload.mode === "upcoming" ? "upcoming" : "all", nextOffset);
      return;
    }
    const ids = Array.isArray(payload.meeting_ids) ? payload.meeting_ids as string[] : [];
    const labels = Array.isArray(payload.meeting_labels) ? payload.meeting_labels as string[] : [];
    const index = labels.length ? labels.indexOf(text) : Number(normalized) - 1;
    if (!Number.isInteger(index) || index < 0 || index >= ids.length) {
      await listMeetingChoices(chat, userId, payload.mode === "upcoming" ? "upcoming" : "all", Number(payload.offset ?? 0));
      return;
    }
    const meeting = await getMeeting(chat, ids[index]);
    if (!meeting) {
      await clearFlow(chat);
      await send(chat, "جلسه موردنظر دیگر در سامانه قابل مشاهده نیست.");
      return;
    }
    if (state === "choose_view") {
      await clearFlow(chat);
      const escapeMarkdown = (value: string) => value.replace(/\\/g, "\\\\").replace(/\*/g, "\\*").replace(/_/g, "\\_");
      const subject = escapeMarkdown(meeting.subject || "جلسه بدون عنوان");
      const guests = (meeting.meeting_guests ?? []).map((guest) => escapeMarkdown(guest.guest_name)).join("، ");
      const description = escapeMarkdown(meeting.description || "ثبت نشده");
      await send(chat,
        "جزئیات جلسه\n\n*" + subject + "*"
          + "\n*تاریخ:* " + formatJalaliDate(meeting.meeting_date)
          + "\n*ساعت:* " + persianDigits(String(meeting.start_time).slice(0, 5)) + " تا " + persianDigits(String(meeting.end_time ?? "—").slice(0, 5))
          + "\n*مکان:* " + escapeMarkdown(meeting.location || "ثبت نشده")
          + "\n*وضعیت:* " + (statusLabels[meeting.status] || meeting.status)
          + "\n*مهمانان:* " + (guests || "بدون مهمان")
          + "\n*توضیحات:* " + description
          + "\n*نمایش در تقویم عمومی:* " + (meeting.is_public ? "بله" : "خیر")
          + "\n" + MEETING_SEPARATOR
          + "\n\nبرای تغییر اطلاعات، از منوی اصلی «*ویرایش جلسه*» را انتخاب کنید."
      , await mainKeyboardForChat(chat));
    } else {
      await beginEdit(chat, userId, meeting);
    }
    return;
  }

  if (state === "create_subject") {
    if (!text || text.length > 300) {
      await send(chat, "موضوع نمی‌تواند خالی باشد و حداکثر ۳۰۰ نویسه است. دوباره وارد کنید.", CANCEL_KEYBOARD);
      return;
    }
    const next = { ...payload, draft: { ...draft, subject: text } };
    await askFlow(chat, userId, "create_location", next, "مکان برگزاری جلسه را وارد کنید. این فیلد در سایت اختیاری است؛ برای ردشدن «رد شدن» را بزنید.", OPTIONAL_KEYBOARD);
    return;
  }
  if (state === "create_location") {
    if (text.length > 300) { await send(chat, "مکان حداکثر ۳۰۰ نویسه است.", OPTIONAL_KEYBOARD); return; }
    const next = { ...payload, draft: { ...draft, location: isSkip || isClear ? null : (text || null) } };
    await showDatePicker(chat, userId, "create_date", next.draft as Record<string, unknown>, 0);
    return;
  }
  if (state === "create_date") {
    if (text === "هفته بعد" || text === "هفته قبل") {
      const weekOffset = Number(payload.week_offset ?? 0) + (text === "هفته بعد" ? 1 : -1);
      await showDatePicker(chat, userId, "create_date", draft as Record<string, unknown>, Math.max(0, weekOffset));
      return;
    }
    const choices = Array.isArray(payload.date_options) ? payload.date_options as DateChoice[] : [];
    const selected = choices.find((choice) => choice.label === text);
    if (!selected) {
      await showDatePicker(chat, userId, "create_date", draft as Record<string, unknown>, Number(payload.week_offset ?? 0));
      return;
    }
    const nextDraft = { ...draft, meeting_date: selected.value };
    await showTimePicker(chat, userId, "create_start", nextDraft);
    return;
  }
  if (state === "create_start") {
    const time = parseTime(text);
    if (!time || !buildStartTimeChoices().includes(time)) {
      await showTimePicker(chat, userId, "create_start", draft as Record<string, unknown>);
      return;
    }
    const nextDraft = { ...draft, start_time: time };
    await showTimePicker(chat, userId, "create_end", nextDraft);
    return;
  }
  if (state === "create_end") {
    const time = parseTime(text);
    if (!time || !buildEndTimeChoices(String(draft.start_time ?? "")).includes(time)) {
      await showTimePicker(chat, userId, "create_end", draft as Record<string, unknown>);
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
    const value = isSkip ? (draft.subject ?? "") : text;
    if (!value || value.length > 300) { await send(chat, "موضوع نمی‌تواند خالی باشد و حداکثر ۳۰۰ نویسه است.", WIZARD_KEYBOARD); return; }
    await askFlow(chat, userId, "edit_location", { ...payload, draft: { ...draft, subject: value } },
      "مکان فعلی: " + (draft.location || "ثبت نشده") + "\nمکان جدید را وارد کنید؛ «بدون تغییر» برای حفظ و «پاک کردن» برای حذف.", OPTIONAL_KEYBOARD);
    return;
  }
  if (state === "edit_location") {
    const location = isSkip ? (draft.location ?? null) : isClear ? null : text;
    if ((location ?? "").length > 300) { await send(chat, "مکان حداکثر ۳۰۰ نویسه است.", OPTIONAL_KEYBOARD); return; }
    await showDatePicker(chat, userId, "edit_date", { ...draft, location }, 0);
    return;
  }
  if (state === "edit_date") {
    let date = String(draft.meeting_date ?? "");
    if (text === "بدون تغییر") {
      // Keep the saved date.
    } else if (text === "هفته بعد" || text === "هفته قبل") {
      const weekOffset = Math.max(0, Number(payload.week_offset ?? 0) + (text === "هفته بعد" ? 1 : -1));
      await showDatePicker(chat, userId, "edit_date", draft as Record<string, unknown>, weekOffset);
      return;
    } else {
      const choices = Array.isArray(payload.date_options) ? payload.date_options as DateChoice[] : [];
      const selected = choices.find((choice) => choice.label === text);
      if (!selected) {
        await showDatePicker(chat, userId, "edit_date", draft as Record<string, unknown>, Number(payload.week_offset ?? 0));
        return;
      }
      date = selected.value;
    }
    await showTimePicker(chat, userId, "edit_start", { ...draft, meeting_date: date });
    return;
  }
  if (state === "edit_start") {
    const time = text === "بدون تغییر" ? String(draft.start_time ?? "") : parseTime(text);
    if (!time || (text !== "بدون تغییر" && !buildStartTimeChoices().includes(time))) {
      await showTimePicker(chat, userId, "edit_start", draft as Record<string, unknown>);
      return;
    }
    await showTimePicker(chat, userId, "edit_end", { ...draft, start_time: time });
    return;
  }
  if (state === "edit_end") {
    const time = text === "بدون تغییر" ? String(draft.end_time ?? "") : parseTime(text);
    if (!time || time <= String(draft.start_time ?? "")
      || (text !== "بدون تغییر" && !buildEndTimeChoices(String(draft.start_time ?? "")).includes(time))) {
      await showTimePicker(chat, userId, "edit_end", draft as Record<string, unknown>);
      return;
    }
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

async function answerBaleCallback(callbackId: string | number, text: string, showAlert = false) {
  try {
    await fetch("https://tapi.bale.ai/bot" + botToken + "/answerCallbackQuery", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ callback_query_id: callbackId, text, show_alert: showAlert }),
      signal: AbortSignal.timeout(8000),
    });
  } catch (error) {
    console.error("Bale callback acknowledgement failed", error instanceof Error ? error.message : "unknown");
  }
}

async function removeBaleInlineKeyboard(chatId: string, messageId: string | number) {
  try {
    await fetch("https://tapi.bale.ai/bot" + botToken + "/editMessageReplyMarkup", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chat_id: chatId, message_id: messageId, reply_markup: { inline_keyboard: [] } }),
      signal: AbortSignal.timeout(8000),
    });
  } catch (error) {
    console.error("Bale inline keyboard cleanup failed", error instanceof Error ? error.message : "unknown");
  }
}

async function handleMeetingReviewCallback(callback: Record<string, unknown>) {
  const callbackId = callback.id as string | number | undefined;
  const callbackMessage = callback.message as Record<string, unknown> | undefined;
  const callbackChat = callbackMessage?.chat as Record<string, unknown> | undefined;
  const chatValue = callbackChat?.id;
  const chat = chatValue === undefined ? "" : String(chatValue);
  const callbackData = typeof callback.data === "string" ? callback.data : "";
  const parsed = callbackData.match(/^mr:(approved|returned|rejected):([0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})$/i);

  if (!callbackId || !chat || callbackChat?.type !== "private" || !parsed) {
    if (callbackId) await answerBaleCallback(callbackId, "این دکمه معتبر نیست یا فقط در گفت‌وگوی خصوصی قابل استفاده است.", true);
    return;
  }

  const connection = await getAuthorizedConnection(chat);
  if (!connection || !await canReviewMeetings(connection.user_id)) {
    await answerBaleCallback(callbackId, "این عملیات فقط برای مدیرکل و کارشناس مسئول مجاز است.", true);
    return;
  }

  const decision = parsed[1];
  const meetingId = parsed[2];
  const messageId = callbackMessage?.message_id as string | number | undefined;

  if (decision === "returned") {
    await saveFlow(chat, connection.user_id, "review_return_reason", { meeting_id: meetingId });
    await answerBaleCallback(callbackId, "لطفاً دلیل برگشت به اصلاح را ارسال کنید.");
    if (messageId !== undefined) await removeBaleInlineKeyboard(chat, messageId);
    await send(chat, "درخواست برگشت به اصلاح انتخاب شد. لطفاً دلیل اصلاح را در پیام بعدی بنویسید تا همراه تصمیم شما برای ثبت‌کننده جلسه ارسال شود.", CANCEL_KEYBOARD);
    return;
  }

  const { data, error } = await admin.rpc("bale_bot_review_meeting_request", {
    p_chat_id: chat,
    p_meeting_id: meetingId,
    p_decision: decision,
    p_reason: null,
  });

  if (error || !data) {
    console.error("Bale inline meeting review failed", error?.message, error?.code);
    await answerBaleCallback(callbackId, "تصمیم ثبت نشد؛ ممکن است درخواست قبلاً بررسی شده باشد.", true);
    await send(chat, "اعمال تصمیم انجام نشد. وضعیت فعلی درخواست را از بخش «بررسی درخواست‌ها» بررسی کنید.");
    return;
  }

  const decisionLabels: Record<string, string> = {
    approved: "تأیید",
    rejected: "رد",
    returned: "برگشت به اصلاح",
  };
  await answerBaleCallback(callbackId, "تصمیم «" + decisionLabels[decision] + "» ثبت شد.");
  if (messageId !== undefined) await removeBaleInlineKeyboard(chat, messageId);
  await clearFlow(chat);

  let meetingSubject = "درخواست جلسه";
  try {
    const meeting = await getMeeting(chat, meetingId);
    if (meeting?.subject) meetingSubject = meeting.subject;
  } catch {
    // The database workflow has already committed the decision.
  }
  const status = decision === "approved" ? "برنامه‌ریزی‌شده"
    : decision === "returned" ? "برگشت برای اصلاح" : "ردشده";
  await send(chat, "تصمیم شما درباره جلسه «" + meetingSubject + "» ثبت شد.\nوضعیت جدید: " + status + ".");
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
    const callback = update?.callback_query;
    if (callback) {
      await handleMeetingReviewCallback(callback as Record<string, unknown>);
      return new Response("ok", { status: 200, headers });
    }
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
        await send(chat, "اتصال فعالی برای این گفت‌وگوی بله پیدا نشد. برای اتصال، ابتدا دکمه «شروع» را انتخاب کنید.", START_ONLY_KEYBOARD);
        return new Response("ok", { status: 200, headers });
      }
      const { data: disconnected, error: disconnectError } = await admin.rpc("disconnect_bale_connection", {
        p_user_id: linkedConnection.user_id, p_chat_id: chat,
      });
      if (disconnectError || disconnected !== true) {
        await send(chat, "قطع اتصال در سامانه انجام نشد یا اتصال قبلاً قطع شده است. کمی بعد دوباره تلاش کنید.");
      } else {
        await clearFlow(chat);
        await send(chat, "اتصال حساب شما با موفقیت قطع شد. اعلان‌های سامانه دیگر به این گفت‌وگو ارسال نمی‌شوند.", START_ONLY_KEYBOARD);
      }
      return new Response("ok", { status: 200, headers });
    }

    if (["بررسی اتصال", "/status", "/check"].includes(incoming)) {
      await sendConnectionStatus(chat);
      return new Response("ok", { status: 200, headers });
    }

    const connection = await getAuthorizedConnection(chat);

    if (incoming === "/start" || incoming.startsWith("/start ")) {
      await clearFlow(chat);
      if (connection) {
        await send(chat, "سلام! به دستیار مدیریت جلسات خوش آمدید. لطفاً عملیات موردنظر را انتخاب کنید.", await mainKeyboardForChat(chat));
      } else {
        await send(chat, "به ربات سامانه مدیریت جلسات خوش آمدید. برای آغاز اتصال، دکمه «شروع» را انتخاب کنید.", START_ONLY_KEYBOARD);
      }
      return new Response("ok", { status: 200, headers });
    }

    if (incoming === "شروع") {
      await clearFlow(chat);
      if (connection) {
        await send(chat, "سلام! به دستیار مدیریت جلسات خوش آمدید. لطفاً عملیات موردنظر را انتخاب کنید.", await mainKeyboardForChat(chat));
      } else {
        await send(chat, "برای اتصال حساب، ابتدا در پروفایل سامانه درخواست اتصال بله را ثبت کنید و سپس کد شش‌رقمی را در همین گفت‌وگو ارسال کنید.", REMOVE_KEYBOARD);
      }
      return new Response("ok", { status: 200, headers });
    }

    const normalizedIncoming = englishDigits(incoming);
    const codeMatch = normalizedIncoming.match(/(?:^|\s)(\d{6})(?:$|\s)/);
    if (codeMatch && !connection) {
      const chatHash = await sha256(chat);
      const { data: allowed, error: rateError } = await admin.rpc("allow_bale_webhook_attempt", { p_chat_hash: chatHash });
      if (rateError || allowed !== true) {
        await send(chat, "تعداد تلاش‌ها بیش از حد مجاز است. لطفاً ده دقیقه دیگر دوباره اقدام کنید.", REMOVE_KEYBOARD);
        return new Response("ok", { status: 200, headers });
      }
      const code = codeMatch[1];
      const keyForHash = await crypto.subtle.importKey("raw", new TextEncoder().encode(botToken), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
      const signature = await crypto.subtle.sign("HMAC", keyForHash, new TextEncoder().encode("bale_link:" + code));
      const hash = Array.from(new Uint8Array(signature)).map((byte) => byte.toString(16).padStart(2, "0")).join("");
      const { data: linked, error } = await admin.rpc("complete_bale_link", { p_code_hash: hash, p_chat_id: chat });
      if (!error && linked === true) {
        await admin.rpc("reset_bale_webhook_attempts", { p_chat_hash: chatHash });
        await send(chat, "اتصال حساب شما به ربات بله با موفقیت انجام شد.\n\nسلام! به دستیار مدیریت جلسات خوش آمدید. لطفاً عملیات موردنظر را انتخاب کنید.", await mainKeyboardForChat(chat));
      } else {
        await send(chat, "کد معتبر نیست، منقضی شده یا قبلاً استفاده شده است. از داخل پروفایل سامانه کد تازه دریافت کنید.", REMOVE_KEYBOARD);
      }
      return new Response("ok", { status: 200, headers });
    }

    if (!connection) {
      await send(chat, "برای استفاده از امکانات مدیریت جلسات، ابتدا دکمه «شروع» را انتخاب کنید و پس از دریافت کد از پروفایل سایت، کد شش‌رقمی را ارسال کنید.", START_ONLY_KEYBOARD);
      return new Response("ok", { status: 200, headers });
    }

    if (["منوی اصلی", "بازگشت", "لغو عملیات", "انصراف"].includes(incoming)) {
      await clearFlow(chat);
      await send(chat, "به منوی اصلی بازگشتید.", await mainKeyboardForChat(chat));
      return new Response("ok", { status: 200, headers });
    }

    if (incoming === "جلسات آینده") {
      await clearFlow(chat);
      await showUpcomingMeetingsMenu(chat, connection.user_id);
      return new Response("ok", { status: 200, headers });
    }
    if (incoming === "جلسات امروز") {
      await clearFlow(chat);
      await showMeetings(chat, "today");
      return new Response("ok", { status: 200, headers });
    }
    if (incoming === "جلسات این هفته") {
      await clearFlow(chat);
      await showMeetings(chat, "week");
      return new Response("ok", { status: 200, headers });
    }
    if (incoming === "ثبت جلسه جدید") {
      await beginCreate(chat, connection.user_id);
      return new Response("ok", { status: 200, headers });
    }
    if (["مشاهده جزئیات جلسه", "مشاهده جلسه", "مشاهده جلسات", "جست‌وجوی جلسه", "جستجوی جلسه"].includes(incoming)) {
      await clearFlow(chat);
      await listMeetingChoices(chat, connection.user_id, "all", 0);
      return new Response("ok", { status: 200, headers });
    }
    if (incoming === "ویرایش جلسه") {
      await clearFlow(chat);
      await listMeetingChoices(chat, connection.user_id, "upcoming", 0);
      return new Response("ok", { status: 200, headers });
    }

    if (incoming === "بررسی درخواست‌ها" || incoming === "بررسی درخواست ها") {
      await clearFlow(chat);
      if (!await canReviewMeetings(connection.user_id)) {
        await send(chat, "این بخش فقط برای مدیرکل و کارشناس مسئول فعال است.");
      } else {
        await listReviewRequests(chat, connection.user_id, 0);
      }
      return new Response("ok", { status: 200, headers });
    }
    if (incoming === "اقدامات") {
      await clearFlow(chat);
      await listActionChoices(chat, connection.user_id, 0);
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
