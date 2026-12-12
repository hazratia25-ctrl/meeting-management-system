"use client";

import { useAlertMessages } from "@/components/system-alerts";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { useRealtimeRefresh } from "@/hooks/use-realtime-refresh";

const LIVE_TABLES = ["audit_logs", "profiles"] as const;

type AuditLog = { id: number; actor_id: string | null; entity_type: string; entity_id: string | null; operation: string; old_data: Record<string, unknown> | null; new_data: Record<string, unknown> | null; reason: string | null; request_id: string | null; created_at: string };
type Profile = { id: string; full_name: string; username: string };

const operationLabels: Record<string, string> = { INSERT: "ایجاد", UPDATE: "ویرایش", DELETE: "حذف" };
const entityLabels: Record<string, string> = {
  meetings: "جلسات", meeting_guests: "مهمانان جلسه", actions: "اقدامات و مصوبات",
  action_assignments: "ارجاع اقدامات", assignment_history: "تاریخچه ارجاع اقدامات", action_reports: "گزارش‌های پیشرفت",
  meeting_reviews: "بررسی درخواست جلسات", meeting_status_history: "تاریخچه وضعیت جلسات",
  profiles: "پروفایل کاربران", user_roles: "نقش‌های کاربران", user_requests: "درخواست‌های عضویت",
  notifications: "اعلان‌ها", messenger_connections: "اتصال پیام‌رسان", public_contacts: "اطلاعات تماس عمومی",
  public_schedules: "برنامه‌های عمومی", chat_conversations: "گفت‌وگوها",
  chat_conversation_members: "اعضای گفت‌وگو", chat_messages: "پیام‌ها",
  verification_codes: "کدهای تأیید", attachments: "پیوست‌ها", file_attachments: "پیوست‌های فایل", login_throttles: "محدودیت تلاش‌های ورود"
};
const fieldLabels: Record<string, string> = {
  actor_id: "عامل ثبت", entity_type: "نوع بخش",
  operation: "نوع عملیات", created_at: "زمان ایجاد", updated_at: "زمان آخرین ویرایش",
  meeting_date: "تاریخ جلسه", start_time: "ساعت شروع", end_time: "ساعت پایان",
  previous_meeting_date: "تاریخ قبلی جلسه", previous_start_time: "ساعت شروع قبلی",
  previous_end_time: "ساعت پایان قبلی", subject: "موضوع", description: "توضیحات",
  status: "وضعیت", priority: "اولویت", title: "عنوان", due_at: "مهلت انجام",
  progress_percent: "درصد پیشرفت", report_text: "گزارش پیشرفت", review_status: "وضعیت بررسی",
  reason: "دلیل", decision_reason: "دلیل تصمیم", full_name: "نام و نام خانوادگی",
  username: "نام کاربری", role: "نقش", assigned_role: "نقش تعیین‌شده",
  created_by: "ایجادکننده", updated_by: "ویرایش‌کننده", user_id: "کاربر",
  meeting_id: "جلسه مرتبط", action_id: "اقدام مرتبط", assigned_to: "مسئول اقدام",
  assigned_by: "ارجاع‌دهنده", old_assignee_id: "مسئول قبلی", new_assignee_id: "مسئول جدید",
  is_active: "وضعیت فعالیت", is_public: "انتشار عمومی", phone: "شماره تماس",
  internal_number: "شماره داخلی", position: "سمت", guest_name: "نام مهمان",
  request_id: "شناسه درخواست", notification_type: "نوع اعلان", message: "متن پیام",
  read_at: "زمان مشاهده", file_name: "نام فایل", file_path: "مسیر فایل",
  cancelled_at: "زمان لغو", postponed_at: "زمان تعویق", completed_at: "زمان تکمیل"
};
const valueLabels: Record<string, string> = {
  pending_approval: "در انتظار تأیید", returned_for_revision: "برگشت برای اصلاح",
  scheduled: "برنامه‌ریزی‌شده", in_progress: "در حال برگزاری", completed: "برگزارشده",
  in_follow_up: "در حال پیگیری", closed: "خاتمه‌یافته", cancelled: "لغوشده",
  postponed: "به تعویق افتاده", rejected: "ردشده", assigned: "ارجاع‌شده",
  returned: "برگشت برای اصلاح", submitted_for_review: "در انتظار بررسی نهایی",
  pending: "در انتظار بررسی", approved: "تأییدشده", director_general: "مدیرکل",
  responsible_expert: "کارشناس مسئول", followup_expert: "کارشناس پیگیری",
  urgent: "فوری", high: "بالا", normal: "عادی", low: "پایین",
  INSERT: "ایجاد", UPDATE: "ویرایش", DELETE: "حذف",
  in_app: "اعلان درون‌برنامه‌ای", bale: "پیام‌رسان بله",
  verified: "تأییدشده", unverified: "تأییدنشده", active: "فعال", inactive: "غیرفعال",
  true: "بله", false: "خیر"
};
const enumFields = new Set(["status", "review_status", "role", "assigned_role", "priority", "operation", "notification_type", "delivery_channel", "connection_status"]);
const faNumber = (value: number) => new Intl.NumberFormat("fa-IR").format(value);
const formatDate = (value: string) => {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : new Intl.DateTimeFormat("fa-IR-u-ca-persian", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Tehran" }).format(date);
};
function translatedValue(key: string, value: unknown): unknown {
  if (value === null || value === undefined || value === "") return "—";
  if (Array.isArray(value)) return value.map((item) => translatedValue(key, item));
  if (typeof value === "object") return Object.fromEntries(Object.entries(value as Record<string, unknown>).map(([childKey, childValue]) => [fieldLabels[childKey] || "سایر مشخصات", translatedValue(childKey, childValue)]));
  if (typeof value === "boolean") return value ? "بله" : "خیر";
  if (typeof value === "string") {
    if (enumFields.has(key)) return valueLabels[value] || "نامشخص";
    if (/(^|_)(at|date|time)$/.test(key) && !/^\d{2}:\d{2}/.test(value)) return formatDate(value);
    if (key === "entity_type") return entityLabels[value] || "سایر اطلاعات";
    return valueLabels[value] || value;
  }
  return value;
}
function prettyData(data: Record<string, unknown> | null) {
  if (!data) return "اطلاعاتی برای این بخش ثبت نشده است.";
  const translated = Object.fromEntries(Object.entries(data).filter(([key]) => !["id", "entity_id", "actor_id", "request_id"].includes(key)).map(([key, value]) => [fieldLabels[key] || "سایر مشخصات", translatedValue(key, value)]));
  return JSON.stringify(translated, null, 2);
}

export default function AuditPage() {
  const router = useRouter();
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [profiles, setProfiles] = useState<Record<string, Profile>>({});
  const [entity, setEntity] = useState("all");
  const [operation, setOperation] = useState("all");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const { setError } = useAlertMessages();

  const load = useCallback(async () => {
    const supabase = createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) { router.replace("/login"); return; }
    const { data: roles } = await supabase.from("user_roles").select("role").eq("user_id", user.id).eq("is_active", true);
    if (!roles?.some((role) => role.role === "director_general")) { setError("مشاهده سوابق نظارتی فقط برای مدیرکل مجاز است."); setLoading(false); return; }
    const { data, error: queryError } = await supabase.from("audit_logs")
      .select("id,actor_id,entity_type,entity_id,operation,old_data,new_data,reason,request_id,created_at")
      .order("created_at", { ascending: false }).limit(1000);
    if (queryError) { setError("دریافت سوابق نظارتی ممکن نشد."); setLoading(false); return; }
    const rows = (data || []) as AuditLog[];
    setLogs(rows);
    const actorIds = [...new Set(rows.map((row) => row.actor_id).filter((id): id is string => Boolean(id)))];
    if (actorIds.length) {
      const { data: people } = await supabase.from("profiles").select("id,full_name,username").in("id", actorIds);
      setProfiles(Object.fromEntries(((people || []) as Profile[]).map((person) => [person.id, person])));
    }
    setLoading(false);
  }, [router, setError]);

  useEffect(() => { void load(); }, [load]);
  useRealtimeRefresh(LIVE_TABLES, load);

  const filtered = useMemo(() => logs.filter((log) =>
    (entity === "all" || log.entity_type === entity) &&
    (operation === "all" || log.operation === operation) &&
    (!search || [entityLabels[log.entity_type] || "سایر اطلاعات", operationLabels[log.operation] || "سایر عملیات", log.reason || "", profiles[log.actor_id || ""]?.full_name || "", profiles[log.actor_id || ""]?.username || ""].join(" ").toLowerCase().includes(search.toLowerCase())),
  ), [logs, entity, operation, search, profiles]);
  const entities = useMemo(() => [...new Set(logs.map((log) => log.entity_type))].sort(), [logs]);

  return (
    <main className="min-h-screen bg-[#FFFAF0] px-5 py-8 sm:px-8">
      <div className="mx-auto max-w-7xl">
        <button onClick={() => router.push("/dashboard")} className="text-sm font-bold text-[#17794F]">← داشبورد</button>
        <h1 className="mt-5 text-2xl font-black">سوابق نظارتی و تاریخچه تغییرات</h1>
        <p className="mt-2 text-sm leading-7 text-[#818169]">تمام رویدادهای مهم سامانه همراه با عامل، نوع عملیات، زمان و شرح تغییرات؛ این سوابق فقط برای مدیرکل قابل مشاهده‌اند.</p>

        <section className="mt-6 grid gap-3 rounded-2xl border border-[#1A3537]/10 bg-white p-5 sm:grid-cols-3">
          <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="جست‌وجوی کاربر یا دلیل رویداد…" className="rounded-xl border px-3 py-2 text-sm" />
          <select value={entity} onChange={(event) => setEntity(event.target.value)} className="rounded-xl border bg-white px-3 py-2 text-sm">
            <option value="all">همه بخش‌ها</option>
            {entities.map((item) => <option key={item} value={item}>{entityLabels[item] || "سایر اطلاعات"}</option>)}
          </select>
          <select value={operation} onChange={(event) => setOperation(event.target.value)} className="rounded-xl border bg-white px-3 py-2 text-sm">
            <option value="all">همه عملیات</option><option value="INSERT">ایجاد</option><option value="UPDATE">ویرایش</option><option value="DELETE">حذف</option>
          </select>
        </section>

        <section className="mt-5 overflow-hidden rounded-2xl border border-[#1A3537]/10 bg-white shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#1A3537]/10 px-5 py-4">
            <h2 className="font-black">فهرست رویدادها</h2>
            <p className="text-xs text-[#818169]">{faNumber(filtered.length)} رویداد از {faNumber(logs.length)} رویداد اخیر</p>
          </div>
          {loading ? <p className="py-12 text-center text-sm text-[#818169]">در حال بارگذاری سوابق…</p>
            : filtered.length === 0 ? <p className="py-12 text-center text-sm text-[#818169]">رویدادی با این مشخصات یافت نشد.</p>
            : <div className="overflow-x-auto">
              <table className="w-full min-w-[820px] text-right text-sm">
                <thead className="bg-[#EEEFE3] text-[#1A3537]"><tr>
                  <th className="px-4 py-3 font-bold">زمان</th><th className="px-4 py-3 font-bold">کاربر</th>
                  <th className="px-4 py-3 font-bold">بخش</th><th className="px-4 py-3 font-bold">رویداد</th>
                  <th className="px-4 py-3 font-bold">توضیح</th><th className="px-4 py-3 font-bold">جزئیات</th>
                </tr></thead>
                <tbody className="divide-y divide-[#1A3537]/10">
                  {filtered.map((log) => {
                    const actor = log.actor_id ? profiles[log.actor_id] : null;
                    return <tr key={log.id} className="align-top hover:bg-[#FFFAF0]/70">
                      <td className="whitespace-nowrap px-4 py-4 text-xs text-[#68756D]">{formatDate(log.created_at)}</td>
                      <td className="px-4 py-4"><div className="font-bold">{actor?.full_name || "کاربر نامشخص"}</div><div className="mt-1 text-xs text-[#818169]" dir="ltr">{actor?.username ? "@" + actor.username : "—"}</div></td>
                      <td className="px-4 py-4">{entityLabels[log.entity_type] || "سایر اطلاعات"}</td>
                      <td className="px-4 py-4"><span className="rounded-full bg-[#EEEFE3] px-3 py-1 text-xs font-bold text-[#17794F]">{operationLabels[log.operation] || "سایر عملیات"}</span></td>
                      <td className="max-w-[260px] whitespace-normal px-4 py-4 text-xs leading-6">{log.reason || "—"}</td>
                      <td className="px-4 py-4">
                        <details className="min-w-[180px]">
                          <summary className="cursor-pointer whitespace-nowrap text-xs font-bold text-[#17794F]">مشاهده داده‌های قبل و بعد</summary>
                          <div className="mt-3 grid min-w-[560px] gap-3 rounded-xl bg-[#F7F8F4] p-3 md:grid-cols-2">
                            <div><h3 className="mb-2 text-xs font-bold">داده‌های قبل</h3><pre dir="rtl" className="max-h-72 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-white p-3 text-[11px] leading-6">{prettyData(log.old_data)}</pre></div>
                            <div><h3 className="mb-2 text-xs font-bold">داده‌های بعد</h3><pre dir="rtl" className="max-h-72 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-white p-3 text-[11px] leading-6">{prettyData(log.new_data)}</pre></div>
                          </div>
                        </details>
                      </td>
                    </tr>;
                  })}
                </tbody>
              </table>
            </div>}
        </section>
      </div>
    </main>
  );
}
