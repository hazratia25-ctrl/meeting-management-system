"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { ArrowLeft, CalendarDays, CalendarClock, Clock3 } from "lucide-react";
import Marquee from "@/components/marquee";

type PublicMeeting = {
  id: string;
  meeting_date: string;
  start_time: string;
  subject: string;
  status: string;
};

const fa = new Intl.NumberFormat("fa-IR");
const time = new Intl.DateTimeFormat("fa-IR", {
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
  timeZone: "Asia/Tehran",
});
const date = new Intl.DateTimeFormat("fa-IR-u-ca-persian", {
  day: "numeric",
  month: "long",
  timeZone: "UTC",
});

function instant(item: PublicMeeting) {
  const hm = item.start_time.length === 5 ? item.start_time + ":00" : item.start_time.slice(0, 8);
  return new Date(item.meeting_date + "T" + hm + "+03:30");
}
function todayKey() {
  const parts = new Intl.DateTimeFormat("en", {
    timeZone: "Asia/Tehran", year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(new Date());
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
}
function statusLabel(status: string) {
  return status === "in_progress" ? "در حال برگزاری"
    : status === "postponed" ? "به تعویق افتاده"
    : status === "completed" ? "برگزارشده" : "برنامه‌ریزی‌شده";
}
function statusClasses(status: string) {
  return status === "in_progress" ? "border-[#B9DCC5] bg-[#E7F4EA] text-[#187A4F]"
    : status === "postponed" ? "border-[#F2CFC4] bg-[#FFF0EA] text-[#C45A3C]"
    : status === "completed" ? "border-[#DDE3E0] bg-[#F0F3F1] text-[#68756D]"
    : "border-[#D7E3F3] bg-[#EEF4FC] text-[#426B9A]";
}

export default function PublicHeroDashboard() {
  const [meetings, setMeetings] = useState<PublicMeeting[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const refreshInFlight = useRef(false);
  const refreshPending = useRef(false);

  const refresh = useCallback(async () => {
    if (refreshInFlight.current) { refreshPending.current = true; return; }
    refreshInFlight.current = true;
    try {
      const { data, error } = await createClient().rpc("get_public_calendar_meetings");
      if (error) {
        setFailed(true);
        setLoading(false);
        return;
      }
      setMeetings((data ?? []) as PublicMeeting[]);
      setFailed(false);
      setLoading(false);
    } finally {
      refreshInFlight.current = false;
      if (refreshPending.current) {
        refreshPending.current = false;
        void refresh();
      }
    }
  }, []);

  useEffect(() => {
    const supabase = createClient();
    void refresh();
    const channel = supabase
      .channel("public-calendar")
      .on("broadcast", { event: "calendar_changed" }, () => void refresh())
      .subscribe();
    const timer = window.setInterval(() => void refresh(), 60_000);
    const onFocus = () => void refresh();
    window.addEventListener("focus", onFocus);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", onFocus);
      void supabase.removeChannel(channel);
    };
  }, [refresh]);

  const upcoming = useMemo(() => {
    const now = Date.now();
    return meetings
      .map((meeting) => ({ ...meeting, at: instant(meeting) }))
      .filter((meeting) => meeting.at.getTime() >= now && meeting.status !== "completed")
      .sort((a, b) => a.at.getTime() - b.at.getTime());
  }, [meetings]);
  const todayCount = meetings.filter((meeting) => meeting.meeting_date === todayKey()).length;
  const next = upcoming[0];

  function openDate(day: string) {
    window.dispatchEvent(new CustomEvent("public-calendar-select-date", { detail: day }));
    document.getElementById("public-calendar")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  return (
    <div className="relative mx-auto w-full max-w-[31rem]">
      <div className="absolute -inset-4 rotate-[3deg] rounded-[2.4rem] border border-[#DCE8DF] bg-[#F0F6F1]" />
      <div className="relative overflow-hidden rounded-[2rem] border border-[#D8E5DC] bg-white p-5 shadow-xl shadow-[#1A3537]/[0.09] sm:p-7">
        <div className="flex items-center justify-between gap-3 border-b border-[#E6EEE8] pb-5">
          <div>
            <p className="text-xs font-medium text-[#818169]">تقویم عمومی جلسات</p>
            <h2 className="mt-1 text-lg font-black text-[#1A3537]">نمای سریع برنامه‌ها</h2>
          </div>
          <span className="inline-flex items-center gap-2 rounded-full border border-[#DCE8DF] bg-[#F2F7F3] px-3 py-2 text-[11px] font-bold text-[#17794F]">
            <span className={`h-2 w-2 rounded-full ${failed ? "bg-[#F36241]" : "bg-[#17794F]"}`} />
            {failed ? "عدم اتصال" : loading ? "در حال دریافت" : "به‌روز"}
          </span>
        </div>

        <div className="mt-5 grid grid-cols-2 gap-3">
          <button type="button" onClick={() => document.getElementById("public-calendar")?.scrollIntoView({ behavior: "smooth" })} className="rounded-2xl border border-[#DCE8DF] bg-[#F2F7F3] p-4 text-start transition hover:border-[#17794F]/50 hover:bg-[#EAF3EC]">
            <span className="block text-xs text-[#68756D]">جلسات اعلام‌شده</span>
            <strong className="mt-2 block text-3xl font-black tabular-nums text-[#1A3537]">{loading ? "…" : failed ? "—" : fa.format(meetings.length)}</strong>
            <span className="mt-1 block text-[10px] text-[#17794F]">مشاهده در تقویم ←</span>
          </button>
          <button type="button" onClick={() => openDate(todayKey())} className="rounded-2xl border border-[#F0DDD5] bg-[#FFF4EF] p-4 text-start transition hover:border-[#F36241]/50 hover:bg-[#FDEBE4]">
            <span className="block text-xs text-[#A65A46]">جلسات امروز</span>
            <strong className="mt-2 block text-3xl font-black tabular-nums text-[#1A3537]">{loading ? "…" : failed ? "—" : fa.format(todayCount)}</strong>
            <span className="mt-1 block text-[10px] text-[#C45A3C]">برنامه امروز ←</span>
          </button>
        </div>

        <section className="relative mt-4 overflow-hidden rounded-[1.4rem] border border-[#D7E6DB] bg-gradient-to-br from-[#F5FAF6] via-white to-[#F0F7F2] p-4 shadow-[0_8px_24px_rgba(26,53,55,0.055)] sm:p-5" aria-label="نزدیک‌ترین جلسه">
          <span aria-hidden="true" className="pointer-events-none absolute -left-8 -top-10 h-28 w-28 rounded-full bg-[#DDEEE2]/70 blur-2xl" />
          <div className="relative flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#E3F0E7] text-[#187A4F]" aria-hidden="true"><CalendarClock size={19} strokeWidth={1.9} /></span>
              <div>
                <span className="block text-sm font-black text-[#1A3537]">نزدیک‌ترین جلسه</span>
                <span className="mt-0.5 block text-[10px] text-[#7A8980]">برنامه پیشِ‌رو</span>
              </div>
            </div>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#DCE8DF] bg-white/90 px-2.5 py-1.5 text-[10px] font-bold text-[#68756D]">
              <span className={`h-1.5 w-1.5 rounded-full ${failed ? "bg-[#F36241]" : "bg-[#187A4F]"}`} />
              {failed ? "عدم اتصال" : loading ? "در حال دریافت" : "به‌روز"}
            </span>
          </div>
          {loading ? (
            <div className="relative mt-4 h-[5.2rem] animate-pulse rounded-2xl bg-[#EAF3ED]" />
          ) : failed ? (
            <p className="relative mt-4 rounded-xl border border-[#F0DDD5] bg-[#FFF6F2] px-3 py-4 text-xs leading-6 text-[#A65A46]">دریافت برنامه‌های عمومی ممکن نیست.</p>
          ) : next ? (
            <button type="button" onClick={() => openDate(next.meeting_date)} className="group relative mt-4 flex min-h-[4.5rem] w-full items-center gap-2 rounded-2xl border border-[#E0EBE3] bg-white/90 px-2.5 py-3 text-start shadow-sm transition duration-200 hover:-translate-y-0.5 hover:border-[#B8D5C1] hover:shadow-md focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#187A4F]/15 motion-reduce:transform-none sm:gap-3 sm:px-3.5">
              <span className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-[#F0F6F1] px-2 py-2 text-[10px] font-bold text-[#426B50] sm:px-2.5">
                <CalendarDays size={14} aria-hidden="true" />
                <span className="whitespace-nowrap text-[11px] sm:text-xs">{date.format(new Date(next.meeting_date + "T12:00:00Z"))}</span>
              </span>
              <span className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-[#187A4F] px-2 py-2 text-[11px] font-black tabular-nums text-white sm:px-2.5" dir="ltr">
                <Clock3 size={13} aria-hidden="true" />
                {time.format(next.at)}
              </span>
              <span className="flex min-w-0 flex-1 items-center gap-1.5 sm:gap-2">
                <Marquee text={next.subject} className="min-w-0 flex-1 text-xs font-black text-[#1A3537] sm:text-sm" />
                <span className={`inline-flex shrink-0 items-center whitespace-nowrap rounded-full border px-2 py-1 text-[9px] font-extrabold sm:text-[10px] ${statusClasses(next.status)}`}>
                  {statusLabel(next.status)}
                </span>
              </span>
              <ArrowLeft size={17} aria-hidden="true" className="shrink-0 text-[#187A4F] transition-transform group-hover:-translate-x-1" />
            </button>
          ) : (
            <p className="relative mt-4 rounded-2xl border border-dashed border-[#D4E2D8] bg-white/75 px-3 py-5 text-center text-xs leading-6 text-[#68756D]">در حال حاضر جلسه عمومی آینده‌ای اعلام نشده است.</p>
          )}
        </section>

        <button type="button" onClick={() => document.getElementById("public-calendar")?.scrollIntoView({ behavior: "smooth", block: "start" })} className="group mt-4 flex min-h-12 w-full items-center justify-center gap-3 rounded-2xl border border-[#1A3537] bg-[#1A3537] px-5 py-3.5 text-sm font-black text-white shadow-[0_10px_22px_rgba(26,53,55,0.16)] transition duration-200 hover:-translate-y-0.5 hover:bg-[#24484A] hover:shadow-[0_14px_26px_rgba(26,53,55,0.2)] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#1A3537]/20 motion-reduce:transform-none">
          <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-white/10" aria-hidden="true"><CalendarDays size={17} strokeWidth={1.9} /></span>
          <span>مشاهده تقویم کامل جلسات</span>
          <ArrowLeft size={17} aria-hidden="true" className="transition-transform group-hover:-translate-x-1" />
        </button>
      </div>
    </div>
  );
}
