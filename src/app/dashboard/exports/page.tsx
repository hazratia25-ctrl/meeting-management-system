"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { DateRangePicker, type DateRange } from "@/components/ui/date-range-picker";
import { createMeetingsXlsx } from "@/lib/xlsx";

type Meeting = { id: string; meeting_date: string; start_time: string; subject: string; description: string | null; status: string; cancellation_reason: string | null; postponement_reason: string | null };
type Guest = { meeting_id: string; guest_name: string; organization: string | null; position: string | null };
type Action = { meeting_id: string; title: string; description: string; due_at: string | null; priority: string; status: string };
type ExportRow = Meeting & { guests: string; actions: string };

const statusLabels: Record<string, string> = {
  pending_approval: "در انتظار تأیید", returned_for_revision: "برگشت برای اصلاح", scheduled: "برنامه‌ریزی‌شده",
  in_progress: "در حال برگزاری", completed: "برگزارشده", cancelled: "لغوشده", postponed: "به تعویق افتاده", rejected: "ردشده",
};
const priorityLabels: Record<string, string> = { urgent: "فوری", high: "بالا", normal: "عادی", low: "پایین" };

function csvCell(value: unknown) {
  const raw = String(value ?? "");
  const safe = /^[\u0000-\u0020]*[=+\-@]/.test(raw) ? `'${raw}` : raw;
  return '"' + safe.replace(/"/g, '""') + '"';
}

export default function ExportsPage() {
  const router = useRouter();
  const [rows, setRows] = useState<ExportRow[]>([]);
  const [dateRange, setDateRange] = useState<DateRange>({ from: null, to: null });
  const [previewOpen, setPreviewOpen] = useState(false);
  const [status, setStatus] = useState("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const supabase = createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) { router.replace("/login"); return; }
    const { data: roles } = await supabase.from("user_roles").select("role").eq("user_id", user.id).eq("is_active", true);
    if (!roles?.some((item) => item.role === "director_general")) {
      setError("گزارش‌گیری و خروجی اطلاعات فقط برای مدیرکل مجاز است.");
      setLoading(false);
      return;
    }
    const meetingRows: Meeting[] = [];
    for (let offset = 0; ; offset += 500) {
      const { data, error: meetingError } = await supabase.from("meetings")
        .select("id,meeting_date,start_time,subject,description,status,cancellation_reason,postponement_reason")
        .order("meeting_date", { ascending: false }).range(offset, offset + 499);
      if (meetingError) { setError("دریافت کامل جلسات برای گزارش‌گیری ممکن نشد."); setLoading(false); return; }
      const page = (data || []) as Meeting[];
      meetingRows.push(...page);
      if (page.length < 500) break;
    }
    const ids = meetingRows.map((meeting) => meeting.id);
    const guests: Guest[] = [];
    const actions: Action[] = [];
    for (let index = 0; index < ids.length; index += 100) {
      const batch = ids.slice(index, index + 100);
      for (let offset = 0; ; offset += 500) {
        const [{ data: guestData, error: guestError }, { data: actionData, error: actionError }] = await Promise.all([
          supabase.from("meeting_guests").select("meeting_id,guest_name,organization,position").in("meeting_id", batch).range(offset, offset + 499),
          supabase.from("actions").select("meeting_id,title,description,due_at,priority,status").in("meeting_id", batch).range(offset, offset + 499),
        ]);
        if (guestError || actionError) { setError("دریافت مهمانان یا اقدامات مرتبط برای گزارش‌گیری ممکن نشد."); setLoading(false); return; }
        guests.push(...((guestData || []) as Guest[]));
        actions.push(...((actionData || []) as Action[]));
        if ((guestData?.length ?? 0) < 500 && (actionData?.length ?? 0) < 500) break;
      }
    }
    const result = meetingRows.map((meeting) => ({
      ...meeting,
      guests: guests.filter((guest) => guest.meeting_id === meeting.id).map((guest) => [guest.guest_name, guest.organization, guest.position].filter(Boolean).join("، ")).join(" | "),
      actions: actions.filter((action) => action.meeting_id === meeting.id).map((action) => [action.title, statusLabels[action.status] || action.status, priorityLabels[action.priority] || action.priority, action.due_at ? new Intl.DateTimeFormat("fa-IR-u-ca-persian", { dateStyle: "medium", timeZone: "Asia/Tehran" }).format(new Date(action.due_at)) : "بدون مهلت", action.description].join(" — ")).join(" | "),
    }));
    setRows(result);
    setLoading(false);
  }, [router]);

  useEffect(() => { void load(); }, [load]);

  const toISODate = (date: Date | null) => date ? [date.getFullYear(), String(date.getMonth()+1).padStart(2,"0"), String(date.getDate()).padStart(2,"0")].join("-") : "";
  const from = toISODate(dateRange.from);
  const to = toISODate(dateRange.to);
  const filtered = useMemo(() => rows.filter((row) =>
    (!from || row.meeting_date >= from) && (!to || row.meeting_date <= to) && (status === "all" || row.status === status),
  ), [rows, from, to, status]);

  async function logExport(format: "xlsx" | "csv" | "pdf") {
    const { data: { user } } = await createClient().auth.getUser();
    if (!user) { router.replace("/login"); return false; }
    const { error: logError } = await createClient().from("export_logs").insert({
      exported_by: user.id, export_format: format, filters: { from: from || null, to: to || null, status }, row_count: filtered.length,
    });
    if (logError) { setError("ثبت سابقه خروجی ممکن نشد؛ برای حفظ ثبت رویداد، خروجی انجام نشد."); return false; }
    return true;
  }

  async function exportCsv() {
    if (!previewOpen) { setError("ابتدا پیش‌نمایش گزارش را مشاهده و بررسی کنید."); return; }
    setBusy(true); setError(""); setMessage("");
    if (!await logExport("csv")) { setBusy(false); return; }
    const headers = ["تاریخ", "ساعت", "موضوع جلسه", "وضعیت", "مهمانان", "توضیحات", "دلیل لغو", "دلیل تعویق", "اقدامات و مصوبات"];
    const lines = filtered.map((row) => [
      new Intl.DateTimeFormat("fa-IR-u-ca-persian", { dateStyle: "long", timeZone: "UTC" }).format(new Date(row.meeting_date + "T12:00:00Z")), row.start_time, row.subject, statusLabels[row.status] || row.status,
      row.guests, row.description || "", row.cancellation_reason || "", row.postponement_reason || "", row.actions,
    ].map(csvCell).join(","));
    const blob = new Blob(["\uFEFF", headers.map(csvCell).join(","), "\r\n", lines.join("\r\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url; anchor.download = `meetings-export-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(anchor); anchor.click(); anchor.remove(); URL.revokeObjectURL(url);
    setMessage("خروجی CSV سازگار با Excel تهیه و سابقه آن ثبت شد.");
    setBusy(false);
  }

  async function exportXlsx() {
    if (!previewOpen) { setError("ابتدا پیش‌نمایش گزارش را مشاهده و بررسی کنید."); return; }
    setBusy(true); setError(""); setMessage("");
    if (!await logExport("xlsx")) { setBusy(false); return; }
    const headers = ["تاریخ", "ساعت", "موضوع جلسه", "وضعیت", "مهمانان", "توضیحات", "دلیل لغو", "دلیل تعویق", "اقدامات و مصوبات"];
    const data = filtered.map((row) => [
      new Intl.DateTimeFormat("fa-IR-u-ca-persian", { dateStyle: "long", timeZone: "UTC" }).format(new Date(row.meeting_date + "T12:00:00Z")),
      row.start_time, row.subject, statusLabels[row.status] || row.status, row.guests, row.description || "",
      row.cancellation_reason || "", row.postponement_reason || "", row.actions,
    ]);
    const blob = createMeetingsXlsx(headers, data);
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url; anchor.download = `meetings-export-${new Date().toISOString().slice(0, 10)}.xlsx`;
    document.body.appendChild(anchor); anchor.click(); anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    setMessage("فایل واقعی XLSX تهیه و سابقه دریافت آن ثبت شد.");
    setBusy(false);
  }

  async function exportPdf() {
    if (!previewOpen) { setError("ابتدا پیش‌نمایش گزارش را مشاهده و بررسی کنید."); return; }
    setBusy(true); setError(""); setMessage("");
    if (!await logExport("pdf")) { setBusy(false); return; }
    setMessage("پنجره چاپ باز می‌شود؛ مقصد را «ذخیره به‌صورت PDF» انتخاب کنید.");
    setBusy(false);
    window.print();
  }

  return (
    <main className="min-h-screen bg-white px-5 py-8 sm:px-8">
      <div className="mx-auto max-w-6xl">
        <div className="print:hidden"><button onClick={() => router.push("/dashboard")} className="text-sm font-bold text-[#17794F]">← داشبورد</button>
          <h1 className="mt-5 text-2xl font-black">گزارش‌گیری و خروجی اطلاعات</h1>
          <p className="mt-2 text-sm leading-7 text-[#818169]">این بخش صرفاً در اختیار مدیرکل است. تمام خروجی‌ها در سابقه سامانه ثبت می‌شوند.</p>
          {error && <p role="alert" className="mt-4 rounded-xl bg-red-50 p-4 text-sm text-red-700">{error}</p>}
          {message && <p role="status" className="mt-4 rounded-xl bg-[#EEEFE3] p-4 text-sm text-[#17794F]">{message}</p>}
          <section className="mt-6 grid gap-4 rounded-2xl border border-[#1A3537]/10 bg-white p-5 sm:grid-cols-2">
            <label className="text-sm font-bold">بازه زمانی گزارش<div className="mt-2"><DateRangePicker value={dateRange} onChange={(range) => { setDateRange(range); setPreviewOpen(false); }} /></div></label>
            <label className="text-sm font-bold">وضعیت جلسه<select value={status} onChange={(event) => { setStatus(event.target.value); setPreviewOpen(false); }} className="mt-2 w-full rounded-xl border bg-white px-3 py-3 font-normal"><option value="all">همه وضعیت‌ها</option>{Object.entries(statusLabels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
            <div className="flex flex-wrap items-center gap-3 sm:col-span-2"><span className="me-auto text-sm text-[#68756D]">{new Intl.NumberFormat("fa-IR").format(filtered.length)} جلسه در نتایج</span><button disabled={busy || loading} onClick={() => { setPreviewOpen(true); setError(""); }} className="rounded-xl border border-[#17794F]/30 bg-[#F3F5F1] px-5 py-3 text-sm font-bold text-[#17794F] disabled:opacity-50">مشاهده پیش‌نمایش</button><button disabled={busy || loading || !previewOpen} onClick={() => void exportCsv()} className="rounded-xl bg-[#17794F] px-5 py-3 text-sm font-bold text-white disabled:opacity-40">دریافت CSV</button><button disabled={busy || loading || !previewOpen} onClick={() => void exportXlsx()} className="rounded-xl bg-[#1A3537] px-5 py-3 text-sm font-bold text-white disabled:opacity-40">دریافت Excel</button><button disabled={busy || loading || !previewOpen} onClick={() => void exportPdf()} className="rounded-xl border border-[#17794F]/30 px-5 py-3 text-sm font-bold text-[#17794F] disabled:opacity-40">ذخیره PDF</button></div>
          </section>
        </div>
        <section className="mt-8 print:mt-0">
          <h2 className="mb-4 text-lg font-black">پیش‌نمایش گزارش</h2>
          {!previewOpen ? <p className="rounded-2xl border border-dashed border-[#1A3537]/20 bg-white p-10 text-center text-sm text-[#68756D]">برای مشاهده داده‌های نهایی، فیلترها را تعیین و دکمه «مشاهده پیش‌نمایش» را انتخاب کنید.</p> : loading ? <p className="py-12 text-center text-sm text-[#818169]">در حال بارگذاری…</p> : filtered.length === 0 ? <p className="rounded-xl border border-dashed p-8 text-center text-sm text-[#818169]">جلسه‌ای با این فیلترها یافت نشد.</p> :
            <div className="overflow-x-auto rounded-2xl border border-[#1A3537]/10 bg-white print:overflow-visible"><table className="w-full min-w-[1250px] text-right text-xs print:min-w-0 print:text-[9px]"><thead className="bg-[#EEEFE3] print:bg-gray-100"><tr>{["تاریخ","ساعت","موضوع","وضعیت","مهمانان","توضیحات","دلیل لغو","دلیل تعویق","اقدامات و مصوبات"].map((item) => <th key={item} className="p-3 font-black print:p-1">{item}</th>)}</tr></thead><tbody>{filtered.map((row) => <tr key={row.id} className="border-t border-[#1A3537]/10 print:break-inside-avoid"><td className="p-3 print:p-1">{new Intl.DateTimeFormat("fa-IR-u-ca-persian").format(new Date(row.meeting_date + "T12:00:00Z"))}</td><td className="p-3 print:p-1" dir="ltr">{row.start_time.slice(0, 5)}</td><td className="p-3 font-bold print:p-1">{row.subject}</td><td className="p-3 print:p-1">{statusLabels[row.status] || row.status}</td><td className="max-w-56 whitespace-pre-wrap p-3 print:p-1">{row.guests || "—"}</td><td className="max-w-64 whitespace-pre-wrap p-3 print:p-1">{row.description || "—"}</td><td className="max-w-48 whitespace-pre-wrap p-3 print:p-1">{row.cancellation_reason || "—"}</td><td className="max-w-48 whitespace-pre-wrap p-3 print:p-1">{row.postponement_reason || "—"}</td><td className="max-w-80 whitespace-pre-wrap p-3 print:p-1">{row.actions || "—"}</td></tr>)}</tbody></table></div>}
        </section>
      </div>
    </main>
  );
}
