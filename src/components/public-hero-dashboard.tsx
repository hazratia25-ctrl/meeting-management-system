"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";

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

        <div className="mt-4 rounded-2xl border border-[#DCE8DF] bg-white p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-[#1A3537]">نزدیک‌ترین جلسه</span>
            <span className="text-[10px] text-[#818169]">به‌روزرسانی خودکار</span>
          </div>
          {loading ? (
            <div className="mt-4 h-14 animate-pulse rounded-xl bg-[#F2F7F3]" />
          ) : failed ? (
            <p className="mt-3 text-xs leading-6 text-[#A65A46]">دریافت برنامه‌های عمومی ممکن نیست.</p>
          ) : next ? (
            <button type="button" onClick={() => openDate(next.meeting_date)} className="mt-3 flex w-full items-center justify-between gap-3 rounded-xl bg-[#F6F8F5] p-3 text-start transition hover:bg-[#EDF4EE]">
              <span className="min-w-0">
                <strong className="block truncate text-sm text-[#1A3537]">{next.subject}</strong>
                <span className="mt-1 block text-[11px] text-[#68756D]">{date.format(new Date(next.meeting_date + "T12:00:00Z"))} · {statusLabel(next.status)}</span>
              </span>
              <span className="shrink-0 rounded-lg bg-[#17794F] px-3 py-2 text-sm font-bold text-white" dir="ltr">{time.format(next.at)}</span>
            </button>
          ) : (
            <p className="mt-3 rounded-xl bg-[#F6F8F5] px-3 py-4 text-center text-xs text-[#68756D]">در حال حاضر جلسه عمومی آینده‌ای اعلام نشده است.</p>
          )}
        </div>

        <button type="button" onClick={() => document.getElementById("public-calendar")?.scrollIntoView({ behavior: "smooth" })} className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl bg-[#1A3537] px-4 py-3 text-xs font-bold text-white transition hover:bg-[#24484A]">
          مشاهده تقویم کامل جلسات
          <span aria-hidden="true">←</span>
        </button>
      </div>
    </div>
  );
}
