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

  return (
    <main className="min-h-screen bg-white px-5 py-8">
      <div className="mx-auto max-w-6xl">
        <button onClick={() => router.push("/dashboard")} className="text-sm font-bold text-[#17794F]">← داشبورد</button>
        <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
          <div><h1 className="text-2xl font-black">فهرست جلسات</h1><p className="mt-2 text-sm text-[#68756D]">جست‌وجو، مرتب‌سازی و فیلتر جلسات بر اساس وضعیت</p></div>
          <button onClick={() => router.push("/dashboard/meetings")} className="rounded-xl bg-[#17794F] px-4 py-3 text-sm font-bold text-white">ثبت درخواست جلسه +</button>
        </div>
        <section className="mt-6 rounded-2xl border border-[#1A3537]/10 bg-white p-4 sm:p-5">
          <div className="mb-4 grid gap-2 sm:max-w-sm">
            <label className="text-xs font-bold text-[#68756D]">فیلتر وضعیت جلسه</label>
            <Combobox options={options} value={selectedOption} onChange={(label) => {
              const next = Object.entries(labels).find(([, value]) => value === label)?.[0] || "all";
              setFilter(label === "همه جلسات" ? "all" : next);
            }} strict placeholder="انتخاب وضعیت جلسه…" />
          </div>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-[#68756D]">نمایش جلسات به ترتیب روز و ساعت؛ انتخاب هر جلسه، جزئیات آن را باز می‌کند.</p>
            <div className="flex rounded-xl bg-[#F2F7F3] p-1">
              <button type="button" onClick={() => setView("agenda")} className={`rounded-lg px-3 py-2 text-xs font-bold ${view === "agenda" ? "bg-white text-[#17794F] shadow-sm" : "text-[#68756D]"}`}>دستورکار</button>
              <button type="button" onClick={() => setView("table")} className={`rounded-lg px-3 py-2 text-xs font-bold ${view === "table" ? "bg-white text-[#17794F] shadow-sm" : "text-[#68756D]"}`}>جدول</button>
            </div>
          </div>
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
        </section>
      </div>
      {deleteTarget && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-black/40 p-4"
          onMouseDown={(event) => { if (event.target === event.currentTarget && !deletingId) setDeleteTarget(null); }}
        >
          <section
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="delete-meeting-title"
            aria-describedby="delete-meeting-description"
            className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl"
          >
            <h2 id="delete-meeting-title" className="text-lg font-black text-[#1A3537]">تأیید حذف جلسه</h2>
            <p id="delete-meeting-description" className="mt-3 text-sm leading-7 text-[#68756D]">
              آیا از حذف جلسه «{deleteTarget.subject}» اطمینان دارید؟ اقدامات، مهمانان، سوابق و پیوست‌های مرتبط نیز حذف خواهند شد و این عملیات قابل بازگشت نیست.
            </p>
            <div className="mt-6 flex justify-end gap-3">
              <button type="button" disabled={!!deletingId} onClick={() => setDeleteTarget(null)} className="rounded-xl border border-[#1A3537]/15 px-4 py-2.5 text-sm font-bold text-[#68756D] disabled:opacity-50">انصراف</button>
              <button type="button" disabled={!!deletingId} onClick={() => void confirmDeleteMeeting()} className="rounded-xl bg-[#C34D32] px-4 py-2.5 text-sm font-bold text-white disabled:opacity-50">{deletingId ? "در حال حذف…" : "تأیید و حذف"}</button>
            </div>
          </section>
        </div>
      )}
    </main>
  );
}
