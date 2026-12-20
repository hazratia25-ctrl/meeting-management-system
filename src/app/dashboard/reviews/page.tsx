"use client";

import { useAlertMessages } from "@/components/system-alerts";
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { useRealtimeRefresh } from "@/hooks/use-realtime-refresh";
import { CalendarDays, Clock3, MapPin, Users, Globe2, FileText, RotateCw } from "lucide-react";

const LIVE_TABLES = ["meetings", "meeting_guests", "meeting_reviews"] as const;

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

function formatMeetingDate(value: string) {
  return new Intl.DateTimeFormat("fa-IR-u-ca-persian", {
    dateStyle: "full",
    timeZone: "Asia/Tehran",
  }).format(new Date(value + "T12:00:00"));
}

function formatCreatedAt(value: string) {
  return new Intl.DateTimeFormat("fa-IR", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Tehran",
  }).format(new Date(value));
}

function clock(value: string | null) {
  return value ? value.slice(0, 5) : "ثبت نشده";
}

export default function MeetingReviewsPage() {
  const router = useRouter();
  const [meetings, setMeetings] = useState<Meeting[]>([]);
  const [guests, setGuests] = useState<Guest[]>([]);
  const [returnReasons, setReturnReasons] = useState<Record<string, string>>({});
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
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
      setError("دریافت درخواست‌های جلسه با خطا مواجه شد.");
      setLoading(false);
      return;
    }

    const rows = (data || []) as Meeting[];
    setMeetings(rows);
    const ids = rows.map((item) => item.id);

    if (ids.length) {
      const [guestResult, reviewResult] = await Promise.all([
        supabase.from("meeting_guests")
          .select("meeting_id,guest_name,organization,position,contact_info")
          .in("meeting_id", ids)
          .order("created_at", { ascending: true }),
        supabase.from("meeting_reviews")
          .select("meeting_id,decision,reason,reviewed_at")
          .in("meeting_id", ids)
          .order("reviewed_at", { ascending: false }),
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
    } else {
      setGuests([]);
      setReturnReasons({});
    }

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

  return (
    <main dir="rtl" className="min-h-screen bg-[#F7F9F7] px-4 py-6 text-[#1A3637] sm:px-6 sm:py-8">
      <div className="mx-auto max-w-6xl">
        <header className="flex flex-wrap items-end justify-between gap-3 rounded-2xl border border-[#E3EBE4] bg-white p-5 shadow-[0_5px_22px_rgba(26,54,55,0.035)]">
          <div>
            <p className="text-xs font-bold text-[#187A4F]">گردش‌کار جلسات</p>
            <h1 className="mt-2 text-xl font-black sm:text-2xl">بررسی درخواست‌های جلسه</h1>
            <p className="mt-2 text-xs leading-6 text-[#718078]">همه مشخصات ثبت‌شده، اطلاعات مهمانان و بازه زمانی هر درخواست در این بخش قابل بررسی است.</p>
          </div>
          <button type="button" onClick={() => { setLoading(true); void load(); }} className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-[#DCE5DE] bg-white px-4 text-xs font-bold text-[#52675A] transition hover:bg-[#F2F7F3] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#187A4F]">
            <RotateCw size={15} aria-hidden="true" />
            به‌روزرسانی
          </button>
        </header>

        {loading ? (
          <p className="py-12 text-center text-sm text-[#818169]">در حال بارگذاری درخواست‌ها…</p>
        ) : meetings.length === 0 ? (
          <div className="mt-7 rounded-2xl border border-dashed border-[#DCE5DE] bg-white p-12 text-center text-sm text-[#818169]">
            درخواست جلسه‌ای برای بررسی وجود ندارد.
          </div>
        ) : (
          <div className="mt-6 space-y-5">
            {meetings.map((meeting) => {
              const meetingGuests = guests.filter((guest) => guest.meeting_id === meeting.id);
              return (
                <article key={meeting.id} className="rounded-2xl border border-[#E3EBE4] bg-white p-5 shadow-[0_5px_22px_rgba(26,54,55,0.035)] sm:p-7">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h2 className="break-words text-lg font-black text-[#1A3637]">{meeting.subject}</h2>
                      <p className="mt-2 text-xs text-[#818169]">ثبت درخواست: {formatCreatedAt(meeting.created_at)}</p>
                    </div>
                    <span className="h-fit shrink-0 rounded-full bg-[#EEEFE3] px-3 py-1.5 text-xs font-bold text-[#17794F]">
                      {statuses[meeting.status] || "وضعیت نامشخص"}
                    </span>
                  </div>

                  {meeting.status === "revision_submitted" && (
                    <div className="mt-4 rounded-xl border border-[#CFE0D3] bg-[#F2F8F3] p-3 text-xs leading-6 text-[#187A4F]">
                      اصلاحات ثبت‌کننده ارسال شده و این درخواست در انتظار بررسی مجدد است.
                    </div>
                  )}

                  <section className="mt-5 grid gap-3 rounded-xl border border-[#E7EEE8] bg-[#FAFCFA] p-4 sm:grid-cols-2">
                    <div className="flex items-start gap-2.5">
                      <CalendarDays size={17} className="mt-0.5 shrink-0 text-[#187A4F]" aria-hidden="true" />
                      <div><p className="text-[11px] font-bold text-[#78857C]">تاریخ جلسه</p><p className="mt-1 text-sm font-semibold">{formatMeetingDate(meeting.meeting_date)}</p></div>
                    </div>
                    <div className="flex items-start gap-2.5">
                      <Clock3 size={17} className="mt-0.5 shrink-0 text-[#187A4F]" aria-hidden="true" />
                      <div><p className="text-[11px] font-bold text-[#78857C]">بازه زمانی</p><p className="mt-1 text-sm font-semibold">{clock(meeting.start_time)} تا {clock(meeting.end_time)}</p></div>
                    </div>
                    <div className="flex items-start gap-2.5">
                      <MapPin size={17} className="mt-0.5 shrink-0 text-[#187A4F]" aria-hidden="true" />
                      <div><p className="text-[11px] font-bold text-[#78857C]">مکان برگزاری</p><p className="mt-1 text-sm font-semibold">{meeting.location || "مکانی ثبت نشده است."}</p></div>
                    </div>
                    <div className="flex items-start gap-2.5">
                      <Globe2 size={17} className="mt-0.5 shrink-0 text-[#187A4F]" aria-hidden="true" />
                      <div><p className="text-[11px] font-bold text-[#78857C]">انتشار عمومی</p><p className="mt-1 text-sm font-semibold">{meeting.is_public ? "فعال؛ پس از تأیید در تقویم عمومی نمایش داده می‌شود." : "غیرفعال"}</p></div>
                    </div>
                  </section>

                  <section className="mt-5">
                    <div className="flex items-center gap-2">
                      <FileText size={16} className="text-[#187A4F]" aria-hidden="true" />
                      <h3 className="text-sm font-bold text-[#344C3D]">توضیحات و دستور جلسه</h3>
                    </div>
                    <p className="mt-2 whitespace-pre-wrap rounded-xl bg-[#FAFCFA] p-4 text-sm leading-8 text-[#52645D]">
                      {meeting.description || "توضیحی برای این جلسه ثبت نشده است."}
                    </p>
                  </section>

                  <section className="mt-5">
                    <div className="flex items-center gap-2">
                      <Users size={16} className="text-[#187A4F]" aria-hidden="true" />
                      <h3 className="text-sm font-bold text-[#344C3D]">مهمانان جلسه</h3>
                    </div>
                    {meetingGuests.length === 0 ? (
                      <p className="mt-2 rounded-xl bg-[#FAFCFA] p-4 text-xs text-[#818169]">مهمانی برای این جلسه ثبت نشده است.</p>
                    ) : (
                      <div className="mt-2 grid gap-2 sm:grid-cols-2">
                        {meetingGuests.map((guest, index) => (
                          <div key={meeting.id + "-" + index} className="rounded-xl border border-[#E7EEE8] bg-[#FAFCFA] p-3">
                            <p className="text-sm font-bold text-[#1A3637]">{guest.guest_name}</p>
                            {(guest.organization || guest.position || guest.contact_info) && (
                              <p className="mt-1 text-xs leading-6 text-[#718078]">
                                {[guest.organization, guest.position, guest.contact_info].filter(Boolean).join(" · ")}
                              </p>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </section>

                  {returnReasons[meeting.id] && (
                    <div className="mt-5 rounded-xl border border-[#E9D4C7] bg-[#FFF8F3] p-4 text-sm leading-7 text-[#8D503A]">
                      <p className="font-bold">دلیل بازگشت قبلی</p>
                      <p className="mt-1">{returnReasons[meeting.id]}</p>
                    </div>
                  )}

                  <label className="mt-6 block text-sm font-bold text-[#344C3D]">
                    دلیل بازگشت یا رد درخواست
                    <span className="mr-1 text-xs font-normal text-[#818169]">(برای تأیید لازم نیست)</span>
                    <textarea
                      rows={2}
                      value={reasons[meeting.id] || ""}
                      onChange={(event) => setReasons((current) => ({ ...current, [meeting.id]: event.target.value }))}
                      className="mt-2 w-full rounded-xl border border-[#DCE5DE] bg-white px-4 py-3 text-sm font-normal outline-none transition focus:border-[#187A4F] focus:ring-4 focus:ring-[#187A4F]/10"
                    />
                  </label>

                  <div className="mt-4 flex flex-wrap gap-3 border-t border-[#E7EEE8] pt-4">
                    <button type="button" disabled={busy === meeting.id} onClick={() => void decide(meeting.id, "approved")} className="min-h-11 rounded-xl bg-[#187A4F] px-5 text-sm font-bold text-white transition hover:bg-[#126641] disabled:opacity-50">تأیید و برنامه‌ریزی</button>
                    <button type="button" disabled={busy === meeting.id} onClick={() => void decide(meeting.id, "returned")} className="min-h-11 rounded-xl border border-[#DCE5DE] px-5 text-sm font-bold text-[#52675A] transition hover:bg-[#F2F7F3] disabled:opacity-50">بازگشت برای اصلاح</button>
                    <button type="button" disabled={busy === meeting.id} onClick={() => void decide(meeting.id, "rejected")} className="min-h-11 rounded-xl border border-[#F2D2C8] px-5 text-sm font-bold text-[#C34D32] transition hover:bg-[#FFF1EB] disabled:opacity-50">رد درخواست</button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>
    </main>
  );
}
