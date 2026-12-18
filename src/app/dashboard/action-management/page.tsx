"use client";

import { useAlertMessages } from "@/components/system-alerts";

import { FormEvent, useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import JalaliDatePicker from "@/components/jalali-date-picker";
import { TimePicker } from "@/components/ui/time-picker";
import { Timeline } from "@/components/ui/timeline";
import { KanbanBoard } from "@/components/kanban-board";
import { GanttChart } from "@/components/gantt-chart";
import { useRealtimeRefresh } from "@/hooks/use-realtime-refresh";

import { zonedDate } from "@/lib/calendar-utils";

const LIVE_TABLES = ["meetings", "actions", "action_assignments", "assignment_history", "file_attachments"] as const;

type Meeting = { id: string; subject: string; meeting_date: string };
type Expert = { user_id: string; full_name: string };
type ActionRow = { id: string; meeting_id: string; title: string; description: string; created_at: string; due_at: string | null; priority: string; status: string };
type Assignment = { action_id: string; assignee_id: string; is_current: boolean };
type History = { id: string; action_id: string; previous_assignee_id: string | null; new_assignee_id: string; reason: string; changed_at: string };
type Attachment = { id: string; action_id: string | null; object_path: string; original_name: string; file_size_bytes: number | null };

const priorityLabels: Record<string, string> = { urgent: "فوری", high: "بالا", normal: "عادی", low: "پایین" };
const statusLabels: Record<string, string> = { assigned: "ارجاع‌شده", in_progress: "در حال انجام", returned: "برگشت برای اصلاح", submitted_for_review: "در انتظار بررسی نهایی", completed: "تکمیل‌شده" };

export default function ActionManagementPage() {
  const router = useRouter();
  const [meetings, setMeetings] = useState<Meeting[]>([]);
  const [experts, setExperts] = useState<Expert[]>([]);
  const [actions, setActions] = useState<ActionRow[]>([]);
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [history, setHistory] = useState<History[]>([]);
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [meetingId, setMeetingId] = useState("");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [dueTime, setDueTime] = useState("");
  const [priority, setPriority] = useState("normal");
  const [assigneeId, setAssigneeId] = useState("");
  const [reason, setReason] = useState("");
  const [reassign, setReassign] = useState<Record<string, { assignee: string; reason: string }>>({});
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const { setError, setMessage } = useAlertMessages();

  const load = useCallback(async () => {
    const supabase = createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) { router.replace("/login"); return; }
    const { data: roles, error: roleError } = await supabase.from("user_roles").select("role").eq("user_id", user.id).eq("is_active", true);
    if (roleError || !roles?.some((item) => ["director_general", "responsible_expert"].includes(item.role))) {
      setError("این بخش فقط برای مدیرکل و کارشناس مسئول در دسترس است.");
      setLoading(false);
      return;
    }
    const [meetingResult, expertResult, actionResult] = await Promise.all([
      supabase.from("meetings").select("id,subject,meeting_date").order("meeting_date", { ascending: false }).limit(300),
      supabase.rpc("list_active_followup_experts"),
      supabase.from("actions").select("id,meeting_id,title,description,created_at,due_at,priority,status").order("created_at", { ascending: false }).limit(300),
    ]);
    if (meetingResult.error) setError("دریافت فهرست جلسات ممکن نشد.");
    else setMeetings((meetingResult.data || []) as Meeting[]);
    if (expertResult.error) setError("فهرست امن کارشناسان پیگیری دریافت نشد؛ دسترسی RPC را بررسی کنید.");
    else setExperts((expertResult.data || []) as Expert[]);
    if (actionResult.error) setError("دریافت اقدامات ممکن نشد؛ سطح دسترسی نقش را بررسی کنید.");
    const actionRows = (actionResult.data || []) as ActionRow[];
    setActions(actionRows);
    if (actionRows.length) {
      const ids = actionRows.map((item) => item.id);
      const [assignmentResult, historyResult, attachmentResult] = await Promise.all([
        supabase.from("action_assignments").select("action_id,assignee_id,is_current").in("action_id", ids),
        supabase.from("assignment_history").select("id,action_id,previous_assignee_id,new_assignee_id,reason,changed_at").in("action_id", ids).order("changed_at", { ascending: false }),
        supabase.from("file_attachments").select("id,action_id,object_path,original_name,file_size_bytes").in("action_id", ids).order("created_at", { ascending: false }),
      ]);
      if (!assignmentResult.error) setAssignments((assignmentResult.data || []) as Assignment[]);
      if (!historyResult.error) setHistory((historyResult.data || []) as History[]);
      if (!attachmentResult.error) setAttachments((attachmentResult.data || []) as Attachment[]);
    } else {
      setAssignments([]);
      setHistory([]);
      setAttachments([]);
    }
    setLoading(false);
  }, [router]);

  useEffect(() => { void load(); }, [load]);
  useRealtimeRefresh(LIVE_TABLES, load);

  async function createAction(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!meetingId || !assigneeId || !reason.trim()) { setError("جلسه، مسئول اولیه و دلیل ارجاع الزامی است."); return; }
    if (Boolean(dueDate) !== Boolean(dueTime)) { setError("برای تعیین مهلت، هم تاریخ شمسی و هم ساعت را وارد کنید."); return; }
    setBusy("create"); setError(""); setMessage("");
    const supabase = createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) { router.replace("/login"); return; }
    const { data: createdId, error: createError } = await supabase.rpc("create_action_and_assign", {
      p_meeting_id: meetingId,
      p_title: title.trim(),
      p_description: description.trim(),
      p_due_at: dueDate && dueTime ? (() => { const [year, month, day] = dueDate.split("-").map(Number); const [hour, minute] = dueTime.split(":").map(Number); return zonedDate(year, month, day, hour, minute, "Asia/Tehran").toISOString(); })() : null,
      p_priority: priority,
      p_assignee_id: assigneeId,
      p_reason: reason.trim(),
    });
    if (createError || !createdId) {
      setError("ثبت و تخصیص اقدام انجام نشد: " + (createError?.message || "پاسخ معتبری از پایگاه داده دریافت نشد."));
    } else {
      setMessage("اقدام به‌صورت یکپارچه ایجاد و به کارشناس پیگیری ارجاع شد؛ اعلان نیز ثبت شد.");
      setTitle(""); setDescription(""); setDueDate(""); setDueTime(""); setReason("");
      await load();
    }
    setBusy(null); return;
    }

  async function moveAction(actionId: string, newStatus: "assigned" | "in_progress") {
    setBusy(actionId);
    setError("");
    setMessage("");
    const { error: moveError } = await createClient().rpc("manager_move_action", {
      p_action_id: actionId,
      p_new_status: newStatus,
    });
    if (moveError) {
      setError("تغییر وضعیت اقدام انجام نشد: " + moveError.message);
    } else {
      setMessage(newStatus === "in_progress" ? "اقدام به وضعیت «در حال انجام» منتقل شد." : "اقدام به وضعیت «ارجاع‌شده» بازگشت.");
      await load();
    }
    setBusy(null);
  }

  async function downloadAttachment(attachment: Attachment) {
    const { data, error: signedError } = await createClient().storage.from("meeting-files").createSignedUrl(attachment.object_path, 60);
    if (signedError || !data?.signedUrl) { setError("دریافت پیوند امن فایل ممکن نشد."); return; }
    window.open(data.signedUrl, "_blank", "noopener,noreferrer");
  }

  async function reassignAction(actionId: string) {
    const value = reassign[actionId];
    if (!value?.assignee || !value.reason?.trim()) { setError("برای ارجاع مجدد، مسئول جدید و دلیل را مشخص کنید."); return; }
    setBusy(actionId); setError(""); setMessage("");
    const { error: rpcError } = await createClient().rpc("reassign_action", {
      p_action_id: actionId, p_new_assignee_id: value.assignee, p_reason: value.reason.trim(),
    });
    if (rpcError) setError(rpcError.message);
    else { setMessage("ارجاع مجدد ثبت شد و تاریخچه مسئولیت به‌روزرسانی شد."); await load(); }
    setBusy(null);
  }

  const expertName = (id: string | null) => id ? experts.find((item) => item.user_id === id)?.full_name || "کارشناس" : "بدون مسئول قبلی";
  const currentAssignee = (id: string) => assignments.find((item) => item.action_id === id && item.is_current)?.assignee_id;
  const meetingName = (id: string) => meetings.find((item) => item.id === id)?.subject || "جلسه مرتبط";

  const countStatus = (status: string) => actions.filter((item) => item.status === status).length;
  const [helpOpen, setHelpOpen] = useState(false);

  return (
    <main className="min-h-screen bg-[#F7F9F6] px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
      <div className="mx-auto max-w-7xl">
        <header className="relative isolate overflow-hidden rounded-[28px] border border-[#1A3637]/10 bg-white p-5 shadow-[0_10px_35px_rgba(26,54,55,0.055)] sm:p-7 lg:p-8">
          <div aria-hidden="true" className="pointer-events-none absolute -left-16 -top-24 -z-10 h-64 w-64 rounded-full bg-[#EDEFE2]/80 blur-2xl" />
          <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex min-w-0 items-start gap-4">
              <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-[#EAF3ED] text-[#187A4F] sm:h-16 sm:w-16">
                <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" className="h-8 w-8" stroke="currentColor" strokeWidth="1.7"><path d="M8 5h11a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2Z"/><path d="M3 9h3m-3 4h3m-3 4h3m5-7h6m-6 4h6m-6 4h4" strokeLinecap="round"/><path d="m3.5 4 1.5 1.5L8 2.5" strokeLinecap="round" strokeLinejoin="round"/></svg>
              </div>
              <div className="min-w-0">
                <p className="text-xs font-bold tracking-wide text-[#187A4F]">برنامه‌ریزی، ارجاع و پایش مصوبات</p>
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="mt-1 text-2xl font-black tracking-tight text-[#1A3637] sm:text-3xl">مدیریت اقدامات و مصوبات</h1>
                  <div className="relative">
                    <button type="button" aria-label="راهنمای مدیریت اقدامات" aria-expanded={helpOpen} onClick={() => setHelpOpen(value => !value)} className="mt-1 inline-flex h-8 w-8 items-center justify-center rounded-full border border-[#187A4F]/20 bg-[#F4F8F4] text-[#187A4F] transition hover:bg-[#EAF3ED] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#187A4F]">
                      <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" className="h-[18px] w-[18px]" stroke="currentColor" strokeWidth="1.8"><circle cx="12" cy="12" r="9"/><path d="M9.7 9a2.35 2.35 0 1 1 3.9 1.75c-1.1.9-1.6 1.25-1.6 2.75M12 17h.01" strokeLinecap="round"/></svg>
                    </button>
                    {helpOpen && <div dir="rtl" className="absolute right-0 top-full z-30 mt-2 w-[min(360px,calc(100vw-48px))] rounded-2xl border border-[#DCE8DF] bg-white p-4 text-sm leading-7 text-[#52645D] shadow-[0_12px_35px_rgba(26,54,55,0.14)]">ایجاد اقدام‌های مرتبط با جلسات، تعیین مهلت و اولویت، تخصیص مسئول، پیگیری تغییرات و بررسی مستندات هر اقدام.</div>}
                  </div>
                </div>
              </div>
            </div>
            <span className="inline-flex shrink-0 items-center gap-2 self-start rounded-full border border-[#187A4F]/15 bg-white px-3 py-2 text-xs font-semibold text-[#68756D] sm:self-center">
              <span className={"h-2 w-2 rounded-full " + (loading ? "animate-pulse bg-amber-400" : "bg-[#187A4F]")} />
              {loading ? "در حال همگام‌سازی اطلاعات" : "اطلاعات به‌روز است"}
            </span>
          </div>
        </header>

        {loading ? (
          <div className="mt-6 rounded-3xl border border-[#1A3637]/10 bg-white px-5 py-16 text-center shadow-sm">
            <span className="mx-auto block h-8 w-8 animate-spin rounded-full border-2 border-[#187A4F]/20 border-t-[#187A4F]" />
            <p className="mt-4 text-sm font-semibold text-[#68756D]">در حال بارگذاری اطلاعات اقدامات…</p>
          </div>
        ) : (
          <>
            <section aria-label="خلاصه وضعیت اقدامات" className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
              {[
                { label: "کل اقدامات", value: actions.length, tone: "green", icon: <svg viewBox="0 0 24 24" fill="none" className="h-5 w-5" stroke="currentColor" strokeWidth="1.8"><path d="M8 5h11a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2Z"/><path d="M3 9h3m-3 4h3m-3 4h3m5-7h6m-6 4h6" strokeLinecap="round"/></svg> },
                { label: "ارجاع‌شده", value: countStatus("assigned"), tone: "slate", icon: <svg viewBox="0 0 24 24" fill="none" className="h-5 w-5" stroke="currentColor" strokeWidth="1.8"><path d="M4 12h13m-5-5 5 5-5 5M4 5v14" strokeLinecap="round" strokeLinejoin="round"/></svg> },
                { label: "در حال انجام", value: countStatus("in_progress"), tone: "amber", icon: <svg viewBox="0 0 24 24" fill="none" className="h-5 w-5" stroke="currentColor" strokeWidth="1.8"><circle cx="12" cy="12" r="8.5"/><path d="M12 7v5l3 2" strokeLinecap="round"/></svg> },
                { label: "تکمیل‌شده", value: countStatus("completed"), tone: "coral", icon: <svg viewBox="0 0 24 24" fill="none" className="h-5 w-5" stroke="currentColor" strokeWidth="1.8"><path d="m5 12.5 4.5 4.5L19 7.5" strokeLinecap="round" strokeLinejoin="round"/><circle cx="12" cy="12" r="9"/></svg> },
              ].map((item) => (
                <article key={item.label} className="rounded-2xl border border-[#1A3637]/[0.08] bg-white p-4 shadow-[0_4px_18px_rgba(26,54,55,0.035)] sm:p-5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[#68756D] sm:text-sm">{item.label}</span>
                    <span className={"flex h-9 w-9 items-center justify-center rounded-xl " + (item.tone === "amber" ? "bg-amber-50 text-amber-600" : item.tone === "coral" ? "bg-[#FFF0EA] text-[#E8604C]" : item.tone === "slate" ? "bg-[#EEF2F0] text-[#52645D]" : "bg-[#EAF3ED] text-[#187A4F]")}>{item.icon}</span>
                  </div>
                  <p className="mt-3 text-2xl font-black tabular-nums text-[#1A3637]">{item.value.toLocaleString("fa-IR")}</p>
                </article>
              ))}
            </section>

            <section className="mt-5 overflow-hidden rounded-[26px] border border-[#1A3637]/10 bg-white shadow-[0_8px_28px_rgba(26,54,55,0.045)]">
              <div className="border-b border-[#1A3637]/[0.08] p-5 sm:p-6">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-lg font-black text-[#1A3637]">ثبت اقدام جدید</h2>
                    <p className="mt-1 text-xs leading-6 text-[#68756D]">اطلاعات مصوبه را تکمیل و مسئول پیگیری را تعیین کنید.</p>
                  </div>
                  <span className="rounded-full bg-[#EAF3ED] px-3 py-1.5 text-xs font-bold text-[#187A4F]">فرم ایجاد و ارجاع</span>
                </div>
              </div>
              <form onSubmit={createAction} className="space-y-5 p-4 sm:p-6 lg:p-7">
                <div className="grid gap-4 md:grid-cols-2">
                  <label className="block text-sm font-bold text-[#1A3637]">جلسه مرتبط
                    <select required value={meetingId} onChange={(e) => setMeetingId(e.target.value)} className="mt-2 min-h-12 w-full rounded-xl border border-[#1A3637]/15 bg-white px-4 py-3 text-sm font-normal text-[#1A3637] outline-none transition focus:border-[#187A4F] focus:ring-2 focus:ring-[#187A4F]/15">
                      <option value="">انتخاب جلسه</option>
                      {meetings.map((item) => <option key={item.id} value={item.id}>{item.subject} — {new Intl.DateTimeFormat("fa-IR-u-ca-persian").format(new Date(item.meeting_date + "T12:00:00Z"))}</option>)}
                    </select>
                  </label>
                  <label className="block text-sm font-bold text-[#1A3637]">عنوان اقدام
                    <input required maxLength={250} value={title} onChange={(e) => setTitle(e.target.value)} className="mt-2 min-h-12 w-full rounded-xl border border-[#1A3637]/15 px-4 py-3 text-sm font-normal text-[#1A3637] outline-none transition placeholder:text-[#89958E] focus:border-[#187A4F] focus:ring-2 focus:ring-[#187A4F]/15" />
                  </label>
                </div>
                <label className="block text-sm font-bold text-[#1A3637]">شرح اقدام یا مصوبه
                  <textarea required rows={4} value={description} onChange={(e) => setDescription(e.target.value)} className="mt-2 w-full rounded-xl border border-[#1A3637]/15 px-4 py-3 text-sm font-normal leading-7 text-[#1A3637] outline-none transition placeholder:text-[#89958E] focus:border-[#187A4F] focus:ring-2 focus:ring-[#187A4F]/15" />
                </label>

                <section className="rounded-2xl border border-[#1A3637]/[0.08] bg-[#F8FBF8] p-4 sm:p-5">
                  <div className="mb-4 flex items-center gap-2">
                    <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#EAF3ED] text-[#187A4F]">
                      <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" className="h-5 w-5" stroke="currentColor" strokeWidth="1.8"><rect x="3.5" y="5" width="17" height="16" rx="2.5"/><path d="M7.5 3v4M16.5 3v4M3.5 9.5h17" strokeLinecap="round"/></svg>
                    </span>
                    <div><h3 className="text-sm font-black text-[#1A3637]">زمان‌بندی و مسئولیت</h3><p className="mt-0.5 text-xs text-[#68756D]">تعیین مهلت، اولویت و کارشناس پیگیری</p></div>
                  </div>
                  <div className="grid min-w-0 gap-4 lg:grid-cols-[minmax(0,1.35fr)_minmax(260px,0.65fr)]">
                    <div className="min-w-0 rounded-2xl border border-[#E6EDE7] bg-[#FAFCFA] p-3 sm:p-4">
                      <div className="mb-3 flex items-center gap-2 text-sm font-bold text-[#344C3D]">
                        <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#EAF3ED] text-[#187A4F]">
                          <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" className="h-4 w-4" stroke="currentColor" strokeWidth="1.8"><rect x="3.5" y="5" width="17" height="16" rx="2.5"/><path d="M7.5 3v4M16.5 3v4M3.5 9.5h17" strokeLinecap="round"/></svg>
                        </span>
                        تاریخ مهلت انجام
                      </div>
                      <JalaliDatePicker value={dueDate} onChange={setDueDate} />
                    </div>

                    <div className="grid content-start gap-3 sm:grid-cols-2 lg:grid-cols-1">
                      <div className="rounded-2xl border border-[#E6EDE7] bg-[#FAFCFA] p-4">
                        <label htmlFor="action-due-time" className="flex cursor-pointer items-center gap-2 text-sm font-bold text-[#344C3D]">
                          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#EAF3ED] text-[#187A4F]">
                            <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" className="h-4 w-4" stroke="currentColor" strokeWidth="1.8"><circle cx="12" cy="12" r="8.5"/><path d="M12 7v5l3 2" strokeLinecap="round"/></svg>
                          </span>
                          ساعت تحویل
                        </label>
                        <div className="mt-3"><TimePicker id="action-due-time" value={dueTime || null} onChange={(value) => setDueTime(value || "")} step={5} className="w-full" /></div>
                        <p className="mt-2 text-[11px] leading-5 text-[#849087]">زمان نهایی انجام اقدام را تعیین کنید.</p>
                      </div>

                      <div className="rounded-2xl border border-[#E6EDE7] bg-[#FAFCFA] p-4">
                        <label htmlFor="action-priority" className="flex items-center gap-2 text-sm font-bold text-[#344C3D]">
                          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#FFF1EB] text-[#C45C3C]">
                            <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" className="h-4 w-4" stroke="currentColor" strokeWidth="1.8"><path d="M5 21V4m0 1h12l-2.5 3L17 11H5" strokeLinecap="round" strokeLinejoin="round"/></svg>
                          </span>
                          اولویت
                        </label>
                        <select id="action-priority" value={priority} onChange={(e) => setPriority(e.target.value)} className="mt-3 min-h-12 w-full rounded-xl border border-[#DCE5DE] bg-white px-3 py-3 text-sm font-normal text-[#1A3637] outline-none transition hover:border-[#B9CDBF] focus:border-[#187A4F] focus:ring-4 focus:ring-[#187A4F]/10">
                          <option value="urgent">فوری</option><option value="high">بالا</option><option value="normal">عادی</option><option value="low">پایین</option>
                        </select>
                      </div>

                      <div className="rounded-2xl border border-[#E6EDE7] bg-[#FAFCFA] p-4 sm:col-span-2 lg:col-span-1">
                        <label htmlFor="action-assignee" className="flex items-center gap-2 text-sm font-bold text-[#344C3D]">
                          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#EAF3ED] text-[#187A4F]">
                            <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" className="h-4 w-4" stroke="currentColor" strokeWidth="1.8"><circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0m2-10h5m-2.5-2.5v5" strokeLinecap="round"/></svg>
                          </span>
                          کارشناس پیگیری
                        </label>
                        <select id="action-assignee" required value={assigneeId} onChange={(e) => setAssigneeId(e.target.value)} className="mt-3 min-h-12 w-full rounded-xl border border-[#DCE5DE] bg-white px-3 py-3 text-sm font-normal text-[#1A3637] outline-none transition hover:border-[#B9CDBF] focus:border-[#187A4F] focus:ring-4 focus:ring-[#187A4F]/10">
                          <option value="">انتخاب مسئول</option>{experts.map((item) => <option key={item.user_id} value={item.user_id}>{item.full_name}</option>)}
                        </select>
                      </div>
                    </div>
                  </div>
                </section>

                <label className="block text-sm font-bold text-[#1A3637]">توضیح ارجاع اولیه
                  <textarea required rows={2} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="شرح مأموریت یا توضیح ارجاع به کارشناس…" className="mt-2 w-full rounded-xl border border-[#1A3637]/15 px-4 py-3 text-sm font-normal leading-7 text-[#1A3637] outline-none transition placeholder:text-[#89958E] focus:border-[#187A4F] focus:ring-2 focus:ring-[#187A4F]/15" />
                </label>
                <div className="flex flex-col gap-3 border-t border-[#1A3637]/[0.08] pt-5 sm:flex-row sm:items-center sm:justify-between">
                  {experts.length === 0 || meetings.length === 0 ? <p className="text-xs leading-6 text-[#9A5A22]">{experts.length === 0 ? "کارشناس پیگیری فعال برای تخصیص یافت نشد." : "جلسه‌ای برای اتصال اقدام در دسترس نیست."}</p> : <p className="text-xs text-[#68756D]">با ثبت فرم، اقدام ایجاد و به مسئول انتخاب‌شده ارجاع می‌شود.</p>}
                  <button type="submit" disabled={busy === "create" || experts.length === 0 || meetings.length === 0} className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-[#187A4F] px-6 py-3 text-sm font-bold text-white shadow-sm transition hover:-translate-y-0.5 hover:bg-[#126640] hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#187A4F]/35 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50">
                    {busy === "create" ? <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white" /> : <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" className="h-5 w-5" stroke="currentColor" strokeWidth="1.8"><path d="M12 5v14M5 12h14" strokeLinecap="round"/></svg>}
                    {busy === "create" ? "در حال ثبت…" : "ثبت و ارجاع اقدام"}
                  </button>
                </div>
              </form>
            </section>

            <section className="mt-7">
              <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
                <div><h2 className="text-xl font-black text-[#1A3637]">اقدامات ثبت‌شده</h2><p className="mt-1 text-xs leading-6 text-[#68756D]">وضعیت اجرا، مسئولیت، مهلت، مستندات و سوابق ارجاع هر اقدام</p></div>
                <span className="rounded-full border border-[#1A3637]/10 bg-white px-3 py-2 text-xs font-bold text-[#52645D]">{actions.length.toLocaleString("fa-IR")} اقدام</span>
              </div>

              <div className="mb-4 grid gap-3 lg:grid-cols-2">
                <details className="group overflow-hidden rounded-2xl border border-[#1A3637]/10 bg-white shadow-sm">
                  <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 text-sm font-bold text-[#1A3637] transition hover:bg-[#F8FBF8] [&::-webkit-details-marker]:hidden">
                    <span className="flex items-center gap-3"><span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#EAF3ED] text-[#187A4F]"><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" className="h-5 w-5" stroke="currentColor" strokeWidth="1.8"><rect x="3" y="4" width="5" height="6" rx="1"/><rect x="10" y="4" width="5" height="10" rx="1"/><rect x="17" y="4" width="4" height="8" rx="1"/><path d="M3 13h5m2 4h5m2-3h4" strokeLinecap="round"/></svg></span>نمای کانبان وضعیت اقدامات</span>
                    <span className="text-xs font-medium text-[#187A4F] group-open:rotate-180">⌄</span>
                  </summary>
                  <div className="border-t border-[#1A3637]/[0.08] p-3 sm:p-4"><div className="max-w-full overflow-x-auto"><KanbanBoard items={actions.map((item) => ({ id: item.id, title: item.title, description: item.description, status: item.status, priority: item.priority, dueAt: item.due_at, meeting: meetingName(item.meeting_id), assignee: expertName(currentAssignee(item.id) || null) }))} onMove={moveAction} /></div></div>
                </details>
                <details className="group overflow-hidden rounded-2xl border border-[#1A3637]/10 bg-white shadow-sm">
                  <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 text-sm font-bold text-[#1A3637] transition hover:bg-[#F8FBF8] [&::-webkit-details-marker]:hidden">
                    <span className="flex items-center gap-3"><span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#FFF0EA] text-[#E8604C]"><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" className="h-5 w-5" stroke="currentColor" strokeWidth="1.8"><path d="M3 5h18M3 11h18M3 17h18M7 3v4m5 2v4m5 2v4" strokeLinecap="round"/></svg></span>نمودار گانت زمان‌بندی و مهلت‌ها</span>
                    <span className="text-xs font-medium text-[#187A4F] group-open:rotate-180">⌄</span>
                  </summary>
                  <div className="border-t border-[#1A3637]/[0.08] p-3 sm:p-4"><div className="max-w-full overflow-x-auto"><GanttChart tasks={actions.map((item) => ({ id: item.id, title: item.title, startAt: item.created_at, dueAt: item.due_at, status: item.status }))} /></div></div>
                </details>
              </div>

              {actions.length === 0 ? (
                <div className="rounded-3xl border border-dashed border-[#1A3637]/20 bg-white px-5 py-14 text-center">
                  <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#EAF3ED] text-[#187A4F]"><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" className="h-7 w-7" stroke="currentColor" strokeWidth="1.7"><path d="M8 5h11a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2Z"/><path d="M3 9h3m-3 4h3m-3 4h3" strokeLinecap="round"/></svg></span>
                  <h3 className="mt-4 text-base font-black text-[#1A3637]">هنوز اقدامی ثبت نشده است</h3>
                  <p className="mt-2 text-sm leading-7 text-[#68756D]">برای شروع، از فرم بالا یک اقدام جدید ایجاد و به کارشناس پیگیری ارجاع دهید.</p>
                </div>
              ) : (
                <div className="space-y-4">
                  {actions.map((item) => {
                    const current = currentAssignee(item.id);
                    const itemHistory = history.filter((record) => record.action_id === item.id);
                    const itemAttachments = attachments.filter((file) => file.action_id === item.id);
                    return (
                      <article key={item.id} className="overflow-hidden rounded-3xl border border-[#1A3637]/[0.09] bg-white shadow-[0_5px_22px_rgba(26,54,55,0.035)] transition hover:border-[#187A4F]/20">
                        <div className="p-4 sm:p-6">
                          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                            <div className="min-w-0">
                              <h3 className="break-words text-base font-black leading-7 text-[#1A3637]">{item.title}</h3>
                              <p className="mt-1 text-xs leading-6 text-[#68756D]">جلسه مرتبط: {meetingName(item.meeting_id)}</p>
                            </div>
                            <span className="inline-flex w-fit shrink-0 items-center rounded-full border border-[#187A4F]/15 bg-[#EAF3ED] px-3 py-1.5 text-xs font-bold text-[#187A4F]">{statusLabels[item.status] || "وضعیت نامشخص"}</span>
                          </div>
                          <p className="mt-4 whitespace-pre-wrap break-words text-sm leading-8 text-[#52645D]">{item.description}</p>
                          <div className="mt-5 grid gap-3 rounded-2xl bg-[#F8FBF8] p-3 sm:grid-cols-2 lg:grid-cols-3 sm:p-4">
                            <div className="text-xs leading-6 text-[#68756D]"><span className="block font-semibold text-[#52645D]">اولویت</span><span className="mt-1 inline-flex rounded-lg bg-white px-2.5 py-1 font-bold text-[#1A3637]">{priorityLabels[item.priority] || "نامشخص"}</span></div>
                            <div className="text-xs leading-6 text-[#68756D]"><span className="block font-semibold text-[#52645D]">مسئول فعلی</span><span className="mt-1 block font-bold text-[#1A3637]">{expertName(current || null)}</span></div>
                            <div className="text-xs leading-6 text-[#68756D]"><span className="block font-semibold text-[#52645D]">مهلت انجام</span><span className="mt-1 block font-bold text-[#1A3637]">{item.due_at ? new Intl.DateTimeFormat("fa-IR-u-ca-persian", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Tehran" }).format(new Date(item.due_at)) : "تعیین نشده"}</span></div>
                          </div>

                          {item.status !== "completed" && item.status !== "submitted_for_review" && (
                            <div className="mt-5 rounded-2xl border border-[#1A3637]/[0.08] p-4">
                              <h4 className="text-sm font-black text-[#1A3637]">ارجاع مجدد اقدام</h4>
                              <p className="mt-1 text-xs leading-6 text-[#68756D]">برای تغییر مسئول، کارشناس جدید و دلیل ارجاع را مشخص کنید.</p>
                              <div className="mt-3 grid gap-3 md:grid-cols-[1fr_1fr_auto]">
                                <label className="block text-xs font-bold text-[#52645D]">مسئول جدید
                                  <select value={reassign[item.id]?.assignee || ""} onChange={(e) => setReassign((old) => ({ ...old, [item.id]: { assignee: e.target.value, reason: old[item.id]?.reason || "" } }))} className="mt-2 min-h-11 w-full rounded-xl border border-[#1A3637]/15 bg-white px-3 py-2 text-sm font-normal text-[#1A3637] outline-none transition focus:border-[#187A4F] focus:ring-2 focus:ring-[#187A4F]/15">
                                    <option value="">انتخاب مسئول جدید</option>{experts.filter((expert) => expert.user_id !== current).map((expert) => <option key={expert.user_id} value={expert.user_id}>{expert.full_name}</option>)}
                                  </select>
                                </label>
                                <label className="block text-xs font-bold text-[#52645D]">دلیل ارجاع مجدد
                                  <input value={reassign[item.id]?.reason || ""} onChange={(e) => setReassign((old) => ({ ...old, [item.id]: { assignee: old[item.id]?.assignee || "", reason: e.target.value } }))} placeholder="شرح دلیل ارجاع…" className="mt-2 min-h-11 w-full rounded-xl border border-[#1A3637]/15 px-3 py-2 text-sm font-normal text-[#1A3637] outline-none transition focus:border-[#187A4F] focus:ring-2 focus:ring-[#187A4F]/15" />
                                </label>
                                <button type="button" disabled={busy === item.id} onClick={() => void reassignAction(item.id)} className="min-h-11 self-end rounded-xl border border-[#187A4F]/25 px-4 py-2 text-sm font-bold text-[#187A4F] transition hover:bg-[#EAF3ED] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#187A4F]/30 disabled:opacity-50">{busy === item.id ? "در حال ثبت…" : "ثبت ارجاع مجدد"}</button>
                              </div>
                            </div>
                          )}

                          {itemAttachments.length > 0 && (
                            <details className="group mt-4 border-t border-[#1A3637]/[0.08] pt-4">
                              <summary className="flex min-h-10 cursor-pointer items-center justify-between gap-3 text-sm font-bold text-[#187A4F]">
                                <span>فایل‌های پشتیبان ({itemAttachments.length.toLocaleString("fa-IR")})</span><span className="text-xs group-open:rotate-180">⌄</span>
                              </summary>
                              <div className="mt-3 space-y-2">{itemAttachments.map((file) => (
                                <div key={file.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#1A3637]/[0.06] bg-[#F8FBF8] p-3 text-xs">
                                  <span className="min-w-0 break-all text-[#52645D]">{file.original_name}</span>
                                  <button type="button" onClick={() => void downloadAttachment(file)} className="inline-flex min-h-10 shrink-0 items-center gap-2 rounded-lg px-3 font-bold text-[#187A4F] transition hover:bg-[#EAF3ED] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#187A4F]/30">
                                    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" className="h-4 w-4" stroke="currentColor" strokeWidth="1.8"><path d="M12 3v12m-5-5 5 5 5-5M4 17v3h16v-3" strokeLinecap="round" strokeLinejoin="round"/></svg>
                                    دریافت امن
                                  </button>
                                </div>
                              ))}</div>
                            </details>
                          )}

                          {itemHistory.length > 0 && (
                            <details className="group mt-4 border-t border-[#1A3637]/[0.08] pt-4">
                              <summary className="flex min-h-10 cursor-pointer items-center justify-between gap-3 text-sm font-bold text-[#187A4F]">
                                <span>تاریخچه ارجاع‌ها ({itemHistory.length.toLocaleString("fa-IR")})</span><span className="text-xs group-open:rotate-180">⌄</span>
                              </summary>
                              <div className="mt-3 rounded-2xl bg-[#F8FBF8] p-3 sm:p-4">
                                <Timeline items={itemHistory.map((record) => ({ date: new Date(record.changed_at), title: expertName(record.previous_assignee_id) + " ← " + expertName(record.new_assignee_id), description: record.reason }))} />
                              </div>
                            </details>
                          )}
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </section>
          </>
        )}
      </div>
    </main>
  );

}
