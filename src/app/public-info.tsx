"use client";

import { useAlertMessages } from "@/components/system-alerts";
import { useEffect, useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { CalendarProvider } from "@/components/calendar/calendar-core";
import { MonthView } from "@/components/calendar/month-view";
import { dayKey, type CalendarEvent } from "@/lib/calendar-utils";
import { Phone, PhoneCall, MessageCircle, UserRound, CircleHelp } from "lucide-react";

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
  const [showCalendarInfo, setShowCalendarInfo] = useState(false);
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
        <section id="public-calendar" className="w-full min-w-0 max-w-full scroll-mt-6 overflow-x-clip bg-white px-1 py-10 sm:px-4 sm:py-16 lg:px-10">
          <div className="mx-auto w-full min-w-0 max-w-[1440px]">
            <div className="mb-7 max-w-3xl">
              <p className="text-sm font-bold text-[#17794F]">تقویم عمومی</p>
              <div className="mt-2 flex items-center gap-2" dir="rtl">
                <button
                  type="button"
                  onClick={() => setShowCalendarInfo((current) => !current)}
                  aria-label="نمایش توضیحات تقویم جلسات"
                  aria-expanded={showCalendarInfo}
                  aria-controls="public-calendar-description"
                  className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[#D8E6DC] bg-[#F2F7F3] text-[#17794F] transition hover:border-[#187A4F]/50 hover:bg-[#EAF3ED] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#187A4F]/20"
                >
                  <CircleHelp size={21} strokeWidth={2} aria-hidden="true" />
                </button>
                <h2 className="text-2xl font-black text-[#1A3537] sm:text-3xl">تقویم جلسات</h2>
              </div>
              <p
                id="public-calendar-description"
                role="note"
                hidden={!showCalendarInfo}
                className="mt-3 rounded-2xl border border-[#D8E6DC] bg-[#F5F9F6] px-4 py-3 text-sm leading-8 text-[#53665A]"
              >
                جلسه‌هایی که گزینه انتشار عمومی آن‌ها فعال شده و در سامانه تأیید شده‌اند، در این تقویم نمایش داده می‌شوند. فقط موضوع، تاریخ، ساعت و وضعیت جلسه قابل مشاهده است.
              </p>
            </div>

            <div className="grid w-full min-w-0 grid-cols-[minmax(0,1fr)] items-start gap-4 sm:gap-6 lg:grid-cols-[minmax(0,1.5fr)_minmax(17rem,.8fr)] xl:grid-cols-[minmax(0,1.55fr)_minmax(19rem,.8fr)]">
              <div className="w-full min-w-0 max-w-full overflow-hidden rounded-3xl border-2 border-[#D5E3D9] bg-[#FCFEFC] p-3 shadow-md ring-1 ring-[#1A3537]/[0.04] sm:p-5 lg:p-6">
                <div className="w-full min-w-0 max-w-full overflow-hidden rounded-2xl border border-[#E0EAE3] bg-white p-1.5 sm:p-3">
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

              <aside className="w-full min-w-0 rounded-3xl border border-[#D8E6DC] bg-[#F2F7F3] p-4 shadow-sm sm:p-7">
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
                      <article key={meeting.id} className="flex min-w-0 items-center justify-between gap-2 rounded-2xl border border-[#DCE8DF] bg-white p-3 shadow-sm sm:gap-4 sm:p-4">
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
        <section id="contacts" className="relative isolate overflow-hidden bg-[#F7FAF7] px-6 py-16 lg:px-10">
          <div aria-hidden="true" className="pointer-events-none absolute -right-24 top-0 -z-10 h-72 w-72 rounded-full bg-[#E3F0E7] blur-3xl" />
          <div aria-hidden="true" className="pointer-events-none absolute -bottom-28 left-0 -z-10 h-72 w-72 rounded-full bg-[#FBE9E1] blur-3xl" />
          <div className="mx-auto max-w-7xl">
            <div className="mx-auto max-w-2xl text-center">
              <span className="inline-flex items-center gap-2 rounded-full border border-[#D8E6DC] bg-white/85 px-4 py-2 text-xs font-black text-[#17794F]">
                <span className="h-2 w-2 rounded-full bg-[#17794F]" />
                راه‌های ارتباطی
              </span>
              <h2 className="mt-4 text-2xl font-black leading-relaxed text-[#1A3537] sm:text-3xl">کارشناسان پیگیری</h2>
              <p className="mt-3 text-sm leading-8 text-[#68756D]">اطلاعات تماس افرادی که انتشار عمومی اطلاعات خود را تأیید کرده‌اند.</p>
            </div>
            {loading ? (
              <div className="mt-9 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
                {[1, 2, 3].map((item) => <div key={item} className="h-44 animate-pulse rounded-[1.6rem] border border-[#E1EAE3] bg-white" />)}
              </div>
            ) : contacts.length === 0 ? (
              <p className="mx-auto mt-9 max-w-2xl rounded-2xl border border-dashed border-[#C9D9CF] bg-white/80 p-9 text-center text-sm leading-7 text-[#68756D]">
                اطلاعات تماس عمومی هنوز ثبت نشده است.
              </p>
            ) : (
              <div className="mt-9 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
                {contacts.map((contact) => (
                  <article key={contact.id} className="group rounded-[1.6rem] border border-[#DCE8DF] bg-white p-5 shadow-[0_8px_26px_rgba(26,53,55,0.045)] transition-all duration-300 hover:-translate-y-1 hover:border-[#B9D5C2] hover:shadow-[0_16px_38px_rgba(26,53,55,0.09)] motion-reduce:transform-none motion-reduce:transition-none sm:p-6">
                    <div className="flex items-center gap-3 border-b border-[#EDF2EE] pb-4">
                      <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[#E8F2EA] text-[#17794F] ring-1 ring-[#D8E6DC]">
                        <UserRound size={23} strokeWidth={1.8} aria-hidden="true" />
                      </span>
                      <div className="min-w-0">
                        <h3 className="truncate font-black text-[#1A3537]">{contact.display_name}</h3>
                        <p className="mt-1 text-[11px] font-medium text-[#89958D]">کارشناس پیگیری</p>
                      </div>
                    </div>
                    <div className="mt-4 space-y-2.5">
                      {contact.phone && (
                        <div className="flex items-center gap-3 rounded-xl bg-[#F5F8F5] px-3 py-2.5">
                          <Phone size={16} className="shrink-0 text-[#17794F]" aria-hidden="true" />
                          <span className="text-xs text-[#77847B]">تلفن</span>
                          <b dir="ltr" className="mr-auto text-sm font-bold text-[#1A3537]">{contact.phone}</b>
                        </div>
                      )}
                      {contact.internal_extension && (
                        <div className="flex items-center gap-3 rounded-xl bg-[#F5F8F5] px-3 py-2.5">
                          <PhoneCall size={16} className="shrink-0 text-[#17794F]" aria-hidden="true" />
                          <span className="text-xs text-[#77847B]">داخلی</span>
                          <b dir="ltr" className="mr-auto text-sm font-bold text-[#1A3537]">{contact.internal_extension}</b>
                        </div>
                      )}
                      {contact.eitaa_id && (
                        <div className="flex items-center gap-3 rounded-xl bg-[#FFF5F0] px-3 py-2.5">
                          <MessageCircle size={16} className="shrink-0 text-[#E56A4C]" aria-hidden="true" />
                          <span className="text-xs text-[#8A756D]">ایتا</span>
                          <b dir="ltr" className="mr-auto text-sm font-bold text-[#1A3537]">{contact.eitaa_id}</b>
                        </div>
                      )}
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
