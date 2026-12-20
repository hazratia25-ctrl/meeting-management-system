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
import { zonedDate, formatTime, startOfJalaliWeek, getMeetingStatusColor, getMeetingOverlapTitles } from "@/lib/calendar-utils";
import { deleteMeetingWithAttachments } from "@/lib/meeting-deletion";
import MeetingRowActions from "@/components/dashboard/meeting-row-actions";

const LIVE_TABLES = ["meetings", "meeting_guests", "meeting_status_history"] as const;

 type Meeting = { id: string; meeting_date: string; start_time: string; end_time: string | null; subject: string; location: string | null; status: string; description: string | null; is_public: boolean };
type MeetingTableRow = Meeting & { status_label: string; meeting_date_label: string; delete_label: string; conflict_with: string[] };
const labels: Record<string, string> = {
  pending_approval: "در انتظار تأیید",
  returned_for_revision: "نیازمند اصلاح",
  revision_submitted: "اصلاح‌شده؛ آماده بررسی",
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
  const [statsOpen, setStatsOpen] = useState(false);
  const [agendaDate, setAgendaDate] = useState<Date | null>(null);

  const load = useCallback(async () => {
    const supabase = createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) { router.replace("/login"); return; }
    const allRows: Meeting[] = [];
    for (let offset = 0; ; offset += 500) {
      const { data, error: loadError } = await supabase
        .from("meetings")
        .select("id,meeting_date,start_time,end_time,subject,location,status,description,is_public")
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

  const meetingConflicts = useMemo(() => getMeetingOverlapTitles(rows), [rows]);

  const displayRows = useMemo<MeetingTableRow[]>(() => visible.map((meeting) => ({
    ...meeting,
    status_label: labels[meeting.status] || "وضعیت نامشخص",
    delete_label: "حذف",
    conflict_with: meetingConflicts.get(meeting.id) || [],
    meeting_date_label: new Intl.DateTimeFormat("fa-IR-u-ca-persian", { dateStyle: "long", timeZone: "UTC" }).format(new Date(meeting.meeting_date + "T12:00:00Z")),
  })), [visible, meetingConflicts]);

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
      title: meeting.subject,
      statusLabel: labels[meeting.status] || "وضعیت نامشخص",
      start,
      end,
      timeLabel: meeting.end_time ? `${formatTime(start, "Asia/Tehran")} تا ${formatTime(end, "Asia/Tehran")}` : `${formatTime(start, "Asia/Tehran")} · پایان نامشخص`,
      location: meeting.location || undefined,
      color: getMeetingStatusColor(meeting.status),
      conflictWith: meetingConflicts.get(meeting.id) || [],
    };
  }), [visible, meetingConflicts]);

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
      cell: (meeting) => <span className="flex items-center gap-2 font-bold text-[#1A3537]"><span>{meeting.subject}</span>{meeting.conflict_with.length ? <span className="group/conflict relative inline-flex shrink-0" tabIndex={0} aria-label={`تداخل با ${meeting.conflict_with.join("، ")}`}><span className="inline-flex size-[18px] items-center justify-center rounded-full bg-[#DC2626] text-[12px] font-black leading-none text-white">!</span><span role="tooltip" className="pointer-events-none absolute bottom-full right-0 z-30 mb-2 hidden w-max max-w-64 rounded-lg bg-[#1A3637] px-3 py-2 text-[11px] font-medium leading-5 text-white shadow-xl group-hover/conflict:block group-focus/conflict:block">تداخل زمانی با: {meeting.conflict_with.join("، ")}</span></span> : null}</span>,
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
      cell: (meeting) => <span dir="ltr" className="inline-flex flex-col items-center gap-1 whitespace-nowrap tabular-nums"><span>{meeting.start_time.slice(0, 5).replace(/\d/g, (digit) => "۰۱۲۳۴۵۶۷۸۹"[Number(digit)])}</span><span>{(meeting.end_time?.slice(0, 5) || "—").replace(/\d/g, (digit) => "۰۱۲۳۴۵۶۷۸۹"[Number(digit)])}</span></span>,
    },
    {
      key: "status",
      header: "وضعیت",
      cell: (meeting) => <span style={{ color: getMeetingStatusColor(meeting.status), backgroundColor: `${getMeetingStatusColor(meeting.status)}14`, borderColor: `${getMeetingStatusColor(meeting.status)}40` }} className="relative left-5 inline-flex w-max whitespace-nowrap rounded-full border px-3 py-1.5 text-xs font-bold">{labels[meeting.status] || "وضعیت نامشخص"}</span>,
    },
    {
      key: "delete_label",
      header: "عملیات",
      cell: (meeting) => <div onClick={(event) => event.stopPropagation()}><MeetingRowActions meeting={{ ...meeting, end_time: meeting.end_time || meeting.start_time }} onUpdated={() => void load()} onDeleted={(id) => setRows((current) => current.filter((row) => row.id !== id))} /></div>,
    },
  ];

  const countByStatus = (status: string) => rows.filter((meeting) => meeting.status === status).length;

  return (
    <main className="min-h-screen bg-[#F7F9F6] px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
      <div className="mx-auto max-w-7xl">
        <header className="relative isolate mb-4 overflow-hidden rounded-[24px] border border-[#1A3637]/10 bg-white px-4 py-3 shadow-[0_8px_28px_rgba(26,54,55,0.045)] sm:px-5 sm:py-4">
          <div aria-hidden="true" className="pointer-events-none absolute -left-16 -top-24 -z-10 h-48 w-48 rounded-full bg-[#EDEFE2]/80 blur-2xl" />
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex min-w-0 flex-wrap items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#EAF3ED] text-[#187A4F]">
                <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" className="h-6 w-6" stroke="currentColor" strokeWidth="1.7"><rect x="3.5" y="5" width="17" height="16" rx="2.5"/><path d="M7.5 3v4M16.5 3v4M3.5 9.5h17M8 13h3m-3 4h3m3-4h2m-2 4h2" strokeLinecap="round"/></svg>
              </div>
              <h1 className="text-xl font-black tracking-tight text-[#1A3637] sm:text-2xl">فهرست جلسات</h1>
              <span className="inline-flex items-center gap-2 rounded-full border border-[#187A4F]/15 bg-white px-3 py-1.5 text-[11px] font-semibold text-[#68756D]"><span className={`h-2 w-2 rounded-full ${loading ? "animate-pulse bg-amber-400" : "bg-[#187A4F]"}`} />{loading ? "در حال همگام‌سازی اطلاعات" : "اطلاعات به‌روز است"}</span>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <button type="button" aria-expanded={statsOpen} onClick={() => setStatsOpen((open) => !open)} className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-[#DCE8DF] bg-white px-4 py-2 text-xs font-bold text-[#187A4F] transition hover:bg-[#F2F7F3] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#187A4F]">
                <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" className="h-4 w-4" stroke="currentColor" strokeWidth="1.8"><path d="M4 19V5m0 14h16M8 16v-4m4 4V8m4 8v-6m4 6V4" strokeLinecap="round" strokeLinejoin="round"/></svg>
                آمار
              </button>
              <button type="button" onClick={() => router.push("/dashboard/meetings")} className="inline-flex min-h-10 shrink-0 items-center justify-center gap-2 rounded-xl bg-[#187A4F] px-4 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-[#126640] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#187A4F]/40 focus-visible:ring-offset-2">
                <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" className="h-4 w-4" stroke="currentColor" strokeWidth="2"><path d="M12 5v14M5 12h14" strokeLinecap="round"/></svg>
                ثبت درخواست جلسه
              </button>
            </div>
          </div>
        </header>

        <section aria-label="خلاصه وضعیت جلسات" className="mb-4">
          {statsOpen && <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {[
              { label: "کل جلسات", value: rows.length, tone: "green", icon: <svg viewBox="0 0 24 24" fill="none" className="h-5 w-5" stroke="currentColor" strokeWidth="1.8"><rect x="3.5" y="5" width="17" height="16" rx="2.5"/><path d="M7.5 3v4M16.5 3v4M3.5 9.5h17" strokeLinecap="round"/></svg> },
              { label: "در انتظار تأیید", value: countByStatus("pending_approval") + countByStatus("revision_submitted"), tone: "amber", icon: <svg viewBox="0 0 24 24" fill="none" className="h-5 w-5" stroke="currentColor" strokeWidth="1.8"><circle cx="12" cy="12" r="8.5"/><path d="M12 7v5l3 2" strokeLinecap="round"/></svg> },
              { label: "در حال برگزاری", value: countByStatus("in_progress"), tone: "coral", icon: <svg viewBox="0 0 24 24" fill="none" className="h-5 w-5" stroke="currentColor" strokeWidth="1.8"><path d="M8 5.5v13l10-6.5-10-6.5Z" strokeLinejoin="round"/></svg> },
              { label: "برگزارشده", value: countByStatus("completed"), tone: "slate", icon: <svg viewBox="0 0 24 24" fill="none" className="h-5 w-5" stroke="currentColor" strokeWidth="1.8"><path d="m5 12.5 4.5 4.5L19 7.5" strokeLinecap="round" strokeLinejoin="round"/><circle cx="12" cy="12" r="9"/></svg> },
            ].map((item) => (
              <article key={item.label} className="rounded-2xl border border-[#1A3637]/[0.08] bg-white p-4 shadow-[0_4px_18px_rgba(26,54,55,0.035)] sm:p-5">
                <div className="flex items-center justify-between gap-2"><span className="text-xs font-semibold text-[#68756D] sm:text-sm">{item.label}</span><span className={`flex h-9 w-9 items-center justify-center rounded-xl ${item.tone === "amber" ? "bg-amber-50 text-amber-600" : item.tone === "coral" ? "bg-[#FFF0EA] text-[#E8604C]" : item.tone === "slate" ? "bg-[#EEF2F0] text-[#52645D]" : "bg-[#EAF3ED] text-[#187A4F]"}`}>{item.icon}</span></div>
                <p className="mt-3 text-2xl font-black tabular-nums text-[#1A3637]">{item.value.toLocaleString("fa-IR")}</p>
              </article>
            ))}
          </div>}
        </section>

        <section className="mt-5 overflow-hidden rounded-[26px] border border-[#1A3637]/10 bg-white shadow-[0_8px_28px_rgba(26,54,55,0.045)]">
          <div className="border-b border-[#1A3637]/[0.08] p-4 sm:p-6">
            <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
              <div className="flex min-w-0 flex-1 flex-col gap-2 sm:flex-row sm:items-end">
                <div className="w-full sm:max-w-sm">
                  <label className="mb-2 block text-xs font-bold text-[#52645D]">فیلتر بر اساس وضعیت جلسه</label>
                  <Combobox options={options} value={selectedOption} onChange={(label) => {
                    const next = Object.entries(labels).find(([, value]) => value === label)?.[0] || "all";
                    setFilter(label === "همه جلسات" ? "all" : next);
                  }} strict placeholder="انتخاب وضعیت جلسه…" />
                </div>
                <div className="flex min-h-10 shrink-0 items-center gap-2 text-xs text-[#68756D] sm:pb-1">
                  <span className="inline-flex h-2 w-2 rounded-full bg-[#187A4F]" />
                  <span>{visible.length.toLocaleString("fa-IR")} جلسه در این فیلتر</span>
                  {filter !== "all" && <button type="button" onClick={() => setFilter("all")} className="mr-1 min-h-8 rounded-lg px-2 font-bold text-[#187A4F] underline-offset-4 hover:underline">پاک‌کردن فیلتر</button>}
                </div>
              </div>
              <div role="group" aria-label="انتخاب شیوه نمایش جلسات" className="inline-flex w-full shrink-0 rounded-xl border border-[#187A4F]/10 bg-[#F2F7F3] p-1 sm:w-auto">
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
              <div className="w-full overflow-x-auto overscroll-x-contain pb-2" dir="rtl">
                <div className="min-w-[760px]">
                  <CalendarProvider timeZone="Asia/Tehran" occasions={false}>
                    <AgendaView
                      events={agendaEvents}
                      date={agendaDate ?? agendaStart}
                      onDateChange={setAgendaDate}
                      days={7}
                      showOccasions={false}
                      onEventClick={(event) => router.push(`/dashboard/meetings/${event.id}`)}
                      renderEventActions={(event) => { const meeting = rows.find((row) => row.id === event.id); return meeting ? <MeetingRowActions meeting={{ ...meeting, end_time: meeting.end_time || meeting.start_time }} onUpdated={() => void load()} onDeleted={(id) => setRows((current) => current.filter((row) => row.id !== id))} /> : null; }}
                      emptyText="در این هفته جلسه‌ای ثبت نشده است."
                    />
                  </CalendarProvider>
                </div>
              </div>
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
