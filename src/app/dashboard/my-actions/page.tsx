"use client";

import { useAlertMessages } from "@/components/system-alerts";

import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { FileUpload } from "@/components/ui/file-upload";
import JalaliDatePicker from "@/components/jalali-date-picker";
import { TimePicker } from "@/components/ui/time-picker";
import { BarChart3, CalendarDays, ChevronDown, CircleHelp, ClipboardCheck, FileText, History, MapPin, Plus, RotateCcw, Trash2, X } from "lucide-react";
import { Timeline, type TimelineItem } from "@/components/ui/timeline";
import { useRealtimeRefresh } from "@/hooks/use-realtime-refresh";

const LIVE_TABLES = ["action_assignments", "actions", "action_reports", "file_attachments", "meetings", "meeting_reviews", "meeting_status_history"] as const;

type ActionRow = { id: string; meeting_id: string; title: string; description: string; due_at: string | null; priority: string; status: string };
type ReturnedMeeting = { id: string; subject: string; meeting_date: string; start_time: string; end_time: string | null; location: string | null; description: string | null; is_public: boolean; updated_at: string; created_at: string };
type MeetingEditDraft = { subject: string; meeting_date: string; start_time: string; end_time: string; location: string; description: string; is_public: boolean; guest_names: string[] };
type MeetingReview = { meeting_id: string; reason: string | null; reviewed_at: string };
type MeetingStatusEvent = { meeting_id: string; old_status: string | null; new_status: string; changed_by: string | null; changed_by_name: string | null; reason: string | null; changed_at: string };
type RevisionTimeline = { label: string; items: TimelineItem[] };

function buildMeetingRevisionTimelines(createdAt: string, events: MeetingStatusEvent[]): RevisionTimeline[] {
  const ordered = [...events].sort((a, b) => new Date(a.changed_at).getTime() - new Date(b.changed_at).getTime());
  const returnEvents = ordered.filter((event) => event.new_status === "returned_for_revision");

  const toTimelineItem = (event: MeetingStatusEvent): TimelineItem => {
    const isReturned = event.new_status === "returned_for_revision";
    const isResubmitted = event.new_status === "revision_submitted";
    const actorName = event.changed_by_name || "نامشخص";
    const actorLabel = isReturned
      ? `ارجاع‌دهنده: ${actorName}`
      : isResubmitted
        ? `اصلاح‌کننده: ${actorName}`
        : `ثبت‌کننده رویداد: ${actorName}`;
    const reason = event.reason && event.reason !== "ثبت اصلاحات و ارسال مجدد درخواست برای بررسی"
      ? `دلیل: ${event.reason}`
      : "";

    return {
      date: new Date(event.changed_at),
      title: isReturned
        ? "درخواست برای اصلاح بازگردانده شد"
        : isResubmitted
          ? "اصلاحات ثبت و درخواست مجدداً ارسال شد"
          : event.new_status === "scheduled"
            ? "درخواست تأیید و برنامه‌ریزی شد"
            : "وضعیت درخواست تغییر کرد",
      description: [actorLabel, reason].filter(Boolean).join(" · "),
    };
  };

  if (returnEvents.length === 0) {
    return [{
      label: "خط زمان ثبت و بررسی درخواست",
      items: [
        { date: new Date(createdAt), title: "درخواست جلسه ثبت شد", description: "اطلاعات اولیه درخواست در سامانه ثبت شد." },
        ...ordered.map(toTimelineItem),
      ],
    }];
  }

  return returnEvents.map((returnEvent, index) => {
    const start = new Date(returnEvent.changed_at).getTime();
    const nextReturnAt = returnEvents[index + 1]
      ? new Date(returnEvents[index + 1].changed_at).getTime()
      : Number.POSITIVE_INFINITY;
    const cycleEvents = ordered.filter((event) => {
      const timestamp = new Date(event.changed_at).getTime();
      return timestamp >= start && timestamp < nextReturnAt;
    });

    return {
      label: `چرخه اصلاح ${(index + 1).toLocaleString("fa-IR")}`,
      items: cycleEvents.map(toTimelineItem),
    };
  });
}
type ActionAssignmentEvent = { action_id: string; assignee_id: string; assigned_at: string; ended_at: string | null; is_current: boolean };
type ActionReportEvent = { action_id: string; report_text: string; progress_percent: number | null; review_status: string; review_reason: string | null; submitted_at: string; reviewed_at: string | null };
type Attachment = { id: string; action_id: string | null; object_path: string; original_name: string; mime_type: string | null; file_size_bytes: number | null };
const states: Record<string, string> = { assigned: "ارجاع‌شده", in_progress: "در حال انجام", returned: "برگشت برای اصلاح", submitted_for_review: "در انتظار تأیید نهایی", completed: "تکمیل‌شده" };
const priorities: Record<string, string> = { urgent: "فوری", high: "بالا", normal: "عادی", low: "پایین" };
const allowedTypes = new Set(["application/pdf", "image/jpeg", "image/png", "image/webp", "application/msword", "application/vnd.openxmlformats-officedocument.wordprocessingml.document", "application/vnd.ms-excel", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "application/vnd.ms-powerpoint", "application/vnd.openxmlformats-officedocument.presentationml.presentation", "text/plain", "text/csv"]);

