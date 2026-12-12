"use client";

import { useAlertMessages } from "@/components/system-alerts";
import { useEffect, useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { CalendarProvider } from "@/components/calendar/calendar-core";
import { MonthView } from "@/components/calendar/month-view";
import { dayKey, type CalendarEvent } from "@/lib/calendar-utils";

type PublicMeeting = {
  id: string;
  meeting_date: string;
  start_time: string;
  subject: string;
  status: string;
};
type Contact = {
  id: string;
  display_name: string;
  avatar_path: string | null;
  phone: string | null;
  internal_extension: string | null;
  eitaa_id: string | null;
};
type PublicInfoProps = { section?: "calendar" | "contacts" | "all" };

const persianNumber = new Intl.NumberFormat("fa-IR");
const tehranTime = new Intl.DateTimeFormat("fa-IR", {
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
  timeZone: "Asia/Tehran",
});

function dateFromKey(value: string) {
  const [year, month, day] = value.split("-").map(Number);
  return new Date(year, month - 1, day, 12, 0, 0);
}

function todayTehran() {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Tehran",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

function persianLongDate(value: string) {
  return new Intl.DateTimeFormat("fa-IR-u-ca-persian", {
    dateStyle: "full",
    timeZone: "UTC",
  }).format(dateFromKey(value));
}

function meetingInstant(meeting: PublicMeeting) {
  const time = meeting.start_time.length === 5
    ? meeting.start_time + ":00"
    : meeting.start_time.slice(0, 8);
  return new Date(meeting.meeting_date + "T" + time + "+03:30");
}

function statusLabel(status: string) {
  const labels: Record<string, string> = {
    scheduled: "برنامه‌ریزی‌شده",
    in_progress: "در حال برگزاری",
    postponed: "به تعویق افتاده",
    completed: "برگزارشده",
  };
  return labels[status] ?? "جلسه";
}

function statusTone(status: string) {
  if (status === "in_progress") return "bg-[#FFF0E9] text-[#D85C3D]";
  if (status === "completed") return "bg-[#ECEEE7] text-[#686E58]";
  if (status === "postponed") return "bg-[#F5F1E5] text-[#82754E]";
  return "bg-[#E8F2EA] text-[#17794F]";
}

export default function PublicInfo({ section = "all" }: PublicInfoProps) {
  const [selected, setSelected] = useState(todayTehran);
  const [visibleMonth, setVisibleMonth] = useState(() => dateFromKey(todayTehran()));
  const [meetings, setMeetings] = useState<PublicMeeting[]>([]);
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [loading, setLoading] = useState(true);
  const { error: loadError, setError: setLoadError } = useAlertMessages();

  useEffect(() => {
    const supabase = createClient();
    let alive = true;
    let firstLoad = true;
    let requestInFlight = false;
    let refreshPending = false;

    const load = async () => {
      if (requestInFlight) { refreshPending = true; return; }
      requestInFlight = true;
      try {
        if (section !== "contacts") {
          const { data, error } = await supabase.rpc("get_public_calendar_meetings");
          if (error) throw error;
          if (alive) setMeetings((data || []) as PublicMeeting[]);
        }
        if (section !== "calendar") {
          const { data, error } = await supabase
            .from("public_contacts")
            .select("id,display_name,avatar_path,phone,internal_extension,eitaa_id")
            .eq("is_published", true)
            .order("display_name");
          if (error) throw error;
          if (alive) setContacts((data || []) as Contact[]);
        }
        if (alive && firstLoad) setLoadError("");
      } catch {
        if (alive && firstLoad) setLoadError("دریافت اطلاعات عمومی در حال حاضر ممکن نیست.");
      } finally {
        if (alive && firstLoad) setLoading(false);
        firstLoad = false;
        requestInFlight = false;
        if (refreshPending && alive) { refreshPending = false; void load(); }
      }
    };

    void load();
    const channel = supabase
      .channel("public-calendar")
      .on("broadcast", { event: "calendar_changed" }, () => void load())
      .subscribe();
    const refresh = window.setInterval(() => void load(), 60_000);
    const onFocus = () => void load();
    window.addEventListener("focus", onFocus);

    return () => {
      alive = false;
      window.clearInterval(refresh);
      window.removeEventListener("focus", onFocus);
      void supabase.removeChannel(channel);
    };
  }, [section, setLoadError]);

  useEffect(() => {
    const selectPublicDay = (event: Event) => {
      const key = (event as CustomEvent<string>).detail;
      if (!key || !/^\d{4}-\d{2}-\d{2}$/.test(key)) return;
      const chosen = dateFromKey(key);
      setSelected(key);
      setVisibleMonth(chosen);
    };
    window.addEventListener("public-calendar-select-date", selectPublicDay);
    return () => window.removeEventListener("public-calendar-select-date", selectPublicDay);
  }, []);

  const selectedMeetings = useMemo(
    () => meetings.filter((meeting) => meeting.meeting_date === selected),
    [meetings, selected],
  );

  const calendarEvents = useMemo<CalendarEvent[]>(() => meetings.map((meeting) => {
    const start = meetingInstant(meeting);
    return {
      id: meeting.id,
      title: meeting.subject,
      start,
      end: new Date(start.getTime() + 45 * 60 * 1000),
      allDay: false,
      color: meeting.status === "in_progress"
        ? "#F36241"
        : meeting.status === "completed"
          ? "#818169"
          : meeting.status === "postponed"
            ? "#A28A4D"
            : "#17794F",
    };
  }), [meetings]);

  function chooseDate(date: Date) {
    setSelected(dayKey(date));
    setVisibleMonth(new Date(date.getFullYear(), date.getMonth(), date.getDate()));
  }

  return (
    <>
      {(section === "calendar" || section === "all") && (
        <section id="public-calendar" className="scroll-mt-6 bg-white px-2 py-12 sm:px-4 sm:py-16 lg:px-10">
          <div className="mx-auto max-w-[1440px]">
            <div className="mb-7 max-w-3xl">
              <p className="text-sm font-bold text-[#17794F]">تقویم عمومی</p>
              <h2 className="mt-2 text-2xl font-black text-[#1A3537] sm:text-3xl">جلسات و برنامه‌های اعلام‌شده</h2>
              <p className="mt-3 text-sm leading-8 text-[#6B7280]">
                جلسه‌هایی که گزینه انتشار عمومی آن‌ها فعال شده و در سامانه تأیید شده‌اند، در این تقویم نمایش داده می‌شوند. فقط موضوع، تاریخ، ساعت و وضعیت جلسه قابل مشاهده است.
              </p>
            </div>

            <div className="grid min-w-0 grid-cols-1 items-start gap-4 sm:gap-6 lg:grid-cols-[minmax(0,1.5fr)_minmax(17rem,.8fr)] xl:grid-cols-[minmax(0,1.55fr)_minmax(19rem,.8fr)]">
              <div className="w-full min-w-0 max-w-full overflow-hidden rounded-3xl border-2 border-[#D5E3D9] bg-[#FCFEFC] p-3 shadow-md ring-1 ring-[#1A3537]/[0.04] sm:p-5 lg:p-6">
                <div className="mb-3 flex min-w-0 flex-wrap items-center justify-between gap-2 sm:mb-4 sm:gap-3">
                  <h3 className="font-black text-[#1A3537]">تقویم شمسی جلسات</h3>
                  <span className="max-w-full rounded-full border border-[#DCE8DF] bg-[#F2F7F3] px-2 py-1 text-[10px] font-bold text-[#17794F] sm:px-3 sm:text-[11px]">منطقه زمانی تهران</span>
                </div>
                <div className="min-w-0 rounded-2xl border border-[#E0EAE3] bg-white p-2 sm:p-3">
                <CalendarProvider timeZone="Asia/Tehran" secondary={null} weekend={[6]}>
                  <MonthView
                    events={calendarEvents}
                    month={visibleMonth}
                    onMonthChange={setVisibleMonth}
                    selected={selected}
                    onDayClick={(date) => chooseDate(date)}
                    maxLanes={0}
                    showEvents={false}
                    fixedWeeks
                    toolbar
                  />
                </CalendarProvider>
                </div>
                <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-[#E5ECE6] pt-3 text-xs text-[#818169]">
                  <span className="flex flex-wrap items-center gap-3">
                    <span><span className="ml-1 inline-block h-2 w-2 rounded-full bg-[#17794F]" />جلسه برنامه‌ریزی‌شده</span>
                    <span><span className="ml-1 inline-block h-2 w-2 rounded-full bg-[#F36241]" />در حال برگزاری</span>
                  </span>
                  <button type="button" onClick={() => chooseDate(dateFromKey(todayTehran()))} className="font-bold text-[#17794F] hover:text-[#125f3e]">رفتن به امروز</button>
                </div>
              </div>

              <aside className="rounded-3xl border border-[#D8E6DC] bg-[#F2F7F3] p-5 shadow-sm sm:p-7">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="font-black text-[#1A3537]">جلسات این روز</h3>
                    <p className="mt-1 text-xs text-[#68756D]">{persianLongDate(selected)}</p>
                  </div>
                  <span className="rounded-full border border-[#D8E6DC] bg-white px-3 py-1.5 text-xs font-bold text-[#17794F]">
                    {persianNumber.format(selectedMeetings.length)} جلسه
                  </span>
                </div>

                {loading ? (
                  <div className="mt-5 space-y-3">
                    <div className="h-20 animate-pulse rounded-2xl bg-white/80" />
                    <div className="h-20 animate-pulse rounded-2xl bg-white/80" />
                  </div>
                ) : selectedMeetings.length === 0 ? (
                  <p className="mt-5 rounded-2xl border border-dashed border-[#C9D9CF] bg-white/70 px-4 py-9 text-center text-sm text-[#68756D]">
                    برای این روز جلسه عمومی تأییدشده‌ای ثبت نشده است.
                  </p>
                ) : (
                  <div className="mt-5 space-y-3">
                    {selectedMeetings.map((meeting) => (
                      <article key={meeting.id} className="flex items-center justify-between gap-4 rounded-2xl border border-[#DCE8DF] bg-white p-4 shadow-sm">
                        <div className="min-w-0">
                          <h4 className="truncate font-bold text-[#1A3537]">{meeting.subject}</h4>
                          <span className={`mt-2 inline-flex rounded-full px-2.5 py-1 text-[11px] font-bold ${statusTone(meeting.status)}`}>
                            {statusLabel(meeting.status)}
                          </span>
                        </div>
                        <time className="shrink-0 rounded-xl bg-[#17794F] px-3 py-2 text-sm font-bold text-white" dir="ltr">
                          {tehranTime.format(meetingInstant(meeting))}
                        </time>
                      </article>
                    ))}
                  </div>
                )}
                {loadError && <p className="mt-3 text-xs text-[#B34D36]">بارگذاری تقویم با خطا مواجه شد.</p>}
              </aside>
            </div>
          </div>
        </section>
      )}

      {(section === "contacts" || section === "all") && (
        <section className="bg-white px-6 py-14 lg:px-10">
          <div className="mx-auto max-w-7xl">
            <p className="text-sm font-bold text-[#17794F]">راه‌های ارتباطی</p>
            <h2 className="mt-2 text-2xl font-black text-[#1A3537] sm:text-3xl">کارشناسان پیگیری</h2>
            <p className="mt-3 text-sm leading-8 text-[#6B7280]">اطلاعات تماس افرادی که انتشار عمومی اطلاعات خود را تأیید کرده‌اند.</p>
            {loading ? (
              <div className="mt-7 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {[1, 2, 3].map((item) => <div key={item} className="h-32 animate-pulse rounded-2xl bg-[#F2F7F3]" />)}
              </div>
            ) : contacts.length === 0 ? (
              <p className="mt-6 rounded-2xl border border-dashed border-[#D8E6DC] bg-[#F7FAF7] p-8 text-center text-sm text-[#818169]">
                اطلاعات تماس عمومی هنوز ثبت نشده است.
              </p>
            ) : (
              <div className="mt-7 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {contacts.map((contact, index) => (
                  <article key={contact.id} className={`rounded-2xl border p-5 shadow-sm transition-shadow hover:shadow-md ${index % 3 === 1 ? "border-[#F0DDD5] bg-[#FFF6F2]" : "border-[#DCE8DF] bg-[#F4F8F5]"}`}>
                    <div className="flex items-center gap-3">
                      <span className="flex h-11 w-11 items-center justify-center rounded-full bg-[#1A3537] font-black text-white">
                        {contact.display_name.slice(0, 1)}
                      </span>
                      <h3 className="font-black text-[#1A3537]">{contact.display_name}</h3>
                    </div>
                    <div className="mt-4 space-y-2 text-sm text-[#6B7280]">
                      {contact.phone && <p>تلفن: <b dir="ltr" className="text-[#1A3537]">{contact.phone}</b></p>}
                      {contact.internal_extension && <p>داخلی: <b dir="ltr" className="text-[#1A3537]">{contact.internal_extension}</b></p>}
                      {contact.eitaa_id && <p>ایتا: <b dir="ltr" className="text-[#1A3537]">{contact.eitaa_id}</b></p>}
                    </div>
                  </article>
                ))}
              </div>
            )}
          </div>
        </section>
      )}
    </>
  );
}
