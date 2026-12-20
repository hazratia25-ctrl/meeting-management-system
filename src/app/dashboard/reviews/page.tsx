"use client";

import { useAlertMessages } from "@/components/system-alerts";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { useRealtimeRefresh } from "@/hooks/use-realtime-refresh";
import { Timeline, type TimelineItem } from "@/components/ui/timeline";
import {
  BarChart3,
  CalendarDays,
  Check,
  ChevronDown,
  CircleHelp,
  Clock3,
  FileText,
  Globe2,
  MapPin,
  RotateCcw,
  RotateCw,
  ShieldCheck,
  Users,
  XCircle,
} from "lucide-react";

const LIVE_TABLES = ["meetings", "meeting_guests", "meeting_reviews", "meeting_status_history"] as const;

type Meeting = {
  id: string;
  meeting_date: string;
  start_time: string;
  end_time: string | null;
  subject: string;
  location: string | null;
  description: string | null;
  is_public: boolean;
  status: string;
  created_at: string;
};

type Guest = {
  meeting_id: string;
  guest_name: string;
  organization: string | null;
  position: string | null;
  contact_info: string | null;
};

type Review = {
  meeting_id: string;
  decision: string;
  reason: string | null;
  reviewed_at: string;
};

type MeetingStatusEvent = {
  meeting_id: string;
  old_status: string | null;
  new_status: string;
  changed_by: string | null;
  changed_by_name: string | null;
  reason: string | null;
  changed_at: string;
};

type RevisionTimeline = {
  label: string;
  items: TimelineItem[];
};

type RevisionChange = {
  field_key: string;
  old_value: string | null;
  new_value: string | null;
  changed_at: string;
};

const statuses: Record<string, string> = {
  pending_approval: "در انتظار تأیید",
  returned_for_revision: "برگشت برای اصلاح",
  revision_submitted: "اصلاح‌شده؛ آماده بررسی مجدد",
  scheduled: "برنامه‌ریزی‌شده",
  in_progress: "در حال برگزاری",
  completed: "برگزارشده",
  in_follow_up: "در حال پیگیری",
  closed: "خاتمه‌یافته",
  cancelled: "لغوشده",
  postponed: "به تعویق افتاده",
  rejected: "ردشده",
};

const statusTone: Record<string, string> = {
  pending_approval: "border-amber-200 bg-amber-50 text-amber-800",
  returned_for_revision: "border-orange-200 bg-orange-50 text-orange-800",
  revision_submitted: "border-emerald-200 bg-emerald-50 text-emerald-800",
  scheduled: "border-[#D6E7DA] bg-[#F0F7F1] text-[#187A4F]",
  rejected: "border-rose-200 bg-rose-50 text-rose-800",
};

const statusTimelineLabels: Record<string, string> = {
  returned_for_revision: "درخواست برای اصلاح بازگردانده شد",
  revision_submitted: "اصلاحات ثبت و درخواست برای بررسی مجدد ارسال شد",
  scheduled: "درخواست تأیید و برنامه‌ریزی شد",
  rejected: "درخواست جلسه رد شد",
  pending_approval: "درخواست در انتظار بررسی قرار گرفت",
};

const revisionFieldLabels: Record<string, string> = {
  subject: "موضوع جلسه",
  meeting_date: "تاریخ جلسه",
  start_time: "ساعت شروع",
  end_time: "ساعت پایان",
  location: "مکان برگزاری",
  description: "توضیحات و دستور جلسه",
  is_public: "انتشار عمومی",
  guest_names: "فهرست مهمانان",
};

function formatMeetingDate(value: string) {
  return new Intl.DateTimeFormat("fa-IR-u-ca-persian", {
    dateStyle: "full",
    timeZone: "Asia/Tehran",
  }).format(new Date(value + "T12:00:00"));
}

function formatCreatedAt(value: string) {
  return new Intl.DateTimeFormat("fa-IR-u-ca-persian", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Tehran",
  }).format(new Date(value));
}

function clock(value: string | null) {
  return value ? value.slice(0, 5) : "ثبت نشده";
}

