"use client";

import { useEffect, useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { EventCalendar } from "@/components/calendar/event-calendar";
import { dayKey } from "@/lib/calendar-utils";

type Schedule = { id: string; schedule_date: string; program_name: string; program_time: string; status: string };
type Contact = { id: string; display_name: string; avatar_path: string | null; phone: string | null; internal_extension: string | null; eitaa_id: string | null };
type PublicInfoProps = { section?: "calendar" | "contacts" | "all" };

const persianNumber = new Intl.NumberFormat("fa-IR");

function dateFromKey(value: string) {
  const [year, month, day] = value.split("-").map(Number);
  return new Date(year, month - 1, day, 12, 0, 0);
}
function todayTehran() {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Tehran", year: "numeric", month: "2-digit", day: "2-digit",
  }).format(new Date());
}
function persianLongDate(value: string) {
  return new Intl.DateTimeFormat("fa-IR-u-ca-persian", {
    dateStyle: "full", timeZone: "UTC",
  }).format(dateFromKey(value));
}

export default function PublicInfo({ section = "all" }: PublicInfoProps) {
  const [selected, setSelected] = useState(todayTehran);
  const [visibleMonth, setVisibleMonth] = useState(() => dateFromKey(todayTehran()));
  const [schedules, setSchedules] = useState<Schedule[]>([]);
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");

  useEffect(() => {
    const supabase = createClient();
    let alive = true;
    (async () => {
      try {
        if (section !== "contacts") {
          const { data, error } = await supabase.from("public_schedules")
            .select("id,schedule_date,program_name,program_time,status")
            .eq("is_published", true).order("schedule_date").order("program_time");
          if (error) throw error;
          if (alive) setSchedules((data || []) as Schedule[]);
        }
        if (section !== "calendar") {
          const { data, error } = await supabase.from("public_contacts")
            .select("id,display_name,avatar_path,phone,internal_extension,eitaa_id")
            .eq("is_published", true).order("display_name");
          if (error) throw error;
          if (alive) setContacts((data || []) as Contact[]);
        }
      } catch {
        if (alive) setLoadError("دریافت اطلاعات عمومی در حال حاضر ممکن نیست.");
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => { alive = false; };
  }, [section]);

  const calendarEvents = useMemo(() => schedules.map((schedule) => {
    const start = new Date(schedule.schedule_date + "T12:00:00");
    return { id: schedule.id, title: schedule.program_name, start, end: start, allDay: true, color: "#17794F" };
  }), [schedules]);

  const selectedSchedules = useMemo(
    () => schedules.filter((schedule) => schedule.schedule_date === selected),
    [schedules, selected],
  );
  function chooseDate(date: Date) {
    const key = dayKey(date);
    setSelected(key);
    setVisibleMonth(new Date(date.getFullYear(), date.getMonth(), date.getDate()));
  }

  return (
    <>
      {(section === "calendar" || section === "all") && (
        <section id="public-calendar" className="scroll-mt-6 bg-white px-6 py-12 sm:py-16 lg:px-10">
          <div className="mx-auto max-w-7xl">
            <div className="mb-7 max-w-3xl">
              <p className="text-sm font-bold text-[#17794F]">برنامه‌های عمومی</p>
              <h1 className="mt-2 text-2xl font-black sm:text-3xl">تقویم برنامه کاری مدیرکل</h1>
              <p className="mt-3 text-sm leading-8 text-[#6B7280]">روز موردنظر را در تقویم شمسی انتخاب کنید تا برنامه‌های اعلام‌شده همان روز نمایش داده شود. تعطیلات و مناسبت‌ها نیز در خود تقویم مشخص هستند.</p>
            </div>
            <div className="grid items-start gap-6 lg:grid-cols-[1.15fr_.85fr]">
              <div className="min-w-0 rounded-3xl border border-[#1A3537]/10 bg-white p-4 shadow-sm sm:p-6">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
                  <h2 className="font-black">تقویم شمسی برنامه‌ها</h2>
                  <span className="rounded-full bg-[#F3F5F1] px-3 py-1 text-[11px] font-bold text-[#17794F]">منطقه زمانی تهران</span>
                </div>
                <EventCalendar
                  events={calendarEvents}
                  date={visibleMonth}
                  onDateChange={setVisibleMonth}
                  onDayClick={chooseDate}
                  timeZone="Asia/Tehran"
                  secondary="hijri"
                  weekend={[6]}
                  views={["month", "week", "day", "agenda"]}
                />
                <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-[#1A3537]/10 pt-3 text-xs text-[#818169]">
                  <span><span className="ml-1 inline-block h-2 w-2 rounded-full bg-[#17794F]" />دارای برنامه کاری</span>
                  <button type="button" onClick={() => chooseDate(dateFromKey(todayTehran()))} className="font-bold text-[#17794F]">رفتن به امروز</button>
                </div>
              </div>
              <aside className="rounded-3xl border border-[#1A3537]/10 bg-[#F7F9F6] p-5 sm:p-7">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div><h2 className="font-black">برنامه‌های این روز</h2><p className="mt-1 text-xs text-[#818169]">{persianLongDate(selected)}</p></div>
                  <span className="rounded-full bg-white px-3 py-1.5 text-xs font-bold text-[#17794F]">{persianNumber.format(selectedSchedules.length)} برنامه</span>
                </div>
                {loading ? <div className="mt-5 space-y-3"><div className="h-16 animate-pulse rounded-2xl bg-white"/><div className="h-16 animate-pulse rounded-2xl bg-white"/></div>
                  : loadError ? <p role="status" className="mt-5 rounded-xl bg-red-50 p-4 text-sm text-red-700">{loadError}</p>
                  : selectedSchedules.length === 0 ? <p className="mt-5 rounded-2xl border border-dashed border-[#1A3537]/15 bg-white/70 px-4 py-9 text-center text-sm text-[#818169]">برای این روز برنامه عمومی ثبت نشده است.</p>
                  : <div className="mt-5 space-y-3">{selectedSchedules.map((item) => (
                    <article key={item.id} className="flex items-center justify-between gap-4 rounded-2xl border border-[#1A3537]/5 bg-white p-4">
                      <div><h3 className="font-bold">{item.program_name}</h3><p className="mt-1 text-xs text-[#818169]">{item.status}</p></div>
                      <time className="rounded-xl bg-[#17794F] px-3 py-2 text-sm font-bold text-white" dir="ltr">{item.program_time.slice(0, 5)}</time>
                    </article>
                  ))}</div>}
              </aside>
            </div>
          </div>
        </section>
      )}

      {(section === "contacts" || section === "all") && (
        <section className="bg-[#EEEFE3] px-6 py-16 lg:px-10">
          <div className="mx-auto max-w-7xl">
            <p className="text-sm font-bold text-[#17794F]">راه‌های ارتباطی</p>
            <h2 className="mt-2 text-2xl font-black sm:text-3xl">کارشناسان پیگیری</h2>
            <p className="mt-3 text-sm leading-8 text-[#6B7280]">اطلاعات تماس افرادی که انتشار عمومی اطلاعات خود را تأیید کرده‌اند.</p>
            {loading ? <div className="mt-7 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{[1,2,3].map((item) => <div key={item} className="h-32 animate-pulse rounded-2xl bg-white/70"/> )}</div>
              : loadError ? <p role="status" className="mt-5 rounded-xl bg-red-50 p-4 text-sm text-red-700">{loadError}</p>
              : contacts.length === 0 ? <p className="mt-6 rounded-2xl border border-dashed border-[#1A3537]/20 p-8 text-center text-sm text-[#818169]">اطلاعات تماس عمومی هنوز ثبت نشده است.</p>
              : <div className="mt-7 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{contacts.map((contact) => (
                <article key={contact.id} className="rounded-2xl border border-[#1A3537]/10 bg-white p-5">
                  <div className="flex items-center gap-3"><span className="flex h-11 w-11 items-center justify-center rounded-full bg-[#1A3537] font-black text-white">{contact.display_name.slice(0, 1)}</span><h3 className="font-black">{contact.display_name}</h3></div>
                  <div className="mt-4 space-y-2 text-sm text-[#6B7280]">
                    {contact.phone && <p>تلفن: <b dir="ltr">{contact.phone}</b></p>}
                    {contact.internal_extension && <p>داخلی: <b dir="ltr">{contact.internal_extension}</b></p>}
                    {contact.eitaa_id && <p>ایتا: <b dir="ltr">{contact.eitaa_id}</b></p>}
                  </div>
                </article>
              ))}</div>}
          </div>
        </section>
      )}
    </>
  );
}
