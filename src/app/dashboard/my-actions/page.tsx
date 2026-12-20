"use client";

import { useAlertMessages } from "@/components/system-alerts";

import { FormEvent, useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { FileUpload } from "@/components/ui/file-upload";
import { useRealtimeRefresh } from "@/hooks/use-realtime-refresh";

const LIVE_TABLES = ["action_assignments", "actions", "action_reports", "file_attachments", "meetings", "meeting_reviews"] as const;

type ActionRow = { id: string; meeting_id: string; title: string; description: string; due_at: string | null; priority: string; status: string };
type ReturnedMeeting = { id: string; subject: string; meeting_date: string; start_time: string; end_time: string | null; updated_at: string };
type MeetingReview = { meeting_id: string; reason: string | null; reviewed_at: string };
type Attachment = { id: string; action_id: string | null; object_path: string; original_name: string; mime_type: string | null; file_size_bytes: number | null };
const states: Record<string, string> = { assigned: "ارجاع‌شده", in_progress: "در حال انجام", returned: "برگشت برای اصلاح", submitted_for_review: "در انتظار تأیید نهایی", completed: "تکمیل‌شده" };
const priorities: Record<string, string> = { urgent: "فوری", high: "بالا", normal: "عادی", low: "پایین" };
const allowedTypes = new Set(["application/pdf", "image/jpeg", "image/png", "image/webp", "application/msword", "application/vnd.openxmlformats-officedocument.wordprocessingml.document", "application/vnd.ms-excel", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "application/vnd.ms-powerpoint", "application/vnd.openxmlformats-officedocument.presentationml.presentation", "text/plain", "text/csv"]);

export default function MyActionsPage() {
  const router = useRouter();
  const [rows, setRows] = useState<ActionRow[]>([]);
  const [returnedMeetings, setReturnedMeetings] = useState<ReturnedMeeting[]>([]);
  const [meetingReturnNotes, setMeetingReturnNotes] = useState<Record<string, string>>({});
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [files, setFiles] = useState<Record<string, File | null>>({});
  const [reportFiles, setReportFiles] = useState<Record<string, File | null>>({});
  const [reports, setReports] = useState<Record<string, { text: string; progress: string }>>({});
  const [returnNotes, setReturnNotes] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const { setError, setMessage } = useAlertMessages();
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    const supabase = createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) { router.replace("/login"); return; }

    // اقدام‌های فعال و برگشتی از RPC امن خوانده می‌شوند؛ جلسات برگشتیِ متعلق به
    // همین کارشناس نیز جداگانه دریافت می‌شوند تا با اقدام‌های مستقل اشتباه نشوند.
    const [{ data: actions, error: actionError }, { data: meetingData, error: meetingError }] = await Promise.all([
      supabase.rpc("get_my_assigned_actions"),
      supabase.from("meetings")
        .select("id,subject,meeting_date,start_time,end_time,updated_at")
        .eq("created_by", user.id)
        .eq("status", "returned_for_revision")
        .order("updated_at", { ascending: false }),
    ]);

    if (actionError) {
      setError("دریافت اقدامات ارجاع‌شده ممکن نشد: " + actionError.message);
      setRows([]);
    } else {
      setRows((actions || []) as ActionRow[]);
    }

    if (meetingError) {
      setError("دریافت جلسات برگشتی برای اصلاح ممکن نشد: " + meetingError.message);
      setReturnedMeetings([]);
      setMeetingReturnNotes({});
    } else {
      const meetingRows = (meetingData || []) as ReturnedMeeting[];
      setReturnedMeetings(meetingRows);
      const meetingIds = meetingRows.map((meeting) => meeting.id);
      if (meetingIds.length) {
        const { data: reviews, error: reviewError } = await supabase.from("meeting_reviews")
          .select("meeting_id,reason,reviewed_at")
          .in("meeting_id", meetingIds)
          .eq("decision", "returned")
          .order("reviewed_at", { ascending: false });
        if (reviewError) setError("دریافت دلیل بازگشت جلسات ممکن نشد: " + reviewError.message);
        const notes: Record<string, string> = {};
        for (const review of (reviews || []) as MeetingReview[]) {
          if (review.reason && !notes[review.meeting_id]) notes[review.meeting_id] = review.reason;
        }
        setMeetingReturnNotes(notes);
      } else {
        setMeetingReturnNotes({});
      }
    }

    const actionRows = (actions || []) as ActionRow[];
    const ids = actionRows.map((action) => action.id);

    if (!ids.length) {
      setAttachments([]);
      setReturnNotes({});
      setLoading(false);
      return;
    }

    const [{ data: filesData, error: filesError }, { data: returnedReports, error: reportsError }] = await Promise.all([
      supabase.from("file_attachments")
        .select("id,action_id,object_path,original_name,mime_type,file_size_bytes")
        .in("action_id", ids)
        .order("created_at", { ascending: false }),
      supabase.from("action_reports")
        .select("action_id,review_reason,reviewed_at")
        .in("action_id", ids)
        .eq("review_status", "returned")
        .order("reviewed_at", { ascending: false }),
    ]);

    if (filesError) setError("دریافت فهرست فایل‌های پیوست ممکن نشد: " + filesError.message);
    if (reportsError) setError("دریافت توضیحات بازگشت اقدامات ممکن نشد: " + reportsError.message);
    setAttachments((filesData || []) as Attachment[]);

    const notes: Record<string, string> = {};
    for (const report of returnedReports || []) {
      if (report.review_reason && !notes[report.action_id]) notes[report.action_id] = report.review_reason;
    }
    setReturnNotes(notes);
    setLoading(false);
  }, [router, setError]);

  useEffect(() => { void load(); }, [load]);
  useRealtimeRefresh(LIVE_TABLES, load);

  async function uploadAttachment(actionId: string) {
    const file = files[actionId];
    if (!file) { setError("ابتدا فایل موردنظر را انتخاب کنید."); return; }
    if (file.size > 25 * 1024 * 1024) { setError("حداکثر حجم مجاز هر فایل ۲۵ مگابایت است."); return; }
    if (!allowedTypes.has(file.type)) { setError("قالب این فایل در فهرست قالب‌های مجاز قرار ندارد."); return; }
    setBusy("file-" + actionId); setError(""); setMessage("");
    const supabase = createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) { router.replace("/login"); return; }
    const safeName = file.name.replace(/[^\p{L}\p{N}._-]+/gu, "_").slice(-120) || "attachment";
    const path = `actions/${actionId}/${user.id}/${crypto.randomUUID()}-${safeName}`;
    const { error: uploadError } = await supabase.storage.from("meeting-files").upload(path, file, { contentType: file.type, upsert: false });
    if (uploadError) { setError("بارگذاری فایل انجام نشد: " + uploadError.message); setBusy(null); return; }
    const { error: metadataError } = await supabase.from("file_attachments").insert({
      action_id: actionId, uploaded_by: user.id, bucket_id: "meeting-files", object_path: path,
      original_name: file.name, mime_type: file.type || null, file_size_bytes: file.size,
    });
    if (metadataError) {
      await supabase.storage.from("meeting-files").remove([path]);
      setError("ثبت مشخصات فایل انجام نشد: " + metadataError.message);
    } else {
      setFiles((current) => ({ ...current, [actionId]: null }));
      setMessage("فایل پشتیبان با موفقیت به اقدام پیوست شد.");
      await load();
    }
    setBusy(null);
  }

  async function downloadAttachment(attachment: Attachment) {
    const { data, error: signedError } = await createClient().storage.from("meeting-files").createSignedUrl(attachment.object_path, 60);
    if (signedError || !data?.signedUrl) { setError("دریافت پیوند امن فایل ممکن نشد."); return; }
    window.open(data.signedUrl, "_blank", "noopener,noreferrer");
  }

  async function submit(event: FormEvent<HTMLFormElement>, actionId: string) {
    event.preventDefault();
    const value = reports[actionId];
    if (!value?.text.trim()) { setError("شرح گزارش را وارد کنید."); return; }
    const progress = Number(value.progress);
    if (!Number.isInteger(progress) || progress < 0 || progress > 100) { setError("درصد پیشرفت باید بین صفر تا صد باشد."); return; }
    setBusy(actionId); setError(""); setMessage("");
    const { data: { user } } = await createClient().auth.getUser();
    if (!user) { router.replace("/login"); return; }
    let attachmentWarning = "";
    const { error: insertError } = await createClient().from("action_reports").insert({
      action_id: actionId, submitted_by: user.id, report_text: value.text.trim(), progress_percent: progress,
    });
    if (insertError) setError(insertError.message);
    else {
      const supportingFile = reportFiles[actionId];
      if (supportingFile) {
        if (supportingFile.size > 25 * 1024 * 1024 || !allowedTypes.has(supportingFile.type)) {
          attachmentWarning = "گزارش ثبت شد، اما فایل انتخاب‌شده از نظر حجم یا قالب مجاز نیست.";
        } else {
          const safeName = supportingFile.name.replace(/[^\p{L}\p{N}._-]+/gu, "_").slice(-120) || "report-file";
          const path = `actions/${actionId}/${user.id}/${crypto.randomUUID()}-${safeName}`;
          const supabase = createClient();
          const { error: uploadError } = await supabase.storage.from("meeting-files").upload(path, supportingFile, { contentType: supportingFile.type, upsert: false });
          if (uploadError) {
            attachmentWarning = "گزارش ثبت شد، اما بارگذاری فایل پشتیبان انجام نشد: " + uploadError.message;
          } else {
            const { error: metadataError } = await supabase.from("file_attachments").insert({
              action_id: actionId, uploaded_by: user.id, bucket_id: "meeting-files", object_path: path,
              original_name: supportingFile.name, mime_type: supportingFile.type || null, file_size_bytes: supportingFile.size,
            });
            if (metadataError) {
              await supabase.storage.from("meeting-files").remove([path]);
              attachmentWarning = "گزارش ثبت شد، اما ثبت مشخصات فایل انجام نشد.";
            }
          }
        }
      }
      if (attachmentWarning) setError(attachmentWarning);
      else setMessage("گزارش برای بررسی کارشناس مسئول ارسال شد.");
      setReports((current) => ({ ...current, [actionId]: { text: "", progress: "0" } }));
      setReportFiles((current) => ({ ...current, [actionId]: null }));
      await load();
    }
    setBusy(null);
  }

  return (
    <main className="min-h-screen px-5 py-8">
      <div className="mx-auto max-w-5xl">
        <button onClick={() => router.push("/dashboard")} className="text-sm font-bold text-[#17794F]">← داشبورد</button>
        <h1 className="mt-5 text-2xl font-black">اقدامات و ارجاعات من</h1>

        {!loading && returnedMeetings.length > 0 && (
          <section className="mt-6 rounded-2xl border border-[#E9D4C7] bg-[#FFFCF8] p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-black text-[#8D503A]">جلسات برگشتی برای اصلاح</h2>
                <p className="mt-1 text-xs leading-6 text-[#818169]">درخواست‌های جلسه‌ای که برای اصلاح به ثبت‌کننده بازگردانده شده‌اند.</p>
              </div>
              <span className="rounded-full bg-[#FFF0E8] px-3 py-1 text-xs font-bold text-[#B85A3D]">{returnedMeetings.length.toLocaleString("fa-IR")} جلسه</span>
            </div>
            <div className="mt-4 space-y-3">
              {returnedMeetings.map((meeting) => (
                <article key={meeting.id} className="rounded-xl border border-[#E9D4C7] bg-white p-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h3 className="break-words text-sm font-black text-[#1A3637]">{meeting.subject}</h3>
                      <p className="mt-2 text-xs text-[#68756D]">
                        {new Intl.DateTimeFormat("fa-IR-u-ca-persian", { dateStyle: "long", timeZone: "UTC" }).format(new Date(meeting.meeting_date + "T12:00:00Z"))}
                        {" · "}
                        {meeting.start_time.slice(0, 5)} تا {meeting.end_time?.slice(0, 5) || "پایان نامشخص"}
                      </p>
                    </div>
                    <span className="shrink-0 rounded-full bg-[#FFF0E8] px-3 py-1.5 text-xs font-bold text-[#B85A3D]">نیازمند اصلاح</span>
                  </div>
                  {meetingReturnNotes[meeting.id] && (
                    <div className="mt-3 rounded-lg bg-[#FFF8F3] p-3 text-xs leading-6 text-[#8D503A]">
                      <span className="font-bold">دلیل بازگشت: </span>{meetingReturnNotes[meeting.id]}
                    </div>
                  )}
                  <button type="button" onClick={() => router.push("/dashboard/meetings/" + meeting.id)} className="mt-4 min-h-11 rounded-xl bg-[#187A4F] px-4 py-2.5 text-xs font-bold text-white transition hover:bg-[#126640] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#187A4F] focus-visible:ring-offset-2">
                    مشاهده و اصلاح جلسه
                  </button>
                </article>
              ))}
            </div>
          </section>
        )}

        {loading ? <p className="py-12 text-center text-sm text-[#818169]">در حال بارگذاری…</p>
          : rows.length === 0 ? <p className="mt-6 rounded-2xl border border-dashed p-10 text-center text-sm text-[#818169]">در حال حاضر اقدام مستقلی به شما ارجاع نشده است.</p>
          : <div className="mt-6 space-y-5">{rows.map((action) => (
            <article key={action.id} className="rounded-2xl border border-[#1A3537]/10 bg-white p-6">
              <div className="flex flex-wrap justify-between gap-3"><h2 className="font-black">{action.title}</h2><span className="rounded-full bg-[#EEEFE3] px-3 py-1 text-xs font-bold text-[#17794F]">{states[action.status] || "وضعیت نامشخص"}</span></div>
              <p className="mt-3 whitespace-pre-wrap text-sm leading-8 text-[#6B7280]">{action.description}</p>
              {action.status === "returned" && (
                <div className="mt-4 rounded-xl border border-[#E9D4C7] bg-[#FFF8F3] p-4 text-sm leading-7 text-[#8D503A]">
                  <p className="font-bold">این اقدام از سوی کارشناس مسئول برای اصلاح بازگردانده شده است.</p>
                  {returnNotes[action.id] && <p className="mt-1 text-xs leading-6">دلیل بازگشت: {returnNotes[action.id]}</p>}
                </div>
              )}
              <div className="mt-3 flex flex-wrap gap-4 text-xs text-[#818169]"><span>اولویت: {priorities[action.priority] || "نامشخص"}</span>{action.due_at && <span>مهلت: {new Intl.DateTimeFormat("fa-IR-u-ca-persian", { dateStyle: "medium", timeZone: "Asia/Tehran" }).format(new Date(action.due_at))}</span>}</div>

              <section className="mt-5 border-t border-[#1A3537]/10 pt-5">
                <h3 className="text-sm font-bold">فایل‌های پشتیبان</h3>
                <div className="mt-3 space-y-2">
                  {attachments.filter((item) => item.action_id === action.id).map((item) => <div key={item.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-[#FFFAF0] px-3 py-2 text-xs"><span className="min-w-0 break-all">{item.original_name}</span><button type="button" onClick={() => void downloadAttachment(item)} className="shrink-0 font-bold text-[#17794F]">دریافت امن فایل</button></div>)}
                  {!attachments.some((item) => item.action_id === action.id) && <p className="text-xs text-[#818169]">فایلی برای این اقدام ثبت نشده است.</p>}
                </div>
                {action.status !== "completed" && <div className="mt-3 flex flex-wrap items-center gap-3"><div className="min-w-0 flex-1"><FileUpload accept="application/pdf,image/jpeg,image/png,image/webp,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.csv,.txt" maxSize={25 * 1024 * 1024} id={`action-file-${action.id}`} onValueChange={(selected) => setFiles((current) => ({ ...current, [action.id]: selected?.[0]?.error ? null : selected?.[0]?.file || null }))} /></div><button type="button" disabled={busy === "file-" + action.id} onClick={() => void uploadAttachment(action.id)} className="rounded-lg border border-[#17794F]/30 px-3 py-2 text-xs font-bold text-[#17794F] disabled:opacity-50">{busy === "file-" + action.id ? "در حال بارگذاری…" : "پیوست فایل"}</button></div>}
              </section>

              {![ "completed", "submitted_for_review" ].includes(action.status) && <form onSubmit={(event) => void submit(event, action.id)} className="mt-5 border-t border-[#1A3537]/10 pt-5">
                <h3 className="text-sm font-bold">ثبت گزارش پیشرفت</h3>
                <textarea required rows={3} value={reports[action.id]?.text || ""} onChange={(event) => setReports((current) => ({ ...current, [action.id]: { text: event.target.value, progress: current[action.id]?.progress || "0" } }))} placeholder="شرح اقدامات انجام‌شده و موانع احتمالی…" className="mt-3 w-full rounded-xl border border-[#1A3537]/15 px-4 py-3 text-sm" />
                <label className="mt-3 block text-sm font-bold">درصد پیشرفت<input required type="number" min="0" max="100" value={reports[action.id]?.progress ?? "0"} onChange={(event) => setReports((current) => ({ ...current, [action.id]: { text: current[action.id]?.text || "", progress: event.target.value } }))} className="mt-2 w-32 rounded-xl border border-[#1A3537]/15 px-3 py-2 font-normal" /></label>
                <label className="mt-3 block text-sm font-bold">فایل پشتیبان گزارش<div className="mt-2"><FileUpload accept="application/pdf,image/jpeg,image/png,image/webp,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.csv,.txt" maxSize={25 * 1024 * 1024} id={`report-file-${action.id}`} onValueChange={(selected) => setReportFiles((current) => ({ ...current, [action.id]: selected?.[0]?.file || null }))} /></div></label>
                <button disabled={busy === action.id} className="mt-4 rounded-xl bg-[#17794F] px-5 py-3 text-sm font-bold text-white disabled:opacity-50">{busy === action.id ? "در حال ارسال…" : "ارسال گزارش برای بررسی"}</button>
              </form>}
            </article>
          ))}</div>}
      </div>
    </main>
  );
}