export default function MyActionsPage() {
  const router = useRouter();
  const [rows, setRows] = useState<ActionRow[]>([]);
  const [returnedMeetings, setReturnedMeetings] = useState<ReturnedMeeting[]>([]);
  const [meetingReturnNotes, setMeetingReturnNotes] = useState<Record<string, string>>({});
  const [meetingStatusHistory, setMeetingStatusHistory] = useState<Record<string, MeetingStatusEvent[]>>({});
  const [actionTimelines, setActionTimelines] = useState<Record<string, TimelineItem[]>>({});
  const [editingMeeting, setEditingMeeting] = useState<ReturnedMeeting | null>(null);
  const [meetingEditLoading, setMeetingEditLoading] = useState(false);
  const [meetingEditError, setMeetingEditError] = useState("");
  const [meetingEdit, setMeetingEdit] = useState<MeetingEditDraft>({ subject: "", meeting_date: "", start_time: "", end_time: "", location: "", description: "", is_public: true, guest_names: [""] });
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [files, setFiles] = useState<Record<string, File | null>>({});
  const [reportFiles, setReportFiles] = useState<Record<string, File | null>>({});
  const [reports, setReports] = useState<Record<string, { text: string; progress: string }>>({});
  const [returnNotes, setReturnNotes] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const { setError, setMessage } = useAlertMessages();
  const [loading, setLoading] = useState(true);
  const [helpOpen, setHelpOpen] = useState(false);
  const [showStats, setShowStats] = useState(false);

  const load = useCallback(async () => {
    const supabase = createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) { router.replace("/login"); return; }

    // اقدام‌های تخصیص‌یافته به کاربر از RPC امن خوانده می‌شوند؛ جلسات برگشتیِ ثبت‌شده
    // توسط همین کاربر نیز جداگانه نمایش داده می‌شوند تا با اقدام‌های مستقل اشتباه نشوند.
    const [{ data: actions, error: actionError }, { data: meetingData, error: meetingError }] = await Promise.all([
      supabase.rpc("get_my_assigned_actions"),
      supabase.from("meetings")
        .select("id,subject,meeting_date,start_time,end_time,location,description,is_public,updated_at,created_at")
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
        const [reviewResult, historyResult] = await Promise.all([
          supabase.from("meeting_reviews")
            .select("meeting_id,reason,reviewed_at")
            .in("meeting_id", meetingIds)
            .eq("decision", "returned")
            .order("reviewed_at", { ascending: false }),
          supabase.rpc("get_meeting_status_history_with_actors", {
            p_meeting_ids: meetingIds,
          }),
        ]);
        if (reviewResult.error) setError("دریافت دلیل بازگشت جلسات ممکن نشد: " + reviewResult.error.message);
        const notes: Record<string, string> = {};
        for (const review of (reviewResult.data || []) as MeetingReview[]) {
          if (review.reason && !notes[review.meeting_id]) notes[review.meeting_id] = review.reason;
        }
        setMeetingReturnNotes(notes);
        if (historyResult.error) {
          setError("دریافت خط زمان جلسات برگشتی ممکن نشد: " + historyResult.error.message);
          setMeetingStatusHistory({});
        } else {
          const history: Record<string, MeetingStatusEvent[]> = {};
          for (const event of (historyResult.data || []) as MeetingStatusEvent[]) {
            (history[event.meeting_id] ||= []).push(event);
          }
          setMeetingStatusHistory(history);
        }
      } else {
        setMeetingReturnNotes({});
        setMeetingStatusHistory({});
      }
    }

    const actionRows = (actions || []) as ActionRow[];
    const ids = actionRows.map((action) => action.id);

    if (!ids.length) {
      setAttachments([]);
      setReturnNotes({});
      setActionTimelines({});
      setLoading(false);
      return;
    }

    const [{ data: filesData, error: filesError }, { data: reportRows, error: reportsError }, { data: assignmentRows, error: assignmentsError }] = await Promise.all([
      supabase.from("file_attachments")
        .select("id,action_id,object_path,original_name,mime_type,file_size_bytes")
        .in("action_id", ids)
        .order("created_at", { ascending: false }),
      supabase.from("action_reports")
        .select("action_id,report_text,progress_percent,review_status,review_reason,submitted_at,reviewed_at")
        .in("action_id", ids)
        .order("submitted_at", { ascending: true }),
      supabase.from("action_assignments")
        .select("action_id,assignee_id,assigned_at,ended_at,is_current")
        .in("action_id", ids)
        .order("assigned_at", { ascending: true }),
    ]);

    if (filesError) setError("دریافت فهرست فایل‌های پیوست ممکن نشد: " + filesError.message);
    if (reportsError) setError("دریافت سوابق گزارش‌های اقدامات ممکن نشد: " + reportsError.message);
    if (assignmentsError) setError("دریافت سوابق ارجاع اقدامات ممکن نشد: " + assignmentsError.message);
    setAttachments((filesData || []) as Attachment[]);

    const reportEvents = (reportRows || []) as ActionReportEvent[];
    const notes: Record<string, string> = {};
    for (const report of reportEvents) {
      if (report.review_status === "returned" && report.review_reason && !notes[report.action_id]) {
        notes[report.action_id] = report.review_reason;
      }
    }
    setReturnNotes(notes);

    const assignments = (assignmentRows || []) as ActionAssignmentEvent[];
    const timelines: Record<string, TimelineItem[]> = {};
    for (const action of actionRows) {
      const events: TimelineItem[] = [];
      for (const assignment of assignments.filter((item) => item.action_id === action.id)) {
        events.push({
          date: new Date(assignment.assigned_at),
          title: assignment.assignee_id === user.id ? "اقدام به شما ارجاع شد" : "اقدام به کاربر دیگری ارجاع شد",
          description: assignment.is_current ? "این ارجاع فعال است." : "این مرحله از ارجاع پایان یافته است.",
        });
        if (assignment.ended_at) {
          events.push({
            date: new Date(assignment.ended_at),
            title: "مرحله ارجاع پایان یافت",
          });
        }
      }
      for (const report of reportEvents.filter((item) => item.action_id === action.id)) {
        events.push({
          date: new Date(report.submitted_at),
          title: "گزارش پیشرفت ارسال شد",
          description: report.progress_percent === null ? report.report_text : `پیشرفت ${report.progress_percent.toLocaleString("fa-IR")}٪ · ${report.report_text}`,
        });
        if (report.reviewed_at && report.review_status !== "pending") {
          events.push({
            date: new Date(report.reviewed_at),
            title: report.review_status === "returned" ? "گزارش برای اصلاح بازگردانده شد" : "گزارش پیشرفت تأیید شد",
            description: report.review_reason || undefined,
          });
        }
      }
      events.sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
      timelines[action.id] = events;
    }
    setActionTimelines(timelines);
    setLoading(false);
  }, [router, setError]);

  useEffect(() => { void load(); }, [load]);
  useRealtimeRefresh(LIVE_TABLES, load);

  const returnedActionCount = useMemo(() => rows.filter((action) => action.status === "returned").length, [rows]);
  const activeActionCount = rows.filter((action) => action.status !== "completed").length;

  async function openMeetingEditor(meeting: ReturnedMeeting) {
    setEditingMeeting(meeting);
    setMeetingEditLoading(true);
    setMeetingEditError("");
    setMeetingEdit({
      subject: meeting.subject,
      meeting_date: meeting.meeting_date,
      start_time: meeting.start_time.slice(0, 5),
      end_time: meeting.end_time?.slice(0, 5) || "",
      location: meeting.location || "",
      description: meeting.description || "",
      is_public: meeting.is_public,
      guest_names: [""],
    });
    const { data, error } = await createClient()
      .from("meeting_guests")
      .select("guest_name")
      .eq("meeting_id", meeting.id)
      .order("created_at", { ascending: true });
    if (error) {
      setMeetingEditError("دریافت فهرست مهمانان جلسه ممکن نشد. برای جلوگیری از حذف ناخواسته اطلاعات، ابتدا دوباره تلاش کنید.");
      setError("دریافت فهرست مهمانان جلسه ممکن نشد: " + error.message);
    } else {
      const names = (data || []).map((item) => item.guest_name);
      setMeetingEdit((current) => ({ ...current, guest_names: names.length ? names : [""] }));
    }
    setMeetingEditLoading(false);
  }

  async function resubmitMeeting(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editingMeeting) return;
    if (!meetingEdit.subject.trim() || meetingEdit.subject.trim().length < 3) {
      setError("موضوع جلسه باید دست‌کم ۳ نویسه داشته باشد.");
      return;
    }
    if (!meetingEdit.meeting_date || !meetingEdit.start_time || !meetingEdit.end_time) {
      setError("تاریخ، ساعت شروع و ساعت پایان جلسه الزامی است.");
      return;
    }
    if (meetingEdit.end_time <= meetingEdit.start_time) {
      setError("ساعت پایان باید بعد از ساعت شروع باشد.");
      return;
    }
    const guestNames = meetingEdit.guest_names.map((name) => name.trim()).filter(Boolean);
    if (guestNames.length > 30 || guestNames.some((name) => name.length > 200)) {
      setError("حداکثر ۳۰ مهمان با نام حداکثر ۲۰۰ نویسه قابل ثبت است.");
      return;
    }

    setBusy("meeting-" + editingMeeting.id);
    setError("");
    setMessage("");
    const { error } = await createClient().rpc("resubmit_returned_meeting", {
      p_meeting_id: editingMeeting.id,
      p_meeting_date: meetingEdit.meeting_date,
      p_start_time: meetingEdit.start_time,
      p_end_time: meetingEdit.end_time,
      p_subject: meetingEdit.subject.trim(),
      p_location: meetingEdit.location.trim() || null,
      p_description: meetingEdit.description.trim() || null,
      p_is_public: meetingEdit.is_public,
      p_guest_names: guestNames,
    });
    if (error) {
      setError(error.message || "ثبت اصلاحات و ارسال مجدد درخواست انجام نشد.");
    } else {
      setEditingMeeting(null);
      setMessage("اصلاحات ثبت شد؛ درخواست با وضعیت «اصلاح‌شده» برای بررسی مجدد ارسال شد.");
      await load();
    }
    setBusy(null);
  }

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
    <main dir="rtl" className="min-h-screen bg-[#F6F8F5] px-4 py-6 text-[#1A3637] sm:px-6 sm:py-8">
      <div className="mx-auto max-w-6xl space-y-5">
        <header className="relative overflow-hidden rounded-[26px] border border-[#DDE8DF] bg-white p-5 shadow-[0_8px_28px_rgba(26,54,55,0.045)] sm:p-6">
          <div aria-hidden="true" className="pointer-events-none absolute -left-12 -top-16 size-44 rounded-full bg-[#EAF3ED] blur-3xl" />
          <div className="relative flex flex-wrap items-center justify-between gap-4">
            <div className="flex min-w-0 items-center gap-3">
              <span className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-[#EAF3ED] text-[#187A4F] ring-1 ring-[#187A4F]/10">
                <ClipboardCheck size={23} strokeWidth={1.8} aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    aria-label="راهنمای اقدامات ارجاع‌شده"
                    aria-expanded={helpOpen}
                    aria-controls="my-actions-help"
                    onClick={() => setHelpOpen((open) => !open)}
                    className="flex size-10 shrink-0 items-center justify-center rounded-xl border border-[#DCE5DE] bg-white text-[#187A4F] transition-colors duration-200 hover:bg-[#F2F7F3] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#187A4F] focus-visible:ring-offset-2 motion-reduce:transition-none"
                  >
                    <CircleHelp size={19} aria-hidden="true" />
                  </button>
                  <h1 className="text-xl font-black tracking-tight sm:text-2xl">اقدامات ارجاع‌شده</h1>
                </div>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setShowStats((visible) => !visible)}
                aria-expanded={showStats}
                aria-controls="my-actions-stats"
                className="inline-flex h-11 min-h-11 items-center justify-center gap-2 rounded-xl border border-[#1A3637] bg-transparent px-4 text-xs font-semibold text-[#1A3637] transition-[transform,box-shadow,background-color,border-color] duration-300 hover:-translate-y-0.5 hover:bg-[#F7FAF7] hover:shadow-[0_8px_18px_rgba(26,54,55,0.12)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1A3637] focus-visible:ring-offset-2 motion-reduce:transform-none motion-reduce:transition-none"
              >
                <BarChart3 size={16} aria-hidden="true" />
                آمار
                <ChevronDown size={14} aria-hidden="true" className={`transition-transform duration-200 ${showStats ? "rotate-180" : ""}`} />
              </button>
              <span className="inline-flex min-h-9 items-center gap-2 rounded-xl border border-[#DCE8DF] bg-[#F7FAF7] px-3 py-2 text-xs font-bold text-[#52675A]">
                <History size={15} aria-hidden="true" />
                {loading ? "در حال همگام‌سازی" : "اطلاعات به‌روز"}
              </span>
            </div>
          </div>
          {helpOpen && (
            <p id="my-actions-help" role="note" className="relative mt-4 rounded-xl border border-[#DCE8DF] bg-[#F5F9F5] px-4 py-3 text-xs leading-7 text-[#52645D]">
              اقدام‌های تخصیص‌یافته به شما و درخواست‌های جلسه برگشتی را در یک مسیر پیگیری کنید.
            </p>
          )}
        </header>

        {showStats && (
          <section id="my-actions-stats" aria-label="خلاصه اقدامات و جلسات برگشتی" className="grid gap-3 sm:grid-cols-3">
            {[
              { label: "اقدامات تخصیص‌یافته", value: rows.length, tone: "green", icon: <ClipboardCheck size={18} aria-hidden="true" /> },
              { label: "اقدامات برگشتی برای اصلاح", value: returnedActionCount, tone: "coral", icon: <RotateCcw size={18} aria-hidden="true" /> },
              { label: "جلسات برگشتی برای اصلاح", value: returnedMeetings.length, tone: "amber", icon: <CalendarDays size={18} aria-hidden="true" /> },
            ].map((item) => (
              <article key={item.label} className="flex min-w-0 items-center justify-between gap-3 rounded-2xl border border-[#E1E9E2] bg-white px-4 py-3.5 shadow-[0_4px_18px_rgba(26,54,55,0.025)]">
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-[#68756D]">{item.label}</p>
                  <p className="mt-1 text-xl font-black tabular-nums text-[#1A3637]">{item.value.toLocaleString("fa-IR")}</p>
                </div>
                <span className={`flex size-10 shrink-0 items-center justify-center rounded-xl ${
                  item.tone === "coral" ? "bg-[#FFF0EA] text-[#C45C3C]"
                    : item.tone === "amber" ? "bg-amber-50 text-amber-700"
                      : "bg-[#EAF3ED] text-[#187A4F]"
                }`}>
                  {item.icon}
                </span>
              </article>
            ))}
          </section>
        )}

        {!loading && returnedMeetings.length > 0 && (
          <section className="overflow-hidden rounded-[24px] border border-[#E9D4C7] bg-white shadow-[0_7px_24px_rgba(26,54,55,0.035)]">
            <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[#F0E4DC] bg-[#FFFCF8] px-5 py-4 sm:px-6">
              <div className="flex min-w-0 items-center gap-3">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-[#FFF0E8] text-[#B85A3D]"><RotateCcw size={18} aria-hidden="true" /></span>
                <div>
                  <h2 className="text-sm font-black text-[#8D503A]">جلسات برگشتی برای اصلاح</h2>
                  <p className="mt-1 text-xs leading-6 text-[#818169]">درخواست‌هایی که برای تکمیل یا اصلاح به ثبت‌کننده بازگردانده شده‌اند.</p>
                </div>
              </div>
              <span className="rounded-full bg-[#FFF0E8] px-3 py-1.5 text-xs font-bold text-[#B85A3D]">{returnedMeetings.length.toLocaleString("fa-IR")} جلسه</span>
            </header>
            <div className="grid gap-3 p-4 sm:p-5 lg:grid-cols-2">
              {returnedMeetings.map((meeting) => {
                const revisionTimelines = buildMeetingRevisionTimelines(meeting.created_at, meetingStatusHistory[meeting.id] || []);
                return (
                  <article key={meeting.id} className="min-w-0 rounded-2xl border border-[#E9D4C7] bg-[#FFFCF8] p-4 sm:p-5">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0">
                        <h3 className="break-words text-sm font-black text-[#1A3637]">{meeting.subject}</h3>
                        <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#68756D]">
                          <span>{new Intl.DateTimeFormat("fa-IR-u-ca-persian", { dateStyle: "long", timeZone: "UTC" }).format(new Date(meeting.meeting_date + "T12:00:00Z"))}</span>
                          <span>{meeting.start_time.slice(0, 5)} تا {meeting.end_time?.slice(0, 5) || "پایان نامشخص"}</span>
                          {meeting.location && <span className="inline-flex items-center gap-1"><MapPin size={12} aria-hidden="true" />{meeting.location}</span>}
                        </p>
                      </div>
                      <span className="shrink-0 rounded-full border border-[#F0D8CB] bg-[#FFF0E8] px-3 py-1.5 text-[11px] font-bold text-[#B85A3D]">نیازمند اصلاح</span>
                    </div>
                    {meetingReturnNotes[meeting.id] && (
                      <div className="mt-3 rounded-xl border border-[#F0E4DC] bg-white p-3 text-xs leading-6 text-[#8D503A]">
                        <span className="font-bold">دلیل بازگشت: </span>{meetingReturnNotes[meeting.id]}
                      </div>
                    )}
                    <button type="button" onClick={() => void openMeetingEditor(meeting)} className="mt-4 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#187A4F] px-4 py-2.5 text-xs font-bold text-white transition-colors duration-200 hover:bg-[#126640] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#187A4F] focus-visible:ring-offset-2 motion-reduce:transition-none">
                      <FileText size={15} aria-hidden="true" />
                      اصلاح درخواست
                    </button>
                    <div className="mt-5 space-y-4 border-t border-[#F0E4DC] pt-4">
                      {revisionTimelines.map((timeline, index) => (
                        <section key={meeting.id + "-revision-" + index} className="rounded-xl border border-[#F0E4DC] bg-white p-3 sm:p-4">
                          <h4 className="mb-3 text-xs font-black text-[#8D503A]">{timeline.label}</h4>
                          <Timeline items={timeline.items} activeIndex={timeline.items.length - 1} />
                        </section>
                      ))}
                    </div>
                  </article>
                );
              })}
            </div>
          </section>
        )}

        {loading ? <p className="rounded-2xl border border-[#E3EBE4] bg-white py-12 text-center text-sm text-[#818169]">در حال بارگذاری اقدامات و سوابق گردش‌کار…</p>
          : rows.length === 0 ? <div className="rounded-2xl border border-dashed border-[#DCE5DE] bg-white p-10 text-center text-sm leading-7 text-[#818169]">در حال حاضر اقدام مستقلی به شما ارجاع نشده است.</div>
          : <section aria-label="اقدامات ارجاع‌شده" className="space-y-4">
            <div className="flex flex-wrap items-end justify-between gap-2 px-1">
              <div>
                <h2 className="text-base font-black text-[#1A3637]">فهرست اقدامات ارجاع‌شده</h2>
                <p className="mt-1 text-xs text-[#818169]">گزارش‌ها، پیوست‌ها و سوابق هر اقدام در کارت همان اقدام قرار دارد.</p>
              </div>
              <span className="text-xs font-semibold text-[#68756D]">{activeActionCount.toLocaleString("fa-IR")} اقدام فعال</span>
            </div>
            <div className="space-y-4">{rows.map((action) => (
            <article key={action.id} className="overflow-hidden rounded-[22px] border border-[#E1E9E2] bg-white shadow-[0_7px_24px_rgba(26,54,55,0.035)]">
              <header className="flex flex-wrap items-start justify-between gap-3 border-b border-[#E8EEE9] px-5 py-4 sm:px-6">
                <div className="min-w-0">
                  <h3 className="break-words text-base font-black leading-7 text-[#1A3637]">{action.title}</h3>
                  <p className="mt-1 text-xs text-[#818169]">اولویت: {priorities[action.priority] || "نامشخص"}{action.due_at ? " · مهلت: " + new Intl.DateTimeFormat("fa-IR-u-ca-persian", { dateStyle: "medium", timeZone: "Asia/Tehran" }).format(new Date(action.due_at)) : ""}</p>
                </div>
                <span className={`shrink-0 rounded-full border px-3 py-1.5 text-[11px] font-bold ${action.status === "returned" ? "border-[#F0D8CB] bg-[#FFF0E8] text-[#B85A3D]" : action.status === "completed" ? "border-[#D6E7DA] bg-[#F0F7F1] text-[#187A4F]" : "border-[#DCE5DE] bg-[#F6F8F5] text-[#52645D]"}`}>
                  {states[action.status] || "وضعیت نامشخص"}
                </span>
              </header>

              <div className="px-5 py-4 sm:px-6">
              <p className="whitespace-pre-wrap break-words text-sm leading-8 text-[#52645D]">{action.description}</p>
              {action.status === "returned" && (
                <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-[#F0D8CB] bg-[#FFF8F3] p-4 text-sm leading-7 text-[#8D503A]">
                  <RotateCcw size={17} className="mt-0.5 shrink-0" aria-hidden="true" />
                  <div className="min-w-0">
                    <p className="font-bold">این اقدام از سوی کارشناس مسئول برای اصلاح بازگردانده شده است.</p>
                    {returnNotes[action.id] && <p className="mt-1 break-words text-xs leading-6">دلیل بازگشت: {returnNotes[action.id]}</p>}
                  </div>
                </div>
              )}

              <section className="mt-5 border-t border-[#E8EEE9] pt-4">
                <h4 className="flex items-center gap-2 text-xs font-black text-[#344C3D]"><FileText size={15} className="text-[#187A4F]" aria-hidden="true" /> فایل‌های پشتیبان</h4>
                <div className="mt-3 space-y-2">
                  {attachments.filter((item) => item.action_id === action.id).map((item) => <div key={item.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E8EEE9] bg-[#FAFCFA] px-3 py-2.5 text-xs"><span className="min-w-0 break-all text-[#52645D]">{item.original_name}</span><button type="button" onClick={() => void downloadAttachment(item)} className="min-h-9 shrink-0 rounded-lg px-2 font-bold text-[#17794F] transition-colors hover:bg-[#EAF3ED] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#187A4F]">دریافت امن فایل</button></div>)}
                  {!attachments.some((item) => item.action_id === action.id) && <p className="rounded-xl bg-[#FAFCFA] px-3 py-3 text-xs text-[#818169]">فایلی برای این اقدام ثبت نشده است.</p>}
                </div>
                {action.status !== "completed" && <div className="mt-3 flex flex-wrap items-center gap-3"><div className="min-w-0 flex-1"><FileUpload accept="application/pdf,image/jpeg,image/png,image/webp,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.csv,.txt" maxSize={25 * 1024 * 1024} id={`action-file-${action.id}`} onValueChange={(selected) => setFiles((current) => ({ ...current, [action.id]: selected?.[0]?.error ? null : selected?.[0]?.file || null }))} /></div><button type="button" disabled={busy === "file-" + action.id} onClick={() => void uploadAttachment(action.id)} className="min-h-10 rounded-lg border border-[#CFE0D3] bg-white px-3 text-xs font-bold text-[#17794F] transition hover:bg-[#F2F7F3] disabled:opacity-50">{busy === "file-" + action.id ? "در حال بارگذاری…" : "پیوست فایل"}</button></div>}
              </section>

              {![ "completed", "submitted_for_review" ].includes(action.status) && <form onSubmit={(event) => void submit(event, action.id)} className="mt-5 border-t border-[#E8EEE9] pt-4">
                <h4 className="flex items-center gap-2 text-xs font-black text-[#344C3D]"><ClipboardCheck size={15} className="text-[#187A4F]" aria-hidden="true" /> ثبت گزارش پیشرفت</h4>
                <textarea required rows={3} value={reports[action.id]?.text || ""} onChange={(event) => setReports((current) => ({ ...current, [action.id]: { text: event.target.value, progress: current[action.id]?.progress || "0" } }))} placeholder="شرح اقدامات انجام‌شده و موانع احتمالی…" className="mt-3 min-h-24 w-full rounded-xl border border-[#DCE5DE] bg-white px-4 py-3 text-base leading-7 outline-none transition focus:border-[#187A4F] focus:ring-4 focus:ring-[#187A4F]/10 sm:text-sm" />
                <div className="mt-3 flex flex-wrap items-end gap-3">
                  <label className="block text-xs font-bold text-[#52645D]">درصد پیشرفت<input required type="number" min="0" max="100" value={reports[action.id]?.progress ?? "0"} onChange={(event) => setReports((current) => ({ ...current, [action.id]: { text: current[action.id]?.text || "", progress: event.target.value } }))} className="mt-2 block min-h-11 w-28 rounded-xl border border-[#DCE5DE] bg-white px-3 py-2 text-base font-normal text-[#1A3637] outline-none focus:border-[#187A4F] focus:ring-2 focus:ring-[#187A4F]/10 sm:text-sm" /></label>
                  <label className="min-w-0 flex-1 text-xs font-bold text-[#52645D]">فایل پشتیبان گزارش<div className="mt-2"><FileUpload accept="application/pdf,image/jpeg,image/png,image/webp,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.csv,.txt" maxSize={25 * 1024 * 1024} id={`report-file-${action.id}`} onValueChange={(selected) => setReportFiles((current) => ({ ...current, [action.id]: selected?.[0]?.file || null }))} /></div></label>
                  <button disabled={busy === action.id} className="min-h-11 rounded-xl bg-[#187A4F] px-5 text-xs font-bold text-white transition-colors hover:bg-[#126640] disabled:opacity-50">{busy === action.id ? "در حال ارسال…" : "ارسال گزارش برای بررسی"}</button>
                </div>
              </form>}

              {actionTimelines[action.id]?.length ? (
                <section className="mt-5 border-t border-[#E8EEE9] pt-4">
                  <h4 className="mb-3 flex items-center gap-2 text-xs font-black text-[#344C3D]"><History size={15} className="text-[#187A4F]" aria-hidden="true" /> خط زمان گردش اقدام</h4>
                  <Timeline items={actionTimelines[action.id]} activeIndex={actionTimelines[action.id].length - 1} />
                </section>
              ) : null}
              </div>
            </article>
          ))}</div></section>}
      </div>

      {editingMeeting && (
        <div
          className="fixed inset-0 z-[180] flex items-center justify-center bg-[#102728]/60 p-3 backdrop-blur-[2px] sm:p-5"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && busy !== "meeting-" + editingMeeting.id) setEditingMeeting(null);
          }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="returned-meeting-edit-title"
            aria-describedby="returned-meeting-edit-description"
            dir="rtl"
            className="flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-[#DCE8DF] bg-white shadow-2xl"
          >
            <header className="flex items-start justify-between gap-3 border-b border-[#E6ECE7] bg-[#F7FAF7] p-4 sm:p-5">
              <div className="min-w-0">
                <h2 id="returned-meeting-edit-title" className="text-lg font-black text-[#1A3637]">اصلاح درخواست جلسه</h2>
                <p id="returned-meeting-edit-description" className="mt-1 text-xs leading-6 text-[#68756D]">
                  موارد موردنظر را اصلاح کنید؛ پس از ثبت، درخواست با وضعیت «اصلاح‌شده» برای بررسی مجدد ارسال می‌شود.
                </p>
              </div>
              <button
                type="button"
                aria-label="بستن پنجره اصلاح"
                disabled={busy === "meeting-" + editingMeeting.id}
                onClick={() => setEditingMeeting(null)}
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[#DCE5DE] bg-white text-[#52645D] transition hover:bg-[#F0F5F1] disabled:opacity-50"
              >
                <X size={18} />
              </button>
            </header>

            <form onSubmit={(event) => void resubmitMeeting(event)} className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-6">
              {meetingEditLoading ? (
                <p className="py-12 text-center text-sm text-[#68756D]">در حال دریافت اطلاعات جلسه و مهمانان…</p>
              ) : (
                <>
                {meetingEditError && (
                  <div className="mb-4 rounded-xl border border-[#F2D2C8] bg-[#FFF6F2] p-3 text-xs leading-6 text-[#A34C35]">
                    {meetingEditError}
                    <button type="button" onClick={() => void openMeetingEditor(editingMeeting)} className="mr-2 font-bold underline underline-offset-2">تلاش دوباره</button>
                  </div>
                )}
                <div className="space-y-5">
                  <div className="grid gap-4 sm:grid-cols-2">
                    <label className="block text-sm font-bold text-[#344C3D]">
                      موضوع جلسه <span className="text-[#C45C3C]">*</span>
                      <input
                        required
                        minLength={3}
                        maxLength={300}
                        value={meetingEdit.subject}
                        onChange={(event) => setMeetingEdit((current) => ({ ...current, subject: event.target.value }))}
                        className="mt-2 min-h-11 w-full rounded-xl border border-[#DCE5DE] bg-white px-3 py-2.5 text-base font-normal text-[#1A3637] outline-none transition focus:border-[#187A4F] focus:ring-4 focus:ring-[#187A4F]/10 sm:text-sm"
                      />
                    </label>
                    <label className="block text-sm font-bold text-[#344C3D]">
                      مکان برگزاری
                      <input
                        maxLength={300}
                        value={meetingEdit.location}
                        onChange={(event) => setMeetingEdit((current) => ({ ...current, location: event.target.value }))}
                        placeholder="مکان جلسه"
                        className="mt-2 min-h-11 w-full rounded-xl border border-[#DCE5DE] bg-white px-3 py-2.5 text-base font-normal text-[#1A3637] outline-none transition focus:border-[#187A4F] focus:ring-4 focus:ring-[#187A4F]/10 sm:text-sm"
                      />
                    </label>
                    <div className="text-sm font-bold text-[#344C3D]">
                      تاریخ جلسه <span className="text-[#C45C3C]">*</span>
                      <div className="mt-2"><JalaliDatePicker value={meetingEdit.meeting_date} onChange={(value) => setMeetingEdit((current) => ({ ...current, meeting_date: value }))} required /></div>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <label className="block text-sm font-bold text-[#344C3D]">
                        ساعت شروع <span className="text-[#C45C3C]">*</span>
                        <div className="mt-2"><TimePicker value={meetingEdit.start_time || null} onChange={(value) => setMeetingEdit((current) => ({ ...current, start_time: value || "" }))} step={5} /></div>
                      </label>
                      <label className="block text-sm font-bold text-[#344C3D]">
                        ساعت پایان <span className="text-[#C45C3C]">*</span>
                        <div className="mt-2"><TimePicker value={meetingEdit.end_time || null} onChange={(value) => setMeetingEdit((current) => ({ ...current, end_time: value || "" }))} step={5} /></div>
                      </label>
                    </div>
                    <label className="block text-sm font-bold text-[#344C3D] sm:col-span-2">
                      توضیحات و دستور جلسه
                      <textarea
                        rows={4}
                        value={meetingEdit.description}
                        onChange={(event) => setMeetingEdit((current) => ({ ...current, description: event.target.value }))}
                        placeholder="توضیحات تکمیلی جلسه"
                        className="mt-2 min-h-24 w-full rounded-xl border border-[#DCE5DE] bg-white px-3 py-2.5 text-base font-normal leading-7 text-[#1A3637] outline-none transition focus:border-[#187A4F] focus:ring-4 focus:ring-[#187A4F]/10 sm:text-sm"
                      />
                    </label>
                  </div>

                  <section className="rounded-xl border border-[#E3EBE4] bg-[#FAFCFA] p-4">
                    <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                      <h3 className="text-sm font-bold text-[#344C3D]">مهمانان جلسه</h3>
                      <button
                        type="button"
                        onClick={() => setMeetingEdit((current) => ({ ...current, guest_names: [...current.guest_names, ""] }))}
                        disabled={meetingEdit.guest_names.length >= 30}
                        className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-[#CFE0D3] bg-white px-3 text-xs font-bold text-[#187A4F] transition hover:bg-[#F1F7F2] disabled:opacity-50"
                      >
                        <Plus size={14} /> افزودن مهمان
                      </button>
                    </div>
                    <div className="space-y-2">
                      {meetingEdit.guest_names.map((guest, index) => (
                        <div key={index} className="flex items-center gap-2">
                          <input
                            value={guest}
                            maxLength={200}
                            aria-label={"نام مهمان " + (index + 1)}
                            onChange={(event) => setMeetingEdit((current) => ({ ...current, guest_names: current.guest_names.map((name, i) => i === index ? event.target.value : name) }))}
                            placeholder={"نام مهمان " + (index + 1)}
                            className="min-h-11 min-w-0 flex-1 rounded-lg border border-[#DCE5DE] bg-white px-3 py-2 text-base outline-none transition focus:border-[#187A4F] focus:ring-2 focus:ring-[#187A4F]/10 sm:text-sm"
                          />
                          {meetingEdit.guest_names.length > 1 && (
                            <button
                              type="button"
                              aria-label={"حذف مهمان " + (index + 1)}
                              onClick={() => setMeetingEdit((current) => ({ ...current, guest_names: current.guest_names.filter((_, i) => i !== index) }))}
                              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-[#F2D2C8] text-[#C34D32] transition hover:bg-[#FFF1EB]"
                            >
                              <Trash2 size={15} />
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  </section>

                  <label className="flex min-h-12 cursor-pointer items-center justify-between gap-3 rounded-xl border border-[#DCE5DE] bg-[#F7FAF7] px-4 py-3 text-sm font-bold text-[#344C3D]">
                    <span>انتشار عمومی در تقویم صفحه اصلی</span>
                    <input
                      type="checkbox"
                      checked={meetingEdit.is_public}
                      onChange={(event) => setMeetingEdit((current) => ({ ...current, is_public: event.target.checked }))}
                      className="h-5 w-5 accent-[#187A4F]"
                    />
                  </label>
                </div>
                </>
              )}

              <footer className="mt-6 flex flex-wrap justify-end gap-2 border-t border-[#E6ECE7] pt-4">
                <button
                  type="button"
                  disabled={busy === "meeting-" + editingMeeting.id}
                  onClick={() => setEditingMeeting(null)}
                  className="min-h-11 rounded-xl border border-[#DCE5DE] bg-white px-5 text-sm font-bold text-[#52675A] transition hover:bg-[#F6F8F6] disabled:opacity-50"
                >
                  انصراف
                </button>
                <button
                  type="submit"
                  disabled={meetingEditLoading || Boolean(meetingEditError) || busy === "meeting-" + editingMeeting.id}
                  className="min-h-11 rounded-xl bg-[#187A4F] px-5 text-sm font-bold text-white transition hover:bg-[#126641] disabled:cursor-wait disabled:opacity-60"
                >
                  {busy === "meeting-" + editingMeeting.id ? "در حال ثبت اصلاحات…" : "ذخیره اصلاحات و ارسال برای بررسی"}
                </button>
              </footer>
            </form>
          </section>
        </div>
      )}
    </main>
  );
}
