"use client";

import { useAlertMessages } from "@/components/system-alerts";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { DataTable, type Column } from "@/components/ui/data-table";
import { Combobox } from "@/components/ui/combobox";
import { useRealtimeRefresh } from "@/hooks/use-realtime-refresh";
import { AgendaView } from "@/components/calendar/agenda-view";
import { CalendarProvider } from "@/components/calendar/calendar-core";
import { zonedDate, formatTime, startOfJalaliWeek } from "@/lib/calendar-utils";
import { deleteMeetingWithAttachments } from "@/lib/meeting-deletion";

const LIVE_TABLES = ["meetings", "meeting_guests", "meeting_status_history"] as const;

 type Meeting = { id: string; meeting_date: string; start_time: string; end_time: string | null; subject: string; location: string | null; status: string; description: string | null };
type MeetingTableRow = Meeting & { status_label: string; meeting_date_label: string; delete_label: string };
const labels: Record<string, string> = {
  pending_approval: "در انتظار تأیید",
  returned_for_revision: "نیازمند اصلاح",
  scheduled: "برنامه‌ریزی‌شده",
  in_progress: "در حال برگزاری",
  completed: "برگزارشده",
  in_follow_up: "در حال پیگیری",
  closed: "خاتمه‌یافته",
  cancelled: "لغوشده",
  postponed: "به تعویق افتاده",
  rejected: "ردشده",
};