function formatRevisionValue(field: string, value: string | null) {
  if (!value) return "ثبت نشده";
  if (field === "meeting_date") return formatMeetingDate(value);
  if (field === "start_time" || field === "end_time") return clock(value);
  if (field === "is_public") return value === "true" ? "فعال" : "غیرفعال";
  return value;
}

function buildMeetingRevisionTimelines(meeting: Meeting, events: MeetingStatusEvent[]): RevisionTimeline[] {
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
    const description = [actorLabel, reason].filter(Boolean).join(" · ");

    return {
      date: new Date(event.changed_at),
      title: isReturned
        ? "درخواست برای اصلاح بازگردانده شد"
        : isResubmitted
          ? "اصلاحات ثبت و درخواست برای بررسی مجدد ارسال شد"
          : statusTimelineLabels[event.new_status] || statuses[event.new_status] || "وضعیت درخواست تغییر کرد",
      description,
    };
  };

  if (returnEvents.length === 0) {
    return [{
      label: "خط زمان ثبت و بررسی درخواست",
      items: [
        {
          date: new Date(meeting.created_at),
          title: "درخواست جلسه ثبت شد",
          description: "اطلاعات اولیه درخواست در سامانه ثبت شد.",
        },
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

}

export default function MeetingReviewsPage() {
  const router = useRouter();
  const [meetings, setMeetings] = useState<Meeting[]>([]);
  const [guests, setGuests] = useState<Guest[]>([]);
  const [returnReasons, setReturnReasons] = useState<Record<string, string>>({});
  const [statusHistory, setStatusHistory] = useState<Record<string, MeetingStatusEvent[]>>({});
  const [revisionChanges, setRevisionChanges] = useState<Record<string, RevisionChange[]>>({});
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [helpOpen, setHelpOpen] = useState(false);
  const [showStats, setShowStats] = useState(false);
  const { setError, setMessage } = useAlertMessages();

  const load = useCallback(async () => {
    const supabase = createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      router.replace("/login");
      return;
    }

    const { data: roles, error: roleError } = await supabase
      .from("user_roles")
      .select("role")
      .eq("user_id", user.id)
      .eq("is_active", true);

    if (roleError || !roles?.some((item) => ["responsible_expert", "director_general"].includes(item.role))) {
      setError("این بخش فقط برای کارشناس مسئول و مدیرکل مجاز است.");
      setLoading(false);
      return;
    }

    const { data, error: loadError } = await supabase
      .from("meetings")
      .select("id,meeting_date,start_time,end_time,subject,location,description,is_public,status,created_at")
      .in("status", ["pending_approval", "returned_for_revision", "revision_submitted"])
      .order("meeting_date", { ascending: true })
      .order("start_time", { ascending: true });

    if (loadError) {
      setError("دریافت درخواست‌های جلسه با خطا مواجه شد: " + loadError.message);
      setLoading(false);
      return;
    }

    const rows = (data || []) as Meeting[];
    setMeetings(rows);
    const ids = rows.map((item) => item.id);

    if (!ids.length) {
      setGuests([]);
      setReturnReasons({});
      setStatusHistory({});
      setRevisionChanges({});
      setLoading(false);
      return;
    }

    const [guestResult, reviewResult, historyResult] = await Promise.all([
      supabase.from("meeting_guests")
        .select("meeting_id,guest_name,organization,position,contact_info")
        .in("meeting_id", ids)
        .order("created_at", { ascending: true }),
      supabase.from("meeting_reviews")
        .select("meeting_id,decision,reason,reviewed_at")
        .in("meeting_id", ids)
        .order("reviewed_at", { ascending: false }),
      supabase.rpc("get_meeting_status_history_with_actors", {
        p_meeting_ids: ids,
      }),
    ]);

    if (guestResult.error) setError("دریافت اطلاعات مهمانان برخی درخواست‌ها ممکن نشد.");
    setGuests((guestResult.data || []) as Guest[]);

    const notes: Record<string, string> = {};
    for (const review of (reviewResult.data || []) as Review[]) {
      if (review.decision === "returned" && review.reason && !notes[review.meeting_id]) {
        notes[review.meeting_id] = review.reason;
      }
    }
    setReturnReasons(notes);

    if (historyResult.error) {
      setError("دریافت خط زمان گردش برخی درخواست‌ها ممکن نشد.");
      setStatusHistory({});
    } else {
      const byMeeting: Record<string, MeetingStatusEvent[]> = {};
      for (const event of (historyResult.data || []) as MeetingStatusEvent[]) {
        (byMeeting[event.meeting_id] ||= []).push(event);
      }
      setStatusHistory(byMeeting);
    }

    const correctedMeetings = rows.filter((meeting) => meeting.status === "revision_submitted");
    const revisionResults = await Promise.all(
      correctedMeetings.map(async (meeting) => {
        const { data: changes, error } = await supabase.rpc("get_meeting_revision_changes", {
          p_meeting_id: meeting.id,
        });
        if (error) {
          return [meeting.id, [] as RevisionChange[], error.message] as const;
        }
        return [meeting.id, (changes || []) as RevisionChange[], ""] as const;
      }),
    );

    const changesByMeeting: Record<string, RevisionChange[]> = {};
    const failedDiffs = revisionResults.filter(([, , error]) => Boolean(error));
    for (const [meetingId, changes] of revisionResults) {
      changesByMeeting[meetingId] = changes;
    }
    setRevisionChanges(changesByMeeting);
    if (failedDiffs.length) setError("دریافت فهرست فیلدهای اصلاح‌شده برای برخی درخواست‌ها ممکن نشد.");

    setLoading(false);
  }, [router, setError]);

  useEffect(() => {
    void load();
  }, [load]);

  useRealtimeRefresh(LIVE_TABLES, load);

  async function decide(id: string, decision: "approved" | "returned" | "rejected") {
    const reason = reasons[id]?.trim() || "";
    if (decision !== "approved" && !reason) {
      setError("برای بازگشت یا رد درخواست، درج دلیل الزامی است.");
      return;
    }

    setBusy(id);
    setError("");
    setMessage("");

    const { error: decisionError } = await createClient().rpc("review_meeting_request", {
      p_meeting_id: id,
      p_decision: decision,
      p_reason: reason || null,
    });

    if (decisionError) {
      setError(decisionError.message);
    } else {
      setMessage("تصمیم بررسی ثبت شد.");
      await load();
    }
    setBusy(null);
  }

  const pendingCount = useMemo(() => meetings.filter((meeting) => meeting.status === "pending_approval").length, [meetings]);
  const returnedCount = useMemo(() => meetings.filter((meeting) => meeting.status === "returned_for_revision").length, [meetings]);
  const correctedCount = useMemo(() => meetings.filter((meeting) => meeting.status === "revision_submitted").length, [meetings]);

  return (
    <main dir="rtl" className="min-h-screen bg-[#F6F8F5] px-4 py-6 text-[#1A3637] sm:px-6 sm:py-8">
      <div className="mx-auto max-w-6xl space-y-5">
        <header className="relative overflow-hidden rounded-[26px] border border-[#DDE8DF] bg-white p-5 shadow-[0_8px_28px_rgba(26,54,55,0.045)] sm:p-6">
          <div aria-hidden="true" className="pointer-events-none absolute -left-12 -top-16 size-44 rounded-full bg-[#EAF3ED] blur-3xl" />
          <div className="relative flex flex-wrap items-center justify-between gap-4">
            <div className="flex min-w-0 items-center gap-3">
              <span className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-[#EAF3ED] text-[#187A4F] ring-1 ring-[#187A4F]/10">
                <ShieldCheck size={23} strokeWidth={1.8} aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    aria-label="راهنمای بررسی درخواست‌های جلسه"
                    aria-expanded={helpOpen}
                    aria-controls="meeting-review-help"
                    onClick={() => setHelpOpen((open) => !open)}
                    className="flex size-10 shrink-0 items-center justify-center rounded-xl border border-[#DCE5DE] bg-white text-[#187A4F] transition-colors duration-200 hover:bg-[#F2F7F3] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#187A4F] focus-visible:ring-offset-2 motion-reduce:transition-none"
                  >
                    <CircleHelp size={19} aria-hidden="true" />
                  </button>
                  <h1 className="text-xl font-black tracking-tight sm:text-2xl">بررسی درخواست‌های جلسه</h1>
                </div>
              </div>
            </div>

            <div className="flex shrink-0 flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setShowStats((visible) => !visible)}
                aria-expanded={showStats}
                aria-controls="meeting-review-stats"
                className="inline-flex h-11 min-h-11 items-center justify-center gap-2 rounded-xl border border-[#1A3637] bg-transparent px-4 text-xs font-semibold text-[#1A3637] transition-[transform,box-shadow,background-color,border-color] duration-300 hover:-translate-y-0.5 hover:bg-[#F7FAF7] hover:shadow-[0_8px_18px_rgba(26,54,55,0.12)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1A3637] focus-visible:ring-offset-2 motion-reduce:transform-none motion-reduce:transition-none"
              >
                <BarChart3 size={16} aria-hidden="true" />
                آمار
                <ChevronDown size={14} aria-hidden="true" className={`transition-transform duration-200 ${showStats ? "rotate-180" : ""}`} />
              </button>
              <button
                type="button"
                onClick={() => { setLoading(true); void load(); }}
                disabled={loading}
                className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-[#DCE5DE] bg-white px-4 text-xs font-bold text-[#52675A] transition-colors duration-200 hover:bg-[#F2F7F3] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#187A4F] disabled:cursor-wait disabled:opacity-60 motion-reduce:transition-none"
              >
                <RotateCw size={15} aria-hidden="true" className={loading ? "animate-spin" : ""} />
                به‌روزرسانی
              </button>
            </div>
          </div>

          {helpOpen && (
            <p id="meeting-review-help" role="note" className="relative mt-4 rounded-xl border border-[#DCE8DF] bg-[#F5F9F5] px-4 py-3 text-xs leading-7 text-[#52645D]">
              همه مشخصات ثبت‌شده، اطلاعات مهمانان و بازه زمانی هر درخواست در این بخش قابل بررسی است.
            </p>
          )}
        </header>

        {showStats && (
          <section id="meeting-review-stats" aria-label="خلاصه درخواست‌ها" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {[
              { label: "کل درخواست‌ها", value: meetings.length, tone: "ink", icon: <FileText size={18} aria-hidden="true" /> },
              { label: "در انتظار تأیید", value: pendingCount, tone: "amber", icon: <Clock3 size={18} aria-hidden="true" /> },
              { label: "برگشت برای اصلاح", value: returnedCount, tone: "coral", icon: <RotateCcw size={18} aria-hidden="true" /> },
              { label: "اصلاح‌شده؛ آماده بررسی", value: correctedCount, tone: "green", icon: <Check size={18} aria-hidden="true" /> },
            ].map((item) => (
              <article key={item.label} className="flex min-w-0 items-center justify-between gap-3 rounded-2xl border border-[#E1E9E2] bg-white px-4 py-3.5 shadow-[0_4px_18px_rgba(26,54,55,0.025)]">
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-[#68756D]">{item.label}</p>
                  <p className="mt-1 text-xl font-black tabular-nums text-[#1A3637]">{item.value.toLocaleString("fa-IR")}</p>
                </div>
                <span className={`flex size-10 shrink-0 items-center justify-center rounded-xl ${
                  item.tone === "amber" ? "bg-amber-50 text-amber-700"
                    : item.tone === "coral" ? "bg-[#FFF0EA] text-[#C45C3C]"
                      : item.tone === "green" ? "bg-[#EAF3ED] text-[#187A4F]"
                        : "bg-[#EAF0F0] text-[#315B5D]"
                }`}>
                  {item.icon}
                </span>
              </article>
            ))}
          </section>
        )}

        {loading ? (
          <div className="rounded-2xl border border-[#E3EBE4] bg-white px-5 py-14 text-center text-sm text-[#818169]">
            در حال دریافت درخواست‌ها و سوابق گردش‌کار…
          </div>
        ) : meetings.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[#DCE5DE] bg-white px-5 py-14 text-center">
            <span className="mx-auto flex size-12 items-center justify-center rounded-2xl bg-[#EAF3ED] text-[#187A4F]"><FileText size={22} aria-hidden="true" /></span>
            <h2 className="mt-3 text-sm font-bold text-[#344C3D]">درخواستی برای بررسی وجود ندارد</h2>
            <p className="mt-1 text-xs leading-6 text-[#818169]">درخواست‌های تازه و اصلاح‌شده پس از ارسال در این بخش نمایش داده می‌شوند.</p>
          </div>
        ) : (
          <section aria-label="درخواست‌های قابل بررسی" className="space-y-4">
            {meetings.map((meeting) => {
              const meetingGuests = guests.filter((guest) => guest.meeting_id === meeting.id);
              const revisionTimelines = buildMeetingRevisionTimelines(meeting, statusHistory[meeting.id] || []);
              const changes = revisionChanges[meeting.id] || [];
              const isCorrected = meeting.status === "revision_submitted";

              return (
                <article key={meeting.id} className="overflow-hidden rounded-[24px] border border-[#E1E9E2] bg-white shadow-[0_7px_24px_rgba(26,54,55,0.035)]">
                  <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#E8EEE9] px-5 py-5 sm:px-6">
                    <div className="min-w-0">
                      <div className="mb-2 flex flex-wrap items-center gap-2">
                        <span className="text-[11px] font-semibold text-[#818C83]">ثبت درخواست: {formatCreatedAt(meeting.created_at)}</span>
                        {isCorrected && <span className="rounded-full bg-[#EAF3ED] px-2.5 py-1 text-[10px] font-bold text-[#187A4F]">ارسال مجدد</span>}
                      </div>
                      <h2 className="break-words text-base font-black leading-7 text-[#1A3637] sm:text-lg">{meeting.subject}</h2>
                    </div>
                    <span className={`h-fit shrink-0 rounded-full border px-3 py-1.5 text-[11px] font-bold ${statusTone[meeting.status] || "border-[#DCE5DE] bg-[#F6F8F5] text-[#52645D]"}`}>
                      {statuses[meeting.status] || "وضعیت نامشخص"}
                    </span>
                  </div>

                  {isCorrected && (
                    <section className="border-b border-[#E8EEE9] bg-[#F5FAF6] px-5 py-4 sm:px-6">
                      <div className="flex items-start gap-2.5">
                        <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg bg-[#E2F0E5] text-[#187A4F]">
                          <Check size={17} aria-hidden="true" />
                        </span>
                        <div className="min-w-0">
                          <p className="text-sm font-bold leading-6 text-[#187A4F]">اصلاحات ثبت‌کننده ارسال شده و این درخواست در انتظار بررسی مجدد است.</p>
                          <p className="mt-1 text-xs leading-6 text-[#68756D]">مواردی که در نسخه اصلاح‌شده تغییر کرده‌اند، در فهرست زیر با مقدار قبلی و مقدار جدید مشخص شده‌اند.</p>
                        </div>
                      </div>

                      <div className="mt-4">
                        <h3 className="mb-2 text-xs font-black text-[#344C3D]">موارد اصلاح‌شده</h3>
                        {changes.length ? (
                          <div className="grid gap-2 sm:grid-cols-2">
                            {changes.map((change, index) => (
                              <div key={change.field_key + "-" + index} className="min-w-0 rounded-xl border border-[#DDE9DF] bg-white p-3">
                                <p className="text-xs font-black text-[#1A3637]">{revisionFieldLabels[change.field_key] || change.field_key}</p>
                                <div className="mt-2 grid min-w-0 gap-2">
                                  <div className="min-w-0 rounded-lg bg-[#FFF6F2] px-3 py-2">
                                    <p className="text-[10px] font-bold text-[#A65A42]">مقدار قبلی</p>
                                    <p className="mt-1 break-words text-xs leading-6 text-[#795A50]">{formatRevisionValue(change.field_key, change.old_value)}</p>
                                  </div>
                                  <div className="min-w-0 rounded-lg bg-[#F1F8F2] px-3 py-2">
                                    <p className="text-[10px] font-bold text-[#187A4F]">مقدار اصلاح‌شده</p>
                                    <p className="mt-1 break-words text-xs leading-6 text-[#315D42]">{formatRevisionValue(change.field_key, change.new_value)}</p>
                                  </div>
                                </div>
                              </div>
                            ))}
                          </div>
                        ) : (
                          <p className="rounded-xl border border-[#DDE9DF] bg-white px-3 py-3 text-xs leading-6 text-[#68756D]">
                            اطلاعات جزئی تغییرات این نسخه در سوابق ثبت نشده است؛ مشخصات فعلی درخواست در ادامه قابل بررسی است.
                          </p>
                        )}
                      </div>
                    </section>
                  )}

                  <div className="grid gap-5 px-5 py-5 sm:px-6 lg:grid-cols-[minmax(0,1.15fr)_minmax(260px,0.85fr)]">
                    <div className="min-w-0 space-y-5">
                      <section>
                        <h3 className="mb-3 flex items-center gap-2 text-xs font-black text-[#344C3D]">
                          <CalendarDays size={16} className="text-[#187A4F]" aria-hidden="true" />
                          زمان و مکان جلسه
                        </h3>
                        <div className="grid gap-2 sm:grid-cols-2">
                          <div className="rounded-xl border border-[#E7EEE8] bg-[#FAFCFA] p-3">
                            <p className="text-[10px] font-bold text-[#818C83]">تاریخ جلسه</p>
                            <p className="mt-1.5 text-sm font-bold leading-6 text-[#1A3637]">{formatMeetingDate(meeting.meeting_date)}</p>
                          </div>
                          <div className="rounded-xl border border-[#E7EEE8] bg-[#FAFCFA] p-3">
                            <p className="text-[10px] font-bold text-[#818C83]">بازه زمانی</p>
                            <p className="mt-1.5 text-sm font-bold leading-6 text-[#1A3637]">{clock(meeting.start_time)} تا {clock(meeting.end_time)}</p>
                          </div>
                          <div className="rounded-xl border border-[#E7EEE8] bg-[#FAFCFA] p-3">
                            <p className="flex items-center gap-1.5 text-[10px] font-bold text-[#818C83]"><MapPin size={13} aria-hidden="true" /> مکان برگزاری</p>
                            <p className="mt-1.5 break-words text-sm font-bold leading-6 text-[#1A3637]">{meeting.location || "مکانی ثبت نشده است."}</p>
                          </div>
                          <div className="rounded-xl border border-[#E7EEE8] bg-[#FAFCFA] p-3">
                            <p className="flex items-center gap-1.5 text-[10px] font-bold text-[#818C83]"><Globe2 size={13} aria-hidden="true" /> انتشار عمومی</p>
                            <p className="mt-1.5 text-sm font-bold leading-6 text-[#1A3637]">{meeting.is_public ? "فعال" : "غیرفعال"}</p>
                          </div>
                        </div>
                      </section>

                      <section>
                        <h3 className="mb-2 flex items-center gap-2 text-xs font-black text-[#344C3D]">
                          <FileText size={16} className="text-[#187A4F]" aria-hidden="true" />
                          توضیحات و دستور جلسه
                        </h3>
                        <p className="whitespace-pre-wrap break-words rounded-xl border border-[#E7EEE8] bg-[#FAFCFA] p-4 text-sm leading-8 text-[#52645D]">
                          {meeting.description || "توضیحی برای این جلسه ثبت نشده است."}
                        </p>
                      </section>
                    </div>

                    <section className="min-w-0">
                      <h3 className="mb-3 flex items-center gap-2 text-xs font-black text-[#344C3D]">
                        <Users size={16} className="text-[#187A4F]" aria-hidden="true" />
                        مهمانان جلسه
                        <span className="rounded-full bg-[#EAF3ED] px-2 py-0.5 text-[10px] font-bold text-[#187A4F]">{meetingGuests.length.toLocaleString("fa-IR")}</span>
                      </h3>
                      {meetingGuests.length === 0 ? (
                        <p className="rounded-xl border border-dashed border-[#E1E9E2] bg-[#FAFCFA] p-4 text-xs leading-6 text-[#818169]">مهمانی برای این جلسه ثبت نشده است.</p>
                      ) : (
                        <div className="space-y-2">
                          {meetingGuests.map((guest, index) => (
                            <div key={meeting.id + "-" + index} className="rounded-xl border border-[#E7EEE8] bg-[#FAFCFA] p-3">
                              <p className="break-words text-sm font-bold text-[#1A3637]">{guest.guest_name}</p>
                              {(guest.organization || guest.position || guest.contact_info) && (
                                <p className="mt-1 break-words text-xs leading-6 text-[#718078]">
                                  {[guest.organization, guest.position, guest.contact_info].filter(Boolean).join(" · ")}
                                </p>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </section>
                  </div>

                  {returnReasons[meeting.id] && (
                    <div className="mx-5 mb-4 rounded-xl border border-[#E9D4C7] bg-[#FFF8F3] p-4 text-xs leading-7 text-[#8D503A] sm:mx-6">
                      <p className="font-black">آخرین دلیل بازگشت برای اصلاح</p>
                      <p className="mt-1 break-words">{returnReasons[meeting.id]}</p>
                    </div>
                  )}

                  <section className="border-t border-[#E8EEE9] bg-[#FBFCFA] px-5 py-5 sm:px-6">
                    <h3 className="text-xs font-black text-[#344C3D]">تصمیم بررسی</h3>
                    <label className="mt-3 block text-xs font-bold text-[#52645D]">
                      دلیل بازگشت یا رد درخواست
                      <span className="mr-1 font-normal text-[#818169]">(برای تأیید لازم نیست)</span>
                      <textarea
                        rows={2}
                        value={reasons[meeting.id] || ""}
                        onChange={(event) => setReasons((current) => ({ ...current, [meeting.id]: event.target.value }))}
                        placeholder="دلیل تصمیم را بنویسید…"
                        className="mt-2 min-h-24 w-full rounded-xl border border-[#DCE5DE] bg-white px-4 py-3 text-base font-normal leading-7 text-[#1A3637] outline-none transition focus:border-[#187A4F] focus:ring-4 focus:ring-[#187A4F]/10 sm:text-sm"
                      />
                    </label>

                    <div className="mt-4 flex flex-wrap gap-2 border-b border-[#E7EEE8] pb-5">
                      <button
                        type="button"
                        disabled={busy === meeting.id}
                        onClick={() => void decide(meeting.id, "approved")}
                        className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-[#187A4F] px-4 text-xs font-bold text-white transition-colors duration-200 hover:bg-[#126641] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#187A4F] focus-visible:ring-offset-2 disabled:cursor-wait disabled:opacity-50 motion-reduce:transition-none"
                      >
                        <Check size={15} aria-hidden="true" />
                        تأیید و برنامه‌ریزی
                      </button>
                      <button
                        type="button"
                        disabled={busy === meeting.id}
                        onClick={() => void decide(meeting.id, "returned")}
                        className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-[#DCE5DE] bg-white px-4 text-xs font-bold text-[#52675A] transition-colors duration-200 hover:bg-[#F2F7F3] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#187A4F] disabled:opacity-50 motion-reduce:transition-none"
                      >
                        <RotateCcw size={15} aria-hidden="true" />
                        بازگشت برای اصلاح
                      </button>
                      <button
                        type="button"
                        disabled={busy === meeting.id}
                        onClick={() => void decide(meeting.id, "rejected")}
                        className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-[#F2D2C8] bg-white px-4 text-xs font-bold text-[#C34D32] transition-colors duration-200 hover:bg-[#FFF1EB] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C34D32] disabled:opacity-50 motion-reduce:transition-none"
                      >
                        <XCircle size={15} aria-hidden="true" />
                        رد درخواست
                      </button>
                    </div>

                    <div className="mt-4 space-y-4">
                      {revisionTimelines.map((timeline, index) => (
                        <section key={meeting.id + "-revision-" + index} className="rounded-xl border border-[#E7EEE8] bg-white p-3 sm:p-4">
                          <h3 className="mb-3 text-xs font-black text-[#344C3D]">{timeline.label}</h3>
                          <Timeline items={timeline.items} activeIndex={timeline.items.length - 1} />
                        </section>
                      ))}
                    </div>
                  </section>
                </article>
              );
            })}
          </section>
        )}
      </div>
    </main>
  );
}
