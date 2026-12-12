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

  return (
    <main className="min-h-screen px-5 py-8 sm:px-8">
      <div className="mx-auto max-w-6xl">
        <button onClick={() => router.push("/dashboard")} className="text-sm font-bold text-[#17794F]">← بازگشت به داشبورد</button>
        <h1 className="mt-5 text-2xl font-black text-[#1A3537]">مدیریت اقدامات و مصوبات</h1>
        <p className="mt-2 text-sm leading-7 text-[#818169]">ایجاد اقدام، تعیین مهلت و اولویت، تخصیص به کارشناس پیگیری و ثبت ارجاع‌های مجدد.</p>
        
        
        {loading ? <p className="py-16 text-center text-sm text-[#818169]">در حال بارگذاری اطلاعات…</p> : <>
          <form onSubmit={createAction} className="mt-7 space-y-6 rounded-3xl border border-[#DCE8DF] bg-white p-4 shadow-sm sm:p-7 lg:p-8">
            <h2 className="text-lg font-black">ثبت اقدام جدید</h2>
            <label className="block text-sm font-bold">جلسه مرتبط
              <select required value={meetingId} onChange={(e) => setMeetingId(e.target.value)} className="mt-2 w-full rounded-xl border border-[#1A3537]/15 bg-white px-4 py-3 font-normal">
                <option value="">انتخاب جلسه</option>
                {meetings.map((item) => <option key={item.id} value={item.id}>{item.subject} — {new Intl.DateTimeFormat("fa-IR-u-ca-persian").format(new Date(item.meeting_date + "T12:00:00Z"))}</option>)}
              </select>
            </label>
            <label className="block text-sm font-bold">عنوان اقدام
              <input required maxLength={250} value={title} onChange={(e) => setTitle(e.target.value)} className="mt-2 w-full rounded-xl border border-[#1A3537]/15 px-4 py-3 font-normal" />
            </label>
            <label className="block text-sm font-bold">شرح اقدام یا مصوبه
              <textarea required rows={4} value={description} onChange={(e) => setDescription(e.target.value)} className="mt-2 w-full rounded-xl border border-[#1A3537]/15 px-4 py-3 font-normal" />
            </label>
            <section className="space-y-4 rounded-2xl border border-[#E1EAE4] bg-[#FCFEFC] p-3 sm:p-5">
              <div className="text-sm font-bold text-[#1A3537]">تاریخ مهلت انجام<div className="mt-3"><JalaliDatePicker value={dueDate} onChange={setDueDate} /></div></div>
              <div className="grid gap-4 border-t border-[#E5ECE6] pt-4 sm:grid-cols-2 lg:grid-cols-3">
                <label className="block text-sm font-bold">ساعت تحویل<div className="mt-2"><TimePicker value={dueTime || null} onChange={(value) => setDueTime(value || "")} step={5}/></div></label>
                <label className="block text-sm font-bold">اولویت
                <select value={priority} onChange={(e) => setPriority(e.target.value)} className="mt-2 w-full rounded-xl border border-[#1A3537]/15 bg-white px-3 py-3 font-normal">
                  <option value="urgent">فوری</option><option value="high">بالا</option><option value="normal">عادی</option><option value="low">پایین</option>
                </select>
                </label>
                <label className="block text-sm font-bold">کارشناس پیگیری
                <select required value={assigneeId} onChange={(e) => setAssigneeId(e.target.value)} className="mt-2 w-full rounded-xl border border-[#1A3537]/15 bg-white px-3 py-3 font-normal">
                  <option value="">انتخاب مسئول</option>{experts.map((item) => <option key={item.user_id} value={item.user_id}>{item.full_name}</option>)}
                </select>
                </label>
              </div>
            </section>
            <label className="block text-sm font-bold">توضیح ارجاع اولیه
              <textarea required rows={2} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="شرح مأموریت یا توضیح ارجاع به کارشناس…" className="mt-2 w-full rounded-xl border border-[#1A3537]/15 px-4 py-3 font-normal" />
            </label>
            <button disabled={busy === "create" || experts.length === 0 || meetings.length === 0} className="rounded-xl bg-[#17794F] px-6 py-3.5 text-sm font-bold text-white disabled:opacity-50">
              {busy === "create" ? "در حال ثبت…" : "ثبت و ارجاع اقدام"}
            </button>
            {experts.length === 0 && <p className="text-xs text-[#818169]">کارشناس پیگیری فعال برای تخصیص یافت نشد.</p>}
          </form>

          <section className="mt-10">
            <h2 className="text-lg font-black text-[#1A3537]">اقدامات ثبت‌شده</h2>
            <div className="mt-4 grid gap-3 lg:grid-cols-2">
              <details className="rounded-2xl border border-[#1A3537]/10 bg-white p-4">
                <summary className="cursor-pointer text-sm font-bold text-[#17794F]">نمای کانبان وضعیت اقدامات</summary>
                <div className="mt-4"><KanbanBoard items={actions.map((item) => ({ id: item.id, title: item.title, description: item.description, status: item.status, priority: item.priority, dueAt: item.due_at, meeting: meetingName(item.meeting_id), assignee: expertName(currentAssignee(item.id) || null) }))} onMove={moveAction} /></div>
              </details>
              <details className="rounded-2xl border border-[#1A3537]/10 bg-white p-4">
                <summary className="cursor-pointer text-sm font-bold text-[#17794F]">نمودار گانت زمان‌بندی و مهلت‌ها</summary>
                <div className="mt-4"><GanttChart tasks={actions.map((item) => ({ id: item.id, title: item.title, startAt: item.created_at, dueAt: item.due_at, status: item.status }))} /></div>
              </details>
            </div>
            {actions.length === 0 ? <p className="mt-4 rounded-2xl border border-dashed p-9 text-center text-sm text-[#818169]">هنوز اقدامی ثبت نشده است.</p> :
              <div className="mt-4 space-y-5">{actions.map((item) => {
                const current = currentAssignee(item.id);
                const itemHistory = history.filter((record) => record.action_id === item.id);
                return <article key={item.id} className="rounded-2xl border border-[#1A3537]/10 bg-white p-6">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div><h3 className="font-black text-[#1A3537]">{item.title}</h3><p className="mt-1 text-xs text-[#818169]">{meetingName(item.meeting_id)}</p></div>
                    <span className="rounded-full bg-[#EEEFE3] px-3 py-1.5 text-xs font-bold text-[#17794F]">{statusLabels[item.status] || item.status}</span>
                  </div>
                  <p className="mt-3 whitespace-pre-wrap text-sm leading-7 text-[#6B7280]">{item.description}</p>
                  <div className="mt-3 flex flex-wrap gap-4 text-xs text-[#818169]">
                    <span>اولویت: {priorityLabels[item.priority] || item.priority}</span>
                    <span>مسئول فعلی: {expertName(current || null)}</span>
                    {item.due_at && <span>مهلت: {new Intl.DateTimeFormat("fa-IR-u-ca-persian", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Tehran" }).format(new Date(item.due_at))}</span>}
                  </div>
                  {item.status !== "completed" && item.status !== "submitted_for_review" && <div className="mt-5 grid gap-3 border-t border-[#1A3537]/10 pt-5 sm:grid-cols-3">
                    <select value={reassign[item.id]?.assignee || ""} onChange={(e) => setReassign((old) => ({ ...old, [item.id]: { assignee: e.target.value, reason: old[item.id]?.reason || "" } }))} className="rounded-xl border border-[#1A3537]/15 bg-white px-3 py-2 text-sm">
                      <option value="">مسئول جدید برای ارجاع</option>{experts.filter((expert) => expert.user_id !== current).map((expert) => <option key={expert.user_id} value={expert.user_id}>{expert.full_name}</option>)}
                    </select>
                    <input value={reassign[item.id]?.reason || ""} onChange={(e) => setReassign((old) => ({ ...old, [item.id]: { assignee: old[item.id]?.assignee || "", reason: e.target.value } }))} placeholder="دلیل ارجاع مجدد" className="rounded-xl border border-[#1A3537]/15 px-3 py-2 text-sm" />
                    <button disabled={busy === item.id} onClick={() => void reassignAction(item.id)} className="rounded-xl border border-[#17794F]/30 px-4 py-2 text-sm font-bold text-[#17794F] disabled:opacity-50">ثبت ارجاع مجدد</button>
                  </div>}
                  {attachments.some((file) => file.action_id === item.id) && <details className="mt-4 border-t border-[#1A3537]/10 pt-4"><summary className="cursor-pointer text-sm font-bold text-[#17794F]">فایل‌های پشتیبان ({attachments.filter((file) => file.action_id === item.id).length})</summary><div className="mt-3 space-y-2">{attachments.filter((file) => file.action_id === item.id).map((file) => <div key={file.id} className="flex items-center justify-between gap-3 rounded-xl bg-[#FFFAF0] p-3 text-xs"><span className="break-all">{file.original_name}</span><button type="button" onClick={() => void downloadAttachment(file)} className="shrink-0 font-bold text-[#17794F]">دریافت امن</button></div>)}</div></details>}
                  {itemHistory.length > 0 && <details className="mt-4 border-t border-[#1A3537]/10 pt-4"><summary className="cursor-pointer text-sm font-bold text-[#17794F]">تاریخچه ارجاع‌ها ({itemHistory.length})</summary><div className="mt-3 rounded-xl bg-[#F8FAF8] p-4"><Timeline items={itemHistory.map((record) => ({ date: new Date(record.changed_at), title: `${expertName(record.previous_assignee_id)} ← ${expertName(record.new_assignee_id)}`, description: record.reason }))} /></div></details>}
                </article>;
              })}</div>}
          </section>
        </>}
      </div>
    </main>
  );
}
