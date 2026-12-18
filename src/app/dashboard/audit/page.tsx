"use client";

import { useAlertMessages } from "@/components/system-alerts";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { useRealtimeRefresh } from "@/hooks/use-realtime-refresh";
import { ShieldCheck, Activity, ClipboardList, PlusCircle, Pencil, Trash2, Search, RefreshCw, ChevronDown, UserRound, Clock3, FileSearch, History } from "lucide-react";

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
  const [helpOpen, setHelpOpen] = useState(false);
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

  const createdCount = logs.filter((log) => log.operation === "INSERT").length;
  const updatedCount = logs.filter((log) => log.operation === "UPDATE").length;
  const deletedCount = logs.filter((log) => log.operation === "DELETE").length;

  return (
    <main className="min-h-screen bg-[#F7FAF7] px-4 py-6 text-[#1A3637] sm:px-6 sm:py-8" dir="rtl">
      <div className="mx-auto max-w-7xl">
        <header className="relative overflow-hidden rounded-[24px] bg-gradient-to-l from-[#1A3637] via-[#214B43] to-[#187A4F] px-4 py-3 text-white shadow-[0_8px_28px_rgba(26,54,55,0.12)] sm:px-5 sm:py-4">
          <div className="pointer-events-none absolute -left-10 -top-14 h-40 w-40 rounded-full border-[22px] border-white/[0.05]" />
          <div className="relative flex items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white/15 bg-white/10 text-[#F2A18F]"><ShieldCheck size={21} strokeWidth={1.8}/></div>
              <h1 className="text-xl font-black sm:text-2xl">سوابق نظارتی</h1>
              <div className="relative">
                <button type="button" aria-label="راهنمای سوابق نظارتی" aria-expanded={helpOpen} onClick={() => setHelpOpen(value => !value)} className="inline-flex h-8 w-8 items-center justify-center rounded-full text-white/90 transition hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white">
                  <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" className="h-5 w-5" stroke="currentColor" strokeWidth="1.8"><circle cx="12" cy="12" r="9"/><path d="M9.7 9a2.35 2.35 0 1 1 3.9 1.75c-1.1.9-1.6 1.25-1.6 2.75M12 17h.01" strokeLinecap="round"/></svg>
                </button>
              </div>
            </div>
            <div className="flex shrink-0 flex-wrap items-center gap-2 text-[10px] text-white/80">
              <span className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-white/10 px-2.5 py-1"><ShieldCheck size={12}/> مدیرکل</span>
              <span className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-white/10 px-2.5 py-1"><Activity size={12}/> پایش بلادرنگ</span>
              <span className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-white/10 px-2.5 py-1"><History size={12}/> {faNumber(logs.length)} رویداد</span>
            </div>
            {helpOpen && <div dir="rtl" role="note" className="absolute left-1/2 top-1/2 z-20 w-[min(430px,calc(100vw-180px))] -translate-x-1/2 -translate-y-1/2 rounded-xl border border-white/20 bg-[#173E36] p-3 text-xs leading-6 text-white shadow-xl">تاریخچه مستند فعالیت‌ها و تغییرات سامانه؛ همراه با هویت عامل، زمان رویداد و مقایسه داده‌های پیشین و جدید.</div>}
          </div>
        </header>

        <section aria-label="آمار سوابق نظارتی" className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4 sm:gap-4">
          <article className="rounded-2xl border border-[#1A3637]/[0.07] bg-white p-4 shadow-sm sm:p-5"><div className="flex items-center justify-between gap-2"><span className="text-xs font-semibold text-[#718078]">کل رویدادها</span><span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#EAF3ED] text-[#187A4F]"><ClipboardList size={18}/></span></div><p className="mt-3 text-3xl font-black tabular-nums">{faNumber(logs.length)}</p><p className="mt-1 text-[11px] text-[#87938B]">سوابق دریافت‌شده</p></article>
          <article className="rounded-2xl border border-[#1A3637]/[0.07] bg-white p-4 shadow-sm sm:p-5"><div className="flex items-center justify-between gap-2"><span className="text-xs font-semibold text-[#718078]">ایجادها</span><span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#EAF3ED] text-[#187A4F]"><PlusCircle size={18}/></span></div><p className="mt-3 text-3xl font-black tabular-nums text-[#187A4F]">{faNumber(createdCount)}</p><p className="mt-1 text-[11px] text-[#87938B]">ثبت اطلاعات جدید</p></article>
          <article className="rounded-2xl border border-[#1A3637]/[0.07] bg-white p-4 shadow-sm sm:p-5"><div className="flex items-center justify-between gap-2"><span className="text-xs font-semibold text-[#718078]">ویرایش‌ها</span><span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#FFF3E8] text-[#B8752F]"><Pencil size={18}/></span></div><p className="mt-3 text-3xl font-black tabular-nums text-[#A96E32]">{faNumber(updatedCount)}</p><p className="mt-1 text-[11px] text-[#87938B]">تغییر اطلاعات ثبت‌شده</p></article>
          <article className="rounded-2xl border border-[#1A3637]/[0.07] bg-white p-4 shadow-sm sm:p-5"><div className="flex items-center justify-between gap-2"><span className="text-xs font-semibold text-[#718078]">حذف‌ها</span><span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#FFF0EC] text-[#D65D46]"><Trash2 size={18}/></span></div><p className="mt-3 text-3xl font-black tabular-nums text-[#C65A45]">{faNumber(deletedCount)}</p><p className="mt-1 text-[11px] text-[#87938B]">حذف اطلاعات ثبت‌شده</p></article>
        </section>

        <section className="mt-7">
          <div className="mb-4"><p className="text-xs font-bold text-[#187A4F]">جست‌وجو و پالایش</p><h2 className="mt-1 text-xl font-black">فیلتر سوابق نظارتی</h2><p className="mt-1 text-xs text-[#87938B]">رویدادها را بر اساس کاربر، دلیل، بخش سامانه یا نوع عملیات محدود کنید.</p></div>
          <div className="grid gap-3 rounded-2xl border border-[#1A3637]/[0.07] bg-white p-4 shadow-sm sm:grid-cols-2 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)_minmax(0,1fr)] sm:p-5">
            <label className="block text-xs font-bold text-[#52665A]">جست‌وجوی متنی
              <span className="relative mt-2 block"><Search size={17} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[#87938B]"/><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="نام کاربر، نام کاربری یا دلیل رویداد…" className="min-h-11 w-full rounded-xl border border-[#1A3637]/15 bg-[#FBFDFC] py-2 pr-10 pl-3 text-sm font-normal text-[#1A3637] outline-none transition placeholder:text-[#A0AAA3] focus:border-[#187A4F] focus:ring-2 focus:ring-[#187A4F]/15"/></span>
            </label>
            <label className="block text-xs font-bold text-[#52665A]">بخش سامانه
              <span className="relative mt-2 block"><select value={entity} onChange={(event) => setEntity(event.target.value)} className="min-h-11 w-full appearance-none rounded-xl border border-[#1A3637]/15 bg-[#FBFDFC] px-3 pl-9 text-sm font-normal text-[#1A3637] outline-none transition focus:border-[#187A4F] focus:ring-2 focus:ring-[#187A4F]/15"><option value="all">همه بخش‌ها</option>{entities.map((item) => <option key={item} value={item}>{entityLabels[item] || "سایر اطلاعات"}</option>)}</select><ChevronDown size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#87938B]"/></span>
            </label>
            <label className="block text-xs font-bold text-[#52665A]">نوع عملیات
              <span className="relative mt-2 block"><select value={operation} onChange={(event) => setOperation(event.target.value)} className="min-h-11 w-full appearance-none rounded-xl border border-[#1A3637]/15 bg-[#FBFDFC] px-3 pl-9 text-sm font-normal text-[#1A3637] outline-none transition focus:border-[#187A4F] focus:ring-2 focus:ring-[#187A4F]/15"><option value="all">همه عملیات</option><option value="INSERT">ایجاد</option><option value="UPDATE">ویرایش</option><option value="DELETE">حذف</option></select><ChevronDown size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[#87938B]"/></span>
            </label>
          </div>
        </section>

        <section className="mt-7 overflow-hidden rounded-2xl border border-[#1A3637]/[0.07] bg-white shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#1A3637]/[0.07] bg-[#FBFDFC] px-4 py-4 sm:px-5">
            <div className="flex items-center gap-3"><span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#EAF3ED] text-[#187A4F]"><FileSearch size={20}/></span><div><h2 className="font-black">فهرست رویدادها</h2><p className="mt-1 text-[11px] text-[#87938B]">جزئیات قابل پیگیری هر فعالیت ثبت‌شده</p></div></div>
            <span className="rounded-full bg-[#EAF3ED] px-3 py-1.5 text-xs font-bold text-[#187A4F]">{faNumber(filtered.length)} رویداد از {faNumber(logs.length)}</span>
          </div>
          {loading ? <div className="py-14 text-center text-sm text-[#718078]"><RefreshCw size={20} className="mx-auto mb-3 animate-spin text-[#187A4F]"/>در حال بارگذاری سوابق نظارتی…</div>
            : filtered.length === 0 ? <div className="px-5 py-14 text-center"><span className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-[#F1F6F2] text-[#718078]"><Search size={22}/></span><p className="mt-3 font-bold">رویدادی یافت نشد</p><p className="mt-1 text-xs text-[#87938B]">فیلترها یا عبارت جست‌وجو را تغییر دهید.</p></div>
            : <div className="overflow-x-auto">
              <table className="w-full min-w-[850px] text-right text-sm">
                <thead className="bg-[#F1F6F2] text-xs font-bold text-[#52665A]"><tr><th className="px-4 py-4">زمان رویداد</th><th className="px-4 py-4">عامل تغییر</th><th className="px-4 py-4">بخش سامانه</th><th className="px-4 py-4">عملیات</th><th className="px-4 py-4">شرح / دلیل</th><th className="px-4 py-4">جزئیات تغییر</th></tr></thead>
                <tbody className="divide-y divide-[#1A3637]/[0.07]">
                  {filtered.map((log) => {
                    const actor = log.actor_id ? profiles[log.actor_id] : null;
                    const opStyle = log.operation === "INSERT" ? "bg-[#EAF3ED] text-[#187A4F]" : log.operation === "DELETE" ? "bg-[#FFF0EC] text-[#C65A45]" : "bg-[#FFF3E8] text-[#A96E32]";
                    const OpIcon = log.operation === "INSERT" ? PlusCircle : log.operation === "DELETE" ? Trash2 : Pencil;
                    return <tr key={log.id} className="align-top transition hover:bg-[#FBFDFC]">
                      <td className="whitespace-nowrap px-4 py-4 text-xs leading-6 text-[#68756D]"><span className="inline-flex items-center gap-1.5"><Clock3 size={13} className="text-[#87938B]"/>{formatDate(log.created_at)}</span></td>
                      <td className="px-4 py-4"><div className="flex items-center gap-2.5"><span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#F1F6F2] text-[#187A4F]"><UserRound size={17}/></span><div><div className="font-bold">{actor?.full_name || "کاربر نامشخص"}</div><div className="mt-1 text-[11px] text-[#87938B]" dir="ltr">{actor?.username ? "@"+actor.username : "—"}</div></div></div></td>
                      <td className="px-4 py-4"><span className="inline-flex rounded-lg bg-[#F1F6F2] px-2.5 py-1.5 text-xs font-semibold text-[#40564C]">{entityLabels[log.entity_type] || "سایر اطلاعات"}</span></td>
                      <td className="px-4 py-4"><span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-3 py-1.5 text-xs font-bold ${opStyle}`}><OpIcon size={13}/>{operationLabels[log.operation] || "سایر عملیات"}</span></td>
                      <td className="max-w-[250px] whitespace-normal px-4 py-4 text-xs leading-6 text-[#68756D]">{log.reason || "—"}</td>
                      <td className="px-4 py-4">
                        <details className="min-w-[170px] group">
                          <summary className="inline-flex min-h-9 cursor-pointer list-none items-center gap-2 rounded-lg border border-[#187A4F]/20 bg-[#F4F9F5] px-3 py-2 text-xs font-bold text-[#187A4F] transition hover:bg-[#EAF3ED] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#187A4F]"><FileSearch size={14}/> مقایسه قبل و بعد <ChevronDown size={14} className="transition group-open:rotate-180"/></summary>
                          <div className="mt-3 grid min-w-[560px] gap-3 rounded-xl border border-[#1A3637]/10 bg-[#F7FAF7] p-3 md:grid-cols-2">
                            <div><h3 className="mb-2 flex items-center gap-2 text-xs font-bold text-[#68756D]"><span className="h-2 w-2 rounded-full bg-[#D69A58]"/> داده‌های پیشین</h3><pre dir="rtl" className="max-h-72 overflow-auto whitespace-pre-wrap break-words rounded-lg border border-[#1A3637]/[0.07] bg-white p-3 text-[11px] leading-6 text-[#40564C]">{prettyData(log.old_data)}</pre></div>
                            <div><h3 className="mb-2 flex items-center gap-2 text-xs font-bold text-[#187A4F]"><span className="h-2 w-2 rounded-full bg-[#187A4F]"/> داده‌های جدید</h3><pre dir="rtl" className="max-h-72 overflow-auto whitespace-pre-wrap break-words rounded-lg border border-[#1A3637]/[0.07] bg-white p-3 text-[11px] leading-6 text-[#40564C]">{prettyData(log.new_data)}</pre></div>
                          </div>
                        </details>
                      </td>
                    </tr>;
                  })}
                </tbody>
              </table>
            </div>}
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#1A3637]/[0.07] bg-[#FBFDFC] px-4 py-3 text-[11px] text-[#87938B] sm:px-5"><span>نمایش حداکثر ۱۰۰۰ رویداد اخیر</span><span className="inline-flex items-center gap-1.5"><ShieldCheck size={13} className="text-[#187A4F]"/> دسترسی محدود به مدیرکل</span></div>
        </section>
      </div>
    </main>
  );
}