export default function MeetingListPage() {
  const router = useRouter();
  const [rows, setRows] = useState<Meeting[]>([]);
  const [loading, setLoading] = useState(true);
  const { setError, setMessage } = useAlertMessages();
  const [deletingId, setDeletingId] = useState<string | null>(null);
  // The confirmation target is set before any destructive operation.
  const [deleteTarget, setDeleteTarget] = useState<Meeting | null>(null);
  const [filter, setFilter] = useState("all");
  const [view, setView] = useState<"agenda" | "table">("agenda");
  const [agendaDate, setAgendaDate] = useState<Date | null>(null);

  const load = useCallback(async () => {
    const supabase = createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) { router.replace("/login"); return; }
    const allRows: Meeting[] = [];
    for (let offset = 0; ; offset += 500) {
      const { data, error: loadError } = await supabase
        .from("meetings")
        .select("id,meeting_date,start_time,end_time,subject,location,status,description")
        .order("meeting_date", { ascending: false })
        .order("start_time", { ascending: false })
        .range(offset, offset + 499);
      if (loadError) {
        setError("دریافت فهرست کامل جلسات ممکن نشد.");
        break;
      }
      const page = (data || []) as Meeting[];
      allRows.push(...page);
      if (page.length < 500) break;
    }
    setRows(allRows);
    setLoading(false);
  }, [router, setError]);

  async function confirmDeleteMeeting() {
    if (!deleteTarget) return;
    const meetingId = deleteTarget.id;
    setDeletingId(meetingId);
    const result = await deleteMeetingWithAttachments(meetingId);
    if (result.error) {
      setError(result.error);
      setDeletingId(null);
      return;
    }
    setRows((current) => current.filter((row) => row.id !== meetingId));
    setMessage("جلسه و اطلاعات وابسته با موفقیت حذف شد.");
    setDeletingId(null);
    setDeleteTarget(null);
  }

  useEffect(() => { void load(); }, [load]);
  useRealtimeRefresh(LIVE_TABLES, load);

  const options = useMemo(() => ["همه جلسات", ...Object.values(labels)], []);
  const selectedOption = filter === "all" ? "همه جلسات" : labels[filter] || "همه جلسات";
  const visible = useMemo(() => filter === "all" ? rows : rows.filter((meeting) => meeting.status === filter), [rows, filter]);

  const displayRows = useMemo<MeetingTableRow[]>(() => visible.map((meeting) => ({
    ...meeting,
    status_label: labels[meeting.status] || "وضعیت نامشخص",
    delete_label: "حذف",
    meeting_date_label: new Intl.DateTimeFormat("fa-IR-u-ca-persian", { dateStyle: "long", timeZone: "UTC" }).format(new Date(meeting.meeting_date + "T12:00:00Z")),
  })), [visible]);

  const agendaEvents = useMemo(() => visible.map((meeting) => {
    const [year, month, day] = meeting.meeting_date.split("-").map(Number);
    const [startHour, startMinute] = meeting.start_time.slice(0, 5).split(":").map(Number);
    const [endHour, endMinute] = (meeting.end_time || meeting.start_time).slice(0, 5).split(":").map(Number);
    const start = zonedDate(year, month, day, startHour, startMinute, "Asia/Tehran");
    const end = meeting.end_time
      ? zonedDate(year, month, day, endHour, endMinute, "Asia/Tehran")
      : new Date(start.getTime() + 60_000);
    return {
      id: meeting.id,
      title: `${meeting.subject} · ${labels[meeting.status] || "وضعیت نامشخص"}`,
      start,
      end,
      timeLabel: meeting.end_time ? `${formatTime(start, "Asia/Tehran")} تا ${formatTime(end, "Asia/Tehran")}` : `${formatTime(start, "Asia/Tehran")} · پایان نامشخص`,
      location: meeting.location || undefined,
      color: meeting.status === "cancelled" || meeting.status === "rejected" ? "#9CA3AF" : meeting.status === "pending_approval" ? "#F59E0B" : "#17794F",
    };
  }), [visible]);

  const agendaStart = useMemo(() => {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Tehran",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(new Date());
    const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((item) => item.type === type)?.value ?? "0";
    const tehranToday = new Date(Number(part("year")), Number(part("month")) - 1, Number(part("day")), 12);
    return startOfJalaliWeek(tehranToday);
  }, []);
  useEffect(() => { setAgendaDate(agendaStart); }, [agendaStart]);

  const columns: Column<MeetingTableRow>[] = [
    {
      key: "subject",
      header: "موضوع جلسه",
      sortable: true,
      cell: (meeting) => <span className="font-bold text-[#1A3537]">{meeting.subject}</span>,
    },
    {
      key: "location",
      header: "مکان برگزاری",
      cell: (meeting) => meeting.location || "—",
    },
    {
      key: "meeting_date",
      header: "تاریخ برگزاری",
      sortable: true,
      cell: (meeting) => new Intl.DateTimeFormat("fa-IR-u-ca-persian", { dateStyle: "long", timeZone: "UTC" }).format(new Date(meeting.meeting_date + "T12:00:00Z")),
    },
    {
      key: "start_time",
      header: "ساعت جلسه",
      sortable: true,
      cell: (meeting) => <span dir="ltr" className="inline-block tabular-nums">{`${meeting.start_time.slice(0, 5)} – ${meeting.end_time?.slice(0, 5) || "—"}`.replace(/\d/g, (digit) => "۰۱۲۳۴۵۶۷۸۹"[Number(digit)])}</span>,
    },
    {
      key: "status",
      header: "وضعیت",
      cell: (meeting) => <span className="inline-flex rounded-full bg-[#EEEFE3] px-3 py-1.5 text-xs font-bold text-[#17794F]">{labels[meeting.status] || "وضعیت نامشخص"}</span>,
    },
    {
      key: "delete_label",
      header: "عملیات",
      cell: (meeting) => <button type="button" disabled={deletingId === meeting.id} onClick={(event) => { event.stopPropagation(); setDeleteTarget(meeting); }} className="rounded-lg border border-[#F36241]/30 px-3 py-1.5 text-xs font-bold text-[#C34D32] disabled:opacity-50">{deletingId === meeting.id ? "در حال حذف…" : "حذف"}</button>,
    },
  ];

  const countByStatus = (status: string) => rows.filter((meeting) => meeting.status === status).length;

  return (
    <main className="min-h-screen bg-[#F7F9F6] px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
      <div className="mx-auto max-w-7xl">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => router.push("/dashboard")}
            className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-[#1A3637]/10 bg-white px-4 py-2.5 text-sm font-bold text-[#187A4F] shadow-sm transition hover:border-[#187A4F]/30 hover:bg-[#F3F8F4] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#187A4F]/30"
          >
            <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" className="h-4 w-4" stroke="currentColor" strokeWidth="1.8"><path d="M19 12H5m7 7-7-7 7-7" strokeLinecap="round" strokeLinejoin="round"/></svg>
            بازگشت به داشبورد
          </button>
          <span className="inline-flex items-center gap-2 rounded-full border border-[#187A4F]/15 bg-white px-3 py-2 text-xs font-semibold text-[#68756D]">
            <span className={`h-2 w-2 rounded-full ${loading ? "animate-pulse bg-amber-400" : "bg-[#187A4F]"}`} />
            {loading ? "در حال همگام‌سازی اطلاعات" : "اطلاعات به‌روز است"}
          </span>
        </div>

        <header className="relative isolate overflow-hidden rounded-[28px] border border-[#1A3637]/10 bg-white p-5 shadow-[0_10px_35px_rgba(26,54,55,0.055)] sm:p-7 lg:p-8">
          <div aria-hidden="true" className="pointer-events-none absolute -left-16 -top-24 -z-10 h-64 w-64 rounded-full bg-[#EDEFE2]/80 blur-2xl" />
          <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-4">
              <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-[#EAF3ED] text-[#187A4F] sm:h-16 sm:w-16">
                <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" className="h-8 w-8" stroke="currentColor" strokeWidth="1.7"><rect x="3.5" y="5" width="17" height="16" rx="2.5"/><path d="M7.5 3v4M16.5 3v4M3.5 9.5h17M8 13h3m-3 4h3m3-4h2m-2 4h2" strokeLinecap="round"/></svg>
              </div>
              <div className="min-w-0">
                <p className="text-xs font-bold tracking-wide text-[#187A4F]">مدیریت و پیگیری برنامه‌ها</p>
                <h1 className="mt-1 text-2xl font-black tracking-tight text-[#1A3637] sm:text-3xl">فهرست جلسات</h1>
                <p className="mt-2 max-w-2xl text-sm leading-7 text-[#68756D]">جلسات را در نمای دستورکار هفتگی یا جدول بررسی کنید؛ با انتخاب هر جلسه، به جزئیات و سوابق آن دسترسی خواهید داشت.</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => router.push("/dashboard/meetings")}
              className="inline-flex min-h-12 shrink-0 items-center justify-center gap-2 rounded-xl bg-[#187A4F] px-5 py-3 text-sm font-bold text-white shadow-sm transition hover:-translate-y-0.5 hover:bg-[#126640] hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#187A4F]/40 focus-visible:ring-offset-2"
            >
              <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" className="h-5 w-5" stroke="currentColor" strokeWidth="2"><path d="M12 5v14M5 12h14" strokeLinecap="round"/></svg>
              ثبت درخواست جلسه
            </button>
          </div>
        </header>

        <section aria-label="خلاصه وضعیت جلسات" className="mt-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
          {[
            { label: "کل جلسات", value: rows.length, tone: "green", icon: <svg viewBox="0 0 24 24" fill="none" className="h-5 w-5" stroke="currentColor" strokeWidth="1.8"><rect x="3.5" y="5" width="17" height="16" rx="2.5"/><path d="M7.5 3v4M16.5 3v4M3.5 9.5h17" strokeLinecap="round"/></svg> },
            { label: "در انتظار تأیید", value: countByStatus("pending_approval"), tone: "amber", icon: <svg viewBox="0 0 24 24" fill="none" className="h-5 w-5" stroke="currentColor" strokeWidth="1.8"><circle cx="12" cy="12" r="8.5"/><path d="M12 7v5l3 2" strokeLinecap="round"/></svg> },
            { label: "در حال برگزاری", value: countByStatus("in_progress"), tone: "coral", icon: <svg viewBox="0 0 24 24" fill="none" className="h-5 w-5" stroke="currentColor" strokeWidth="1.8"><path d="M8 5.5v13l10-6.5-10-6.5Z" strokeLinejoin="round"/></svg> },
            { label: "برگزارشده", value: countByStatus("completed"), tone: "slate", icon: <svg viewBox="0 0 24 24" fill="none" className="h-5 w-5" stroke="currentColor" strokeWidth="1.8"><path d="m5 12.5 4.5 4.5L19 7.5" strokeLinecap="round" strokeLinejoin="round"/><circle cx="12" cy="12" r="9"/></svg> },
          ].map((item) => (
            <article key={item.label} className="rounded-2xl border border-[#1A3637]/[0.08] bg-white p-4 shadow-[0_4px_18px_rgba(26,54,55,0.035)] sm:p-5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[#68756D] sm:text-sm">{item.label}</span>
                <span className={`flex h-9 w-9 items-center justify-center rounded-xl ${item.tone === "amber" ? "bg-amber-50 text-amber-600" : item.tone === "coral" ? "bg-[#FFF0EA] text-[#E8604C]" : item.tone === "slate" ? "bg-[#EEF2F0] text-[#52645D]" : "bg-[#EAF3ED] text-[#187A4F]"}`}>{item.icon}</span>
              </div>
              <p className="mt-3 text-2xl font-black tabular-nums text-[#1A3637]">{item.value.toLocaleString("fa-IR")}</p>
            </article>
          ))}
        </section>

        <section className="mt-5 overflow-hidden rounded-[26px] border border-[#1A3637]/10 bg-white shadow-[0_8px_28px_rgba(26,54,55,0.045)]">
          <div className="border-b border-[#1A3637]/[0.08] p-4 sm:p-6">
            <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
              <div>
                <h2 className="text-lg font-black text-[#1A3637]">مدیریت و مشاهده جلسات</h2>
                <p className="mt-1 text-xs leading-6 text-[#68756D]">فیلتر وضعیت، انتخاب شیوه نمایش و جست‌وجوی دقیق در اطلاعات جلسات</p>
              </div>
              <div className="w-full lg:max-w-sm">
                <label className="mb-2 block text-xs font-bold text-[#52645D]">فیلتر بر اساس وضعیت جلسه</label>
                <Combobox options={options} value={selectedOption} onChange={(label) => {
                  const next = Object.entries(labels).find(([, value]) => value === label)?.[0] || "all";
                  setFilter(label === "همه جلسات" ? "all" : next);
                }} strict placeholder="انتخاب وضعیت جلسه…" />
              </div>
            </div>
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-xs text-[#68756D]">
                <span className="inline-flex h-2 w-2 rounded-full bg-[#187A4F]" />
                <span>{visible.length.toLocaleString("fa-IR")} جلسه در این فیلتر</span>
                {filter !== "all" && <button type="button" onClick={() => setFilter("all")} className="mr-1 min-h-8 rounded-lg px-2 font-bold text-[#187A4F] underline-offset-4 hover:underline">پاک‌کردن فیلتر</button>}
              </div>
              <div role="group" aria-label="انتخاب شیوه نمایش جلسات" className="inline-flex w-full rounded-xl border border-[#187A4F]/10 bg-[#F2F7F3] p-1 sm:w-auto">
                <button type="button" aria-pressed={view === "agenda"} onClick={() => setView("agenda")} className={`inline-flex min-h-10 flex-1 items-center justify-center gap-2 rounded-lg px-4 py-2 text-xs font-bold transition sm:flex-none ${view === "agenda" ? "bg-white text-[#187A4F] shadow-sm" : "text-[#68756D] hover:text-[#1A3637]"}`}>
                  <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" className="h-4 w-4" stroke="currentColor" strokeWidth="1.8"><rect x="3.5" y="5" width="17" height="16" rx="2.5"/><path d="M7.5 3v4M16.5 3v4M3.5 9.5h17M7.5 13h2m3 0h4m-9 4h2" strokeLinecap="round"/></svg>
                  دستورکار هفتگی
                </button>
                <button type="button" aria-pressed={view === "table"} onClick={() => setView("table")} className={`inline-flex min-h-10 flex-1 items-center justify-center gap-2 rounded-lg px-4 py-2 text-xs font-bold transition sm:flex-none ${view === "table" ? "bg-white text-[#187A4F] shadow-sm" : "text-[#68756D] hover:text-[#1A3637]"}`}>
                  <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" className="h-4 w-4" stroke="currentColor" strokeWidth="1.8"><path d="M4 5h16M4 10h16M4 15h16M4 20h16M9 5v15m6-15v15" strokeLinecap="round"/></svg>
                  جدول جلسات
                </button>
              </div>
            </div>
          </div>
          <div className="p-3 sm:p-5">
            {view === "agenda" ? (
              <CalendarProvider timeZone="Asia/Tehran" occasions={false}>
                <AgendaView
                  events={agendaEvents}
                  date={agendaDate ?? agendaStart}
                  onDateChange={setAgendaDate}
                  days={7}
                  showOccasions={false}
                  onEventClick={(event) => router.push(`/dashboard/meetings/${event.id}`)}
                  onEventDelete={(event) => { const meeting = rows.find((row) => row.id === event.id); if (meeting) setDeleteTarget(meeting); }}
                  emptyText="در این هفته جلسه‌ای ثبت نشده است."
                />
              </CalendarProvider>
            ) : (
              <DataTable
                rows={displayRows}
                columns={columns}
                rowKey={(meeting) => meeting.id}
                searchKeys={["subject", "meeting_date_label", "status_label"]}
                searchPlaceholder="جست‌وجو در موضوع، تاریخ یا وضعیت…"
                pageSize={10}
                loading={loading}
                emptyTitle="جلسه‌ای پیدا نشد"
                emptyDescription="عبارت جست‌وجو یا فیلتر وضعیت را تغییر دهید."
                onRowClick={(meeting) => router.push(`/dashboard/meetings/${meeting.id}`)}
              />
            )}
          </div>
        </section>
      </div>
      {deleteTarget && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-[#102728]/55 p-4 backdrop-blur-[2px]"
          onMouseDown={(event) => { if (event.target === event.currentTarget && !deletingId) setDeleteTarget(null); }}
        >
          <section
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="delete-meeting-title"
            aria-describedby="delete-meeting-description"
            className="w-full max-w-md rounded-3xl border border-[#1A3637]/10 bg-white p-6 shadow-2xl"
          >
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#FFF0EA] text-[#E8604C]">
              <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" className="h-6 w-6" stroke="currentColor" strokeWidth="1.8"><path d="M12 8v5m0 3h.01M10.3 3.8 2.9 17a2 2 0 0 0 1.8 3h14.6a2 2 0 0 0 1.8-3l-7.4-13.2a2 2 0 0 0-3.4 0Z" strokeLinecap="round" strokeLinejoin="round"/></svg>
            </div>
            <h2 id="delete-meeting-title" className="mt-4 text-lg font-black text-[#1A3637]">تأیید حذف جلسه</h2>
            <p id="delete-meeting-description" className="mt-3 text-sm leading-7 text-[#68756D]">
              آیا از حذف جلسه «{deleteTarget.subject}» اطمینان دارید؟ اقدامات، مهمانان، سوابق و پیوست‌های مرتبط نیز حذف خواهند شد و این عملیات قابل بازگشت نیست.
            </p>
            <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end sm:gap-3">
              <button type="button" disabled={!!deletingId} onClick={() => setDeleteTarget(null)} className="min-h-11 rounded-xl border border-[#1A3637]/15 px-5 py-2.5 text-sm font-bold text-[#52645D] transition hover:bg-[#F7F9F6] disabled:opacity-50">انصراف</button>
              <button type="button" disabled={!!deletingId} onClick={() => void confirmDeleteMeeting()} className="min-h-11 rounded-xl bg-[#E8604C] px-5 py-2.5 text-sm font-bold text-white transition hover:bg-[#D95134] disabled:opacity-50">{deletingId ? "در حال حذف…" : "تأیید و حذف جلسه"}</button>
            </div>
          </section>
        </div>
      )}
    </main>
  );

}
